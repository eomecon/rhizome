import test from 'node:test'
import assert from 'node:assert/strict'

let captured
globalThis.window = {
  __ModuleLoader__: {
    load(definition) {
      captured = definition
    },
  },
}

const reactStub = {
  Fragment: Symbol('Fragment'),
  createElement(type, props, ...children) {
    return { type, props: props ?? {}, children }
  },
  useState(initial) {
    return [typeof initial === 'function' ? initial() : initial, () => {}]
  },
  useEffect() {},
  useRef(value) {
    return { current: value }
  },
  useCallback(fn) {
    return fn
  },
}

await import(new URL('../client.js', import.meta.url).href)
const plugin = captured.factory((name) => {
  if (name === 'react') return reactStub
  throw new Error(`unexpected module ${name}`)
})
const T = plugin.__testing

function memoryStorage() {
  const map = new Map()
  return {
    getItem(key) { return map.has(key) ? map.get(key) : null },
    setItem(key, value) { map.set(key, String(value)) },
  }
}

function t(key) {
  return key
}

test('prompt manager queues, dedupes, cancels, and force-reopens', () => {
  const storage = memoryStorage()
  const remote = { async create() { return { ok: true, value: { created: true } } } }
  const pm = T.createPromptManager({
    storage, t, getRemote: () => remote, isOverlayAvailable: () => true, isRegistered: () => false,
  })
  pm.enqueue('s1', '/b/repo', 'repo')
  pm.enqueue('s1', '/b/repo', 'repo')
  assert.equal(pm.store.get().current.sessionId, 's1')
  assert.equal(pm.store.get().current.root, '/b/repo')
  pm.enqueue('s1', '/b/other', 'other')
  assert.equal(pm.store.get().queue.length, 1)
  pm.cancel()
  assert.equal(pm.store.get().current.root, '/b/other')
  assert.equal(pm.store.get().queue.length, 0)
  assert.deepEqual(T.readPrompted(storage), ['s1\0/b/repo'])
  pm.cancel()
  assert.equal(pm.store.get().current, null)
  pm.enqueue('s1', '/b/repo', 'repo')
  assert.equal(pm.store.get().current, null, 'prompted roots are not offered automatically again')
  pm.openForce('s1', '/b/repo', 'repo')
  assert.equal(pm.store.get().current.root, '/b/repo')
})

test('prompt manager requires overlay and remote capability and skips registered roots', () => {
  const storage = memoryStorage()
  let overlay = false
  let remote
  let registered = false
  const pm = T.createPromptManager({
    storage, t, getRemote: () => remote, isOverlayAvailable: () => overlay, isRegistered: () => registered,
  })
  pm.enqueue('s1', '/b/repo', 'repo')
  pm.openForce('s1', '/b/repo', 'repo')
  assert.equal(pm.store.get().current, null)
  assert.equal(pm.canPrompt(), false)
  overlay = true
  remote = { async create() { return { ok: true, value: { created: true } } } }
  assert.equal(pm.canPrompt(), true)
  registered = true
  pm.enqueue('s1', '/b/repo', 'repo')
  assert.equal(pm.store.get().current, null)
  registered = false
  pm.enqueue('s1', '/b/repo', 'repo')
  assert.equal(pm.store.get().current.root, '/b/repo')
})

test('prompt manager confirm handles created false, failures, retry, and busy state', async () => {
  const storage = memoryStorage()
  let pending = false
  let resolveCreate
  let result = { ok: true, value: { workspace: { workspaceId: 'w' }, created: false } }
  const remote = {
    create() {
      if (pending) return new Promise((resolve) => { resolveCreate = resolve })
      return Promise.resolve(result)
    },
  }
  const pm = T.createPromptManager({
    storage, t, getRemote: () => remote, isOverlayAvailable: () => true, isRegistered: () => false,
  })
  pm.enqueue('s1', '/b/repo', 'repo')
  pending = true
  const first = pm.confirm()
  assert.equal(pm.store.get().current.busy, true)
  await pm.confirm()
  resolveCreate({ ok: true, value: { workspace: { workspaceId: 'w' }, created: false } })
  await first
  assert.equal(pm.store.get().current, null)
  assert.deepEqual(T.readPrompted(storage), ['s1\0/b/repo'])

  pending = false
  result = { ok: false, error: { code: 'workspace/invalid-path', message: 'bad' } }
  pm.enqueue('s1', '/b/bad', 'bad')
  await pm.confirm()
  assert.equal(pm.store.get().current.busy, false)
  assert.equal(pm.store.get().current.error, t('error.invalidPath'))
  assert.equal(T.readPrompted(storage).includes('s1\0/b/bad'), false)

  result = { ok: false, error: { code: 'gateway/internal', message: 'boom' } }
  await pm.confirm()
  assert.match(pm.store.get().current.error, /error\.registerFailed/)
  assert.match(pm.store.get().current.error, /boom/)

  result = { ok: true, value: { workspace: { workspaceId: 'w2' }, created: true } }
  await pm.confirm()
  assert.equal(pm.store.get().current, null)
  assert.equal(T.readPrompted(storage).includes('s1\0/b/bad'), true)
})

test('rememberPrompt keeps the newest 200 entries', () => {
  const storage = memoryStorage()
  for (let i = 0; i < 205; i += 1) T.rememberPrompt(storage, 's1\0/b/repo' + i)
  const prompted = T.readPrompted(storage)
  assert.equal(prompted.length, 200)
  assert.equal(prompted[0], 's1\0/b/repo5')
  assert.equal(prompted[199], 's1\0/b/repo204')
  assert.equal(T.readPrompted(null).length, 0)
})

