/**
 * Compatibility fork path for DSH releases whose SessionObservation exposes
 * events directly instead of `observation.data.fork()` (0.2.2-rc.5).
 *
 * The persisted child is written with the same prefix, inherited marker, and
 * synthetic closers as the release's own fork seed, then closed before the
 * caller attaches it to the target workspace.
 */

const FORKED_TOOL_TEXT = {
  started: 'The history inherited by this branch records this tool call starting but does not include its result. The parent session may have completed it after the fork point. Decide whether to retry from the tool semantics: retry only if the operation is read-only or idempotent; if it may have side effects, first verify external state or ask the user. Do not retry blindly.',
  notStarted: 'The history inherited by this branch has no record of this tool call starting. The parent session may have executed it after the fork point. Decide whether to retry from the tool semantics: retry only if the operation is read-only or idempotent; if it may have side effects, first verify external state or ask the user. Do not retry blindly.',
}

function collectClosers(prefix) {
  let openTurn = null
  let openStep = null
  const pendingCalls = new Map()
  const results = []
  const text = FORKED_TOOL_TEXT
  let last

  for (const event of prefix) {
    last = { seq: event.seq, time: event.time }
    switch (event.type) {
      case 'turn/start':
      case 'turn/end':
      case 'step/end':
        pendingCalls.clear()
        break
      case 'assistant/message':
        for (const block of event.data.message.content) {
          if (block.type === 'tool-call') {
            pendingCalls.set(block.id, { turn: event.data.turn, step: event.data.step })
          }
        }
        break
      case 'tool/call': {
        const entry = pendingCalls.get(event.data.callId)
        if (entry) entry.callSeq = event.seq
        break
      }
      case 'tool/result': {
        const callId = event.data.message.source.callId
        const entry = pendingCalls.get(callId)
        if (event.surfaceOp === 'append' && entry !== undefined
          && entry.turn === event.data.turn && entry.step === event.data.step) {
          pendingCalls.delete(callId)
        }
        break
      }
      default:
        break
    }
    switch (event.type) {
      case 'turn/start':
        openTurn = event.data.turn
        openStep = null
        break
      case 'turn/end':
        openTurn = null
        openStep = null
        break
      case 'step/start':
        openStep = event.data.step
        break
      case 'step/end':
        openStep = null
        break
      default:
        break
    }
  }

  if (pendingCalls.size > 0 && last !== undefined) {
    let seq = last.seq + 1
    const time = last.time
    for (const [callId, { turn, step, callSeq }] of pendingCalls) {
      const started = callSeq !== undefined
      results.push({
        type: 'tool/result',
        seq: seq++,
        time,
        data: {
          turn,
          step,
          message: {
            id: `forked-tool-result-${callId}-${seq - 1}`,
            role: 'tool',
            toolCallId: callId,
            isError: true,
            source: { kind: 'tool', callId },
            content: [{
              type: 'text',
              text: started ? text.started : text.notStarted,
            }],
          },
          error: started
            ? { name: 'ToolOutcomeUnknownError', code: 'TOOL_OUTCOME_UNKNOWN' }
            : { name: 'ToolNotStartedError', code: 'TOOL_NOT_STARTED' },
        },
        surfaceOp: 'append',
        ...started ? { sourceEventSeqs: [callSeq] } : {},
      })
    }
  }

  return { openTurn, openStep, last, results }
}

/**
 * Build the fork seed for a committed event prefix, matching the legacy
 * release's private `buildForkSeed(events, boundary)`.
 * @param {readonly object[]} events - contiguous source events from seq 0.
 * @param {number} boundary - inclusive last source seq inherited by the child.
 * @returns {object[]} inherited events, the inherited marker, and forked closers.
 */
export function buildLegacyForkSeed(events, boundary) {
  if (!Array.isArray(events) || events[boundary] === undefined || events[boundary].seq !== boundary) {
    throw new Error(`fork boundary ${String(boundary)} does not exist in a contiguous source log`)
  }
  const prefix = events.slice(0, boundary + 1)
  prefix.push({
    type: 'session/end-seed',
    seq: boundary + 1,
    time: events[boundary].time,
    data: { inherited: true },
  })

  const { openTurn, openStep, last, results } = collectClosers(prefix)
  // A balanced log needs no closers; any pending-call results are already closed.
  if (openTurn === null || last === undefined) return prefix
  const closers = results
  let seq = last.seq + closers.length + 1
  const time = last.time
  if (openStep !== null) {
    closers.push({ type: 'step/end', seq: seq++, time, data: { turn: openTurn, step: openStep } })
  }
  closers.push({ type: 'turn/end', seq: seq++, time, data: { turn: openTurn, reason: { kind: 'forked' } } })
  return prefix.concat(closers)
}

/**
 * Build the immutable stored header for a legacy fork child.
 * @param {object} observation - legacy session observation carrying `header`.
 * @param {string} childId - new persisted session id.
 * @param {string} targetPath - target workspace directory.
 * @param {string|undefined} preset - projected agent preset to preserve.
 * @returns {object} header accepted by legacy `sessionPersistence.create`.
 */
export function buildLegacyForkHeader(observation, childId, targetPath, preset) {
  if (typeof observation.header?.version !== 'number') {
    throw new Error('session header carries no format version')
  }
  return {
    version: observation.header.version,
    id: childId,
    createdAt: Date.now(),
    cwd: targetPath,
    isSeeded: true,
    ...(typeof preset === 'string' && preset.length > 0 ? { agentPreset: preset } : {}),
  }
}

/**
 * Persist a legacy fork through `ctx.sessionPersistence`.
 * @param {object} persistence - Host sessionPersistence service.
 * @param {object} observation - legacy observation with `events` and `header`.
 * @param {string} childId - new persisted session id.
 * @param {{ boundary: number, targetPath: string, preset?: string }} options - fork parameters.
 * @returns {Promise<void>} resolves after the child is durable and the write handle is closed.
 */
export async function persistLegacyFork(persistence, observation, childId, options) {
  const events = observation.events
  if (!Array.isArray(events)) throw new Error('runtime exposes neither observation.data.fork nor observation.events')
  if (typeof persistence?.create !== 'function') {
    throw new Error('runtime exposes neither observation.data.fork nor sessionPersistence.create')
  }
  const seed = buildLegacyForkSeed(events, options.boundary)
  const header = buildLegacyForkHeader(observation, childId, options.targetPath, options.preset)
  const handle = await persistence.create(header, { inheritedEventCount: options.boundary + 1 })
  try {
    await handle.append(seed)
    await handle.flush()
  } catch (error) {
    try { await handle.close() } catch { /* Preserve the original write failure. */ }
    throw error
  }
  await handle.close()
}
