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

let effectCapture = null
const reactStub = {
  Fragment: Symbol('Fragment'),
  createElement(type, props, ...children) {
    return { type, props: props ?? {}, children }
  },
  useState(initial) {
    return [typeof initial === 'function' ? initial() : initial, () => {}]
  },
  useEffect(effect) {
    if (effectCapture !== null) effectCapture.push(effect)
  },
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

function fakeConfigForm(initial = [], options = {}) {
  let state = {
    status: options.status ?? 'ready',
    value: { suppressed: Array.isArray(initial) ? initial.slice() : [] },
    base: undefined,
    user: undefined,
    revision: 1,
    writable: options.writable !== false,
  }
  const listeners = new Set()
  const calls = { set: [] }
  return {
    calls,
    getSnapshot() { return state },
    subscribe(listener) {
      listeners.add(listener)
      return () => { listeners.delete(listener) }
    },
    async set(field, value) {
      calls.set.push({ field, value })
      if (options.rejectWrites === true) return false
      if (options.throwWrites === true) throw new Error('settings write failed')
      if (field !== 'suppressed') return false
      state = {
        ...state,
        value: { ...(state.value || {}), suppressed: Array.isArray(value) ? value.slice() : value },
        revision: state.revision + 1,
      }
      for (const listener of Array.from(listeners)) listener()
      return true
    },
    setSnapshot(patch) {
      state = { ...state, ...patch }
      for (const listener of Array.from(listeners)) listener()
    },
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

test('suppression manager merges Host config, dedupes, unsuppresses, and normalizes entries', async () => {
  const form = fakeConfigForm(['/b/repo'])
  const manager = T.createSuppressionManager({ form })
  assert.equal(manager.isSuppressed('/b/repo'), true)
  assert.equal(manager.isSuppressed('/b/other'), false)
  assert.deepEqual(manager.store.get().entries, ['/b/repo'])
  assert.equal(manager.canEdit(), true)

  assert.equal(await manager.suppress('/c/new'), true)
  assert.deepEqual(form.getSnapshot().value.suppressed, ['/b/repo', '/c/new'])
  assert.equal(manager.isSuppressed('/c/new'), true)
  const writes = form.calls.set.length
  assert.equal(await manager.suppress('/c/new'), true)
  assert.equal(form.calls.set.length, writes, 'duplicate suppression does not write again')

  assert.equal(await manager.unsuppress('/b/repo'), true)
  assert.deepEqual(form.getSnapshot().value.suppressed, ['/c/new'])
  assert.equal(manager.isSuppressed('/b/repo'), false)

  const capped = T.normalizeSuppressed(
    Array.from({ length: 205 }, (_, index) => '/p' + index).concat(['/p204', 42, '']),
  )
  assert.equal(capped.length, 200)
  assert.equal(capped[0], '/p5')
  assert.equal(capped[199], '/p204')
  assert.deepEqual(T.normalizeSuppressed(['C:\\Repo\\', 'c:\\repo']), ['C:\\Repo'])
  manager.dispose()
})

test('suppression manager binds a form that appears later and preserves ready entries', async () => {
  const unbound = T.createSuppressionManager({ form: null })
  assert.equal(unbound.store.get().available, false)
  assert.equal(unbound.isLoading(), false)
  const form = fakeConfigForm(['/b/repo'])
  unbound.setForm(form)
  assert.equal(unbound.store.get().available, true)
  assert.equal(unbound.isLoading(), false)
  assert.equal(unbound.isSuppressed('/b/repo'), true)
  form.setSnapshot({ status: 'unavailable' })
  assert.equal(unbound.store.get().available, false)
  assert.deepEqual(unbound.store.get().entries, ['/b/repo'])
  assert.equal(unbound.isSuppressed('/b/repo'), true)
  assert.equal(unbound.blocksPrompt('/b/repo'), true)
  unbound.setForm(null)
  assert.equal(unbound.store.get().available, false)
  assert.equal(unbound.isSuppressed('/b/repo'), true)
  unbound.dispose()
})

test('suppression manager blocks prompts while loading and surfaces write failures', async () => {
  const loadingForm = fakeConfigForm([], { status: 'loading' })
  const loading = T.createSuppressionManager({ form: loadingForm })
  assert.equal(loading.blocksPrompt('/b/repo'), true)
  assert.equal(loading.canEdit(), false)
  loadingForm.setSnapshot({ status: 'ready', writable: true })
  assert.equal(loading.blocksPrompt('/b/repo'), false)
  assert.equal(loading.canEdit(), true)

  const rejecting = fakeConfigForm([], { rejectWrites: true })
  const failed = T.createSuppressionManager({ form: rejecting, overlayAvailable: true })
  assert.equal(await failed.suppress('/b/repo'), false)
  assert.equal(failed.store.get().error, 'error.suppressFailed')
  assert.equal(failed.store.get().busy, false)
  assert.equal(failed.store.get().manageOpen, true, 'a failed hide action opens the management dialog with its error')
  assert.deepEqual(failed.store.get().entries, [])

  const throwing = fakeConfigForm([], { throwWrites: true })
  const thrown = T.createSuppressionManager({ form: throwing })
  assert.equal(await thrown.suppress('/b/repo'), false)
  assert.equal(thrown.store.get().error, 'error.suppressFailed')

  const unavailable = T.createSuppressionManager({ form: null })
  assert.equal(unavailable.store.get().available, false)
  assert.equal(unavailable.blocksPrompt('/b/repo'), false)
  assert.equal(await unavailable.suppress('/b/repo'), false)
})

test('prompt manager drops a current or queued prompt once its root becomes suppressed', () => {
  const storage = memoryStorage()
  const remote = { async create() { return { ok: true, value: { created: true } } } }
  let blocked = false
  const pm = T.createPromptManager({
    storage,
    t,
    getRemote: () => remote,
    isOverlayAvailable: () => true,
    isRegistered: (root) => blocked && root === '/b/repo',
  })
  pm.enqueue('s1', '/b/repo', 'repo')
  pm.enqueue('s1', '/b/other', 'other')
  assert.equal(pm.store.get().current.root, '/b/repo')
  blocked = true
  pm.resume()
  assert.equal(pm.store.get().current.root, '/b/other')
  assert.equal(pm.store.get().queue.length, 0)
  assert.deepEqual(T.readPrompted(storage), [])

  const soloStorage = memoryStorage()
  let soloBlocked = false
  const solo = T.createPromptManager({
    storage: soloStorage,
    t,
    getRemote: () => remote,
    isOverlayAvailable: () => true,
    isRegistered: (root) => soloBlocked && root === '/b/repo',
  })
  solo.enqueue('s1', '/b/repo', 'repo')
  soloBlocked = true
  solo.resume()
  assert.equal(solo.store.get().current, null)
  assert.equal(solo.store.get().queue.length, 0)
  assert.deepEqual(T.readPrompted(soloStorage), [])
})

test('prompt manager gates automatic prompts while suppression loads but honors manual registration', () => {
  const remote = { async create() { return { ok: true, value: { created: true } } } }
  let gated = true
  const pm = T.createPromptManager({
    storage: memoryStorage(),
    t,
    getRemote: () => remote,
    isOverlayAvailable: () => true,
    isRegistered: () => false,
    isPromptGated: () => gated,
  })
  pm.enqueue('s1', '/b/repo', 'repo')
  assert.equal(pm.store.get().current, null)
  assert.equal(pm.store.get().queue.length, 0)
  pm.openForce('s1', '/b/repo', 'repo')
  assert.equal(pm.store.get().current.root, '/b/repo')
  pm.resume()
  assert.equal(pm.store.get().current.root, '/b/repo', 'manually opened prompts are not closed by the loading gate')

  let gated2 = false
  const storage2 = memoryStorage()
  const pm2 = T.createPromptManager({
    storage: storage2,
    t,
    getRemote: () => remote,
    isOverlayAvailable: () => true,
    isRegistered: () => false,
    isPromptGated: () => gated2,
  })
  pm2.enqueue('s1', '/b/repo', 'repo')
  assert.equal(pm2.store.get().current.root, '/b/repo')
  gated2 = true
  pm2.resume()
  assert.equal(pm2.store.get().current, null)
  assert.equal(pm2.store.get().queue.length, 1)
  gated2 = false
  pm2.resume()
  assert.equal(pm2.store.get().current.root, '/b/repo')
  assert.deepEqual(T.readPrompted(storage2), [])
})

test('prompt manager drops a failed registration dialog whose root becomes suppressed while busy', async () => {
  const storage = memoryStorage()
  let blocked = false
  let resolveCreate
  const remote = {
    create() {
      return new Promise((resolve) => { resolveCreate = resolve })
    },
  }
  const pm = T.createPromptManager({
    storage,
    t,
    getRemote: () => remote,
    isOverlayAvailable: () => true,
    isRegistered: (root) => blocked && root === '/b/repo',
  })
  pm.enqueue('s1', '/b/repo', 'repo')
  const pending = pm.confirm()
  assert.equal(pm.store.get().current.busy, true)
  blocked = true
  resolveCreate({ ok: false, error: { code: 'workspace/create-failed' } })
  await pending
  assert.equal(pm.store.get().current, null)
  assert.equal(pm.store.get().queue.length, 0)
  assert.deepEqual(T.readPrompted(storage), [])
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

test('controller hides suppressed workspace and git projects from rows and prompts', async () => {
  const workspaces = [
    { workspaceId: 'w1', title: 'Proj', path: '/a/proj', sessionIds: ['s1'] },
    { workspaceId: 'w2', title: 'Lib', path: '/b/lib', sessionIds: [] },
  ]
  const picker = {
    async list(candidate) {
      if (candidate === '/b/repo/src/a.js' || candidate === '/b/repo2/src/b.js') {
        return { ok: false, error: { code: 'directory-picker/unreadable' } }
      }
      if (candidate === '/b/repo' || candidate === '/b/repo2') {
        return { ok: true, value: { path: candidate, entries: [{ name: '.git' }] } }
      }
      return { ok: true, value: { path: candidate, entries: [] } }
    },
  }
  const view = {
    root: '/a/proj',
    accesses: [
      { path: '/b/lib/x', access: 'read' },
      { path: '/b/repo/src/a.js', access: 'read' },
      { path: '/b/repo2/src/b.js', access: 'read' },
      { path: '/c/solo', access: 'read' },
    ],
    truncated: false,
    remoteSkipped: false,
  }
  const suppressed = new Set(['/b/lib', '/b/repo'])
  const fixture = makeControllerFixture({ view, workspaces, picker })
  const controller = T.createSessionController(fixture.ctx, 's1', fixture.prompts, {
    isSuppressed: (root) => suppressed.has(root),
    getSuppressed: () => Array.from(suppressed),
  })
  controller.attach()
  controller.ensure()
  await waitFor(() => controller.store.get().phase === 'ready')
  const snapshot = controller.store.get()
  assert.deepEqual(snapshot.registered, [])
  assert.deepEqual(snapshot.git, [{ root: '/b/repo2', name: 'repo2', access: 'read' }])
  assert.deepEqual(snapshot.other, ['/c/solo'])
  assert.deepEqual(fixture.calls.enqueue, [{ sessionId: 's1', root: '/b/repo2', name: 'repo2' }])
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
  if (key === 'suppressed.label') return key + ':' + params.count
  if (key === 'fold.more') return key + ':' + params.count
  if (key === 'fold.name') return key + ':' + params.label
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
  const calls = { fold: [], expanded: [], registered: [], suppressed: [], manage: 0, files: [] }
  const props = {
    useCross: (selector) => (typeof selector === 'function' ? selector(snapshot) : snapshot),
    ensure() {},
    attach() {},
    detach() {},
    setExpanded(value) { calls.expanded.push(value) },
    openRegister(root, name) { calls.registered.push({ root, name }) },
    openFiles(root, name) { calls.files.push({ root, name }) },
    suppress(root) { calls.suppressed.push(root) },
    openSuppressManager() { calls.manage += 1 },
    t: tf,
    renderFactorySlot(name, factoryProps) {
      calls.fold.push({ slot: name, props: factoryProps })
      return { type: 'fold', slot: name, props: factoryProps }
    },
    ...overrides,
  }
  return { element: T.EnvironmentRow(props), calls }
}

test('buildRows produces only workspace and git project rows with abbreviated paths', () => {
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
  ])
  assert.equal(rows[0].detail, '~/lib')
  assert.equal(rows[1].access, 'write')
})

test('EnvironmentRow renders nothing while idle or unavailable and when empty', () => {
  const base = {
    phase: 'idle', registered: [], git: [], other: [],
    truncated: false, remoteSkipped: false, canRegister: false, expanded: false,
  }
  assert.equal(renderEnvironment(base).element, null)
  assert.equal(renderEnvironment({ ...base, phase: 'unavailable' }).element, null)
  assert.equal(renderEnvironment({ ...base, phase: 'ready' }).element, null)
  assert.equal(
    renderEnvironment({ ...base, phase: 'ready', other: ['/c/x', '/c/y'] }).element,
    null,
    'non-project paths never render an other row',
  )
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
  assert.equal(seven.calls.fold[0].props.name, 'fold.name:fold.more:2')
  assert.equal(seven.calls.fold[0].props.expanded, false)
  seven.calls.fold[0].props.onToggle()
  assert.deepEqual(seven.calls.expanded, [true])

  const expanded = renderEnvironment({ ...base, expanded: true, registered: registeredEntries(7) })
  const expandedRows = findNodes(expanded.element, (node) => node.props && node.props['data-session-panel-row'] === '')
  assert.equal(expandedRows.length, 7)
  assert.equal(expanded.calls.fold[0].props.label, 'fold.less')
  assert.equal(expanded.calls.fold[0].props.name, 'fold.name:fold.less')
  assert.equal(expanded.calls.fold[0].props.expanded, true)
})

test('EnvironmentRow renders access labels, tooltip, register button, and notes without other paths', () => {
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
  assert.equal(rows.length, 4)
  assert.equal(findNodes(element, (node) => node.props && node.props.className === 'dsh-cpa-name').length, 2)
  assert.match(textOf(element), /access\.read/)
  assert.match(textOf(element), /access\.write/)
  assert.doesNotMatch(textOf(element), /other\.label/)
  assert.match(textOf(element), /note\.truncated/)
  assert.match(textOf(element), /note\.remoteSkipped/)
  const titled = findNodes(element, (node) => node.props && typeof node.props.title === 'string')
  assert.ok(titled.some((node) => node.props.title === 'attempt.tip\n/home/u/lib'))
  assert.ok(titled.some((node) => node.props.title === 'attempt.tip\n/b/repo'))
  const registerButtons = findNodes(element, (node) => node.type === 'button' && textOf(node) === 'action.register')
  assert.equal(registerButtons.length, 1)
  registerButtons[0].props.onClick()
  assert.deepEqual(calls.registered, [{ root: '/b/repo', name: 'repo' }])

  const hiddenButton = renderEnvironment({ ...snapshot, canRegister: false })
  const hiddenButtons = findNodes(hiddenButton.element, (node) => node.type === 'button' && textOf(node) === 'action.register')
  assert.equal(hiddenButtons.length, 0)
})

test('EnvironmentRow suppresses projects and manages the suppressed list', () => {
  const snapshot = {
    phase: 'ready',
    registered: [{ workspaceId: 'w', title: 'Lib', root: '/home/u/lib', access: 'read' }],
    git: [{ root: '/b/repo', name: 'repo', access: 'write' }],
    other: [],
    truncated: false,
    remoteSkipped: false,
    canRegister: true,
    expanded: false,
    home: '/home/u',
  }
  const suppression = {
    available: true,
    status: 'ready',
    writable: true,
    overlayAvailable: true,
    entries: ['/b/old'],
    busy: false,
    error: null,
  }
  const { element, calls } = renderEnvironment(snapshot, {
    useSuppression: (selector) => selector(suppression),
  })
  const suppressButtons = findNodes(
    element,
    (node) => node.type === 'button' && textOf(node) === 'action.suppress',
  )
  assert.equal(suppressButtons.length, 2)
  suppressButtons[0].props.onClick()
  suppressButtons[1].props.onClick()
  assert.deepEqual(calls.suppressed, ['/home/u/lib', '/b/repo'])
  assert.match(textOf(element), /suppressed\.label:1/)
  const manageButton = findNodes(
    element,
    (node) => node.type === 'button' && textOf(node) === 'action.manage',
  )[0]
  assert.ok(manageButton)
  manageButton.props.onClick()
  assert.equal(calls.manage, 1)

  const busy = renderEnvironment(snapshot, {
    useSuppression: (selector) => selector({ ...suppression, busy: true }),
  })
  const busyButtons = findNodes(
    busy.element,
    (node) => node.type === 'button' && textOf(node) === 'action.suppress',
  )
  assert.ok(busyButtons.every((node) => node.props.disabled === true))

  const hidden = renderEnvironment(snapshot, {
    useSuppression: (selector) => selector({ ...suppression, overlayAvailable: false }),
  })
  assert.equal(
    findNodes(hidden.element, (node) => node.type === 'button' && textOf(node) === 'action.suppress').length,
    0,
  )
  assert.equal(
    findNodes(hidden.element, (node) => node.type === 'button' && textOf(node) === 'action.manage').length,
    0,
  )

  const readOnly = renderEnvironment(snapshot, {
    useSuppression: (selector) => selector({ ...suppression, writable: false }),
  })
  assert.equal(
    findNodes(readOnly.element, (node) => node.type === 'button' && textOf(node) === 'action.suppress').length,
    0,
  )
  assert.equal(
    findNodes(readOnly.element, (node) => node.type === 'button' && textOf(node) === 'action.manage').length,
    0,
  )

  const unavailable = renderEnvironment(snapshot, {
    useSuppression: (selector) => selector({ ...suppression, available: false }),
  })
  assert.equal(
    findNodes(unavailable.element, (node) => node.type === 'button' && textOf(node) === 'action.suppress').length,
    0,
  )
  assert.equal(
    findNodes(unavailable.element, (node) => node.type === 'button' && textOf(node) === 'action.manage').length,
    0,
  )
})

test('SuppressionOverlay lists suppressed projects, unsuppresses them, and handles Escape', async () => {
  const form = fakeConfigForm(['/b/repo', '/c/lib'])
  const manager = T.createSuppressionManager({ form })
  manager.setOverlayAvailable(true)
  manager.openManage()
  const element = T.SuppressionOverlay({ manager, t: tf })
  const dialog = findNodes(element, (node) => node.props && node.props.role === 'dialog')[0]
  assert.ok(dialog)
  assert.match(textOf(element), /suppressed\.title/)
  assert.match(textOf(element), /\/b\/repo/)
  assert.match(textOf(element), /\/c\/lib/)
  const unsuppressButtons = findNodes(
    element,
    (node) => node.type === 'button' && textOf(node) === 'action.unsuppress',
  )
  assert.equal(unsuppressButtons.length, 2)
  unsuppressButtons[0].props.onClick()
  await waitFor(() => manager.store.get().busy === false && manager.store.get().entries.length === 1)
  assert.deepEqual(form.getSnapshot().value.suppressed, ['/c/lib'])
  assert.doesNotMatch(textOf(T.SuppressionOverlay({ manager, t: tf })), /\/b\/repo/)

  const rejecting = fakeConfigForm(['/b/repo'], { rejectWrites: true })
  const failing = T.createSuppressionManager({ form: rejecting })
  failing.setOverlayAvailable(true)
  failing.openManage()
  const failedElement = T.SuppressionOverlay({ manager: failing, t: tf })
  const failedButton = findNodes(
    failedElement,
    (node) => node.type === 'button' && textOf(node) === 'action.unsuppress',
  )[0]
  failedButton.props.onClick()
  await waitFor(() => failing.store.get().busy === false && failing.store.get().error !== null)
  assert.match(textOf(T.SuppressionOverlay({ manager: failing, t: tf })), /error\.suppressFailed/)
  assert.deepEqual(failing.store.get().entries, ['/b/repo'])

  const effects = captureEffects()
  const doc = installDocument()
  try {
    T.SuppressionOverlay({ manager, t: tf })
    effects.stop()
    const cleanups = effects.run()
    const keydown = doc.listeners.find((entry) => entry.type === 'keydown')
    assert.ok(keydown)
    const event = keyEvent('Escape')
    keydown.listener(event)
    assert.equal(event.prevented, true)
    assert.equal(event.stopped, true)
    assert.equal(manager.store.get().manageOpen, false)
    for (const cleanup of cleanups) cleanup()
  } finally {
    effects.stop()
    doc.restore()
  }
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

function captureEffects() {
  const effects = []
  effectCapture = effects
  return {
    effects,
    run() {
      const cleanups = []
      for (const effect of effects) {
        const cleanup = effect()
        if (typeof cleanup === 'function') cleanups.push(cleanup)
      }
      return cleanups
    },
    stop() { effectCapture = null },
  }
}

function installDocument() {
  const previous = globalThis.document
  const listeners = []
  const documentStub = {
    activeElement: null,
    addEventListener(type, listener, capture) {
      listeners.push({ type, listener, capture })
    },
    removeEventListener(type, listener, capture) {
      const index = listeners.findIndex((entry) =>
        entry.type === type && entry.listener === listener && entry.capture === capture)
      if (index >= 0) listeners.splice(index, 1)
    },
  }
  globalThis.document = documentStub
  return {
    document: documentStub,
    listeners,
    restore() {
      if (previous === undefined) delete globalThis.document
      else globalThis.document = previous
    },
  }
}

function keyEvent(key, options = {}) {
  return {
    key,
    shiftKey: options.shiftKey === true,
    prevented: false,
    stopped: false,
    preventDefault() { this.prevented = true },
    stopPropagation() { this.stopped = true },
  }
}

function makeOverlayPrompt(remote) {
  const storage = memoryStorage()
  const pm = T.createPromptManager({
    storage,
    t: tf,
    getRemote: () => remote,
    isOverlayAvailable: () => true,
    isRegistered: () => false,
  })
  pm.enqueue('s1', '/b/repo', 'repo')
  return { storage, pm }
}

function openOverlay(pm, overrides = {}) {
  const element = T.RegistrationOverlay({
    dialog: pm.store,
    confirm: pm.confirm,
    cancel: pm.cancel,
    t: tf,
    ...overrides,
  })
  const dialog = findNodes(element, (node) => node.props && node.props.role === 'dialog')[0]
  const overlay = findNodes(element, (node) => node.props && node.props.className === 'dsh-cpa-root')[0]
  return { element, dialog, overlay }
}

test('EnvironmentRow subscribes before attach so missing directoryPicker still renders degraded rows', async () => {
  const fixture = makeControllerFixture({
    workspaces: [
      { workspaceId: 'w1', title: 'Proj', path: '/a/proj', sessionIds: ['s1'] },
      { workspaceId: 'w2', title: 'Lib', path: '/b/lib', sessionIds: [] },
    ],
    view: {
      root: '/a/proj',
      accesses: [
        { path: '/b/lib/src/a.js', access: 'read' },
        { path: '/b/x', access: 'read' },
      ],
      truncated: false,
      remoteSkipped: false,
    },
    picker: undefined,
  })
  const controller = T.createSessionController(fixture.ctx, 's1', fixture.prompts)
  const face = controller.face()
  let ensureCalls = 0
  const props = {
    ...face,
    useCross: (selector) => face.useCross(selector),
    ensure: () => {
      ensureCalls += 1
      return face.ensure()
    },
    setExpanded() {},
    openRegister() {},
    t: tf,
    renderFactorySlot() { return null },
  }
  const capture = captureEffects()
  let element
  try {
    element = T.EnvironmentRow(props)
    capture.stop()
    assert.equal(element, null)
    assert.equal(ensureCalls, 0, 'render must not call ensure')
    assert.equal(controller.store.get().phase, 'idle')
  } finally {
    capture.stop()
  }
  assert.equal(capture.effects.length, 2, 'subscription effect precedes attach effect')
  const cleanups = capture.run()
  try {
    assert.equal(fixture.sessionsList.listenerCount(), 1)
    await waitFor(() => controller.store.get().phase === 'degraded')
    assert.deepEqual(controller.store.get().other, ['/b/x'])
    assert.equal(controller.isMounted(), true)
    const next = captureEffects()
    let rendered
    try {
      rendered = T.EnvironmentRow(props)
    } finally {
      next.stop()
    }
    const rows = findNodes(rendered, (node) => node.props && node.props['data-session-panel-row'] === '')
    assert.equal(rows.length, 1)
    assert.match(textOf(rendered), /Lib/)
    assert.match(textOf(rendered), /\/b\/lib/)
    assert.doesNotMatch(textOf(rendered), /other\.label/)
    assert.doesNotMatch(textOf(rendered), /\/b\/x/)
  } finally {
    for (const cleanup of cleanups) cleanup()
    controller.dispose()
  }
})

test('RegistrationOverlay handles Escape in capture phase and cancels an idle prompt', () => {
  const remote = { async create() { return { ok: true, value: { created: true } } } }
  const { storage, pm } = makeOverlayPrompt(remote)
  let cancelCalls = 0
  const cancel = () => {
    cancelCalls += 1
    pm.cancel()
  }
  const harness = installDocument()
  const effects = captureEffects()
  let cleanups = []
  try {
    openOverlay(pm, { cancel })
    effects.stop()
    cleanups = effects.run()
    const entry = harness.listeners.find((item) => item.type === 'keydown')
    assert.ok(entry)
    assert.equal(entry.capture, true)
    const event = keyEvent('Escape')
    entry.listener(event)
    assert.equal(event.prevented, true)
    assert.equal(event.stopped, true)
    assert.equal(cancelCalls, 1)
    assert.equal(pm.store.get().current, null)
    assert.deepEqual(T.readPrompted(storage), ['s1\0/b/repo'])
  } finally {
    effects.stop()
    for (const cleanup of cleanups) cleanup()
    harness.restore()
  }
})

test('RegistrationOverlay keeps a busy prompt open on Escape', async () => {
  let resolveCreate
  const pending = new Promise((resolve) => { resolveCreate = resolve })
  const { pm } = makeOverlayPrompt({ create() { return pending } })
  const confirming = pm.confirm()
  let cancelCalls = 0
  const cancel = () => {
    cancelCalls += 1
    pm.cancel()
  }
  const harness = installDocument()
  const effects = captureEffects()
  let cleanups = []
  try {
    openOverlay(pm, { cancel })
    effects.stop()
    cleanups = effects.run()
    const entry = harness.listeners.find((item) => item.type === 'keydown')
    assert.ok(entry)
    assert.equal(entry.capture, true)
    const event = keyEvent('Escape')
    entry.listener(event)
    assert.equal(event.prevented, true)
    assert.equal(event.stopped, true)
    assert.equal(cancelCalls, 0)
    assert.equal(pm.store.get().current.busy, true)
    assert.equal(pm.store.get().current.sessionId, 's1')
  } finally {
    effects.stop()
    for (const cleanup of cleanups) cleanup()
    harness.restore()
  }
  resolveCreate({ ok: true, value: { created: true } })
  await confirming
})

test('RegistrationOverlay renders busy and error states with disabled buttons and ARIA links', async () => {
  let resolveCreate
  const pending = new Promise((resolve) => { resolveCreate = resolve })
  const busy = makeOverlayPrompt({ create() { return pending } })
  const confirming = busy.pm.confirm()
  const busyView = openOverlay(busy.pm)
  assert.ok(busyView.dialog)
  assert.equal(busyView.dialog.props['aria-modal'], 'true')
  assert.equal(busyView.dialog.props['aria-labelledby'], 'dsh-cpa-dialog-title')
  assert.equal(busyView.dialog.props['aria-describedby'], 'dsh-cpa-dialog-desc')
  assert.equal(busyView.dialog.props['aria-busy'], true)
  const busyTitle = findNodes(busyView.element, (node) => node.props && node.props.id === 'dsh-cpa-dialog-title')[0]
  assert.equal(textOf(busyTitle), 'dialog.title')
  const busyDesc = findNodes(busyView.element, (node) => node.props && node.props.id === 'dsh-cpa-dialog-desc')[0]
  assert.equal(textOf(busyDesc), 'dialog.description:repo:/b/repo')
  const busyButtons = findNodes(busyView.element, (node) => node.type === 'button')
  assert.equal(busyButtons.length, 2)
  assert.equal(busyButtons.every((button) => button.props.disabled === true), true)
  assert.ok(busyButtons.some((button) => textOf(button) === 'dialog.busy'))
  assert.ok(busyButtons.some((button) => textOf(button) === 'dialog.cancel'))
  resolveCreate({ ok: true, value: { created: true } })
  await confirming

  const failed = makeOverlayPrompt({
    async create() { return { ok: false, error: { code: 'workspace/invalid-path' } } },
  })
  await failed.pm.confirm()
  const errorView = openOverlay(failed.pm)
  assert.ok(errorView.dialog)
  assert.equal(errorView.dialog.props['aria-busy'], false)
  assert.equal(errorView.dialog.props['aria-describedby'], 'dsh-cpa-dialog-desc')
  const errorNode = findNodes(errorView.element, (node) => node.props && node.props.role === 'alert')[0]
  assert.ok(errorNode)
  assert.equal(textOf(errorNode), 'error.invalidPath')
  const errorButtons = findNodes(errorView.element, (node) => node.type === 'button')
  assert.equal(errorButtons.every((button) => button.props.disabled === false), true)
  assert.ok(errorButtons.some((button) => textOf(button) === 'dialog.confirm'))
})

test('RegistrationOverlay cancels on backdrop click only when idle', async () => {
  const remote = { async create() { return { ok: true, value: { created: true } } } }
  const idle = makeOverlayPrompt(remote)
  const idleView = openOverlay(idle.pm)
  assert.ok(idleView.overlay)
  idleView.overlay.props.onMouseDown({ target: {}, currentTarget: idleView.overlay })
  assert.notEqual(idle.pm.store.get().current, null)
  idleView.overlay.props.onMouseDown({ target: idleView.overlay, currentTarget: idleView.overlay })
  assert.equal(idle.pm.store.get().current, null)
  assert.deepEqual(T.readPrompted(idle.storage), ['s1\0/b/repo'])

  let resolveCreate
  const pending = new Promise((resolve) => { resolveCreate = resolve })
  const busy = makeOverlayPrompt({ create() { return pending } })
  const confirming = busy.pm.confirm()
  let cancelCalls = 0
  const cancel = () => {
    cancelCalls += 1
    busy.pm.cancel()
  }
  const busyView = openOverlay(busy.pm, { cancel })
  busyView.overlay.props.onMouseDown({ target: busyView.overlay, currentTarget: busyView.overlay })
  assert.equal(cancelCalls, 0)
  assert.equal(busy.pm.store.get().current.busy, true)
  resolveCreate({ ok: true, value: { created: true } })
  await confirming
})

test('RegistrationOverlay traps Tab focus inside the dialog and restores focus', () => {
  const remote = { async create() { return { ok: true, value: { created: true } } } }
  const { pm } = makeOverlayPrompt(remote)
  const harness = installDocument()
  const previous = {
    focused: 0,
    isConnected: true,
    focus() { previous.focused += 1 },
  }
  harness.document.activeElement = previous
  const first = {
    focused: 0,
    isConnected: true,
    focus() {
      first.focused += 1
      harness.document.activeElement = first
    },
  }
  const last = {
    focused: 0,
    isConnected: true,
    focus() {
      last.focused += 1
      harness.document.activeElement = last
    },
  }
  const root = {
    focused: 0,
    focus() {
      root.focused += 1
      harness.document.activeElement = root
    },
    querySelectorAll() { return [first, last] },
  }
  const effects = captureEffects()
  let cleanups = []
  try {
    const view = openOverlay(pm)
    effects.stop()
    view.dialog.props.ref.current = root
    cleanups = effects.run()
    assert.equal(harness.document.activeElement, root)
    assert.equal(root.focused, 1)
    const entry = harness.listeners.find((item) => item.type === 'keydown')
    assert.equal(entry.capture, true)

    harness.document.activeElement = last
    const forward = keyEvent('Tab')
    entry.listener(forward)
    assert.equal(forward.prevented, true)
    assert.equal(first.focused, 1)
    assert.equal(harness.document.activeElement, first)

    harness.document.activeElement = first
    const backward = keyEvent('Tab', { shiftKey: true })
    entry.listener(backward)
    assert.equal(backward.prevented, true)
    assert.equal(last.focused, 1)
    assert.equal(harness.document.activeElement, last)

    harness.document.activeElement = root
    const fromRoot = keyEvent('Tab', { shiftKey: true })
    entry.listener(fromRoot)
    assert.equal(fromRoot.prevented, true)
    assert.equal(last.focused, 2)
  } finally {
    effects.stop()
    for (const cleanup of cleanups) cleanup()
    harness.restore()
  }
  assert.equal(previous.focused, 1)
})

test('RegistrationOverlay skips focus restore when the previous focus is disconnected', () => {
  const remote = { async create() { return { ok: true, value: { created: true } } } }
  const { pm } = makeOverlayPrompt(remote)
  const harness = installDocument()
  const previous = {
    focused: 0,
    isConnected: false,
    focus() { previous.focused += 1 },
  }
  harness.document.activeElement = previous
  const effects = captureEffects()
  let cleanups = []
  try {
    openOverlay(pm)
    effects.stop()
    cleanups = effects.run()
  } finally {
    effects.stop()
    for (const cleanup of cleanups) cleanup()
    harness.restore()
  }
  assert.equal(previous.focused, 0)
})

function makeApplyContext(options = {}) {
  const {
    provideOverlay = true,
    provideConfigForms = true,
    deferConfigForms = false,
    provideSidebar = false,
    provideFilesRemote = false,
    provideShortcuts = false,
    suppressed = [],
    workspaces = [{ workspaceId: 'w1', title: 'Proj', path: '/a/proj', sessionIds: ['s1'] }],
    view = {
      root: '/a/proj',
      accesses: [{ path: '/b/x', access: 'read' }],
      truncated: false,
      remoteSkipped: false,
    },
    picker = {
      async list(candidate) { return { ok: true, value: { path: candidate, entries: [] } } },
    },
  } = options
  const registrations = []
  const locales = []
  const effects = []
  const tabTypes = []
  const openedTabs = []
  const remoteContributions = []
  let remoteContributionsDisposed = 0
  const shortcuts = []
  const form = options.configForm ?? fakeConfigForm(suppressed)
  const configFormsCalls = []
  const configFormsInjections = []
  let configFormsEnabled = false
  const sessionsList = snapshotStore({
    projectionsBySession: { s1: { state: 'ready', values: { crossProjectAccess: view } } },
  })
  const workspacesList = snapshotStore({ items: workspaces, state: 'idle', phase: 'ready' })
  const remotes = {
    'remote.directoryPicker': picker,
    'remote.workspace': {
      async create() { return { ok: true, value: { workspace: { workspaceId: 'w2' }, created: true } } },
    },
  }
  if (provideConfigForms) {
    remotes.configForms = {
      get(namespace) {
        configFormsCalls.push(namespace)
        return form
      },
    }
  }
  if (provideFilesRemote) {
    remotes['remote.crossProjectFiles'] = {
      list: options.filesList ?? (async (sessionId, root, dir) => ({
        ok: true, value: { path: dir, entries: [], truncated: false },
      })),
    }
    remotes['remote.workspaceFiles'] = {
      read: options.readFile ?? (async (sessionId, path, range) => ({
        ok: true,
        value: { offset: range.offset ?? 1, lines: 1, text: 'file content', eof: true },
      })),
    }
  }
  const sidebarRightTabs = {
    register(definition) {
      tabTypes.push(definition)
      return () => {
        const index = tabTypes.indexOf(definition)
        if (index >= 0) tabTypes.splice(index, 1)
      }
    },
  }
  const sidebarRight = {
    mounted: { getSnapshot: () => options.mountedSession ?? 's1' },
    openTab(kind, tabOptions) {
      openedTabs.push({ kind, options: tabOptions })
      return true
    },
  }
  if (provideSidebar) {
    remotes.sidebarRight = sidebarRight
    remotes.sidebarRightTabs = sidebarRightTabs
  }
  let overlayAvailable = false
  let overlayInject = null
  let overlayDisposer = null
  const ctx = {
    locale: {
      bind() { return (key) => key },
      register(ns, dictionary) {
        locales.push({ ns, zhKeys: Object.keys(dictionary.zh) })
        return () => {}
      },
    },
    effect(fn, label) {
      const cleanup = fn()
      effects.push({ label, cleanup: typeof cleanup === 'function' ? cleanup : undefined })
      return cleanup
    },
    slots: {
      inject(name, callback) {
        if (name === 'shell.overlay') {
          if (!provideOverlay) return () => {}
          overlayInject = callback
          const result = callback()
          overlayDisposer = typeof result === 'function' ? result : undefined
          return typeof result === 'function' ? result : () => {}
        }
        const result = callback()
        return typeof result === 'function' ? result : () => {}
      },
      register(definition, component) {
        const entry = { definition, component }
        registrations.push(entry)
        return () => {
          const index = registrations.indexOf(entry)
          if (index >= 0) registrations.splice(index, 1)
        }
      },
      spec(name) {
        return name === 'shell.overlay' && overlayAvailable ? {} : undefined
      },
    },
    sessions: { list: sessionsList, async refreshProjections() {} },
    workspaces: { list: workspacesList },
    remote: {
      $host: { home: '/home/u' },
      ...(provideFilesRemote
        ? {
          async $mount(contribution) {
            remoteContributions.push(contribution)
            return async () => { remoteContributionsDisposed += 1 }
          },
        }
        : {}),
    },
    get(name) { return remotes[name] },
    inject(services, callback) {
      if (Array.isArray(services) && services.includes('configForms')) {
        configFormsInjections.push(callback)
        if (provideConfigForms && !deferConfigForms) invokeConfigForms()
        return () => {}
      }
      if (provideSidebar && Array.isArray(services)
        && services.includes('sidebarRight') && services.includes('sidebarRightTabs')) {
        callback({ ...ctx, sidebarRight, sidebarRightTabs })
      }
      if (provideShortcuts && Array.isArray(services) && services.includes('shortcuts')) {
        callback({
          ...ctx,
          shortcuts: {
            register(command) {
              shortcuts.push(command)
              return () => {}
            },
          },
        })
      }
      return () => {}
    },
    on() { return () => {} },
  }
  function invokeConfigForms() {
    if (!provideConfigForms || configFormsEnabled) return
    configFormsEnabled = true
    for (const callback of configFormsInjections) {
      const scope = { ...ctx, configForms: remotes.configForms }
      callback(scope)
    }
  }
  return {
    ctx, registrations, locales, effects, sessionsList, workspacesList, remotes, form, configFormsCalls,
    tabTypes, openedTabs, remoteContributions,
    shortcuts,
    get remoteContributionsDisposed() { return remoteContributionsDisposed },
    enableConfigForms: invokeConfigForms,
    fireOverlayDispose() {
      const dispose = overlayDisposer
      overlayDisposer = undefined
      if (typeof dispose === 'function') dispose()
    },
    reinjectOverlay() {
      if (!provideOverlay || overlayInject === null) return
      ctx.slots.inject('shell.overlay', overlayInject)
    },
  }
}

test('apply registers locale, environment row, overlay, and lazily creates controllers', async () => {
  const fixture = makeApplyContext()
  plugin.apply(fixture.ctx)
  assert.equal(fixture.locales[0].ns, 'crossProjectAccess')
  assert.ok(fixture.locales[0].zhKeys.includes('dialog.title'))
  const overlayReg = fixture.registrations.find((entry) => entry.definition.name === 'shell.overlay')
  assert.ok(overlayReg)
  assert.equal(overlayReg.definition.id, 'cross-project-access.dialog')
  assert.equal(overlayReg.definition.locale, 'crossProjectAccess')
  const rowReg = fixture.registrations.find((entry) =>
    entry.definition.name === 'conversation.session.panel.environment.row')
  assert.ok(rowReg)
  assert.equal(rowReg.definition.id, 'cross-project-access.external')
  assert.equal(rowReg.definition.order, 5)
  assert.equal(rowReg.definition.locale, 'crossProjectAccess')
  const face1 = rowReg.definition.inject('s1')
  const face2 = rowReg.definition.inject('s1')
  for (const name of ['useCross', 'ensure', 'attach', 'detach', 'setExpanded', 'openRegister']) {
    assert.equal(typeof face1[name], 'function', `missing face.${name}`)
  }
  face1.ensure()
  await waitFor(() => face1.useCross((value) => value).phase === 'ready')
  const snapshot = face2.useCross((value) => value)
  assert.deepEqual(snapshot.other, ['/b/x'])
  assert.equal(snapshot.canRegister, true)
  face1.attach()
  face1.detach()
  for (const effect of fixture.effects) {
    if (effect.cleanup) effect.cleanup()
  }
})

test('apply disables registration when shell.overlay is not provided', async () => {
  const fixture = makeApplyContext({ provideOverlay: false })
  plugin.apply(fixture.ctx)
  assert.equal(fixture.registrations.some((entry) => entry.definition.name === 'shell.overlay'), false)
  const rowReg = fixture.registrations.find((entry) =>
    entry.definition.name === 'conversation.session.panel.environment.row')
  const face = rowReg.definition.inject('s1')
  face.attach()
  await waitFor(() => face.useCross((value) => value).phase === 'ready')
  assert.equal(face.useCross((value) => value).canRegister, false)
  for (const effect of fixture.effects) {
    if (effect.cleanup) effect.cleanup()
  }
})

test('apply wiring opens the dialog only while mounted and resumes queued prompts after reattach', async () => {
  const previousStorage = globalThis.localStorage
  globalThis.localStorage = memoryStorage()
  const picker = {
    async list(candidate) {
      if (candidate === '/b/repo/src/a.js' || candidate === '/b/repo2/src/b.js') {
        return { ok: false, error: { code: 'directory-picker/unreadable' } }
      }
      if (candidate === '/b/repo' || candidate === '/b/repo2') {
        return { ok: true, value: { path: candidate, entries: [{ name: '.git' }] } }
      }
      return { ok: true, value: { path: candidate, entries: [] } }
    },
  }
  const fixture = makeApplyContext({
    picker,
    view: {
      root: '/a/proj',
      accesses: [
        { path: '/b/repo/src/a.js', access: 'read' },
        { path: '/b/repo2/src/b.js', access: 'read' },
      ],
      truncated: false,
      remoteSkipped: false,
    },
  })
  let row
  try {
    plugin.apply(fixture.ctx)
    const rowDef = fixture.registrations.find((entry) =>
      entry.definition.name === 'conversation.session.panel.environment.row').definition
    const overlayDef = fixture.registrations.find((entry) =>
      entry.definition.name === 'shell.overlay').definition
    const dialogState = () => overlayDef.inject().dialog.get()
    row = rowDef.inject('s1')
    row.attach()
    await waitFor(() => dialogState().current !== null)
    assert.equal(dialogState().current.root, '/b/repo')
    assert.equal(dialogState().queue.length, 1)
    assert.equal(dialogState().queue[0].root, '/b/repo2')

    row.detach()
    overlayDef.inject().cancel()
    assert.equal(dialogState().current, null, 'unmounted session must not open the queued prompt')
    assert.equal(dialogState().queue.length, 1)
    assert.equal(dialogState().queue[0].root, '/b/repo2')
    await new Promise((resolve) => setImmediate(resolve))
    assert.equal(dialogState().current, null)

    row.attach()
    await waitFor(() => dialogState().current !== null)
    assert.equal(dialogState().current.root, '/b/repo2')
    assert.equal(dialogState().queue.length, 0)
  } finally {
    if (row) row.detach()
    for (const effect of fixture.effects) {
      if (effect.cleanup) effect.cleanup()
    }
    if (previousStorage === undefined) delete globalThis.localStorage
    else globalThis.localStorage = previousStorage
  }
})

function makeOverlayLifecycleFixture() {
  const previousStorage = globalThis.localStorage
  const storage = memoryStorage()
  globalThis.localStorage = storage
  const picker = {
    async list(candidate) {
      if (candidate === '/b/repo/src/a.js') {
        return { ok: false, error: { code: 'directory-picker/unreadable' } }
      }
      if (candidate === '/b/repo') {
        return { ok: true, value: { path: candidate, entries: [{ name: '.git' }] } }
      }
      return { ok: true, value: { path: candidate, entries: [] } }
    },
  }
  const fixture = makeApplyContext({
    picker,
    view: {
      root: '/a/proj',
      accesses: [{ path: '/b/repo/src/a.js', access: 'read' }],
      truncated: false,
      remoteSkipped: false,
    },
  })
  plugin.apply(fixture.ctx)
  const rowDef = fixture.registrations.find((entry) =>
    entry.definition.name === 'conversation.session.panel.environment.row').definition
  const overlayDef = fixture.registrations.find((entry) =>
    entry.definition.name === 'shell.overlay').definition
  const dialogState = () => overlayDef.inject().dialog.get()
  const row = rowDef.inject('s1')
  return {
    fixture,
    dialogState,
    row,
    storage,
    cleanup() {
      row.detach()
      fixture.fireOverlayDispose()
      for (const effect of fixture.effects) {
        if (effect.cleanup) effect.cleanup()
      }
      if (previousStorage === undefined) delete globalThis.localStorage
      else globalThis.localStorage = previousStorage
    },
  }
}

test('disposing the overlay requeues the current prompt without recording it and keeps it closed while unmounted', async () => {
  const context = makeOverlayLifecycleFixture()
  const { fixture, dialogState, row, storage, cleanup } = context
  try {
    row.attach()
    await waitFor(() => dialogState().current !== null)
    assert.equal(dialogState().current.root, '/b/repo')
    assert.equal(row.useCross((value) => value).canRegister, true)

    fixture.fireOverlayDispose()
    assert.equal(fixture.registrations.some((entry) => entry.definition.name === 'shell.overlay'), false)
    assert.equal(dialogState().current, null)
    assert.equal(dialogState().queue.length, 1)
    assert.equal(dialogState().queue[0].sessionId, 's1')
    assert.equal(dialogState().queue[0].root, '/b/repo')
    assert.equal(dialogState().queue[0].name, 'repo')
    assert.equal(dialogState().queue[0].force, false)
    assert.deepEqual(T.readPrompted(storage), [])
    assert.equal(row.useCross((value) => value).canRegister, false)

    row.detach()
    fixture.reinjectOverlay()
    assert.equal(dialogState().current, null, 'unmounted session must keep the requeued prompt closed')
    assert.equal(dialogState().queue.length, 1)
    assert.equal(dialogState().queue[0].root, '/b/repo')
    await new Promise((resolve) => setImmediate(resolve))
    assert.equal(dialogState().current, null)

    row.attach()
    await waitFor(() => dialogState().current !== null)
    assert.equal(dialogState().current.root, '/b/repo')
    assert.equal(dialogState().queue.length, 0)
    assert.deepEqual(T.readPrompted(storage), [])
  } finally {
    cleanup()
  }
})

test('re-injecting the overlay re-evaluates controllers and resumes the queued prompt for a mounted session', async () => {
  const { fixture, dialogState, row, storage, cleanup } = makeOverlayLifecycleFixture()
  try {
    row.attach()
    await waitFor(() => dialogState().current !== null)
    assert.equal(dialogState().current.root, '/b/repo')

    fixture.fireOverlayDispose()
    assert.equal(dialogState().current, null)
    assert.equal(dialogState().queue.length, 1)
    assert.equal(row.useCross((value) => value).canRegister, false)

    fixture.reinjectOverlay()
    assert.equal(row.useCross((value) => value).canRegister, true)
    await waitFor(() => dialogState().current !== null)
    assert.equal(dialogState().current.root, '/b/repo')
    assert.equal(dialogState().queue.length, 0)
    assert.deepEqual(T.readPrompted(storage), [])
  } finally {
    cleanup()
  }
})

test('apply wires Host suppression through configForms, rows, prompts, and the manager overlay', async () => {
  const previousStorage = globalThis.localStorage
  globalThis.localStorage = memoryStorage()
  const picker = {
    async list(candidate) {
      if (candidate === '/b/repo/src/a.js' || candidate === '/b/repo2/src/b.js') {
        return { ok: false, error: { code: 'directory-picker/unreadable' } }
      }
      if (candidate === '/b/repo' || candidate === '/b/repo2') {
        return { ok: true, value: { path: candidate, entries: [{ name: '.git' }] } }
      }
      return { ok: true, value: { path: candidate, entries: [] } }
    },
  }
  const fixture = makeApplyContext({
    picker,
    configForm: fakeConfigForm([]),
    view: {
      root: '/a/proj',
      accesses: [
        { path: '/b/repo/src/a.js', access: 'read' },
        { path: '/b/repo2/src/b.js', access: 'read' },
      ],
      truncated: false,
      remoteSkipped: false,
    },
  })
  try {
    plugin.apply(fixture.ctx)
    assert.deepEqual(fixture.configFormsCalls, ['cross-project-access'])
    const rowDef = fixture.registrations.find((entry) =>
      entry.definition.name === 'conversation.session.panel.environment.row').definition
    const dialogDef = fixture.registrations.find((entry) =>
      entry.definition.id === 'cross-project-access.dialog').definition
    const managerDef = fixture.registrations.find((entry) =>
      entry.definition.id === 'cross-project-access.suppressed').definition
    assert.ok(managerDef)
    assert.equal(managerDef.name, 'shell.overlay')
    const row = rowDef.inject('s1')
    const dialogState = () => dialogDef.inject().dialog.get()
    row.attach()
    await waitFor(() => dialogState().current !== null)
    assert.equal(dialogState().current.root, '/b/repo')
    assert.deepEqual(row.useCross((value) => value).git.map((entry) => entry.root), ['/b/repo', '/b/repo2'])
    assert.equal(row.useSuppression((value) => value).available, true)
    assert.equal(row.useSuppression((value) => value).overlayAvailable, true)

    assert.equal(await row.suppress('/b/repo'), true)
    await waitFor(() => row.useSuppression((value) => value).entries.includes('/b/repo'))
    await waitFor(() => row.useCross((value) => value).git.every((entry) => entry.root !== '/b/repo'))
    await waitFor(() => dialogState().current !== null && dialogState().current.root === '/b/repo2')
    assert.deepEqual(fixture.form.getSnapshot().value.suppressed, ['/b/repo'])
    assert.equal(dialogState().current.root, '/b/repo2')

    const manager = managerDef.inject().manager
    row.openSuppressManager()
    assert.equal(manager.store.get().manageOpen, true)
    assert.match(textOf(T.SuppressionOverlay({ manager, t: tf })), /\/b\/repo/)
    assert.equal(await row.unsuppress('/b/repo'), true)
    await waitFor(() => row.useSuppression((value) => value).entries.length === 0)
    await waitFor(() => row.useCross((value) => value).git.some((entry) => entry.root === '/b/repo'))
    assert.deepEqual(fixture.form.getSnapshot().value.suppressed, [])
  } finally {
    for (const effect of fixture.effects) {
      if (effect.cleanup) effect.cleanup()
    }
    if (previousStorage === undefined) delete globalThis.localStorage
    else globalThis.localStorage = previousStorage
  }
})

test('apply hides suppression controls when configForms is unavailable', async () => {
  const fixture = makeApplyContext({ provideConfigForms: false })
  plugin.apply(fixture.ctx)
  const rowDef = fixture.registrations.find((entry) =>
    entry.definition.name === 'conversation.session.panel.environment.row').definition
  const face = rowDef.inject('s1')
  assert.equal(face.useSuppression((value) => value).available, false)
  assert.equal(await face.suppress('/b/repo'), false)
  for (const effect of fixture.effects) {
    if (effect.cleanup) effect.cleanup()
  }
})

test('EnvironmentRow opens project files from workspace and git rows', () => {
  const snapshot = {
    phase: 'ready',
    registered: [{ workspaceId: 'w', title: 'Lib', root: '/home/u/lib', access: 'read' }],
    git: [{ root: '/b/repo', name: 'repo', access: 'write' }],
    other: [],
    truncated: false,
    remoteSkipped: false,
    canRegister: true,
    expanded: false,
    home: '/home/u',
  }
  const { element, calls } = renderEnvironment(snapshot)
  const buttons = findNodes(
    element,
    (node) => node.type === 'button' && node.props.title === 'action.viewFiles',
  )
  assert.equal(buttons.length, 2)
  assert.equal(buttons[0].props['aria-label'], 'action.viewFiles: Lib')
  assert.equal(buttons[1].props['aria-label'], 'action.viewFiles: repo')
  buttons[0].props.onClick()
  buttons[1].props.onClick()
  assert.deepEqual(calls.files, [
    { root: '/home/u/lib', name: 'Lib' },
    { root: '/b/repo', name: 'repo' },
  ])
})

test('EnvironmentRow hides View files when the project files UI is unavailable', () => {
  const snapshot = {
    phase: 'ready',
    registered: [{ workspaceId: 'w', title: 'Lib', root: '/home/u/lib', access: 'read' }],
    git: [{ root: '/b/repo', name: 'repo', access: 'write' }],
    other: [],
    truncated: false,
    remoteSkipped: false,
    canRegister: true,
    expanded: false,
    home: '/home/u',
  }
  const available = renderEnvironment(snapshot, {
    useFilesFeature: (selector) => selector({ available: true }),
  })
  assert.equal(
    findNodes(available.element, (node) => node.type === 'button' && node.props.title === 'action.viewFiles').length,
    2,
  )
  const unavailable = renderEnvironment(snapshot, {
    useFilesFeature: (selector) => selector({ available: false }),
  })
  assert.equal(
    findNodes(unavailable.element, (node) => node.type === 'button' && node.props.title === 'action.viewFiles').length,
    0,
  )
})

test('sessionFileAddress encodes absolute session-scoped file paths', () => {
  assert.equal(
    T.sessionFileAddress('s1', '/b/repo/a b.txt'),
    'dsh-resource://file/session/s1//b/repo/a%20b.txt',
  )
  assert.equal(
    T.sessionFileAddress('s 1', 'C:\\repo\\a#b.txt'),
    'dsh-resource://file/session/s%201/C:/repo/a%23b.txt',
  )
})

test('ProjectFilesGuideCard opens the IDE modal and falls back to the built-in Files page', () => {
  const opened = []
  const tabs = []
  const tab = { actions: { openTab: (...args) => tabs.push(args) } }
  const props = {
    title: '工作区文件',
    description: '浏览文件',
    kind: 'files',
    useTabInfo: () => ({ tab }),
    openWorkspace: () => { opened.push(true); return true },
    t: tf,
  }
  const element = T.ProjectFilesGuideCard(props)
  const button = findNodes(
    element,
    (node) => node.type === 'button' && node.props.className === 'dsh-cpa-guide-entry',
  )[0]
  assert.ok(button)
  assert.equal(button.props['aria-label'], '工作区文件 浏览文件')
  assert.equal(textOf(button).includes('工作区文件'), true)
  button.props.onClick()
  assert.deepEqual(opened, [true])
  assert.deepEqual(tabs, [])

  const fallback = T.ProjectFilesGuideCard({
    ...props,
    openWorkspace: () => false,
  })
  findNodes(
    fallback,
    (node) => node.type === 'button' && node.props.className === 'dsh-cpa-guide-entry',
  )[0].props.onClick()
  assert.deepEqual(tabs, [['files', { replaceTab: true }]])
})

test('project files manager loads roots, expands directories, refreshes, and reports failures', async () => {
  const tree = {
    '/b/repo': [{ name: 'src', type: 'directory' }, { name: 'a.txt', type: 'file' }],
    '/b/repo/src': [{ name: 'b.js', type: 'file' }],
  }
  const calls = []
  const list = async (sessionId, root, dir) => {
    calls.push({ sessionId, root, dir })
    if (dir === '/bad') {
      return { ok: false, error: { code: 'x', message: 'cross-project-files: directory is unavailable' } }
    }
    return { ok: true, value: { path: dir, entries: tree[dir] ?? [], truncated: false } }
  }
  const manager = T.createProjectFilesManager({ list, t: tf })
  try {
    manager.open('s1', 't1', '/b/repo', 'repo')
    await waitFor(() => {
      const tab = manager.getTab('s1', 't1')
      return tab.root === '/b/repo' && tab.directories['/b/repo'] !== undefined
        && tab.directories['/b/repo'].loading !== true
    })
    let tab = manager.getTab('s1', 't1')
    assert.equal(tab.title, 'repo')
    assert.deepEqual(tab.entries.map((entry) => [entry.path, entry.name, entry.kind]), [
      ['/b/repo/src', 'src', 'directory'],
      ['/b/repo/a.txt', 'a.txt', 'file'],
    ])

    manager.toggleDirectory('s1', 't1', '/b/repo/src', true)
    await waitFor(() => {
      const current = manager.getTab('s1', 't1')
      return current.entries.some((entry) => entry.path === '/b/repo/src/b.js')
        && current.directories['/b/repo/src'] !== undefined
        && current.directories['/b/repo/src'].loading !== true
    })
    assert.ok(manager.getTab('s1', 't1').expanded.includes('/b/repo/src'))

    const beforeRefresh = calls.length
    manager.refresh('s1', 't1')
    await waitFor(() => {
      const current = manager.getTab('s1', 't1')
      return calls.length > beforeRefresh
        && current.directories['/b/repo'] !== undefined
        && current.directories['/b/repo'].loading !== true
        && current.directories['/b/repo/src'] !== undefined
        && current.directories['/b/repo/src'].loading !== true
        && current.entries.some((entry) => entry.path === '/b/repo/src/b.js')
    })
    assert.deepEqual(
      calls.slice(beforeRefresh).map((call) => call.dir).sort(),
      ['/b/repo', '/b/repo/src'],
    )

    manager.toggleDirectory('s1', 't1', '/b/repo/src', false)
    assert.equal(manager.getTab('s1', 't1').expanded.includes('/b/repo/src'), false)

    manager.open('s1', 't2', '/bad', 'bad')
    await waitFor(() => manager.getTab('s1', 't2').directories['/bad']?.failure === 'files.errorUnavailable')
    assert.equal(manager.getTab('s1', 't2').error, 'files.errorUnavailable')
    assert.equal(manager.getTab('s1', 't2').entries.length, 0)
  } finally {
    manager.dispose()
  }
})

test('project files manager discards stale roots and aborts in-flight listings on dispose', async () => {
  let resolveA
  let signalA
  const list = (sessionId, root, dir, signal) => {
    if (dir === '/a') {
      signalA = signal
      return new Promise((resolve) => { resolveA = resolve })
    }
    return Promise.resolve({
      ok: true, value: { path: dir, entries: [{ name: 'b.txt', type: 'file' }], truncated: false },
    })
  }
  const manager = T.createProjectFilesManager({ list, t: tf })
  manager.open('s1', 't1', '/a', 'a')
  manager.open('s1', 't1', '/b', 'b')
  assert.equal(signalA.aborted, true)
  await waitFor(() => manager.getTab('s1', 't1').root === '/b'
    && manager.getTab('s1', 't1').entries.some((entry) => entry.path === '/b/b.txt'))
  resolveA({ ok: true, value: { path: '/a', entries: [{ name: 'a.txt', type: 'file' }], truncated: false } })
  await new Promise((resolve) => setImmediate(resolve))
  assert.equal(manager.getTab('s1', 't1').entries.some((entry) => entry.path === '/a/a.txt'), false)
  manager.dispose()

  let pendingSignal
  const pending = T.createProjectFilesManager({
    list: (sessionId, root, dir, signal) => {
      pendingSignal = signal
      return new Promise(() => {})
    },
    t: tf,
  })
  pending.open('s1', 't2', '/p', 'p')
  assert.equal(pendingSignal.aborted, false)
  pending.dispose()
  assert.equal(pendingSignal.aborted, true)
})

test('project file viewer manager reuses one preview tab and pins on request', async () => {
  const calls = []
  const read = async (sessionId, path, offset) => {
    calls.push({ sessionId, path, offset })
    if (path === '/b/repo/bad.txt') return { ok: false, error: { code: 'workspace-file/not-text' } }
    if (path === '/b/repo/a.txt' && offset === 1) {
      return { ok: true, value: { offset: 1, lines: 2, text: 'line1\nline2', eof: false } }
    }
    if (path === '/b/repo/a.txt') {
      return { ok: true, value: { offset: 3, lines: 1, text: 'line3', eof: true } }
    }
    return { ok: true, value: { offset: offset ?? 1, lines: 1, text: 'content:' + path, eof: true } }
  }
  const manager = T.createProjectFileViewerManager({ read, t: tf })
  try {
    manager.reset('s1')
    manager.openFile('s1', '/b/repo/a.txt', 'a.txt')
    await waitFor(() => {
      const file = manager.store.get().files['/b/repo/a.txt']
      return file !== undefined && file.loading === false
    })
    let state = manager.store.get()
    assert.deepEqual(state.tabs, ['/b/repo/a.txt'])
    assert.equal(state.activePath, '/b/repo/a.txt')
    assert.equal(state.files['/b/repo/a.txt'].text, 'line1\nline2')
    assert.equal(state.files['/b/repo/a.txt'].eof, false)
    assert.equal(state.files['/b/repo/a.txt'].preview, true)

    manager.loadMoreFile('/b/repo/a.txt')
    await waitFor(() => {
      const file = manager.store.get().files['/b/repo/a.txt']
      return file.loading === false && file.eof === true
    })
    state = manager.store.get()
    assert.equal(state.files['/b/repo/a.txt'].text, 'line1\nline2\nline3')
    assert.equal(state.files['/b/repo/a.txt'].lines, 3)
    assert.deepEqual(calls.slice(0, 2).map((call) => call.offset), [1, 3])

    manager.openFile('s1', '/b/repo/b.txt', 'b.txt')
    await waitFor(() => {
      const file = manager.store.get().files['/b/repo/b.txt']
      return file !== undefined && file.loading === false
    })
    state = manager.store.get()
    assert.deepEqual(state.tabs, ['/b/repo/b.txt'])
    assert.equal(state.activePath, '/b/repo/b.txt')
    assert.equal(state.files['/b/repo/a.txt'], undefined)

    manager.pinFile('/b/repo/b.txt')
    assert.equal(manager.store.get().files['/b/repo/b.txt'].preview, false)
    manager.openFile('s1', '/b/repo/c.txt', 'c.txt')
    await waitFor(() => {
      const file = manager.store.get().files['/b/repo/c.txt']
      return file !== undefined && file.loading === false
    })
    state = manager.store.get()
    assert.deepEqual(state.tabs, ['/b/repo/b.txt', '/b/repo/c.txt'])
    assert.equal(state.activePath, '/b/repo/c.txt')
    assert.equal(state.files['/b/repo/c.txt'].preview, true)

    manager.openFile('s1', '/b/repo/bad.txt', 'bad.txt')
    await waitFor(() => manager.store.get().files['/b/repo/bad.txt']?.error === 'files.errorNotText')
    state = manager.store.get()
    assert.deepEqual(state.tabs, ['/b/repo/b.txt', '/b/repo/bad.txt'])
    assert.equal(state.activePath, '/b/repo/bad.txt')
    assert.equal(state.files['/b/repo/c.txt'], undefined)

    manager.setActiveFile('/b/repo/b.txt')
    assert.equal(manager.store.get().activePath, '/b/repo/b.txt')
    manager.setWrap(true)
    assert.equal(manager.store.get().wrap, true)
    manager.setMarkdownSource(true)
    assert.equal(manager.store.get().markdownSource, true)
    manager.closeFile('/b/repo/bad.txt')
    assert.deepEqual(manager.store.get().tabs, ['/b/repo/b.txt'])
    assert.equal(manager.store.get().activePath, '/b/repo/b.txt')
    manager.reset('s1')
    assert.deepEqual(manager.store.get().tabs, [])
    assert.equal(manager.store.get().wrap, true)
    assert.equal(manager.store.get().markdownSource, true)
  } finally {
    manager.dispose()
  }
})

test('syntax highlighter tokenizes keywords, strings, numbers, comments, and HTML tags', () => {
  const tokens = T.tokenizeCode('const x = "hi" // note\nreturn 42', 'js')
  const pick = (type) => tokens.filter((token) => token.type === type).map((token) => token.text)
  assert.ok(pick('keyword').includes('const'))
  assert.deepEqual(pick('string'), ['"hi"'])
  assert.ok(pick('number').includes('42'))
  assert.equal(pick('comment')[0], '// note')
  const html = T.tokenizeCode('<div class="x">hi</div>', 'html')
  assert.ok(html.some((token) => token.type === 'tag' && token.text === '<div'))
  assert.ok(html.some((token) => token.type === 'attribute' && token.text === 'class'))
  assert.equal(T.languageOfFile('README.md'), 'markdown')
})

test('Markdown renderer renders headings, inline styles, code blocks, links, and tables', () => {
  const nodes = T.renderMarkdown(
    '# Title\n\n- **bold** and `code`\n\n```js\nconst x = 1\n```\n\n[docs](https://example.com)\n\n| A | B |\n| --- | --- |\n| 1 | 2 |\n\n[bad](javascript:alert(1))',
    'test',
  )
  assert.equal(findNodes(nodes, (node) => node.type === 'h1').length, 1)
  assert.equal(textOf(findNodes(nodes, (node) => node.type === 'h1')[0]), 'Title')
  assert.equal(textOf(findNodes(nodes, (node) => node.type === 'strong')[0]), 'bold')
  assert.equal(
    textOf(findNodes(nodes, (node) =>
      node.type === 'code' && node.props.className === 'dsh-cpa-md-inline-code')[0]),
    'code',
  )
  const pre = findNodes(nodes, (node) => node.type === 'pre')[0]
  assert.ok(pre)
  assert.ok(findNodes(pre, (node) =>
    node.type === 'span' && node.props.className === 'dsh-cpa-tok-keyword').length > 0)
  const links = findNodes(nodes, (node) => node.type === 'a')
  assert.equal(links.length, 1)
  assert.equal(links[0].props.href, 'https://example.com')
  assert.equal(findNodes(nodes, (node) => node.type === 'table').length, 1)
  assert.equal(findNodes(nodes, (node) => node.type === 'th').length, 2)
  assert.ok(textOf(nodes).includes('bad'))
})

test('ProjectFilesModal renders Markdown preview and toggles to source view', () => {
  const markdown = '# Hello\n\n**bold** and `code`\n\n```js\nconst x = 1\n```'
  const baseViewer = {
    sessionId: 's1',
    tabs: ['/b/repo/README.md'],
    activePath: '/b/repo/README.md',
    files: {
      '/b/repo/README.md': {
        path: '/b/repo/README.md', name: 'README.md', text: markdown,
        lines: 7, loading: false, error: null, eof: true, nextOffset: 8, preview: false,
      },
    },
    wrap: false,
    markdownSource: false,
  }
  const calls = []
  const makeProps = (viewerState) => ({
    state: { open: true, sessionId: 's1', root: '/b/repo', title: 'repo' },
    treeState: {
      root: '/b/repo',
      title: 'repo',
      entries: [{ path: '/b/repo/README.md', name: 'README.md', kind: 'file' }],
      directories: { '/b/repo': {} },
      expanded: [],
      error: null,
    },
    viewerState,
    transport: { status: 'ready' },
    useProjects: (sessionId, selector) => selector({ registered: [], git: [], home: '/home/u' }),
    openProject() {},
    close() {},
    refresh() {},
    toggleDirectory() {},
    openFile() {},
    closeFile() {},
    setActiveFile() {},
    loadMoreFile() {},
    reloadFile() {},
    setWrap() {},
    setMarkdownSource: (value) => calls.push(value),
    openInPreview() {},
    canOpenPreview() { return false },
    t: tf,
    renderFactorySlot(name, input) {
      return { type: 'tree', name, input, props: {} }
    },
  })
  const preview = T.ProjectFilesModal(makeProps(baseViewer))
  assert.equal(findNodes(preview, (node) => node.props.className === 'dsh-cpa-md').length, 1)
  assert.equal(textOf(findNodes(preview, (node) => node.type === 'h1')[0]), 'Hello')
  assert.ok(findNodes(preview, (node) =>
    node.type === 'span' && node.props.className === 'dsh-cpa-tok-keyword').length > 0)
  const toggle = findNodes(preview, (node) =>
    node.type === 'button' && node.props.title === 'files.markdownSource')[0]
  assert.ok(toggle)
  toggle.props.onClick()
  assert.deepEqual(calls, [true])
  const source = T.ProjectFilesModal(makeProps({ ...baseViewer, markdownSource: true }))
  assert.equal(findNodes(source, (node) => node.props.className === 'dsh-cpa-md').length, 0)
  assert.equal(findNodes(source, (node) => node.props.className === 'dsh-cpa-ide-code').length, 1)
  assert.equal(
    findNodes(source, (node) => node.type === 'button' && node.props.title === 'files.markdownPreview').length,
    1,
  )
})

test('ProjectFilesModal renders an IDE layout with tabs, code lines, and actions', () => {
  const snapshot = {
    registered: [{ workspaceId: 'w', title: 'Lib', root: '/b/lib', access: 'read' }],
    git: [{ root: '/b/repo', name: 'repo', access: 'read' }],
    home: '/home/u',
  }
  const modalState = { open: true, sessionId: 's1', root: '/b/repo', title: 'repo' }
  const treeState = {
    root: '/b/repo',
    title: 'repo',
    entries: [
      { path: '/b/repo/src', name: 'src', kind: 'directory' },
      { path: '/b/repo/a.txt', name: 'a.txt', kind: 'file' },
    ],
    directories: { '/b/repo': {} },
    expanded: [],
    error: null,
  }
  const viewerState = {
    sessionId: 's1',
    tabs: ['/b/repo/a.txt', '/b/repo/src/b.js'],
    activePath: '/b/repo/a.txt',
    files: {
      '/b/repo/a.txt': {
        path: '/b/repo/a.txt', name: 'a.txt', text: 'let a = 1\nconsole.log(a)',
        lines: 2, loading: false, error: null, eof: false, nextOffset: 3, preview: true,
      },
      '/b/repo/src/b.js': {
        path: '/b/repo/src/b.js', name: 'b.js', text: 'export default 1',
        lines: 1, loading: false, error: null, eof: true, nextOffset: 2, preview: false,
      },
    },
    wrap: false,
  }
  const calls = {
    openProject: [], close: 0, refresh: 0, toggle: [], openFile: [], closeFile: [],
    active: [], loadMore: [], reload: [], wrap: [], preview: [], pinFile: [], tree: null,
    markdownSource: [],
  }
  const props = {
    state: modalState,
    treeState,
    viewerState,
    transport: { status: 'ready' },
    useProjects: (sessionId, selector) => selector(snapshot),
    openProject: (sessionId, root, name) => calls.openProject.push({ sessionId, root, name }),
    close: () => { calls.close += 1 },
    refresh: () => { calls.refresh += 1 },
    toggleDirectory: (...args) => calls.toggle.push(args),
    openFile: (...args) => calls.openFile.push(args),
    closeFile: (...args) => calls.closeFile.push(args),
    setActiveFile: (...args) => calls.active.push(args),
    loadMoreFile: (...args) => calls.loadMore.push(args),
    reloadFile: (...args) => calls.reload.push(args),
    setWrap: (value) => calls.wrap.push(value),
    setMarkdownSource: (value) => calls.markdownSource.push(value),
    pinFile: (...args) => calls.pinFile.push(args),
    openInPreview: (...args) => calls.preview.push(args),
    canOpenPreview: () => true,
    t: tf,
    renderFactorySlot(name, input, options) {
      calls.tree = { name, input, options }
      return { type: 'tree', name, input }
    },
  }
  const element = T.ProjectFilesModal(props)
  const dialog = findNodes(element, (node) => node.type === 'div' && node.props.role === 'dialog')[0]
  assert.ok(dialog)
  assert.equal(dialog.props['aria-label'], 'files.title')
  const body = findNodes(element, (node) => node.type === 'div' && node.props.className === 'dsh-cpa-ide-body')[0]
  assert.deepEqual(
    body.children.map((child) => child.props.className),
    ['dsh-cpa-ide-main', 'dsh-cpa-ide-explorer'],
  )
  const select = findNodes(element, (node) => node.type === 'select')[0]
  assert.equal(select.props.value, '/b/repo')
  select.props.onChange({ target: { value: '/b/lib' } })
  assert.deepEqual(calls.openProject, [{ sessionId: 's1', root: '/b/lib', name: 'Lib' }])

  assert.equal(calls.tree.name, 'sidebar.files.tree')
  assert.equal(calls.tree.input.root, '/b/repo')
  assert.equal(calls.tree.input.current, '/b/repo/a.txt')
  assert.ok(calls.tree.options.fallback)
  assert.deepEqual(calls.tree.input.entries.map((entry) => entry.path), ['/b/repo/src', '/b/repo/a.txt'])
  calls.tree.input.onToggle({ path: '/b/repo/src', name: 'src' }, true)
  assert.deepEqual(calls.toggle, [['/b/repo/src', true]])
  calls.tree.input.onOpen({ path: '/b/repo/a.txt', name: 'a.txt' })
  calls.tree.input.onOpen({ path: '/b/repo/a.txt', name: 'a.txt' })
  assert.deepEqual(calls.openFile, [['/b/repo/a.txt', 'a.txt']])
  assert.deepEqual(calls.pinFile, [['/b/repo/a.txt']])

  const tabMain = findNodes(element, (node) => node.type === 'button' && node.props.className === 'dsh-cpa-ide-tab-main')
  assert.deepEqual(tabMain.map(textOf), ['a.txt', 'b.js'])
  tabMain[0].props.onDoubleClick()
  assert.deepEqual(calls.pinFile, [['/b/repo/a.txt'], ['/b/repo/a.txt']])
  tabMain[1].props.onClick()
  assert.deepEqual(calls.active, [['/b/repo/src/b.js']])
  const closeTab = findNodes(element, (node) => node.type === 'button' && node.props.className === 'dsh-cpa-ide-tab-close')[0]
  assert.equal(closeTab.props['aria-label'], 'files.closeTab: a.txt')
  closeTab.props.onClick({ stopPropagation() {} })
  assert.deepEqual(calls.closeFile, [['/b/repo/a.txt']])

  const lines = findNodes(element, (node) => node.type === 'div' && node.props.className === 'dsh-cpa-ide-line')
  assert.equal(lines.length, 2)
  assert.deepEqual(
    findNodes(element, (node) => node.type === 'span' && node.props.className === 'dsh-cpa-ide-ln').map(textOf),
    ['1', '2'],
  )
  findNodes(element, (node) => node.type === 'button' && node.props.title === 'files.refresh')[0].props.onClick()
  findNodes(element, (node) => node.type === 'button' && node.props.title === 'files.close')[0].props.onClick()
  findNodes(element, (node) => node.type === 'button' && node.props.title === 'files.wrap')[0].props.onClick()
  findNodes(element, (node) => node.type === 'button' && node.props.title === 'files.openPreview')[0].props.onClick()
  findNodes(element, (node) => node.type === 'button' && textOf(node) === 'files.loadMore')[0].props.onClick()
  assert.equal(calls.refresh, 1)
  assert.equal(calls.close, 1)
  assert.deepEqual(calls.wrap, [true])
  assert.deepEqual(calls.preview, [['s1', '/b/repo/a.txt']])
  assert.deepEqual(calls.loadMore, [['/b/repo/a.txt']])
})

test('ProjectFilesModal leaves the left side blank until a file is selected', () => {
  const element = T.ProjectFilesModal({
    state: { open: true, sessionId: 's1', root: '/b/repo', title: 'repo' },
    treeState: {
      root: '/b/repo',
      title: 'repo',
      entries: [{ path: '/b/repo/a.txt', name: 'a.txt', kind: 'file' }],
      directories: { '/b/repo': {} },
      expanded: [],
      error: null,
    },
    viewerState: { sessionId: 's1', tabs: [], activePath: null, files: {}, wrap: false },
    transport: { status: 'ready' },
    useProjects: (sessionId, selector) => selector({ registered: [], git: [], home: '/home/u' }),
    openProject() {},
    close() {},
    refresh() {},
    toggleDirectory() {},
    openFile() {},
    closeFile() {},
    setActiveFile() {},
    loadMoreFile() {},
    reloadFile() {},
    setWrap() {},
    setMarkdownSource() {},
    pinFile() {},
    openInPreview() {},
    canOpenPreview() { return false },
    t: tf,
    renderFactorySlot(name, input) {
      return { type: 'tree', name, input, props: {} }
    },
  })
  assert.equal(
    findNodes(element, (node) => node.props.className === 'dsh-cpa-ide-tabs').length,
    0,
  )
  assert.equal(
    findNodes(element, (node) => node.props.className === 'dsh-cpa-ide-filebar').length,
    0,
  )
  assert.equal(
    findNodes(element, (node) => node.props.className === 'dsh-cpa-ide-empty').length,
    0,
  )
  assert.equal(
    textOf(findNodes(element, (node) => node.props.className === 'dsh-cpa-ide-editor')[0]),
    '',
  )
  assert.equal(
    findNodes(element, (node) => node.props.className === 'dsh-cpa-ide-explorer').length,
    1,
  )
})

test('apply wires the project files remote, IDE modal, switcher slot, and Environment action', async () => {
  const fixture = makeApplyContext({
    provideSidebar: true,
    provideFilesRemote: true,
    filesList: async (sessionId, root, dir) => ({
      ok: true,
      value: {
        path: dir,
        entries: dir === '/b/repo'
          ? [{ name: 'a.txt', type: 'file' }]
          : dir === '/b/lib' ? [{ name: 'b.txt', type: 'file' }] : [],
        truncated: false,
      },
    }),
    readFile: async (sessionId, path, range) => ({
      ok: true,
      value: { offset: range.offset ?? 1, lines: 1, text: 'content:' + path, eof: true },
    }),
    workspaces: [
      { workspaceId: 'w1', title: 'Proj', path: '/a/proj', sessionIds: ['s1'] },
      { workspaceId: 'w2', title: 'Lib', path: '/b/lib', sessionIds: [] },
    ],
    view: {
      root: '/a/proj',
      accesses: [
        { path: '/b/lib/x', access: 'read' },
        { path: '/b/repo/a.txt', access: 'read' },
      ],
      truncated: false,
      remoteSkipped: false,
    },
    picker: {
      async list(candidate) {
        if (candidate === '/b/repo/a.txt') {
          return { ok: false, error: { code: 'directory-picker/unreadable' } }
        }
        if (candidate === '/b/repo') {
          return { ok: true, value: { path: candidate, entries: [{ name: '.git' }] } }
        }
        return { ok: true, value: { path: candidate, entries: [] } }
      },
    },
  })
  try {
    plugin.apply(fixture.ctx)
    assert.equal(fixture.tabTypes.length, 0)
    assert.equal(fixture.registrations.some((entry) =>
      entry.definition.name === 'sidebar.right.pane.tab'
      && entry.definition.key === '@eomecon/dsh-cross-project-access/files'), false)
    assert.equal(fixture.remoteContributions.length, 1)
    const descriptor = fixture.remoteContributions[0].descriptors[0]
    assert.equal(descriptor.namespace, 'crossProjectFiles')
    assert.equal(descriptor.method, 'list')
    assert.equal(descriptor.service, 'crossProjectFiles')
    assert.deepEqual(descriptor.invocation, { kind: 'direct' })
    assert.deepEqual(descriptor.cancellation, { parameter: 'signal' })
    assert.deepEqual(descriptor.parameters.map((parameter) => parameter.name), ['sessionId', 'root', 'dir'])
    for (const parameter of descriptor.parameters) {
      assert.equal(parameter.codec.mode, 'strict')
      assert.equal(typeof parameter.codec.typeSymbol, 'string')
      assert.equal(typeof parameter.codec.create, 'function')
    }
    assert.equal(descriptor.result.mode, 'strict')
    assert.equal(typeof descriptor.result.typeSymbol, 'string')
    assert.equal(typeof descriptor.result.create, 'function')

    const modalReg = fixture.registrations.find((entry) =>
      entry.definition.name === 'shell.overlay' && entry.definition.id === 'cross-project-access.files-modal')
    const actionReg = fixture.registrations.find((entry) =>
      entry.definition.name === 'sidebar.right.tab.files.actions')
    assert.ok(modalReg)
    assert.ok(actionReg)
    const modalFace = modalReg.definition.inject()
    for (const name of [
      'useModal', 'useTree', 'useViewer', 'useProjects', 'useFilesTransport', 'openProject',
      'close', 'refresh', 'toggleDirectory', 'openFile', 'closeFile', 'setActiveFile',
      'loadMoreFile', 'reloadFile', 'setWrap', 'pinFile', 'openInPreview', 'canOpenPreview',
      'setMarkdownSource',
    ]) {
      assert.equal(typeof modalFace[name], 'function', `missing modal face.${name}`)
    }
    const actionFace = actionReg.definition.inject('s1')
    assert.equal(typeof actionFace.openProjectFiles, 'function')
    assert.equal(typeof actionFace.useProjects, 'function')
    const guideReg = fixture.registrations.find((entry) =>
      entry.definition.name === 'sidebar.right.tab.guide.entry'
      && entry.definition.key === '@deepseek-ai/dsh-client-ui-sidebar-files')
    assert.ok(guideReg)
    const guideFace = guideReg.definition.inject('s1')
    assert.equal(typeof guideFace.openWorkspace, 'function')

    const rowReg = fixture.registrations.find((entry) =>
      entry.definition.name === 'conversation.session.panel.environment.row')
    const row = rowReg.definition.inject('s1')
    assert.equal(typeof row.useFilesFeature, 'function')
    await waitFor(() => modalFace.useFilesTransport((value) => value).status === 'ready')
    assert.equal(row.openFiles('/b/repo', 'repo'), true)
    const modal = modalFace.useModal((value) => value)
    assert.equal(modal.open, true)
    assert.equal(modal.sessionId, 's1')
    assert.equal(modal.root, '/b/repo')
    await waitFor(() => {
      const tree = modalFace.useTree('s1', (value) => value)
      return tree.root === '/b/repo'
        && tree.directories['/b/repo'] !== undefined
        && tree.directories['/b/repo'].loading !== true
        && tree.entries.length === 1
    })
    assert.deepEqual(
      modalFace.useTree('s1', (value) => value).entries.map((entry) => entry.path),
      ['/b/repo/a.txt'],
    )

    modalFace.openFile('/b/repo/a.txt', 'a.txt')
    await waitFor(() => {
      const viewer = modalFace.useViewer('s1', (value) => value)
      const file = viewer.files['/b/repo/a.txt']
      return file !== undefined && file.loading === false
    })
    assert.equal(
      modalFace.useViewer('s1', (value) => value).files['/b/repo/a.txt'].text,
      'content:/b/repo/a.txt',
    )
    assert.equal(
      modalFace.useViewer('s1', (value) => value).files['/b/repo/a.txt'].preview,
      true,
    )
    modalFace.pinFile('/b/repo/a.txt')
    assert.equal(
      modalFace.useViewer('s1', (value) => value).files['/b/repo/a.txt'].preview,
      false,
    )
    modalFace.setMarkdownSource(true)
    assert.equal(modalFace.useViewer('s1', (value) => value).markdownSource, true)

    actionFace.openProjectFiles('/b/lib', 'Lib')
    assert.equal(modalFace.useModal((value) => value).root, '/b/lib')
    await waitFor(() => {
      const tree = modalFace.useTree('s1', (value) => value)
      return tree.root === '/b/lib' && tree.entries.some((entry) => entry.path === '/b/lib/b.txt')
    })
    assert.deepEqual(modalFace.useViewer('s1', (value) => value).tabs, [])

    modalFace.close()
    assert.equal(modalFace.useModal((value) => value).open, false)
    assert.deepEqual(modalFace.useViewer('s1', (value) => value).tabs, [])
    assert.equal(guideFace.openWorkspace(), true)
    assert.equal(modalFace.useModal((value) => value).open, true)
    assert.equal(modalFace.useModal((value) => value).root, '/a/proj')
  } finally {
    for (const effect of fixture.effects) {
      if (effect.cleanup) effect.cleanup()
    }
    assert.equal(fixture.remoteContributionsDisposed, 1)
  }
})

test('apply registers a page-wide workspace files command with the shortcuts service', () => {
  const fixture = makeApplyContext({
    provideFilesRemote: true,
    provideSidebar: true,
    provideShortcuts: true,
  })
  try {
    plugin.apply(fixture.ctx)
    assert.equal(fixture.shortcuts.length, 1)
    const command = fixture.shortcuts[0]
    assert.equal(command.id, 'cross-project-access.workspaceFiles')
    assert.equal(command.label(), 'files.shortcutLabel')
    assert.deepEqual(command.aliases, ['workspace files', 'project files', 'ide'])
    for (const profile of [
      'desktop:macos', 'desktop:windows', 'desktop:linux',
      'web:macos', 'web:windows', 'web:linux',
    ]) {
      assert.deepEqual(command.defaults[profile], { code: 'Comma', modifiers: ['primary', 'shift'] })
    }
    assert.deepEqual(command.regions, ['page', 'editable', 'terminal'])
    assert.deepEqual(command.modals, ['sidebar'])
    assert.equal(command.resolve({ modal: 'settings' }).status, 'blocked')
    const handled = command.resolve({ modal: null })
    assert.equal(handled.status, 'handled')
    handled.run()
    const modalReg = fixture.registrations.find((entry) =>
      entry.definition.id === 'cross-project-access.files-modal')
    const modalFace = modalReg.definition.inject()
    assert.equal(modalFace.useModal((value) => value).open, true)
    assert.equal(modalFace.useModal((value) => value).root, '/a/proj')
  } finally {
    for (const effect of fixture.effects) {
      if (effect.cleanup) effect.cleanup()
    }
  }
})

test('shortcut target collection includes same-origin parents and frames', () => {
  const makeWindow = () => ({ addEventListener() {}, frames: [], parent: null })
  const top = makeWindow()
  const middle = makeWindow()
  const leaf = makeWindow()
  top.parent = top
  middle.parent = top
  leaf.parent = middle
  top.frames = [middle]
  middle.frames = [leaf]
  const targets = T.collectShortcutTargets(leaf)
  assert.deepEqual(targets, [leaf, middle, top])
})

test('workspace files shortcut uses a tmux-style Ctrl/Cmd+B prefix then P', () => {
  const prefix = (overrides = {}) => ({
    code: 'KeyB',
    ctrlKey: true,
    metaKey: false,
    altKey: false,
    shiftKey: false,
    repeat: false,
    isComposing: false,
    defaultPrevented: false,
    ...overrides,
  })
  assert.equal(T.isWorkspaceFilesPrefix(prefix()), true)
  assert.equal(T.isWorkspaceFilesPrefix(prefix({ ctrlKey: false, metaKey: true })), true)
  assert.equal(T.isWorkspaceFilesPrefix(prefix({ ctrlKey: false, metaKey: false })), false)
  assert.equal(T.isWorkspaceFilesPrefix(prefix({ altKey: true })), false)
  assert.equal(T.isWorkspaceFilesPrefix(prefix({ shiftKey: true })), false)
  assert.equal(T.isWorkspaceFilesPrefix(prefix({ repeat: true })), false)
  assert.equal(T.isWorkspaceFilesPrefix(prefix({ code: 'KeyP' })), false)
  assert.equal(T.isWorkspaceFilesPrefix(prefix({ code: 'KeyE', shiftKey: true })), true)
  assert.equal(T.isWorkspaceFilesPrefix(prefix({ code: 'KeyE', shiftKey: false })), false)
  assert.equal(T.isWorkspaceFilesPrefix(prefix({ code: 'KeyE', shiftKey: true, altKey: true })), false)
  assert.equal(T.isWorkspaceFilesPrefix(prefix({ code: 'KeyX', shiftKey: true })), true)
  assert.equal(T.isWorkspaceFilesPrefix(prefix({ code: 'KeyX', shiftKey: false })), false)
  assert.equal(T.isWorkspaceFilesPrefix(prefix({ isComposing: true })), false)
  assert.equal(T.isWorkspaceFilesPrefix(prefix({ defaultPrevented: true })), false)
  const command = (overrides = {}) => ({
    code: 'KeyP',
    ctrlKey: false,
    metaKey: false,
    altKey: false,
    shiftKey: false,
    repeat: false,
    isComposing: false,
    defaultPrevented: false,
    ...overrides,
  })
  assert.equal(T.isWorkspaceFilesCommand(command()), true)
  assert.equal(T.isWorkspaceFilesCommand(command({ shiftKey: true })), true)
  assert.equal(T.isWorkspaceFilesCommand(command({ ctrlKey: true })), true)
  assert.equal(T.isWorkspaceFilesCommand(command({ metaKey: true })), true)
  assert.equal(T.isWorkspaceFilesCommand(command({ altKey: true })), false)
  assert.equal(T.isWorkspaceFilesCommand(command({ code: 'KeyB' })), false)
  assert.equal(T.isWorkspaceFilesCommand(command({ isComposing: true })), false)
  assert.equal(T.isWorkspaceFilesCommand(command({ defaultPrevented: true })), false)
})

test('apply binds Ctrl+B / Cmd+B then P to open the workspace files dialog', async () => {
  const listeners = new Map()
  const fakeDocument = {
    addEventListener(type, listener) { listeners.set(type, listener) },
    removeEventListener(type, listener) {
      if (listeners.get(type) === listener) listeners.delete(type)
    },
    activeElement: null,
    querySelectorAll() { return [] },
  }
  const previousDocument = globalThis.document
  globalThis.document = fakeDocument
  const fixture = makeApplyContext({ provideFilesRemote: true, provideSidebar: true })
  const makeEvent = (overrides = {}) => {
    const event = {
      code: 'KeyB',
      ctrlKey: true,
      metaKey: false,
      altKey: false,
      shiftKey: false,
      repeat: false,
      isComposing: false,
      defaultPrevented: false,
      stopped: false,
      preventDefault() { event.defaultPrevented = true },
      stopPropagation() { event.stopped = true },
      ...overrides,
    }
    return event
  }
  try {
    plugin.apply(fixture.ctx)
    const modalReg = fixture.registrations.find((entry) =>
      entry.definition.name === 'shell.overlay' && entry.definition.id === 'cross-project-access.files-modal')
    assert.ok(modalReg)
    const modalFace = modalReg.definition.inject()
    await waitFor(() => modalFace.useFilesTransport((value) => value).status === 'ready')
    const handler = listeners.get('keydown')
    assert.equal(typeof handler, 'function')

    const commandAlone = makeEvent({ code: 'KeyP', ctrlKey: false })
    handler(commandAlone)
    assert.equal(commandAlone.defaultPrevented, false)
    assert.equal(modalFace.useModal((value) => value).open, false)

    const ignoredPrefix = makeEvent({ altKey: true })
    handler(ignoredPrefix)
    assert.equal(ignoredPrefix.defaultPrevented, false)
    handler(makeEvent({ code: 'KeyP', ctrlKey: false }))
    assert.equal(modalFace.useModal((value) => value).open, false)

    const prefix = makeEvent()
    handler(prefix)
    assert.equal(prefix.defaultPrevented, true)
    assert.equal(prefix.stopped, true)
    assert.equal(modalFace.useModal((value) => value).open, false)
    const command = makeEvent({ code: 'KeyP', ctrlKey: false })
    handler(command)
    assert.equal(command.defaultPrevented, true)
    assert.equal(command.stopped, true)
    assert.equal(modalFace.useModal((value) => value).open, true)
    assert.equal(modalFace.useModal((value) => value).root, '/a/proj')

    handler(makeEvent())
    handler(makeEvent({ code: 'KeyP', ctrlKey: false }))
    assert.equal(modalFace.useModal((value) => value).open, true)
    assert.equal(modalFace.useModal((value) => value).root, '/a/proj')

    modalFace.close()
    assert.equal(modalFace.useModal((value) => value).open, false)
    handler(makeEvent())
    const cancel = makeEvent({ code: 'KeyX', ctrlKey: false })
    handler(cancel)
    assert.equal(cancel.defaultPrevented, false)
    const afterCancel = makeEvent({ code: 'KeyP', ctrlKey: false })
    handler(afterCancel)
    assert.equal(afterCancel.defaultPrevented, false)
    assert.equal(modalFace.useModal((value) => value).open, false)
  } finally {
    for (const effect of fixture.effects) {
      if (effect.cleanup) effect.cleanup()
    }
    if (previousDocument === undefined) delete globalThis.document
    else globalThis.document = previousDocument
  }
})

test('apply requires the overlay for project files and disposes the remote contribution', async () => {
  const withoutOverlay = makeApplyContext({ provideOverlay: false, provideFilesRemote: true })
  try {
    plugin.apply(withoutOverlay.ctx)
    await new Promise((resolve) => setImmediate(resolve))
    const rowReg = withoutOverlay.registrations.find((entry) =>
      entry.definition.name === 'conversation.session.panel.environment.row')
    const row = rowReg.definition.inject('s1')
    assert.equal(row.useFilesFeature((value) => value).available, false)
    assert.equal(row.openFiles('/b/repo', 'repo'), false)
  } finally {
    for (const effect of withoutOverlay.effects) {
      if (effect.cleanup) effect.cleanup()
    }
  }
  assert.equal(withoutOverlay.remoteContributionsDisposed, 1)

  const noSidebar = makeApplyContext({ provideFilesRemote: true })
  try {
    plugin.apply(noSidebar.ctx)
    await new Promise((resolve) => setImmediate(resolve))
    const modalReg = noSidebar.registrations.find((entry) =>
      entry.definition.name === 'shell.overlay' && entry.definition.id === 'cross-project-access.files-modal')
    assert.ok(modalReg)
    const modalFace = modalReg.definition.inject()
    const rowReg = noSidebar.registrations.find((entry) =>
      entry.definition.name === 'conversation.session.panel.environment.row')
    const row = rowReg.definition.inject('s1')
    assert.equal(row.useFilesFeature((value) => value).available, true)
    assert.equal(row.openFiles('/b/repo', 'repo'), true)
    assert.equal(modalFace.useModal((value) => value).open, true)
  } finally {
    for (const effect of noSidebar.effects) {
      if (effect.cleanup) effect.cleanup()
    }
  }
  assert.equal(noSidebar.remoteContributionsDisposed, 1)
})

test('apply binds configForms that appear after startup and filters hidden projects', async () => {
  const workspaces = [
    { workspaceId: 'w1', title: 'Proj', path: '/a/proj', sessionIds: ['s1'] },
    { workspaceId: 'w2', title: 'Lib', path: '/b/lib', sessionIds: [] },
  ]
  const fixture = makeApplyContext({
    provideConfigForms: true,
    deferConfigForms: true,
    configForm: fakeConfigForm(['/b/lib']),
    workspaces,
    view: {
      root: '/a/proj',
      accesses: [{ path: '/b/lib/x', access: 'read' }],
      truncated: false,
      remoteSkipped: false,
    },
  })
  try {
    plugin.apply(fixture.ctx)
    const rowDef = fixture.registrations.find((entry) =>
      entry.definition.name === 'conversation.session.panel.environment.row').definition
    const row = rowDef.inject('s1')
    row.attach()
    await waitFor(() => row.useCross((value) => value).phase === 'ready')
    assert.deepEqual(row.useCross((value) => value).registered.map((entry) => entry.root), ['/b/lib'])
    assert.equal(row.useSuppression((value) => value).available, false)

    fixture.enableConfigForms()
    await waitFor(() => row.useSuppression((value) => value).available === true)
    await waitFor(() => row.useCross((value) => value).registered.length === 0)
    assert.equal(row.useSuppression((value) => value).entries.includes('/b/lib'), true)
  } finally {
    for (const effect of fixture.effects) {
      if (effect.cleanup) effect.cleanup()
    }
  }
})