test('prompt manager keeps unmounted sessions queued until resumed', () => {
  const storage = memoryStorage()
  const remote = { async create() { return { ok: true, value: { created: true } } } }
  let mounted = false
  const pm = T.createPromptManager({
    storage, t, getRemote: () => remote, isOverlayAvailable: () => true,
    isRegistered: () => false, isSessionMounted: () => mounted,
  })
  pm.enqueue('s1', '/b/repo', 'repo')
  assert.equal(pm.store.get().current, null)
  assert.equal(pm.store.get().queue.length, 1)
  assert.equal(pm.store.get().queue[0].sessionId, 's1')
  mounted = true
  pm.resume()
  assert.equal(pm.store.get().current.sessionId, 's1')
  assert.equal(pm.store.get().current.root, '/b/repo')
  assert.equal(pm.store.get().queue.length, 0)
})

test('openForce upgrades a queued item and opens it despite a prompt record', () => {
  const storage = memoryStorage()
  const remote = { async create() { return { ok: true, value: { created: true } } } }
  let mounted = false
  const pm = T.createPromptManager({
    storage, t, getRemote: () => remote, isOverlayAvailable: () => true,
    isRegistered: () => false, isSessionMounted: () => mounted,
  })
  pm.enqueue('s1', '/b/repo', 'repo')
  assert.equal(pm.store.get().queue.length, 1)
  assert.equal(pm.store.get().queue[0].force, false)
  T.rememberPrompt(storage, 's1\0/b/repo')
  mounted = true
  pm.openForce('s1', '/b/repo', 'repo')
  assert.equal(pm.store.get().current.root, '/b/repo')
  assert.equal(pm.store.get().queue.length, 0)
})

test('dispose during an in-flight confirm leaves storage and state untouched', async () => {
  const storage = memoryStorage()
  let resolveCreate
  const remote = {
    create() {
      return new Promise((resolve) => { resolveCreate = resolve })
    },
  }
  const pm = T.createPromptManager({
    storage, t, getRemote: () => remote, isOverlayAvailable: () => true, isRegistered: () => false,
  })
  pm.enqueue('s1', '/b/repo', 'repo')
  const pending = pm.confirm()
  assert.equal(pm.store.get().current.busy, true)
  pm.dispose()
  assert.equal(pm.store.get().current, null)
  assert.equal(pm.store.get().queue.length, 0)
  resolveCreate({ ok: true, value: { created: true } })
  await pending
  assert.equal(pm.store.get().current, null)
  assert.equal(pm.store.get().queue.length, 0)
  assert.deepEqual(T.readPrompted(storage), [])
})

test('prompt storage tolerates throwing storage and malformed JSON', () => {
  const throwing = {
    getItem() { throw new Error('denied') },
    setItem() { throw new Error('denied') },
  }
  assert.deepEqual(T.readPrompted(throwing), [])
  T.writePrompted(throwing, ['a'])
  T.rememberPrompt(throwing, 'k')
  assert.deepEqual(T.readPrompted(throwing), [])

  const malformed = memoryStorage()
  malformed.setItem('dsh.crossProjectAccess.prompted.v1', '{not json')
  assert.deepEqual(T.readPrompted(malformed), [])

  const notArray = memoryStorage()
  notArray.setItem('dsh.crossProjectAccess.prompted.v1', JSON.stringify({ a: 1 }))
  assert.deepEqual(T.readPrompted(notArray), [])

  const remote = { async create() { return { ok: true, value: { created: true } } } }
  const pm = T.createPromptManager({
    storage: throwing, t, getRemote: () => remote, isOverlayAvailable: () => true,
    isRegistered: () => false,
  })
  pm.enqueue('s1', '/b/repo', 'repo')
  assert.equal(pm.store.get().current.root, '/b/repo')
  pm.cancel()
  assert.equal(pm.store.get().current, null)
})

test('throwing isRegistered callback suppresses prompts', () => {
  const storage = memoryStorage()
  const remote = { async create() { return { ok: true, value: { created: true } } } }
  const pm = T.createPromptManager({
    storage, t, getRemote: () => remote, isOverlayAvailable: () => true,
    isRegistered: () => { throw new Error('boom') },
  })
  pm.enqueue('s1', '/b/repo', 'repo')
  assert.equal(pm.store.get().current, null)
  assert.equal(pm.store.get().queue.length, 0)
})

test('throwing capability callbacks disable prompting instead of throwing', async () => {
  const storage = memoryStorage()
  const pm = T.createPromptManager({
    storage, t,
    getRemote: () => { throw new Error('remote down') },
    isOverlayAvailable: () => { throw new Error('overlay down') },
    isRegistered: () => false,
  })
  assert.equal(pm.canPrompt(), false)
  pm.enqueue('s1', '/b/repo', 'repo')
  assert.equal(pm.store.get().current, null)

  const remote = { async create() { return { ok: true, value: { created: true } } } }
  let remoteBroken = false
  const pm2 = T.createPromptManager({
    storage, t,
    getRemote: () => {
      if (remoteBroken) throw new Error('remote down')
      return remote
    },
    isOverlayAvailable: () => true,
    isRegistered: () => false,
  })
  pm2.enqueue('s1', '/b/repo', 'repo')
  assert.equal(pm2.store.get().current.root, '/b/repo')
  remoteBroken = true
  await pm2.confirm()
  assert.equal(pm2.store.get().current.busy, false)
  assert.equal(pm2.store.get().current.error, t('error.unavailable'))
})

function snapshotStore(initial) {
  let value = initial
  const listeners = new Set()
  return {
    getSnapshot() { return value },
    set(next) {
      value = next
      for (const listener of Array.from(listeners)) listener()
    },
    subscribe(listener) {
      listeners.add(listener)
      return () => { listeners.delete(listener) }
    },
    listenerCount() { return listeners.size },
  }
}

