import test from 'node:test'
import assert from 'node:assert/strict'
import { pathToFileURL } from 'node:url'

const root = new URL('../', import.meta.url)
const hostEntry = await import(pathToFileURL(new URL('index.js', root).pathname).href)

function createHostHarness(overrides = {}) {
  let registered
  const calls = {
    forks: [],
    attached: [],
    archived: [],
    activity: [],
  }
  const target = {
    id: 'ws-target',
    title: 'Target',
    path: '/tmp/target',
    sessionIds: [],
    async status() { return 'ok' },
    async attachSession(sessionId) { calls.attached.push(sessionId) },
  }
  const sourceWorkspace = {
    id: 'ws-source',
    title: 'Source',
    path: '/tmp/source',
    sessionIds: ['session-source'],
  }
  const events = overrides.events ?? [
    { seq: 0, type: 'turn/start' },
    { seq: 1, type: 'turn/end' },
    { seq: 2, type: 'command/run', data: { commandId: 'cmd-1' } },
  ]
  const observation = {
    cursor: events.length - 1,
    header: { id: 'session-source', cwd: '/tmp/source' },
    projections: { values: { agentPreset: 'standard' } },
    data: {
      readEvents: async () => events,
      fork: async (childId, options) => {
        calls.forks.push({ childId, options })
        return {
          async flush() {},
          async close() {},
        }
      },
    },
    [Symbol.dispose]() {},
  }
  const ctx = {
    effect(fn) { fn() },
    commands: {
      register(definition) {
        registered = definition
        return () => {}
      },
    },
    sessionQuery: {
      observeSession: async () => overrides.observation ?? observation,
    },
    sessionPersistence: {},
    workspaceRegistry: {
      list: () => [target, sourceWorkspace],
      get: id => id === 'ws-target' ? target : undefined,
      archiveSession: async (sessionId, options) => { calls.archived.push({ sessionId, options }) },
    },
    waterfall: async (_name, request, next) => {
      calls.activity.push(request)
      return overrides.activity ? overrides.activity : next()
    },
  }
  hostEntry.apply(ctx)
  return { command: registered, calls, target, observation }
}

function invoke(command, rawInput, extra = {}) {
  return command.handler({
    commandId: 'cmd-1',
    rawInput,
    attachments: [],
    signal: new AbortController().signal,
    agent: {
      session: {
        id: 'session-source',
        header: { id: 'session-source', cwd: '/tmp/source', ...extra.session },
        ...extra.session,
      },
    },
  })
}

function parseResult(result) {
  const marker = 'MigrateResult:'
  const index = result.text.lastIndexOf(marker)
  assert.ok(index >= 0, `missing result marker in ${result.text}`)
  return JSON.parse(result.text.slice(index + marker.length))
}

test('host command migrates history, attaches target, archives source', async () => {
  const harness = createHostHarness()
  assert.equal(harness.command.name, 'migrate-workspace')
  const result = await invoke(harness.command, ' ws-target ')
  assert.equal(result.kind, 'success')
  const payload = parseResult(result)
  assert.equal(payload.ok, true)
  assert.equal(payload.workspaceId, 'ws-target')
  assert.equal(payload.sessionId.startsWith('session-'), true)
  assert.equal(harness.calls.forks.length, 1)
  assert.equal(harness.calls.forks[0].options.at, 1)
  assert.deepEqual(harness.calls.forks[0].options.meta, {
    cwd: '/tmp/target',
    agentPreset: 'standard',
  })
  assert.deepEqual(harness.calls.attached, [payload.sessionId])
  assert.deepEqual(harness.calls.archived, [{ sessionId: 'session-source', options: { stopActivity: true } }])
})

