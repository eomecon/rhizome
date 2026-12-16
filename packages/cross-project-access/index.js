/**
 * Host half of the cross-project access plugin.
 *
 * Registers the `crossProjectAccess` session projection, which derives attempted
 * external tool access from committed `tool/call` events. Classification and UI
 * live in the Client half.
 */
import path from 'node:path'
import { lstat, readdir, realpath, stat } from 'node:fs/promises'
import Schema from '@deepseek-ai/schemastery'
import { z } from 'zod'

export const name = 'cross-project-access'
export const inject = ['sessionProjections']

/** Host-shared preferences projected through the standard config form. */
export const Config = Schema.object({
  suppressed: Schema.array(Schema.string()).default([]).volatile(),
})

const MAX_PATHS = 100
const MAX_LIST_ENTRIES = 1000
const PATCH_PATH = /^\*\*\* (?:Add File|Update File|Delete File|Move to): (.+)$/gm
const REMOTE_METHOD_MARKER = '@deepseek-ai/dsh-typert-protocol/remote-methods'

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

function normalizeHostPath(value) {
  if (typeof value !== 'string' || value.trim() === '' || value.includes('\0') || !path.isAbsolute(value)) {
    return undefined
  }
  return path.resolve(value)
}

function sameOrInside(root, target) {
  const relative = path.relative(root, target)
  return relative === '' || (relative !== '..' && !relative.startsWith('..' + path.sep) && !path.isAbsolute(relative))
}

function samePath(left, right) {
  return sameOrInside(left, right) && sameOrInside(right, left)
}

function throwIfAborted(signal) {
  if (signal && signal.aborted) {
    const error = new Error('cross-project-files: request aborted')
    error.name = 'AbortError'
    throw error
  }
}

function serviceOf(ctx, name) {
  if (typeof ctx.get === 'function') return ctx.get(name)
  return ctx[name]
}

async function isAllowedProjectRoot(ctx, session, root) {
  const projections = ctx.sessionProjections ?? serviceOf(ctx, 'sessionProjections')
  if (!projections || typeof projections.getProjections !== 'function') return false
  let view
  try {
    const snapshot = projections.getProjections(session, ['crossProjectAccess'])
    view = snapshot && snapshot.values ? snapshot.values.crossProjectAccess : undefined
  } catch {
    return false
  }
  if (!view || typeof view !== 'object') return false
  const sessionRoot = normalizeHostPath(view.root)
  if (sessionRoot !== undefined && samePath(sessionRoot, root)) return true
  const accessPaths = []
  if (Array.isArray(view.accesses)) {
    for (const entry of view.accesses) {
      const accessPath = normalizeHostPath(entry && entry.path)
      if (accessPath !== undefined) accessPaths.push(accessPath)
    }
  }
  if (!accessPaths.some((accessPath) => sameOrInside(root, accessPath))) return false
  const registry = serviceOf(ctx, 'workspaceRegistry')
  if (registry && typeof registry.list === 'function') {
    let workspaces = []
    try {
      workspaces = registry.list()
    } catch {
      workspaces = []
    }
    if (Array.isArray(workspaces)) {
      for (const workspace of workspaces) {
        const workspacePath = normalizeHostPath(workspace && workspace.path)
        if (workspacePath !== undefined && samePath(workspacePath, root)) return true
      }
    }
  }
  try {
    const marker = await lstat(path.join(root, '.git'))
    if (marker.isDirectory() || marker.isFile()) return true
  } catch {
    // Not a Git root; keep rejecting unless the root was otherwise allowed.
  }
  return false
}

async function listProjectDirectory(ctx, sessionId, rootValue, dirValue, signal, maxEntries) {
  throwIfAborted(signal)
  const sessions = serviceOf(ctx, 'sessions')
  const session = sessions && typeof sessions.get === 'function' ? sessions.get(sessionId) : undefined
  if (!session) throw new Error('cross-project-files: session is unavailable')
  const root = normalizeHostPath(rootValue)
  const dir = normalizeHostPath(dirValue)
  if (root === undefined || dir === undefined) {
    throw new Error('cross-project-files: path must be absolute')
  }
  if (!sameOrInside(root, dir)) {
    throw new Error('cross-project-files: path is outside the project root')
  }
  if (!(await isAllowedProjectRoot(ctx, session, root))) {
    throw new Error('cross-project-files: root is not an allowed project root')
  }
  throwIfAborted(signal)
  let realRoot
  let realDir
  try {
    realRoot = await realpath(root)
    realDir = await realpath(dir)
  } catch {
    throw new Error('cross-project-files: directory is unavailable')
  }
  if (!sameOrInside(realRoot, realDir)) {
    throw new Error('cross-project-files: path is outside the project root')
  }
  throwIfAborted(signal)
  let directoryStat
  try {
    directoryStat = await stat(dir)
  } catch {
    throw new Error('cross-project-files: directory is unavailable')
  }
  if (!directoryStat.isDirectory()) {
    throw new Error('cross-project-files: path is not a directory')
  }
  throwIfAborted(signal)
  let dirents
  try {
    dirents = await readdir(dir, { withFileTypes: true })
  } catch {
    throw new Error('cross-project-files: directory could not be read')
  }
  throwIfAborted(signal)
  dirents.sort((left, right) => (left.name < right.name ? -1 : left.name > right.name ? 1 : 0))
  const truncated = dirents.length > maxEntries
  const selected = dirents.slice(0, maxEntries)
  const entries = []
  for (const dirent of selected) {
    const fullPath = path.join(dir, dirent.name)
    let type
    if (dirent.isDirectory()) {
      type = 'directory'
    } else if (dirent.isFile()) {
      type = 'file'
    } else if (dirent.isSymbolicLink()) {
      try {
        const targetReal = await realpath(fullPath)
        if (!sameOrInside(realRoot, targetReal)) {
          type = 'other'
        } else {
          const target = await stat(fullPath)
          type = target.isDirectory() ? 'directory' : target.isFile() ? 'file' : 'other'
        }
      } catch {
        type = 'other'
      }
    } else {
      type = 'other'
    }
    entries.push({ name: dirent.name, type })
  }
  throwIfAborted(signal)
  return { path: dir, entries, truncated }
}

class CrossProjectFilesService {
  constructor(ctx, options = {}) {
    this.ctx = ctx
    this.maxEntries = Number.isSafeInteger(options.maxEntries) && options.maxEntries > 0
      ? options.maxEntries
      : MAX_LIST_ENTRIES
    this.typertRemote = Object.freeze({
      service: this,
      serviceKey: 'crossProjectFiles',
      namespace: 'crossProjectFiles',
    })
  }

  async list(sessionId, root, dir, signal) {
    return listProjectDirectory(this.ctx, sessionId, root, dir, signal, this.maxEntries)
  }
}

Object.defineProperty(CrossProjectFilesService.prototype, REMOTE_METHOD_MARKER, {
  configurable: true,
  value: Object.freeze({
    version: 1,
    methods: Object.freeze([
      Object.freeze({ method: 'list', invocation: Object.freeze({ kind: 'direct' }) }),
    ]),
  }),
})

/**
 * Create the read-only project file listing service registered on the Host.
 * @param ctx - Host plugin context with sessions, projections, and workspace registry access.
 * @param options - optional listing limits for tests.
 * @returns the service object bound to the `crossProjectFiles` Remote namespace.
 */
export function createCrossProjectFilesService(ctx, options = {}) {
  return new CrossProjectFilesService(ctx, options)
}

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
  if (typeof ctx.provide === 'function') {
    ctx.provide('crossProjectFiles', createCrossProjectFilesService(ctx))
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