function makeControllerFixture(options = {}) {
  const {
    view,
    workspaces = [{ workspaceId: 'w1', title: 'Proj', path: '/a/proj', sessionIds: ['s1'] }],
    wsPhase = 'ready',
    wsState = 'idle',
    picker,
    files,
    home = '/home/u',
    canPrompt = true,
    projectionState = 'ready',
  } = options
  const sessionsList = snapshotStore({
    projectionsBySession: view === undefined ? {} : { s1: { state: projectionState, values: { crossProjectAccess: view } } },
  })
  const workspacesList = snapshotStore({ items: workspaces, state: wsState, phase: wsPhase })
  const calls = { refresh: 0, enqueue: [], openForce: [], resume: 0 }
  const offered = new Set()
  const prompts = {
    canPrompt: () => canPrompt,
    enqueue(sessionId, root, name) {
      const key = sessionId + '\0' + root
      if (offered.has(key)) return
      offered.add(key)
      calls.enqueue.push({ sessionId, root, name })
    },
    openForce(sessionId, root, name) {
      calls.openForce.push({ sessionId, root, name })
    },
    resume() {
      calls.resume += 1
    },
  }
  const remotes = {}
  if (picker !== undefined) remotes['remote.directoryPicker'] = picker
  if (files !== undefined) remotes['remote.workspaceFiles'] = files
  let resetListener
  const ctx = {
    sessions: {
      list: sessionsList,
      async refreshProjections() { calls.refresh += 1 },
    },
    workspaces: { list: workspacesList },
    remote: { $host: { home } },
    get(name) { return remotes[name] },
    on(name, listener) {
      if (name === 'connection/reset') resetListener = listener
      return () => { if (resetListener === listener) resetListener = undefined }
    },
  }
  return {
    ctx, sessionsList, workspacesList, calls, prompts, remotes,
    setView(next, state = 'ready') {
      sessionsList.set({
        projectionsBySession: next === undefined ? {} : { s1: { state, values: { crossProjectAccess: next } } },
      })
    },
    triggerReset() { if (resetListener) resetListener() },
  }
}

async function waitFor(check) {
  for (let i = 0; i < 200; i += 1) {
    if (check()) return
    await new Promise((resolve) => setImmediate(resolve))
  }
  assert.fail('timed out waiting for controller state')
}

const okPicker = {
  async list(candidate) {
    return { ok: true, value: { path: candidate, entries: [] } }
  },
}

test('controller waits for the workspace baseline and refreshes projections once', async () => {
  const fixture = makeControllerFixture({ wsPhase: 'pending', picker: okPicker })
  const controller = T.createSessionController(fixture.ctx, 's1', fixture.prompts)
  controller.ensure()
  controller.ensure()
  assert.equal(fixture.calls.refresh, 1)
  assert.equal(controller.store.get().phase, 'idle')
  await waitFor(() => controller.store.get().phase === 'unavailable')
  fixture.setView({
    root: '/a/proj',
    accesses: [{ path: '/b/x', access: 'read' }],
    truncated: false,
    remoteSkipped: false,
  })
  assert.equal(controller.store.get().phase, 'idle')
  fixture.workspacesList.set({
    items: [{ workspaceId: 'w1', title: 'Proj', path: '/a/proj', sessionIds: ['s1'] }],
    state: 'idle',
    phase: 'ready',
  })
  await waitFor(() => controller.store.get().phase === 'ready')
  assert.deepEqual(controller.store.get().other, ['/b/x'])
  assert.equal(fixture.calls.refresh, 1)
  controller.dispose()
})

test('controller classifies registered, git, and other paths and prompts only when mounted', async () => {
  const workspaces = [
    { workspaceId: 'w1', title: 'Proj', path: '/a/proj', sessionIds: ['s1'] },
    { workspaceId: 'w2', title: 'Lib', path: '/b/lib', sessionIds: [] },
  ]
  const picker = {
    async list(candidate) {
      if (candidate === '/b/repo/src/a.js' || candidate === '/c/solo') {
        return { ok: false, error: { code: 'directory-picker/unreadable' } }
      }
      if (candidate === '/b/repo') return { ok: true, value: { path: candidate, entries: [{ name: '.git' }] } }
      return { ok: true, value: { path: candidate, entries: [] } }
    },
  }
  const view = {
    root: '/a/proj',
    accesses: [
      { path: '/b/lib/x', access: 'read' },
      { path: '/b/repo/src/a.js', access: 'read' },
      { path: '/c/solo', access: 'read' },
    ],
    truncated: false,
    remoteSkipped: false,
  }
  const fixture = makeControllerFixture({ view, workspaces, picker })
  const controller = T.createSessionController(fixture.ctx, 's1', fixture.prompts)
  controller.ensure()
  await waitFor(() => controller.store.get().phase === 'ready')
  const snapshot = controller.store.get()
  assert.deepEqual(snapshot.registered, [
    { workspaceId: 'w2', title: 'Lib', root: '/b/lib', access: 'read' },
  ])
  assert.deepEqual(snapshot.git, [{ root: '/b/repo', name: 'repo', access: 'read' }])
  assert.deepEqual(snapshot.other, ['/c/solo'])
  assert.equal(snapshot.canRegister, true)
  assert.equal(fixture.calls.enqueue.length, 0)
  controller.attach()
  controller.attach()
  assert.deepEqual(fixture.calls.enqueue, [{ sessionId: 's1', root: '/b/repo', name: 'repo' }])
  assert.equal(fixture.calls.resume, 2)
  controller.openRegister('/b/repo', 'repo')
  assert.deepEqual(fixture.calls.openForce, [{ sessionId: 's1', root: '/b/repo', name: 'repo' }])
  controller.detach()
  controller.detach()
  controller.dispose()
})