test('host command rejects active sessions without creating a copy', async () => {
  const harness = createHostHarness({ activity: [{ kind: 'turn' }] })
  const result = await invoke(harness.command, 'ws-target')
  assert.equal(result.kind, 'error')
  const payload = parseResult(result)
  assert.equal(payload.code, 'SESSION_ACTIVE')
  assert.deepEqual(payload.activity, ['turn'])
  assert.equal(harness.calls.forks.length, 0)
  assert.equal(harness.calls.attached.length, 0)
  assert.equal(harness.calls.archived.length, 0)
})

test('host command rejects blank sessions and missing targets', async () => {
  const blank = createHostHarness({
    events: [{ seq: 0, type: 'command/run', data: { commandId: 'cmd-1' } }],
  })
  const blankResult = parseResult(await invoke(blank.command, 'ws-target'))
  assert.equal(blankResult.code, 'BLANK_SESSION')

  const missing = createHostHarness()
  const missingResult = parseResult(await invoke(missing.command, 'ws-missing'))
  assert.equal(missingResult.code, 'TARGET_NOT_FOUND')
})

test('host command reports the created session when archiving fails', async () => {
  let registered
  let forkOptions
  const target = {
    id: 'ws-target',
    title: 'Target',
    path: '/tmp/target',
    sessionIds: [],
    async status() { return 'ok' },
    async attachSession() {},
  }
  const ctx = {
    effect(fn) { fn() },
    commands: { register(definition) { registered = definition; return () => {} } },
    sessionQuery: {
      observeSession: async () => ({
        cursor: 0,
        header: { id: 'session-source', cwd: '/tmp/source' },
        projections: { values: {} },
        data: {
          readEvents: async () => [{ seq: 0, type: 'turn/end' }],
          fork: async (_childId, options) => {
            forkOptions = options
            return { async flush() {}, async close() {} }
          },
        },
        [Symbol.dispose]() {},
      }),
    },
    sessionPersistence: {},
    workspaceRegistry: {
      list: () => [{ id: 'ws-source', sessionIds: ['session-source'] }],
      get: () => target,
      archiveSession: async () => { throw new Error('archive denied') },
    },
    waterfall: async (_name, _req, next) => next(),
  }
  hostEntry.apply(ctx)
  const result = await invoke(registered, 'ws-target')
  assert.equal(result.kind, 'error')
  const payload = parseResult(result)
  assert.equal(payload.code, 'ARCHIVE_FAILED')
  assert.equal(typeof payload.sessionId, 'string')
  assert.equal(payload.workspaceTitle, 'Target')
  assert.equal(forkOptions.at, 0)
})

test('host command rejects unsupported origins and same workspace', async () => {
  const subagent = createHostHarness()
  const originResult = parseResult(
    await invoke(subagent.command, 'ws-target', { session: { origin: 'subagent' } }),
  )
  assert.equal(originResult.code, 'UNSUPPORTED_ORIGIN')

  // Rebuild a harness whose source workspace is the requested target.
  let registered
  const ctx = {
    effect(fn) { fn() },
    commands: { register(definition) { registered = definition; return () => {} } },
    sessionQuery: { observeSession: async () => { throw new Error('should not observe') } },
    sessionPersistence: {},
    workspaceRegistry: {
      list: () => [{ id: 'ws-target', sessionIds: ['session-source'] }],
      get: () => ({ id: 'ws-target', status: async () => 'ok' }),
    },
    waterfall: async (_name, _req, next) => next(),
  }
  hostEntry.apply(ctx)
  const sameResult = parseResult(await invoke(registered, 'ws-target'))
  assert.equal(sameResult.code, 'SAME_WORKSPACE')
})

