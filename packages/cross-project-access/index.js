/**
 * Host half of the cross-project access plugin.
 *
 * Registers the `crossProjectAccess` session projection, which derives attempted
 * external tool access from committed `tool/call` events. Classification and UI
 * live in the Client half.
 */
import path from 'node:path'
import Schema from '@deepseek-ai/schemastery'
import { z } from 'zod'

export const name = 'cross-project-access'
export const inject = ['sessionProjections']

/** Host-shared preferences projected through the standard config form. */
export const Config = Schema.object({
  suppressed: Schema.array(Schema.string()).default([]).volatile(),
})

const MAX_PATHS = 100
const PATCH_PATH = /^\*\*\* (?:Add File|Update File|Delete File|Move to): (.+)$/gm

function platformOf(platform) {
  return platform === 'win32' ? 'win32' : 'posix'
}

function apiOf(platform) {
  return platformOf(platform) === 'win32' ? path.win32 : path.posix
}

/** Normalize a header cwd into an absolute path, or null when unusable. */
export function normalizeRoot(raw, platform = process.platform) {
  if (typeof raw !== 'string' || raw.length === 0) return null
  const api = apiOf(platform)
  if (!api.isAbsolute(raw)) return null
  return api.resolve(raw)
}

/** Comparison key that folds case on Windows and resolves lexical segments. */
export function pathKey(value, platform = process.platform) {
  const api = apiOf(platform)
  const resolved = api.resolve(value)
  return platformOf(platform) === 'win32' ? resolved.toLowerCase() : resolved
}

/** Whether `target` equals or descends from `root` on a segment boundary. */
export function isInside(root, target, platform = process.platform) {
  if (typeof root !== 'string' || typeof target !== 'string') return false
  const api = apiOf(platform)
  const sep = api.sep
  const r = pathKey(root, platform)
  const t = pathKey(target, platform)
  const prefix = r.endsWith(sep) ? r : r + sep
  return t === r || t.startsWith(prefix)
}

function resolveAbsolute(cwd, raw, platform) {
  if (typeof cwd !== 'string' || typeof raw !== 'string' || raw.length === 0) return null
  const api = apiOf(platform)
  const resolved = api.resolve(cwd, raw)
  return api.isAbsolute(resolved) ? resolved : null
}

/** Extract raw path arguments and access levels from one tool invocation. */
export function extractAccesses(toolName, args, cwd, platform = process.platform) {
  if (args === null || typeof args !== 'object' || Array.isArray(args)) return []
  const result = []
  const add = (raw, access) => {
    if (typeof raw === 'string' && raw.length > 0) result.push({ raw, access })
  }
  switch (toolName) {
    case 'read':
    case 'read_image':
      add(args.file_path, 'read')
      break
    case 'write':
    case 'edit':
      add(args.file_path, 'write')
      break
    case 'glob':
    case 'grep':
      if (typeof args.path === 'string' && args.path.length > 0) add(args.path, 'read')
      else if ((args.path === undefined || args.path === '') && typeof cwd === 'string' && cwd.length > 0) add(cwd, 'read')
      break
    case 'apply_patch':
      if (typeof args.input === 'string') {
        PATCH_PATH.lastIndex = 0
        let match
        while ((match = PATCH_PATH.exec(args.input)) !== null) add(match[1].trim(), 'write')
      }
      break
    default:
      break
  }
  return result
}

/** Initial projection state for one session header. */
export function initState(header, inherited, platform = process.platform) {
  const root = normalizeRoot(header?.cwd, platform)
  return {
    // Invalid inherited counts are defensive input: treat them as a fresh log.
    inherited: Number.isSafeInteger(inherited) && inherited >= 0 ? inherited : 0,
    cwd: root,
    remote: false,
    view: { root, accesses: [], truncated: false, remoteSkipped: false },
  }
}