test('controller gates waits on workspace readiness and error state', async () => {
  const pendingError = makeControllerFixture({ wsPhase: 'pending', wsState: 'error', picker: okPicker, view: {
    root: '/a/proj', accesses: [{ path: '/b/x', access: 'read' }], truncated: false, remoteSkipped: false,
  } })
  const pendingController = T.createSessionController(pendingError.ctx, 's1', pendingError.prompts)
  pendingController.ensure()
  assert.equal(pendingController.store.get().phase, 'unavailable')
  pendingController.dispose()

  const fixture = makeControllerFixture({
    wsState: 'error',
    picker: okPicker,
    view: { root: '/a/proj', accesses: [{ path: '/b/x', access: 'read' }], truncated: false, remoteSkipped: false },
  })
  const controller = T.createSessionController(fixture.ctx, 's1', fixture.prompts)
  controller.ensure()
  assert.equal(controller.store.get().phase, 'unavailable')
  const items = [{ workspaceId: 'w1', title: 'Proj', path: '/a/proj', sessionIds: ['s1'] }]
  fixture.workspacesList.set({ items, state: 'idle', phase: 'ready' })
  await waitFor(() => controller.store.get().phase === 'ready')
  assert.deepEqual(controller.store.get().other, ['/b/x'])
  fixture.workspacesList.set({ items, state: 'error', phase: 'ready' })
  assert.equal(controller.store.get().phase, 'ready')
  assert.equal(controller.store.get().canRegister, false)
  assert.deepEqual(controller.store.get().other, ['/b/x'])
  fixture.workspacesList.set({ items, state: 'idle', phase: 'ready' })
  await waitFor(() => controller.store.get().phase === 'ready' && controller.store.get().canRegister === true)
  controller.dispose()
})

test('controller reclassifies on workspace changes and discards stale generations', async () => {
  const workspaces = [
    { workspaceId: 'w1', title: 'Proj', path: '/a/proj', sessionIds: ['s1'] },
    { workspaceId: 'w2', title: 'Lib', path: '/b/lib', sessionIds: [] },
  ]
  const view = {
    root: '/a/proj', accesses: [{ path: '/b/lib/x', access: 'read' }], truncated: false, remoteSkipped: false,
  }
  const fixture = makeControllerFixture({ view, workspaces, picker: okPicker })
  const controller = T.createSessionController(fixture.ctx, 's1', fixture.prompts)
  controller.ensure()
  await waitFor(() => controller.store.get().phase === 'ready')
  assert.equal(controller.store.get().registered[0].title, 'Lib')
  fixture.workspacesList.set({
    items: [workspaces[0], { ...workspaces[1], title: 'Lib2' }],
    state: 'idle',
    phase: 'ready',
  })
  await waitFor(() => controller.store.get().registered[0]?.title === 'Lib2')
  controller.dispose()

  const releases = []
  const delayedSignals = []
  const delayedPicker = {
    async list(candidate, signal) {
      if (candidate === '/b/delayed') {
        delayedSignals.push(signal)
        return new Promise((resolve) => {
          releases.push(() => resolve({ ok: false, error: { code: 'directory-picker/unreadable' } }))
        })
      }
      return { ok: false, error: { code: 'directory-picker/unreadable' } }
    },
  }
  const delayedFixture = makeControllerFixture({
    view: { root: '/a/proj', accesses: [{ path: '/b/delayed', access: 'read' }], truncated: false, remoteSkipped: false },
    picker: delayedPicker,
  })
  const delayedController = T.createSessionController(delayedFixture.ctx, 's1', delayedFixture.prompts)
  delayedController.ensure()
  await waitFor(() => delayedController.store.get().phase === 'classifying')
  delayedFixture.setView({
    root: '/a/proj', accesses: [{ path: '/c/quick', access: 'read' }], truncated: false, remoteSkipped: false,
  })
  await waitFor(() => delayedController.store.get().phase === 'ready')
  assert.deepEqual(delayedController.store.get().other, ['/c/quick'])
  assert.equal(delayedSignals.length > 0, true)
  assert.equal(delayedSignals.every((signal) => signal.aborted), true)
  for (const release of releases) release()
  await new Promise((resolve) => setImmediate(resolve))
  await new Promise((resolve) => setImmediate(resolve))
  assert.deepEqual(delayedController.store.get().other, ['/c/quick'])
  delayedController.dispose()
})

test('controller refreshes home on connection/reset', async () => {
  const fixture = makeControllerFixture({
    view: {
      root: '/a/proj',
      accesses: [{ path: '/home/u/proj/x', access: 'read' }],
      truncated: false,
      remoteSkipped: false,
    },
    picker: okPicker,
    home: '/home/u',
  })
  const controller = T.createSessionController(fixture.ctx, 's1', fixture.prompts)
  controller.ensure()
  await waitFor(() => controller.store.get().phase === 'ready')
  assert.equal(controller.store.get().home, '/home/u')
  fixture.ctx.remote.$host.home = '/home/new'
  fixture.triggerReset()
  assert.equal(controller.store.get().home, '/home/new')
  controller.dispose()
})