test('client registers overlay and session menu contribution', async () => {
  let registration
  globalThis.window = {
    __ModuleLoader__: {
      load(value) { registration = value },
    },
  }
  await import(pathToFileURL(new URL('client.js', root).pathname).href + '?test=1')
  assert.equal(registration.id, '@eomecon/dsh-session-workspace-migration')
  const React = {
    createElement() { return null },
    Fragment: 'fragment',
    useState: value => [value, () => {}],
    useEffect() {},
    useRef: value => ({ current: value }),
    useCallback: fn => fn,
  }
  const plugin = registration.factory(specifier => {
    if (specifier === 'react') return React
    throw new Error(`unexpected require ${specifier}`)
  })
  assert.deepEqual(plugin.inject, [
    'slots', 'locale', 'contextMenus', 'workspaces', 'sessions', 'remote', 'remote.commands',
  ])

  let menu = null
  let overlay = null
  const icons = []
  let localeRegistration
  const snapshot = {
    items: [
      { workspaceId: 'ws-source', title: 'Source', path: '/tmp/source', sessionIds: ['session-source'] },
      { workspaceId: 'ws-target', title: 'Target', path: '/tmp/target', sessionIds: [] },
    ],
    archivedSessionIds: ['session-archived'],
  }
  const ctx = {
    effect(fn) { fn() },
    locale: {
      register(ns, dict) { localeRegistration = { ns, dict }; return () => {} },
      bind() { return key => localeRegistration.dict.en[key] ?? key },
    },
    contextMenus: {
      register(contribution) { menu = contribution; return () => {} },
      notify() {},
    },
    workspaces: { list: { getSnapshot: () => snapshot } },
    sessions: {
      list: { getSnapshot: () => ({ byId: { 'session-source': { blank: false } } }) },
      refresh: async () => {},
    },
    slots: {
      inject(_name, callback) {
        callback()
      },
      register(definition) {
        if (definition.name === 'contextMenu.icon') icons.push(definition)
        else overlay = definition
        return () => {}
      },
    },
    remote: { commands: { execute: async () => ({ ok: true, value: { result: { kind: 'success', text: 'MigrateResult:{"ok":true,"sessionId":"session-new"}' } } }) } },
    get() { return undefined },
  }
  plugin.apply(ctx)
  assert.equal(localeRegistration.ns, 'sessionWorkspaceMigration')
  assert.equal(typeof localeRegistration.dict.en['menu.migrate'], 'string')
  assert.equal(typeof localeRegistration.dict.zh['menu.migrate'], 'string')
  assert.equal(overlay.name, 'shell.overlay')
  assert.equal(overlay.id, 'session-workspace-migration.dialog')
  assert.deepEqual(icons.map(icon => icon.key), ['sessionWorkspaceMigration.move'])
  assert.equal(menu.id, 'session.migrateWorkspace')
  assert.equal(menu.target, 'session')
  const actions = menu.resolve({ sessionId: 'session-source', displayTitle: 'Source' })
  assert.equal(actions.length, 1)
  assert.equal(actions[0].id, 'migrate-workspace')
  assert.equal(actions[0].label, 'Move to another workspace')
  assert.deepEqual(actions[0].icon, { key: 'sessionWorkspaceMigration.move' })
  const archivedActions = menu.resolve({ sessionId: 'session-archived', displayTitle: 'Archived' })
  assert.deepEqual(archivedActions, [])
})

