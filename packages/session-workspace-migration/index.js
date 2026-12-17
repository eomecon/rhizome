/**
 * Host half of the session workspace migration plugin.
 *
 * A session row action in the Web client calls the internal
 * `/migrate-workspace <workspaceId>` command. The handler copies the source
 * session's committed history into a new persisted session whose header cwd is
 * the target workspace directory, attaches the new session to that workspace,
 * and archives the source session.
 */
import { randomUUID } from 'node:crypto'
import { persistLegacyFork } from './legacy-fork.js'

export const name = 'session-workspace-migration'

export const inject = [
  'commands',
  'sessionQuery',
  'sessionPersistence',
  'workspaceRegistry',
]

const RESULT_PREFIX = 'MigrateResult:'
const COMMAND_NAME = 'migrate-workspace'

function codedError(code, message, details) {
  const error = new Error(message)
  error.code = code
  if (details !== undefined) error.details = details
  return error
}

function errorMessage(error) {
  return error instanceof Error ? error.message : String(error)
}

/**
 * Copy one session's committed history into a new session and move its
 * Workspace accounting to the target.
 * @param {object} ctx - Host plugin context.
 * @param {object} invocation - Command invocation from the commands service.
 * @param {string} workspaceId - Target workspace id.
 * @returns {Promise<object>} Success payload for the client.
 */
async function migrateSession(ctx, invocation, workspaceId) {
  const sourceId = invocation.agent.session.id
  const sourceHeader = invocation.agent.session.header

  if (sourceHeader.origin === 'subagent' || sourceHeader.origin === 'side') {
    throw codedError('UNSUPPORTED_ORIGIN', 'only ordinary sessions can be migrated')
  }
  if (workspaceId.length === 0) {
    throw codedError('TARGET_REQUIRED', 'a target workspace id is required')
  }

  const target = ctx.workspaceRegistry.get(workspaceId)
  if (target === undefined) {
    throw codedError('TARGET_NOT_FOUND', `workspace "${workspaceId}" does not exist`)
  }
  const sourceWorkspace = ctx.workspaceRegistry.list()
    .find(workspace => workspace.sessionIds.includes(sourceId))
  if (sourceWorkspace !== undefined && sourceWorkspace.id === target.id) {
    throw codedError('SAME_WORKSPACE', `session "${sourceId}" already belongs to this workspace`)
  }

  const status = await target.status()
  if (status !== 'ok') {
    throw codedError('TARGET_MISSING_DIR', `workspace directory "${target.path}" is unavailable`)
  }

  const activity = await ctx.waterfall(
    'workspace/session-activity',
    { sessionId: sourceId },
    () => Promise.resolve([]),
  )
  if (activity.length > 0) {
    throw codedError(
      'SESSION_ACTIVE',
      `session "${sourceId}" still has active work (${activity.map(entry => entry.kind).join(', ')})`,
      { activity: activity.map(entry => entry.kind) },
    )
  }

  const observation = await ctx.sessionQuery.observeSession(sourceId)
  try {
    // 0.3 exposes observation.data; 0.2.2 exposes the same committed events as
    // observation.events and owns no ReadonlySessionData.fork().
    const modernData = observation.data !== null && typeof observation.data === 'object'
    const events = modernData && typeof observation.data.readEvents === 'function'
      ? await observation.data.readEvents(0, observation.cursor + 1)
      : Array.isArray(observation.events)
        ? observation.events.slice(0, observation.cursor + 1)
        : undefined
    if (events === undefined) {
      throw codedError('FORK_FAILED', 'could not read the source session history on this DSH version')
    }
    let boundary = events.length > 0 ? events[events.length - 1].seq : -1
    const last = events[events.length - 1]
    if (last !== undefined && last.type === 'command/run'
      && last.data !== null && typeof last.data === 'object'
      && last.data.commandId === invocation.commandId) {
      boundary = events.length > 1 ? events[events.length - 2].seq : -1
    }
    if (boundary < 0) {
      throw codedError('BLANK_SESSION', 'a session with no messages cannot be migrated')
    }

    const projectedPreset = observation.projections?.values?.agentPreset
    const preset = typeof projectedPreset === 'string' && projectedPreset.length > 0
      ? projectedPreset
      : observation.header.agentPreset
    const meta = {
      cwd: target.path,
      ...(typeof preset === 'string' && preset.length > 0 ? { agentPreset: preset } : {}),
    }

    const childId = `session-${randomUUID()}`
    if (modernData && typeof observation.data.fork === 'function') {
      let childData
      try {
        childData = await observation.data.fork(childId, { at: boundary, meta })
      } catch (error) {
        throw codedError('FORK_FAILED', `could not create the migrated session: ${errorMessage(error)}`)
      }
      try {
        await childData.flush()
        await childData.close()
      } catch (error) {
        throw codedError('FORK_FAILED', `could not persist the migrated session: ${errorMessage(error)}`)
      }
    } else {
      try {
        await persistLegacyFork(ctx.sessionPersistence, observation, childId, {
          boundary,
          targetPath: target.path,
          preset: meta.agentPreset,
        })
      } catch (error) {
        throw codedError('FORK_FAILED', `could not create the migrated session: ${errorMessage(error)}`)
      }
    }

    try {
      await target.attachSession(childId)
    } catch (error) {
      throw codedError(
        'ATTACH_FAILED',
        `new session "${childId}" was created but could not be attached to workspace "${target.title}": ${errorMessage(error)}`,
        { sessionId: childId, workspaceId: target.id, workspaceTitle: target.title },
      )
    }

    try {
      await ctx.workspaceRegistry.archiveSession(sourceId, { stopActivity: true })
    } catch (error) {
      throw codedError(
        'ARCHIVE_FAILED',
        `new session "${childId}" is in workspace "${target.title}", but the original session could not be archived: ${errorMessage(error)}`,
        { sessionId: childId, workspaceId: target.id, workspaceTitle: target.title },
      )
    }

    return {
      ok: true,
      sessionId: childId,
      sourceSessionId: sourceId,
      workspaceId: target.id,
      workspaceTitle: target.title,
    }
  } finally {
    try {
      if (typeof observation[Symbol.dispose] === 'function') observation[Symbol.dispose]()
    } catch {
      // Observation release must not mask the migration result.
    }
  }
}

/**
 * Register the internal migration command.
 * @param {object} ctx - Host plugin context.
 */
export function apply(ctx) {
  ctx.effect(() => ctx.commands.register({
    name: COMMAND_NAME,
    description: 'Migrate a session to another workspace (internal)',
    input: { hint: '<workspaceId>' },
    recordInput: false,
    handler: async (invocation) => {
      const workspaceId = invocation.rawInput.trim()
      try {
        const result = await migrateSession(ctx, invocation, workspaceId)
        return {
          kind: 'success',
          text: `Moved session to workspace "${result.workspaceTitle}". ${RESULT_PREFIX}${JSON.stringify(result)}`,
        }
      } catch (error) {
        const code = typeof error?.code === 'string' ? error.code : 'FAILED'
        const payload = {
          ok: false,
          code,
          message: errorMessage(error),
          ...(error?.details !== null && typeof error?.details === 'object' ? error.details : {}),
        }
        return {
          kind: 'error',
          text: `Cannot move session (${code}): ${payload.message}. ${RESULT_PREFIX}${JSON.stringify(payload)}`,
        }
      }
    },
  }), 'session-workspace-migration.command')
}