test('controller requires mount state for prompt offers', async () => {
  const picker = {
    async list(candidate) {
      if (candidate === '/b/repo/x' || candidate === '/b/repo2/y') {
        return { ok: false, error: { code: 'directory-picker/unreadable' } }
      }
      if (candidate === '/b/repo' || candidate === '/b/repo2') {
        return { ok: true, value: { path: candidate, entries: [{ name: '.git' }] } }
      }
      return { ok: true, value: { path: candidate, entries: [] } }
    },
  }
  const fixture = makeControllerFixture({
    view: { root: '/a/proj', accesses: [{ path: '/b/repo/x', access: 'read' }], truncated: false, remoteSkipped: false },
    picker,
  })
  const controller = T.createSessionController(fixture.ctx, 's1', fixture.prompts)
  controller.ensure()
  await waitFor(() => controller.store.get().phase === 'ready')
  assert.equal(fixture.calls.enqueue.length, 0)
  controller.attach()
  assert.equal(fixture.calls.enqueue.length, 1)
  assert.equal(fixture.calls.resume, 1)
  controller.detach()
  fixture.setView({
    root: '/a/proj',
    accesses: [{ path: '/b/repo/x', access: 'read' }, { path: '/b/repo2/y', access: 'read' }],
    truncated: false,
    remoteSkipped: false,
  })
  await waitFor(() => controller.store.get().phase === 'ready' && controller.store.get().git.length === 2)
  assert.equal(fixture.calls.enqueue.length, 1)
  assert.equal(fixture.calls.resume, 1)
  controller.attach()
  assert.equal(fixture.calls.enqueue.length, 2)
  assert.equal(fixture.calls.resume, 2)
  controller.dispose()
})

test('controller degrades to other paths when directoryPicker is missing', async () => {
  const fixture = makeControllerFixture({
    view: {
      root: '/a/proj',
      accesses: [{ path: '/b/x', access: 'read' }],
      truncated: false,
      remoteSkipped: false,
    },
    picker: undefined,
  })
  const controller = T.createSessionController(fixture.ctx, 's1', fixture.prompts)
  controller.attach()
  controller.ensure()
  await waitFor(() => controller.store.get().phase === 'degraded')
  assert.deepEqual(controller.store.get().other, ['/b/x'])
  assert.deepEqual(controller.store.get().git, [])
  assert.equal(fixture.calls.enqueue.length, 0)
  controller.dispose()
})

test('controller keeps directory-picker/unavailable degradation sticky across input changes', async () => {
  let calls = 0
  const picker = {
    async list() {
      calls += 1
      return { ok: false, error: { code: 'directory-picker/unavailable' } }
    },
  }
  const fixture = makeControllerFixture({
    view: { root: '/a/proj', accesses: [{ path: '/b/x', access: 'read' }], truncated: false, remoteSkipped: false },
    picker,
  })
  const controller = T.createSessionController(fixture.ctx, 's1', fixture.prompts)
  controller.ensure()
  await waitFor(() => controller.store.get().phase === 'degraded')
  assert.equal(calls, 1)
  fixture.setView({
    root: '/a/proj', accesses: [{ path: '/c/y', access: 'read' }], truncated: false, remoteSkipped: false,
  })
  await waitFor(() => controller.store.get().phase === 'degraded' && controller.store.get().other[0] === '/c/y')
  assert.equal(calls, 1)
  controller.dispose()
})

test('workspace error during classifying restores the last ready baseline', async () => {
  let delay = false
  let release
  const picker = {
    async list(candidate) {
      if (candidate === '/b/repo') return { ok: true, value: { path: candidate, entries: [{ name: '.git' }] } }
      if (candidate === '/c/slow' && delay) {
        return new Promise((resolve) => {
          release = () => resolve({ ok: false, error: { code: 'directory-picker/unreadable' } })
        })
      }
      return { ok: false, error: { code: 'directory-picker/unreadable' } }
    },
  }
  const fixture = makeControllerFixture({
    view: { root: '/a/proj', accesses: [{ path: '/b/repo/x', access: 'read' }], truncated: false, remoteSkipped: false },
    picker,
  })
  const controller = T.createSessionController(fixture.ctx, 's1', fixture.prompts)
  controller.ensure()
  await waitFor(() => controller.store.get().phase === 'ready')
  delay = true
  fixture.setView({
    root: '/a/proj', accesses: [{ path: '/c/slow', access: 'read' }], truncated: false, remoteSkipped: false,
  })
  await waitFor(() => controller.store.get().phase === 'classifying')
  const items = [{ workspaceId: 'w1', title: 'Proj', path: '/a/proj', sessionIds: ['s1'] }]
  fixture.workspacesList.set({ items, state: 'error', phase: 'ready' })
  assert.equal(controller.store.get().phase, 'ready')
  assert.equal(controller.store.get().canRegister, false)
  assert.deepEqual(controller.store.get().git, [{ root: '/b/repo', name: 'repo', access: 'read' }])
  release()
  await new Promise((resolve) => setImmediate(resolve))
  delay = false
  fixture.workspacesList.set({ items, state: 'idle', phase: 'ready' })
  await waitFor(() => controller.store.get().phase === 'ready' && controller.store.get().canRegister === true)
  assert.deepEqual(controller.store.get().other, ['/c/slow'])
  controller.dispose()
})

test('controller refreshes a loading projection once even with an existing value', async () => {
  const fixture = makeControllerFixture({
    view: { root: '/a/proj', accesses: [{ path: '/b/x', access: 'read' }], truncated: false, remoteSkipped: false },
    picker: okPicker,
    projectionState: 'loading',
  })
  const controller = T.createSessionController(fixture.ctx, 's1', fixture.prompts)
  controller.ensure()
  assert.equal(fixture.calls.refresh, 1)
  await waitFor(() => controller.store.get().phase === 'ready')
  assert.deepEqual(controller.store.get().other, ['/b/x'])
  controller.dispose()
})