test('legacy observation persists a forked child through sessionPersistence.create', async () => {
  let registered
  const calls = { created: [], appended: [], flushed: 0, closed: 0, attached: [], archived: [] }
  const events = [
    { seq: 0, type: 'turn/start', time: 100, data: { turn: 1 } },
    { seq: 1, type: 'step/start', time: 101, data: { turn: 1, step: 1 } },
    { seq: 2, type: 'assistant/message', time: 102, data: { turn: 1, step: 1, message: { content: [{ type: 'text', text: 'answer' }] } } },
    { seq: 3, type: 'step/end', time: 103, data: { turn: 1, step: 1 } },
    { seq: 4, type: 'turn/end', time: 104, data: { turn: 1, reason: { kind: 'completed' } } },
    { seq: 5, type: 'command/run', time: 105, data: { commandId: 'cmd-1' } },
  ]
  const legacyObservation = {
    cursor: 5,
    header: { version: 4, id: 'session-source', createdAt: 50, cwd: '/tmp/source', isSeeded: false },
    projections: { values: { agentPreset: 'standard' } },
    events,
    [Symbol.dispose]() {},
  }
  const target = {
    id: 'ws-target',
    title: 'Target',
    path: '/tmp/target',
    sessionIds: [],
    async status() { return 'ok' },
    async attachSession(sessionId) { calls.attached.push(sessionId) },
  }
  const ctx = {
    effect(fn) { fn() },
    commands: { register(definition) { registered = definition; return () => {} } },
    sessionQuery: { observeSession: async () => legacyObservation },
    sessionPersistence: {
      async create(header, options) {
        calls.created.push({ header, options })
        return {
          async append(batch) { calls.appended.push(batch) },
          async flush() { calls.flushed += 1 },
          async close() { calls.closed += 1 },
        }
      },
    },
    workspaceRegistry: {
      list: () => [{ id: 'ws-source', sessionIds: ['session-source'] }],
      get: id => id === 'ws-target' ? target : undefined,
      archiveSession: async (sessionId, options) => { calls.archived.push({ sessionId, options }) },
    },
    waterfall: async (_name, _request, next) => next(),
  }
  hostEntry.apply(ctx)

  const result = await invoke(registered, 'ws-target')
  assert.equal(result.kind, 'success')
  const payload = parseResult(result)
  assert.equal(payload.ok, true)
  assert.equal(calls.created.length, 1)
  assert.equal(calls.created[0].header.id, payload.sessionId)
  assert.equal(calls.created[0].header.version, 4)
  assert.equal(calls.created[0].header.cwd, '/tmp/target')
  assert.equal(calls.created[0].header.isSeeded, true)
  assert.equal(calls.created[0].header.agentPreset, 'standard')
  assert.equal(calls.created[0].header.createdAt > 0, true)
  assert.deepEqual(calls.created[0].options, { inheritedEventCount: 5 })
  assert.equal(calls.appended.length, 1)
  assert.deepEqual(
    calls.appended[0].map(event => [event.seq, event.type]),
    [[0, 'turn/start'], [1, 'step/start'], [2, 'assistant/message'], [3, 'step/end'], [4, 'turn/end'], [5, 'session/end-seed']],
  )
  assert.equal(calls.flushed, 1)
  assert.equal(calls.closed, 1)
  assert.deepEqual(calls.attached, [payload.sessionId])
  assert.deepEqual(calls.archived, [{ sessionId: 'session-source', options: { stopActivity: true } }])
})

test('legacy fork closes its write handle and reports persistence failure', async () => {
  let registered
  let closed = 0
  let attached = 0
  let archived = 0
  const ctx = {
    effect(fn) { fn() },
    commands: { register(definition) { registered = definition; return () => {} } },
    sessionQuery: {
      observeSession: async () => ({
        cursor: 0,
        header: { version: 4, id: 'session-source', createdAt: 50, cwd: '/tmp/source', isSeeded: false },
        projections: { values: {} },
        events: [{ seq: 0, type: 'turn/end', time: 100, data: { turn: 1 } }],
        [Symbol.dispose]() {},
      }),
    },
    sessionPersistence: {
      async create() {
        return {
          async append() { throw new Error('disk full') },
          async flush() {},
          async close() { closed += 1 },
        }
      },
    },
    workspaceRegistry: {
      list: () => [{ id: 'ws-source', sessionIds: ['session-source'] }],
      get: () => ({
        id: 'ws-target',
        title: 'Target',
        path: '/tmp/target',
        sessionIds: [],
        async status() { return 'ok' },
        async attachSession() { attached += 1 },
      }),
      archiveSession: async () => { archived += 1 },
    },
    waterfall: async (_name, _request, next) => next(),
  }
  hostEntry.apply(ctx)
  const payload = parseResult(await invoke(registered, 'ws-target'))
  assert.equal(payload.code, 'FORK_FAILED')
  assert.match(payload.message, /disk full/)
  assert.equal(closed, 1)
  assert.equal(attached, 0)
  assert.equal(archived, 0)
})