/** Pure fold step: previous state + one committed session event. */
export function foldEvent(state, event, platform = process.platform) {
  if (event === null || typeof event !== 'object') return state
  if (typeof event.seq === 'number' && event.seq < state.inherited) return state

  if (event.type === 'workspace-root/change') {
    const data = event.data !== null && typeof event.data === 'object' ? event.data : {}
    const api = apiOf(platform)
    let nextCwd = state.cwd
    // The event is documented to carry an absolute local cwd; ignore malformed relative values.
    if (typeof data.cwd === 'string' && api.isAbsolute(data.cwd)) {
      const resolved = api.resolve(data.cwd)
      if (resolved !== state.cwd) nextCwd = resolved
    }
    const nextRemote = data.host !== undefined
    let view = state.view
    if (nextRemote && !view.remoteSkipped) view = { ...view, remoteSkipped: true }
    if (nextCwd === state.cwd && nextRemote === state.remote && view === state.view) return state
    return { ...state, cwd: nextCwd, remote: nextRemote, view }
  }

  if (event.type !== 'tool/call' || state.remote) return state
  const root = state.view.root
  if (root === null || state.cwd === null) return state
  const data = event.data
  if (data === null || typeof data !== 'object' || typeof data.name !== 'string' || typeof data.arguments !== 'string') return state
  let args
  try {
    args = JSON.parse(data.arguments)
  } catch {
    return state
  }
  if (args === null || typeof args !== 'object' || Array.isArray(args)) return state

  const extracted = extractAccesses(data.name, args, state.cwd, platform)
  if (extracted.length === 0) return state

  let accesses = state.view.accesses
  let truncated = state.view.truncated
  let changed = false
  const ensureCopy = () => {
    if (accesses === state.view.accesses) accesses = accesses.slice()
  }
  for (const item of extracted) {
    const resolved = resolveAbsolute(state.cwd, item.raw, platform)
    if (resolved === null || isInside(root, resolved, platform)) continue
    const key = pathKey(resolved, platform)
    let index = -1
    for (let i = 0; i < accesses.length; i += 1) {
      if (pathKey(accesses[i].path, platform) === key) {
        index = i
        break
      }
    }
    if (index >= 0) {
      const existing = accesses[index]
      if (item.access === 'write' && existing.access !== 'write') {
        ensureCopy()
        accesses[index] = { path: existing.path, access: 'write' }
        changed = true
      }
      continue
    }
    if (accesses.length >= MAX_PATHS) {
      if (!truncated) {
        truncated = true
        changed = true
      }
      continue
    }
    ensureCopy()
    accesses.push({ path: resolved, access: item.access })
    changed = true
  }
  if (!changed) return state
  return { ...state, view: { ...state.view, accesses, truncated } }
}

const accessSchema = z.object({
  path: z.string(),
  access: z.enum(['read', 'write']),
})

const viewSchema = z.object({
  root: z.string().nullable(),
  accesses: z.array(accessSchema),
  truncated: z.boolean(),
  remoteSkipped: z.boolean(),
})

const stateSchema = z.object({
  inherited: z.number().int().nonnegative(),
  cwd: z.string().nullable(),
  remote: z.boolean(),
  view: viewSchema,
})

/**
 * Register the session projection. The awaited registration makes a rejected
 * registration fail plugin activation instead of leaving a half-active plugin.
 */
export async function apply(ctx) {
  if (typeof ctx.inject === 'function') {
    ctx.inject(['settings'], (scope) => {
      scope.effect(() => scope.settings.configure({ auto: false }, ctx.fiber))
    })
  }
  await ctx.sessionProjections.register({
    key: 'crossProjectAccess',
    stateVersion: 1,
    stateSchema,
    init: (header, inherited) => initState(header, inherited, process.platform),
    apply: (state, event) => foldEvent(state, event, process.platform),
    wire: {
      viewSchema,
      view: (state) => state.view,
      summary: false,
    },
  })
}