test('controller exposes mount state and prompt gate on controller and face', async () => {
  const fixture = makeControllerFixture({
    view: { root: '/a/proj', accesses: [{ path: '/b/x', access: 'read' }], truncated: false, remoteSkipped: false },
    picker: okPicker,
  })
  const controller = T.createSessionController(fixture.ctx, 's1', fixture.prompts)
  const face = controller.face()
  for (const name of ['isMounted', 'canShowPrompt']) {
    assert.equal(typeof controller[name], 'function', `missing controller.${name}`)
    assert.equal(typeof face[name], 'function', `missing face.${name}`)
  }
  assert.equal(controller.isMounted(), false)
  assert.equal(controller.canShowPrompt(), false)
  assert.equal(face.isMounted(), false)
  assert.equal(face.canShowPrompt(), false)
  controller.ensure()
  await waitFor(() => controller.store.get().phase === 'ready')
  assert.equal(controller.isMounted(), false)
  assert.equal(controller.canShowPrompt(), false)
  controller.openRegister('/b/x', 'x')
  assert.equal(fixture.calls.openForce.length, 0)
  controller.attach()
  assert.equal(controller.isMounted(), true)
  assert.equal(controller.canShowPrompt(), true)
  assert.equal(face.isMounted(), true)
  assert.equal(face.canShowPrompt(), true)
  controller.detach()
  assert.equal(controller.isMounted(), false)
  assert.equal(controller.canShowPrompt(), false)
  controller.attach()
  assert.equal(controller.isMounted(), true)
  assert.equal(controller.canShowPrompt(), true)
  fixture.workspacesList.set({
    items: [{ workspaceId: 'w1', title: 'Proj', path: '/a/proj', sessionIds: ['s1'] }],
    state: 'error',
    phase: 'ready',
  })
  assert.equal(controller.isMounted(), true)
  assert.equal(controller.canShowPrompt(), false)
  controller.openRegister('/b/x', 'x')
  assert.equal(fixture.calls.openForce.length, 0)
  fixture.workspacesList.set({
    items: [{ workspaceId: 'w1', title: 'Proj', path: '/a/proj', sessionIds: ['s1'] }],
    state: 'idle',
    phase: 'ready',
  })
  await waitFor(() => controller.canShowPrompt() === true)
  controller.dispose()
  assert.equal(controller.isMounted(), false)
  assert.equal(controller.canShowPrompt(), false)
  assert.equal(face.isMounted(), false)
  assert.equal(face.canShowPrompt(), false)
})

test('real prompt manager re-checks the controller gate for queued prompts', async () => {
  const picker = {
    async list(candidate) {
      if (candidate === '/b/repo/x' || candidate === '/b/repo2/y') {
        return { ok: false, error: { code: 'directory-picker/unreadable' } }
      }
      if (candidate === '/b/repo' || candidate === '/b/repo2') {
        return { ok: true, value: { path: candidate, entries: [{ name: '.git' }] } }
      }
      return { ok: true, value: { path: candidate, entries: [] } }
    },
  }
  const fixture = makeControllerFixture({
    view: {
      root: '/a/proj',
      accesses: [
        { path: '/b/repo/x', access: 'read' },
        { path: '/b/repo2/y', access: 'read' },
      ],
      truncated: false,
      remoteSkipped: false,
    },
    picker,
  })
  const storage = memoryStorage()
  const remote = { async create() { return { ok: true, value: { created: true } } } }
  let controller
  const promptManager = T.createPromptManager({
    storage,
    t,
    getRemote: () => remote,
    isOverlayAvailable: () => true,
    isRegistered: () => false,
    isSessionMounted: () => controller.canShowPrompt(),
  })
  controller = T.createSessionController(fixture.ctx, 's1', promptManager)
  controller.ensure()
  await waitFor(() => controller.store.get().phase === 'ready')
  const [first, second] = controller.store.get().git
  assert.ok(first && second)
  assert.equal(promptManager.store.get().current, null)
  controller.attach()
  assert.equal(promptManager.store.get().current.root, first.root)
  assert.equal(promptManager.store.get().queue.length, 1)
  assert.equal(promptManager.store.get().queue[0].root, second.root)

  const items = [{ workspaceId: 'w1', title: 'Proj', path: '/a/proj', sessionIds: ['s1'] }]
  fixture.workspacesList.set({ items, state: 'error', phase: 'ready' })
  assert.equal(controller.canShowPrompt(), false)
  promptManager.cancel()
  assert.equal(promptManager.store.get().current, null)
  assert.equal(promptManager.store.get().queue.length, 1)
  assert.equal(promptManager.store.get().queue[0].root, second.root)
  assert.equal(promptManager.store.get().queue[0].sessionId, 's1')

  fixture.workspacesList.set({ items, state: 'idle', phase: 'ready' })
  await waitFor(() => promptManager.store.get().current !== null)
  assert.equal(promptManager.store.get().current.root, second.root)
  assert.equal(promptManager.store.get().queue.length, 0)
  controller.dispose()
  promptManager.dispose()
})

test('controller reports unavailable for error and migration-required projections', () => {
  for (const state of ['error', 'migration-required']) {
    const fixture = makeControllerFixture({
      view: { root: '/a/proj', accesses: [{ path: '/b/x', access: 'read' }], truncated: false, remoteSkipped: false },
      picker: okPicker,
      projectionState: state,
    })
    const controller = T.createSessionController(fixture.ctx, 's1', fixture.prompts)
    controller.ensure()
    assert.equal(controller.store.get().phase, 'unavailable')
    assert.equal(fixture.calls.refresh, 0)
    controller.dispose()
  }
})

test('controller becomes unavailable when projection refresh rejects', async () => {
  const fixture = makeControllerFixture({ picker: okPicker })
  let refreshCalls = 0
  fixture.ctx.sessions.refreshProjections = async () => {
    refreshCalls += 1
    throw new Error('refresh failed')
  }
  const controller = T.createSessionController(fixture.ctx, 's1', fixture.prompts)
  controller.ensure()
  assert.equal(refreshCalls, 1)
  assert.equal(controller.store.get().phase, 'idle')
  await waitFor(() => controller.store.get().phase === 'unavailable')
  assert.equal(refreshCalls, 1)
  controller.dispose()
})

test('dispose aborts in-flight classification and releases subscriptions', async () => {
  const signals = []
  const releases = []
  const picker = {
    async list(candidate, signal) {
      signals.push(signal)
      return new Promise((resolve) => {
        releases.push(() => resolve({ ok: false, error: { code: 'directory-picker/unreadable' } }))
      })
    },
  }
  const fixture = makeControllerFixture({
    view: { root: '/a/proj', accesses: [{ path: '/b/delayed', access: 'read' }], truncated: false, remoteSkipped: false },
    picker,
  })
  const controller = T.createSessionController(fixture.ctx, 's1', fixture.prompts)
  controller.ensure()
  await waitFor(() => controller.store.get().phase === 'classifying')
  await waitFor(() => signals.length > 0)
  assert.equal(fixture.sessionsList.listenerCount(), 1)
  assert.equal(fixture.workspacesList.listenerCount(), 1)
  const snapshotBefore = controller.store.get()
  controller.dispose()
  assert.equal(fixture.sessionsList.listenerCount(), 0)
  assert.equal(fixture.workspacesList.listenerCount(), 0)
  assert.equal(signals[0].aborted, true)
  for (const release of releases) release()
  await new Promise((resolve) => setImmediate(resolve))
  await new Promise((resolve) => setImmediate(resolve))
  assert.equal(controller.store.get(), snapshotBefore)
  fixture.setView({
    root: '/a/proj', accesses: [{ path: '/c/new', access: 'read' }], truncated: false, remoteSkipped: false,
  })
  fixture.triggerReset()
  await new Promise((resolve) => setImmediate(resolve))
  assert.equal(controller.store.get(), snapshotBefore)
  assert.equal(signals.length, 1)
  assert.equal(fixture.calls.enqueue.length, 0)
  assert.equal(fixture.calls.refresh, 0)
})

test('controller skips reclassification when inputs are unchanged', async () => {
  let pickerCalls = 0
  const picker = {
    async list(candidate) {
      pickerCalls += 1
      if (candidate === '/b/repo') return { ok: true, value: { path: candidate, entries: [{ name: '.git' }] } }
      return { ok: false, error: { code: 'directory-picker/unreadable' } }
    },
  }
  const view = {
    root: '/a/proj', accesses: [{ path: '/b/repo/x', access: 'read' }], truncated: false, remoteSkipped: false,
  }
  const workspaces = [{ workspaceId: 'w1', title: 'Proj', path: '/a/proj', sessionIds: ['s1'] }]
  const fixture = makeControllerFixture({ view, workspaces, picker })
  const controller = T.createSessionController(fixture.ctx, 's1', fixture.prompts)
  controller.ensure()
  await waitFor(() => controller.store.get().phase === 'ready')
  const callsAfterReady = pickerCalls
  assert.equal(callsAfterReady > 0, true)
  fixture.sessionsList.set({
    projectionsBySession: {
      s1: {
        state: 'ready',
        values: { crossProjectAccess: { ...view, accesses: view.accesses.map((entry) => ({ ...entry })) } },
      },
    },
  })
  fixture.workspacesList.set({
    items: workspaces.map((workspace) => ({ ...workspace, sessionIds: [...workspace.sessionIds] })),
    state: 'idle',
    phase: 'ready',
  })
  fixture.triggerReset()
  await new Promise((resolve) => setImmediate(resolve))
  assert.equal(pickerCalls, callsAfterReady)
  assert.equal(controller.store.get().phase, 'ready')
  controller.dispose()
})

const tf = (key, params) => {
  if (key === 'other.label') return key + ':' + params.count
  if (key === 'fold.more') return key + ':' + params.count
  if (key === 'dialog.description') return key + ':' + params.name + ':' + params.path
  return key
}

function textOf(node) {
  if (typeof node === 'string' || typeof node === 'number') return String(node)
  if (!node || typeof node !== 'object') return ''
  if (Array.isArray(node)) return node.map(textOf).join(' ')
  return (node.children || []).map(textOf).join(' ')
}

function findNodes(node, predicate, out = []) {
  if (!node || typeof node !== 'object') return out
  if (Array.isArray(node)) {
    for (const child of node) findNodes(child, predicate, out)
    return out
  }
  if (predicate(node)) out.push(node)
  for (const child of node.children || []) findNodes(child, predicate, out)
  return out
}

function renderEnvironment(snapshot, overrides = {}) {
  const calls = { fold: [], expanded: [], registered: [] }
  const props = {
    useCross: (selector) => (typeof selector === 'function' ? selector(snapshot) : snapshot),
    ensure() {},
    attach() {},
    detach() {},
    setExpanded(value) { calls.expanded.push(value) },
    openRegister(root, name) { calls.registered.push({ root, name }) },
    t: tf,
    renderFactorySlot(name, factoryProps) {
      calls.fold.push({ slot: name, props: factoryProps })
      return { type: 'fold', slot: name, props: factoryProps }
    },
    ...overrides,
  }
  return { element: T.EnvironmentRow(props), calls }
}

test('buildRows produces workspace, git, and other rows with abbreviated paths', () => {
  const snapshot = {
    registered: [{ workspaceId: 'w', title: 'Lib', root: '/home/u/lib', access: 'read' }],
    git: [{ root: '/b/repo', name: 'repo', access: 'write' }],
    other: ['/c/x', '/c/y', '/c/z', '/c/q'],
    truncated: false,
    remoteSkipped: false,
    canRegister: true,
    expanded: false,
    home: '/home/u',
  }
  const rows = T.buildRows(snapshot, tf, snapshot.home)
  assert.deepEqual(rows.map((row) => [row.kind, row.title]), [
    ['workspace', 'Lib'],
    ['git', 'repo'],
    ['other', 'other.label:4'],
  ])
  assert.equal(rows[0].detail, '~/lib')
  assert.equal(rows[1].access, 'write')
  assert.equal(rows[2].detail, '/c/x, /c/y, /c/z')
  assert.deepEqual(rows[2].fullPaths, ['/c/x', '/c/y', '/c/z', '/c/q'])
})

test('EnvironmentRow renders nothing while idle or unavailable and when empty', () => {
  const base = {
    phase: 'idle', registered: [], git: [], other: [],
    truncated: false, remoteSkipped: false, canRegister: false, expanded: false,
  }
  assert.equal(renderEnvironment(base).element, null)
  assert.equal(renderEnvironment({ ...base, phase: 'unavailable' }).element, null)
  assert.equal(renderEnvironment({ ...base, phase: 'ready' }).element, null)
})

function registeredEntries(count) {
  return Array.from({ length: count }, (_, index) => ({
    workspaceId: 'w' + index,
    title: 'W' + index,
    root: '/p' + index,
    access: 'read',
  }))
}

test('EnvironmentRow folds at seven rows and leaves six rows unfolded', () => {
  const base = {
    phase: 'ready', git: [], other: [], truncated: false, remoteSkipped: false,
    canRegister: false, expanded: false, home: '/home/u',
  }
  const six = renderEnvironment({ ...base, registered: registeredEntries(6) })
  const sixRows = findNodes(six.element, (node) => node.props && node.props['data-session-panel-row'] === '')
  assert.equal(sixRows.length, 6)
  assert.equal(six.calls.fold.length, 0)

  const seven = renderEnvironment({ ...base, registered: registeredEntries(7) })
  const sevenRows = findNodes(seven.element, (node) => node.props && node.props['data-session-panel-row'] === '')
  assert.equal(sevenRows.length, 5)
  assert.equal(seven.calls.fold.length, 1)
  assert.equal(seven.calls.fold[0].slot, 'conversation.session.panel.fold')
  assert.equal(seven.calls.fold[0].props.label, 'fold.more:2')
  assert.equal(seven.calls.fold[0].props.expanded, false)
  seven.calls.fold[0].props.onToggle()
  assert.deepEqual(seven.calls.expanded, [true])

  const expanded = renderEnvironment({ ...base, expanded: true, registered: registeredEntries(7) })
  const expandedRows = findNodes(expanded.element, (node) => node.props && node.props['data-session-panel-row'] === '')
  assert.equal(expandedRows.length, 7)
  assert.equal(expanded.calls.fold[0].props.label, 'fold.less')
  assert.equal(expanded.calls.fold[0].props.expanded, true)
})

test('EnvironmentRow renders access labels, tooltip, register button, other paths, and notes', () => {
  const snapshot = {
    phase: 'ready',
    registered: [{ workspaceId: 'w', title: 'Lib', root: '/home/u/lib', access: 'read' }],
    git: [{ root: '/b/repo', name: 'repo', access: 'write' }],
    other: ['/c/x', '/c/y', '/c/z', '/c/q'],
    truncated: true,
    remoteSkipped: true,
    canRegister: true,
    expanded: false,
    home: '/home/u',
  }
  const { element, calls } = renderEnvironment(snapshot)
  const rows = findNodes(element, (node) => node.props && node.props['data-session-panel-row'] === '')
  assert.equal(rows.length, 5)
  assert.equal(findNodes(element, (node) => node.props && node.props.className === 'dsh-cpa-name').length, 3)
  assert.match(textOf(element), /access\.read/)
  assert.match(textOf(element), /access\.write/)
  assert.match(textOf(element), /other\.label:4/)
  assert.match(textOf(element), /note\.truncated/)
  assert.match(textOf(element), /note\.remoteSkipped/)
  const titled = findNodes(element, (node) => node.props && typeof node.props.title === 'string')
  assert.ok(titled.some((node) => node.props.title === 'attempt.tip\n/home/u/lib'))
  assert.ok(titled.some((node) => node.props.title === 'attempt.tip\n/c/x\n/c/y\n/c/z\n/c/q'))
  const registerButtons = findNodes(element, (node) => node.type === 'button' && textOf(node) === 'action.register')
  assert.equal(registerButtons.length, 1)
  registerButtons[0].props.onClick()
  assert.deepEqual(calls.registered, [{ root: '/b/repo', name: 'repo' }])

  const hiddenButton = renderEnvironment({ ...snapshot, canRegister: false })
  const hiddenButtons = findNodes(hiddenButton.element, (node) => node.type === 'button' && textOf(node) === 'action.register')
  assert.equal(hiddenButtons.length, 0)
})

test('RegistrationOverlay renders the dialog and cancel records the prompt', () => {
  const storage = memoryStorage()
  const remote = { async create() { return { ok: true, value: { created: true } } } }
  const pm = T.createPromptManager({
    storage, t: tf, getRemote: () => remote, isOverlayAvailable: () => true, isRegistered: () => false,
  })
  pm.enqueue('s1', '/b/repo', 'repo')
  const element = T.RegistrationOverlay({ dialog: pm.store, confirm: pm.confirm, cancel: pm.cancel, t: tf })
  const dialog = findNodes(element, (node) => node.props && node.props.role === 'dialog')[0]
  assert.ok(dialog)
  assert.match(textOf(element), /dialog\.title/)
  assert.match(textOf(element), /dialog\.description/)
  assert.match(textOf(element), /\/b\/repo/)
  const cancelButton = findNodes(element, (node) => node.type === 'button' && textOf(node) === 'dialog.cancel')[0]
  cancelButton.props.onClick()
  assert.equal(pm.store.get().current, null)
  assert.deepEqual(T.readPrompted(storage), ['s1\0/b/repo'])
  assert.equal(T.RegistrationOverlay({ dialog: pm.store, confirm: pm.confirm, cancel: pm.cancel, t: tf }), null)
})
