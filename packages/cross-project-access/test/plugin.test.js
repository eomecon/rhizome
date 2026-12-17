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
  assert.ok(dialog.props['data-window-drag-exclude'] === '')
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
  assert.ok(dialog.props['data-window-drag-exclude'] === '')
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
    provideTerminal = false,
    provideTheme = false,
    sidebarTabs = [],
    terminalComponent = null,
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
  const terminalCalls = { view: [], close: [], retainTabs: [] }
  const terminalViews = new Map()
  const fakeWebTerminals = {
    view(sessionId, key, contentId) {
      terminalCalls.view.push({ sessionId, key, contentId })
      if (options.terminalViewError) throw new Error('terminal view failed')
      let model = terminalViews.get(key)
      if (!model) {
        model = {
          sessionId, key, contentId,
          state: snapshotStore({ phase: 'connected', writable: true }),
        }
        terminalViews.set(key, model)
      }
      return model
    },
    close(sessionId, key, contentId) {
      terminalCalls.close.push({ sessionId, key, contentId })
      terminalViews.delete(key)
    },
    retainTabs(tabs) {
      terminalCalls.retainTabs.push(Array.isArray(tabs) ? tabs.slice() : tabs)
    },
  }
  let slotEntries = []
  const slotListeners = new Set()
  if (terminalComponent !== null && terminalComponent !== undefined) {
    slotEntries.push({
      options: { key: '@deepseek-ai/dsh-client-ui-sidebar-terminal' },
      component: terminalComponent,
    })
  }
  let themeSnapshot = options.themeSnapshot ?? {
    active: { colorScheme: 'dark' },
    fontSizes: { terminal: 13 },
    fontFamilies: { terminal: '' },
  }
  const themeListeners = new Set()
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
  const resourceCalls = { open: [], openIn: [] }
  const sidebarRight = {
    mounted: { getSnapshot: () => options.mountedSession ?? 's1' },
    openTabs: snapshotStore(sidebarTabs),
    openTab(kind, tabOptions) {
      openedTabs.push({ kind, options: tabOptions })
      return true
    },
    openResource(address, tabOptions) {
      resourceCalls.open.push({ address, options: tabOptions })
    },
    openResourceIn(sessionId, address, tabOptions) {
      resourceCalls.openIn.push({ sessionId, address, options: tabOptions })
    },
  }
  if (provideTheme) {
    remotes.theme = { getTheme: () => themeSnapshot }
  }
  if (provideTerminal) {
    remotes.webTerminals = fakeWebTerminals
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
      entriesOfSlot(name) {
        if (name !== 'sidebar.right.pane.tab') return []
        return slotEntries.slice()
      },
      subscribe(name, listener) {
        if (name !== 'sidebar.right.pane.tab') return () => {}
        slotListeners.add(listener)
        return () => { slotListeners.delete(listener) }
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
      if (provideSidebar && Array.isArray(services) && services.includes('sidebarRight')) {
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
      if (provideTerminal && Array.isArray(services) && services.includes('webTerminals')) {
        callback({ ...ctx, webTerminals: fakeWebTerminals })
      }
      if (Array.isArray(services) && services.includes('remote.forgePanel')) {
        const panel = (ctx.remote && ctx.remote.forgePanel) || remotes['remote.forgePanel']
        if (panel) {
          callback({
            ...ctx,
            remote: { ...ctx.remote, forgePanel: panel },
            get(name) { return name === 'remote.forgePanel' ? panel : remotes[name] },
          })
        }
      }
      return () => {}
    },
    on(name, listener) {
      if (name === 'theme/change') {
        themeListeners.add(listener)
        return () => { themeListeners.delete(listener) }
      }
      return () => {}
    },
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
    shortcuts, terminalCalls, terminalViews, slotListeners, resourceCalls,
    setTerminalSlotComponent(component) {
      slotEntries = slotEntries.filter((entry) => entry.options.key !== '@deepseek-ai/dsh-client-ui-sidebar-terminal')
      if (component !== null && component !== undefined) {
        slotEntries.push({ options: { key: '@deepseek-ai/dsh-client-ui-sidebar-terminal' }, component })
      }
      for (const listener of Array.from(slotListeners)) listener()
    },
    setTheme(next) {
      themeSnapshot = next
      for (const listener of Array.from(themeListeners)) listener()
    },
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

function makeCoordinatorHarness(options = {}) {
  const calls = { view: [], close: [], retainTabs: [] }
  let component = options.component ?? (() => null)
  let tabs = options.tabs ?? []
  let theme = options.theme ?? {
    active: { colorScheme: 'dark' }, fontSizes: { terminal: 13 }, fontFamilies: { terminal: '' },
  }
  let readable = options.readable !== false
  const slotListeners = new Set()
  const themeListeners = new Set()
  const service = {
    view(sessionId, key, contentId) {
      calls.view.push({ sessionId, key, contentId })
      if (options.viewError) throw new Error('view failed')
      return options.model ?? { id: 'term-1', state: snapshotStore({ phase: 'connected', writable: true }) }
    },
    close(sessionId, key, contentId) { calls.close.push({ sessionId, key, contentId }) },
    retainTabs(list) { calls.retainTabs.push(Array.isArray(list) ? list.slice() : list) },
  }
  const sidebarRight = {
    openTabs: {
      getSnapshot() {
        if (!readable) throw new Error('unreadable')
        return tabs
      },
    },
  }
  const coordinator = T.createModalTerminalCoordinator({
    getWebTerminals: () => (options.noService ? undefined : service),
    getSidebarRight: () => (options.noSidebar ? undefined : sidebarRight),
    getTerminalComponent: () => component,
    subscribeTerminalSlot: (listener) => {
      slotListeners.add(listener)
      return () => { slotListeners.delete(listener) }
    },
    getTheme: () => ({ getTheme: () => theme }),
    subscribeTheme: (listener) => {
      themeListeners.add(listener)
      return () => { themeListeners.delete(listener) }
    },
    bindLocale: () => (key) => 'terminal:' + key,
  })
  return {
    coordinator, service, calls,
    setComponent(next) { component = next; for (const listener of Array.from(slotListeners)) listener() },
    setTabs(next) { tabs = next; for (const listener of Array.from(slotListeners)) listener() },
    setReadable(next) { readable = next; for (const listener of Array.from(slotListeners)) listener() },
    setTheme(next) { theme = next; for (const listener of Array.from(themeListeners)) listener() },
    slotListenerCount: () => slotListeners.size,
    themeListenerCount: () => themeListeners.size,
  }
}

test('modal terminal coordinator lazily creates, reuses, swaps sessions, and closes via the service', () => {
  const harness = makeCoordinatorHarness()
  const { coordinator } = harness
  assert.deepEqual(coordinator.snapshot(), {
    sessionId: null,
    key: T.MODAL_TERMINAL_KEY,
    contentId: null,
    model: null,
    available: false,
    phase: 'idle',
    error: null,
  })
  coordinator.setActive('s1')
  assert.equal(harness.calls.view.length, 1)
  assert.deepEqual(harness.calls.view[0], {
    sessionId: 's1', key: T.MODAL_TERMINAL_KEY, contentId: T.modalTerminalContentId('s1'),
  })
  const first = coordinator.snapshot().model
  assert.ok(first)
  assert.equal(coordinator.snapshot().phase, 'ready')
  assert.equal(coordinator.ensure('s1'), first)
  assert.equal(harness.calls.view.length, 1)
  coordinator.setActive(null)
  assert.ok(coordinator.snapshot().model)
  assert.equal(harness.calls.close.length, 0)
  const second = coordinator.ensure('s2')
  assert.ok(second)
  assert.equal(harness.calls.close.length, 1)
  assert.deepEqual(harness.calls.close[0], {
    sessionId: 's1', key: T.MODAL_TERMINAL_KEY, contentId: T.modalTerminalContentId('s1'),
  })
  assert.equal(coordinator.snapshot().sessionId, 's2')
  coordinator.close()
  assert.equal(harness.calls.close.length, 2)
  assert.equal(coordinator.snapshot().model, null)
  const third = coordinator.ensure('s2')
  assert.ok(third)
  assert.equal(harness.calls.view.length, 3)
})

test('modal terminal coordinator handles availability loss, recovery, service errors, and listener cleanup', () => {
  const harness = makeCoordinatorHarness()
  const { coordinator, service } = harness
  coordinator.bindWebTerminals(service)
  coordinator.setActive('s1')
  assert.equal(coordinator.snapshot().phase, 'ready')
  harness.setComponent(null)
  assert.equal(coordinator.snapshot().phase, 'unavailable')
  assert.equal(coordinator.snapshot().model, null)
  assert.equal(harness.calls.close.length, 1)
  harness.setComponent(() => null)
  assert.equal(coordinator.snapshot().phase, 'ready')
  assert.equal(harness.calls.view.length, 2)

  harness.setReadable(false)
  assert.equal(coordinator.snapshot().phase, 'unavailable')
  assert.equal(harness.calls.close.length, 2)
  harness.setReadable(true)
  assert.equal(coordinator.snapshot().phase, 'ready')
  assert.equal(harness.calls.view.length, 3)

  const failing = makeCoordinatorHarness({ viewError: true })
  assert.equal(failing.coordinator.ensure('s1'), null)
  assert.equal(failing.coordinator.snapshot().phase, 'unavailable')
  assert.equal(failing.coordinator.snapshot().error, 'unavailable')

  const beforeSlot = harness.slotListenerCount()
  const beforeTheme = harness.themeListenerCount()
  assert.ok(beforeSlot > 0 || beforeTheme >= 0)
  coordinator.dispose()
  assert.equal(harness.slotListenerCount(), 0)
  assert.equal(harness.themeListenerCount(), 0)
  assert.equal(coordinator.snapshot().phase, 'idle')
})

test('modal terminal coordinator wraps retainTabs safely and restores on unload without overwriting outer wrappers', () => {
  const harness = makeCoordinatorHarness({ tabs: [{ sessionId: 's1', tabId: 'side-1', contentId: 'side-c', kind: 'terminal' }] })
  const { coordinator, service, calls } = harness
  const original = service.retainTabs
  const release = coordinator.bindWebTerminals(service)
  assert.notEqual(service.retainTabs, original)
  coordinator.setActive('s1')
  service.retainTabs([{ sessionId: 's1', tabId: 'side-1', contentId: 'side-c', kind: 'terminal' }])
  const retained = calls.retainTabs[calls.retainTabs.length - 1]
  assert.equal(retained.length, 2)
  assert.deepEqual(retained[1], {
    sessionId: 's1', tabId: T.MODAL_TERMINAL_KEY, contentId: T.modalTerminalContentId('s1'), kind: 'terminal',
  })
  coordinator.close()
  service.retainTabs([])
  assert.deepEqual(calls.retainTabs[calls.retainTabs.length - 1], [])
  coordinator.setActive('s1')
  const outer = function outerWrapper(list) { return serviceRetainOriginal(list) }
  const serviceRetainOriginal = service.retainTabs
  service.retainTabs = outer
  release()
  assert.equal(service.retainTabs, outer)
  coordinator.dispose()
  assert.equal(service.retainTabs, outer)
})

test('modal terminal coordinator skips retainTabs when openTabs is unreadable and exposes locale/theme stores', () => {
  const harness = makeCoordinatorHarness({ readable: false })
  const { coordinator, service, calls } = harness
  coordinator.bindWebTerminals(service)
  coordinator.setActive('s1')
  assert.equal(coordinator.snapshot().phase, 'unavailable')
  const before = calls.retainTabs.length
  coordinator.updateRetention()
  assert.equal(calls.retainTabs.length, before)
  coordinator.dispose()
  assert.equal(coordinator.localeT()('new'), 'terminal:new')
  assert.ok(coordinator.themeStore.getSnapshot().fontSizes.terminal)
})

test('isTerminalKeyTarget recognizes modal and sidebar terminal targets safely', () => {
  assert.equal(T.isTerminalKeyTarget(null), false)
  assert.equal(T.isTerminalKeyTarget({}), false)
  assert.equal(T.isTerminalKeyTarget({ closest() { throw new Error('bad') } }), false)
  for (const selector of ['[data-cpa-terminal], [data-sidebar-terminal], .xterm']) {
    assert.equal(T.isTerminalKeyTarget({ closest(seen) { return seen === selector ? {} : null } }), true)
  }
  assert.equal(T.isTerminalKeyTarget({ closest() { return null } }), false)
})

test('ProjectFilesTerminal supplies the native terminal body contract', () => {
  const model = {
    id: 'term-1', state: snapshotStore({ phase: 'connected', writable: true }),
  }
  const element = T.ProjectFilesTerminal({
    model,
    component: (props) => props,
    theme: { active: { colorScheme: 'dark' }, fontSizes: { terminal: 13 }, fontFamilies: { terminal: '' } },
    t: (key) => key,
    restart: () => {},
  })
  assert.equal(typeof element.type, 'function')
  assert.equal(typeof element.props.useTabInfo, 'function')
  assert.equal(typeof element.props.useTerminal, 'function')
  assert.equal(typeof element.props.useTheme, 'function')
  assert.equal(typeof element.props.view, 'function')
  assert.equal(element.props.view('anything'), model)
  assert.equal(element.props.useTerminal('anything', (state) => state.phase), 'connected')
  assert.equal(element.props.useTheme((theme) => theme.active.colorScheme), 'dark')
  const tabInfo = element.props.useTabInfo()
  assert.equal(tabInfo.tab.id, T.MODAL_TERMINAL_KEY)
  assert.equal(tabInfo.tab.visible, true)
})

test('ProjectFilesModal shows terminal view controls and keeps the explorer visible', () => {
  const terminalState = {
    sessionId: 's1', key: T.MODAL_TERMINAL_KEY, contentId: T.modalTerminalContentId('s1'),
    model: { id: 'term-1', state: snapshotStore({ phase: 'connected', writable: true }) },
    available: true, phase: 'ready', error: null,
  }
  const props = {
    state: { open: true, sessionId: 's1', root: '/b/repo', title: 'repo' },
    treeState: { root: '/b/repo', title: 'repo', entries: [], directories: {}, expanded: [], error: null },
    viewerState: { sessionId: 's1', tabs: [], activePath: null, files: {}, wrap: false },
    transport: { status: 'ready' },
    useProjects: (sessionId, selector) => selector({ registered: [], git: [], home: '/home/u' }),
    useModalTerminal: (selector) => selector(terminalState),
    useTheme: (selector) => selector({ active: { colorScheme: 'dark' }, fontSizes: { terminal: 13 }, fontFamilies: { terminal: '' } }),
    terminalT: () => (key) => key,
    getTerminalComponent: () => (bodyProps) => bodyProps,
    view: 'terminal',
    t: tf,
    openProject() {}, close() {}, refresh() {}, toggleDirectory() {}, openFile() {}, closeFile() {},
    setActiveFile() {}, loadMoreFile() {}, reloadFile() {}, setWrap() {}, setMarkdownSource() {},
    openInPreview() {}, canOpenPreview() { return false; },
    renderFactorySlot(name) { return { type: 'tree', name } },
  }
  const element = T.ProjectFilesModal(props)
  const terminal = findNodes(element, (node) => node.props && node.props['data-cpa-terminal'] !== undefined)
  assert.equal(terminal.length, 1)
  assert.equal(terminal[0].props.role, 'region')
  assert.ok(findNodes(element, (node) => node.props && node.props.className === 'dsh-cpa-ide-explorer').length === 1)
  assert.equal(findNodes(element, (node) => node.props && node.props.className === 'dsh-cpa-terminal-hint').length, 1)
  const filesButton = findNodes(element, (node) => node.type === 'button' && textOf(node) === 'files.viewFiles')[0]
  const terminalButton = findNodes(element, (node) => node.type === 'button' && textOf(node) === 'files.viewTerminal')[0]
  assert.equal(filesButton.props['aria-pressed'], false)
  assert.equal(terminalButton.props['aria-pressed'], true)
  const unavailable = T.ProjectFilesModal({
    ...props,
    useModalTerminal: (selector) => selector({ ...terminalState, available: false, phase: 'unavailable', model: null }),
  })
  assert.ok(findNodes(unavailable, (node) => textOf(node) === 'files.terminalUnavailable').length > 0)
})

test('ProjectFilesModal file tree open switches back to the file view', () => {
  const opened = []
  let factory = null
  const props = {
    state: { open: true, sessionId: 's1', root: '/b/repo', title: 'repo' },
    treeState: { root: '/b/repo', title: 'repo', entries: [], directories: {}, expanded: [], error: null },
    viewerState: { sessionId: 's1', tabs: [], activePath: null, files: {}, wrap: false },
    transport: { status: 'ready' },
    useProjects: (sessionId, selector) => selector({ registered: [], git: [], home: '/home/u' }),
    view: 'terminal',
    onViewChange: (next) => opened.push(next),
    t: tf,
    openFile: (path) => opened.push(path),
    renderFactorySlot(name, input) { factory = input; return { type: 'tree', name } },
    openProject() {}, close() {}, refresh() {}, toggleDirectory() {}, closeFile() {}, setActiveFile() {},
    loadMoreFile() {}, reloadFile() {}, setWrap() {}, setMarkdownSource() {}, openInPreview() {},
    canOpenPreview() { return false; },
  }
  T.ProjectFilesModal(props)
  assert.equal(typeof factory.onOpen, 'function')
  factory.onOpen({ path: '/b/repo/a.js', name: 'a.js' })
  assert.deepEqual(opened.slice(0, 2), ['files', '/b/repo/a.js'])
})

test('renderMarkdown delegates Mermaid fences and recursively forwards options', () => {
  const calls = []
  const renderMermaid = (source, key) => {
    calls.push({ source, key })
    return { type: 'mermaid-block', source, key }
  }
  const markdown = '> ```mermaid\n> graph TD\n> A-->B\n> ```\n\n~~~Mermaid extra\npie\n~~~'
  const element = T.renderMarkdown(markdown, 'md', { renderMermaid })
  assert.equal(calls.length, 2)
  assert.equal(calls[0].source, 'graph TD\nA-->B')
  assert.equal(calls[1].source, 'pie')
  assert.notEqual(calls[0].key, calls[1].key)
  const nodes = findNodes(element, (node) => node.type === 'mermaid-block')
  assert.equal(nodes.length, 2)
  const fallback = T.renderMarkdown('```mermaid\ngraph TD\nA-->B\n```', 'md')
  assert.equal(findNodes(fallback, (node) => node.type === 'mermaid-block').length, 0)
  assert.ok(findNodes(fallback, (node) => node.type === 'pre').length >= 1)
})

test('sanitizeMermaidSvg removes active content and unsafe URLs', () => {
  const svg = '<svg><script>alert(1)</script><text onclick="x()">Hi</text>'
    + '<a href="javascript:alert(1)" xlink:href="data:text/html,x">link</a>'
    + '<foreignObject><div>html</div></foreignObject><iframe src="https://x"></iframe>'
    + '<g style="background:url(javascript:x)"></g></svg>'
  const clean = T.sanitizeMermaidSvg(svg)
  assert.doesNotMatch(clean, /<script|<foreignObject|<iframe|onclick|javascript:|data:text\/html|url\(javascript:/i)
  assert.match(clean, /Hi/)
  assert.equal(T.sanitizeMermaidSvg(null), '')
})

test('Mermaid render manager loads once, serializes, sanitizes, limits source, and rejects missing exports', async () => {
  const calls = []
  let loads = 0
  const manager = T.createMermaidRenderManager({
    loadRenderer: async () => {
      loads++
      return {
        async renderMermaidSvg(source, id, colorScheme) {
          calls.push({ source, id, colorScheme })
          await new Promise((resolve) => setImmediate(resolve))
          return '<svg><script>x</script><text>' + source + '</text></svg>'
        },
      }
    },
  })
  const first = manager.render('graph A', 'id-1', 'dark')
  const second = manager.render('graph B', 'id-2', 'light')
  const [a, b] = await Promise.all([first, second])
  assert.equal(loads, 1)
  assert.deepEqual(calls, [
    { source: 'graph A', id: 'id-1', colorScheme: 'dark' },
    { source: 'graph B', id: 'id-2', colorScheme: 'default' },
  ])
  assert.doesNotMatch(a, /<script/i)
  assert.match(b, /graph B/)
  await assert.rejects(() => manager.render('x'.repeat(T.MAX_MERMAID_SOURCE + 1), 'id', 'dark'))
  const missing = T.createMermaidRenderManager({ loadRenderer: async () => ({}) })
  await assert.rejects(() => missing.render('graph', 'id', 'dark'))
})

test('Mermaid block controller drops stale results, cancels, allocates unique IDs, and degrades without render', async () => {
  const states = []
  const resolvers = []
  const controller = T.createMermaidBlockController({
    onState: (value) => { states.push(value) },
    render: (source, id, colorScheme) => new Promise((resolve) => resolvers.push({ resolve, source, id, colorScheme })),
  })
  const first = controller.load('first', 'dark')
  const second = controller.load('second', 'light')
  await new Promise((resolve) => setImmediate(resolve))
  assert.equal(resolvers.length, 2)
  assert.notEqual(resolvers[0].id, resolvers[1].id)
  assert.equal(resolvers[0].colorScheme, 'dark')
  assert.equal(resolvers[1].colorScheme, 'default')
  resolvers[1].resolve('<svg><text>second</text></svg>')
  await second
  resolvers[0].resolve('<svg><text>first</text></svg>')
  await first
  assert.equal(controller.getState().status, 'ready')
  assert.match(controller.getState().svg, /second/)
  controller.cancel()
  const missing = T.createMermaidBlockController({ render: null })
  await missing.load('x', 'default')
  assert.equal(missing.getState().status, 'error')
  assert.equal(missing.getState().error, 'unavailable')
})

test('mermaidElement renders loading, ready, and localized error fallback states', () => {
  const loading = T.mermaidElement({ status: 'loading', source: '', t: tf })
  assert.equal(loading.props.role, 'status')
  assert.match(textOf(loading), /files.mermaidLoading/)
  const ready = T.mermaidElement({ status: 'ready', source: 'x', svg: '<svg><text>ok</text></svg>', t: tf })
  assert.equal(ready.props.role, 'img')
  assert.equal(ready.props['aria-label'], 'files.mermaidLabel')
  assert.match(ready.props.dangerouslySetInnerHTML.__html, /<svg>/)
  const error = T.mermaidElement({ status: 'error', source: 'bad', error: 'secret stack', t: tf })
  assert.equal(findNodes(error, (node) => node.props && node.props.role === 'alert').length, 1)
  assert.match(textOf(error), /files.mermaidError/)
  assert.doesNotMatch(textOf(error), /secret stack/)
  assert.ok(findNodes(error, (node) => node.type === 'pre' && textOf(node).includes('bad')).length === 1)
})

test('ProjectFilesModal wires Mermaid preview only in Markdown preview mode', () => {
  const source = '```mermaid\ngraph TD\nA-->B\n```'
  const viewerState = {
    sessionId: 's1',
    tabs: ['/b/repo/README.md'],
    activePath: '/b/repo/README.md',
    files: {
      '/b/repo/README.md': {
        path: '/b/repo/README.md', name: 'README.md', text: source,
        lines: 4, loading: false, error: null, eof: true, nextOffset: 5, preview: false,
      },
    },
    wrap: false,
    markdownSource: false,
  }
  const base = {
    state: { open: true, sessionId: 's1', root: '/b/repo', title: 'repo' },
    treeState: { root: '/b/repo', title: 'repo', entries: [], directories: {}, expanded: [], error: null },
    viewerState,
    transport: { status: 'ready' },
    useProjects: (sessionId, selector) => selector({ registered: [], git: [], home: '/home/u' }),
    useTheme: (selector) => selector({ active: { colorScheme: 'dark' }, fontSizes: { terminal: 13 }, fontFamilies: { terminal: '' } }),
    renderMermaidSvg: async () => '<svg></svg>',
    t: tf,
    openProject() {}, close() {}, refresh() {}, toggleDirectory() {}, openFile() {}, closeFile() {},
    setActiveFile() {}, loadMoreFile() {}, reloadFile() {}, setWrap() {}, setMarkdownSource() {},
    openInPreview() {}, canOpenPreview() { return false; },
    renderFactorySlot() { return null },
  }
  const preview = T.ProjectFilesModal(base)
  const blocks = findNodes(preview, (node) => node.type === T.MermaidBlock)
  assert.equal(blocks.length, 1)
  assert.equal(blocks[0].props.colorScheme, 'dark')
  assert.equal(typeof blocks[0].props.render, 'function')
  const sourceView = T.ProjectFilesModal({ ...base, viewerState: { ...viewerState, markdownSource: true } })
  assert.equal(findNodes(sourceView, (node) => node.type === T.MermaidBlock).length, 0)
})

test('apply wires the modal terminal coordinator and Mermaid renderer', async () => {
  const fakeTerminalBody = (props) => ({ type: 'terminal-body', props })
  const fixture = makeApplyContext({
    provideOverlay: true,
    provideSidebar: true,
    provideFilesRemote: true,
    provideTerminal: true,
    provideTheme: true,
    terminalComponent: fakeTerminalBody,
    sidebarTabs: [{ sessionId: 's1', tabId: 'side-t', contentId: 'side-c', kind: 'terminal' }],
  })
  try {
    plugin.apply(fixture.ctx)
    const modalReg = fixture.registrations.find((entry) =>
      entry.definition.name === 'shell.overlay' && entry.definition.id === 'cross-project-access.files-modal')
    assert.ok(modalReg)
    const face = modalReg.definition.inject()
    assert.equal(typeof face.useModalTerminal, 'function')
    assert.equal(typeof face.renderMermaidSvg, 'function')
    face.setTerminalActive('s1')
    assert.equal(fixture.terminalCalls.view.length, 1)
    assert.equal(face.useModalTerminal((value) => value).phase, 'ready')
    assert.equal(face.getTerminalComponent(), fakeTerminalBody)
    assert.equal(typeof face.useTheme((value) => value).fontSizes.terminal, 'number')
    fixture.setTheme({ active: { colorScheme: 'light' }, fontSizes: { terminal: 14 }, fontFamilies: { terminal: 'mono' } })
    assert.equal(face.useTheme((value) => value).active.colorScheme, 'light')
    fixture.setTerminalSlotComponent(null)
    assert.equal(face.useModalTerminal((value) => value).phase, 'unavailable')
    assert.ok(fixture.terminalCalls.close.length >= 1)
    face.closeTerminal()
    face.setTerminalActive(null)
  } finally {
    for (const effect of fixture.effects) {
      if (effect.cleanup) effect.cleanup()
    }
  }
})

test('apply lets terminal-target key events bypass the workspace files chord', async () => {
  const doc = installDocument()
  const previousWindow = globalThis.window
  const listeners = []
  globalThis.window = {
    __ModuleLoader__: { load() {} },
    addEventListener(type, listener, capture) { listeners.push({ type, listener, capture }) },
    removeEventListener(type, listener, capture) {},
    frames: [],
  }
  const fixture = makeApplyContext({ provideFilesRemote: true, provideSidebar: true, provideTerminal: true, provideTheme: true })
  try {
    plugin.apply(fixture.ctx)
    const handler = listeners.find((entry) => entry.type === 'keydown' && entry.capture === true)
    assert.ok(handler)
    const target = { closest() { return {} } }
    const makeEvent = (code, ctrlKey) => {
      const event = {
        code, key: code === 'KeyB' ? 'b' : 'p', ctrlKey, metaKey: false, altKey: false, shiftKey: false,
        repeat: false, isComposing: false, defaultPrevented: false, stopped: false, target,
        preventDefault() { event.defaultPrevented = true },
        stopPropagation() { event.stopped = true },
      }
      return event
    }
    const prefix = makeEvent('KeyB', true)
    handler.listener(prefix)
    assert.equal(prefix.defaultPrevented, false)
    const command = makeEvent('KeyP', false)
    handler.listener(command)
    assert.equal(command.defaultPrevented, false)
  } finally {
    doc.restore()
    if (previousWindow === undefined) delete globalThis.window
    else globalThis.window = previousWindow
    for (const effect of fixture.effects) {
      if (effect.cleanup) effect.cleanup()
    }
  }
})

test('isTerminalNewShortcut matches only the locked Ctrl+Backquote gesture', () => {
  const base = {
    code: 'Backquote', ctrlKey: true, metaKey: false, altKey: false, shiftKey: false,
    repeat: false, isComposing: false, defaultPrevented: false,
  }
  assert.equal(T.isTerminalNewShortcut(base), true)
  assert.equal(T.isTerminalNewShortcut({ ...base, repeat: true }), false)
  assert.equal(T.isTerminalNewShortcut({ ...base, code: 'KeyP' }), false)
  assert.equal(T.isTerminalNewShortcut({ ...base, ctrlKey: false }), false)
  assert.equal(T.isTerminalNewShortcut({ ...base, metaKey: true }), false)
  assert.equal(T.isTerminalNewShortcut({ ...base, altKey: true }), false)
  assert.equal(T.isTerminalNewShortcut({ ...base, shiftKey: true }), false)
  assert.equal(T.isTerminalNewShortcut({ ...base, isComposing: true }), false)
  assert.equal(T.isTerminalNewShortcut({ ...base, defaultPrevented: true }), false)
})

test('Ctrl+Backquote opens the modal terminal view, reuses the single terminal, and bypasses terminal targets', async () => {
  const doc = installDocument()
  const previousWindow = globalThis.window
  const listeners = []
  globalThis.window = {
    __ModuleLoader__: { load() {} },
    addEventListener(type, listener, capture) { listeners.push({ type, listener, capture }) },
    removeEventListener() {},
    frames: [],
  }
  const fixture = makeApplyContext({
    provideOverlay: true,
    provideSidebar: true,
    provideFilesRemote: true,
    provideTerminal: true,
    provideTheme: true,
    terminalComponent: (props) => ({ type: 'terminal-body', props }),
    sidebarTabs: [{ sessionId: 's1', tabId: 'side-t', contentId: 'side-c', kind: 'terminal' }],
  })
  try {
    plugin.apply(fixture.ctx)
    const modalReg = fixture.registrations.find((entry) =>
      entry.definition.name === 'shell.overlay' && entry.definition.id === 'cross-project-access.files-modal')
    assert.ok(modalReg)
    const face = modalReg.definition.inject()
    const handler = listeners.find((entry) => entry.type === 'keydown' && entry.capture === true)
    assert.ok(handler)
    const target = { closest() { return {} } }
    const makeEvent = () => {
      const event = {
        code: 'Backquote', ctrlKey: true, metaKey: false, altKey: false, shiftKey: false,
        repeat: false, isComposing: false, defaultPrevented: false, stopped: false, target,
        preventDefault() { event.defaultPrevented = true },
        stopPropagation() { event.stopped = true },
      }
      return event
    }
    const first = makeEvent()
    handler.listener(first)
    assert.equal(first.defaultPrevented, true)
    assert.equal(first.stopped, true)
    let modal = face.useModal((value) => value)
    assert.equal(modal.open, true)
    assert.equal(modal.sessionId, 's1')
    assert.equal(modal.view, 'terminal')
    face.setTerminalActive('s1')
    assert.equal(fixture.terminalCalls.view.length, 1)
    const second = makeEvent()
    handler.listener(second)
    assert.equal(second.defaultPrevented, true)
    assert.equal(second.stopped, true)
    assert.equal(face.useModal((value) => value).open, false)
    assert.equal(face.useModal((value) => value).view, 'files')
    face.setTerminalActive(null)
    assert.equal(fixture.terminalCalls.close.length, 0)
    assert.ok(face.useModalTerminal((value) => value).model !== null)
    assert.equal(fixture.terminalCalls.view.length, 1)
    const third = makeEvent()
    handler.listener(third)
    assert.equal(third.defaultPrevented, true)
    assert.equal(face.useModal((value) => value).open, true)
    assert.equal(face.useModal((value) => value).view, 'terminal')
    face.setTerminalActive('s1')
    assert.equal(fixture.terminalCalls.view.length, 1)
    face.setModalView('files')
    face.setTerminalActive(null)
    assert.equal(face.useModal((value) => value).view, 'files')
    const fourth = makeEvent()
    handler.listener(fourth)
    assert.equal(fourth.defaultPrevented, true)
    assert.equal(face.useModal((value) => value).open, true)
    assert.equal(face.useModal((value) => value).view, 'terminal')
    face.setTerminalActive('s1')
    assert.equal(fixture.terminalCalls.view.length, 1)
    const fifth = makeEvent()
    handler.listener(fifth)
    assert.equal(face.useModal((value) => value).open, false)
    face.setTerminalActive(null)
    assert.equal(fixture.terminalCalls.close.length, 0)
    assert.ok(face.useModalTerminal((value) => value).model !== null)
  } finally {
    doc.restore()
    if (previousWindow === undefined) delete globalThis.window
    else globalThis.window = previousWindow
    for (const effect of fixture.effects) {
      if (effect.cleanup) effect.cleanup()
    }
  }
})

test('clicking a workspace tree file opens the project files modal at that file', async () => {
  const doc = installDocument()
  const fixture = makeApplyContext({
    provideOverlay: true,
    provideSidebar: true,
    provideFilesRemote: true,
    provideTerminal: true,
    provideTheme: true,
  })
  try {
    plugin.apply(fixture.ctx)
    const modalReg = fixture.registrations.find((entry) =>
      entry.definition.name === 'shell.overlay' && entry.definition.id === 'cross-project-access.files-modal')
    assert.ok(modalReg)
    const face = modalReg.definition.inject()
    await waitFor(() => face.useFilesTransport((value) => value).status === 'ready')
    const handler = doc.listeners.find((entry) => entry.type === 'click' && entry.capture === true)
    assert.ok(handler)
    const navigator = {
      getAttribute(name) { return name === 'data-files-root' ? '/a/proj' : null },
    }
    const row = {
      getAttribute(name) { return name === 'data-files-path' ? '/a/proj/src/a.txt' : null },
      closest(selector) { return selector === '[data-files-navigator]' ? navigator : null },
    }
    const target = {
      closest(selector) {
        if (selector === '.dsh-cpa-ide-root') return null
        if (selector === '[data-files-entry="file"][data-files-path]') return row
        return null
      },
    }
    const event = {
      target, button: 0, defaultPrevented: false, stopped: false,
      preventDefault() { event.defaultPrevented = true },
      stopPropagation() { event.stopped = true },
    }
    handler.listener(event)
    assert.equal(event.defaultPrevented, true)
    assert.equal(event.stopped, true)
    const modal = face.useModal((value) => value)
    assert.equal(modal.open, true)
    assert.equal(modal.sessionId, 's1')
    assert.equal(modal.root, '/a/proj')
    assert.equal(modal.title, 'Proj')
    assert.equal(modal.view, 'files')
    const viewer = face.useViewer('s1', (value) => value)
    assert.deepEqual(viewer.tabs, ['/a/proj/src/a.txt'])
    assert.equal(viewer.activePath, '/a/proj/src/a.txt')
    assert.equal(viewer.files['/a/proj/src/a.txt'].name, 'a.txt')
  } finally {
    doc.restore()
    for (const effect of fixture.effects) {
      if (effect.cleanup) effect.cleanup()
    }
  }
})

test('workspaceTreeFileClick ignores modal trees and non-file rows', () => {
  const makeTarget = ({ modal = false, row = true, navigator = true, path = '/a/proj/a.txt' } = {}) => {
    const nav = {
      getAttribute(name) { return name === 'data-files-root' ? '/a/proj' : null },
    }
    const rowNode = row
      ? {
        getAttribute(name) { return name === 'data-files-path' ? path : null },
        closest(selector) { return selector === '[data-files-navigator]' ? (navigator ? nav : null) : null },
      }
      : null
    return {
      target: {
        closest(selector) {
          if (selector === '.dsh-cpa-ide-root') return modal ? {} : null
          if (selector === '[data-files-entry="file"][data-files-path]') return rowNode
          return null
        },
      },
    }
  }
  assert.deepEqual(T.workspaceTreeFileClick(makeTarget()), { path: '/a/proj/a.txt', root: '/a/proj' })
  assert.equal(T.workspaceTreeFileClick(makeTarget({ modal: true })), null)
  assert.equal(T.workspaceTreeFileClick(makeTarget({ row: false })), null)
  assert.equal(T.workspaceTreeFileClick(makeTarget({ navigator: false })), null)
  assert.equal(T.workspaceTreeFileClick(makeTarget({ path: '' })), null)
  assert.equal(T.workspaceTreeFileClick(null), null)
})

test('ProjectFilesModal unmount keeps the terminal process alive and only clears active focus', () => {
  const doc = installDocument()
  const captured = captureEffects()
  const active = []
  let closed = 0
  try {
    T.ProjectFilesModal({
      state: { open: true, sessionId: 's1', root: '/b/repo', title: 'repo' },
      treeState: { root: '/b/repo', title: 'repo', entries: [], directories: {}, expanded: [], error: null },
      viewerState: { sessionId: 's1', tabs: [], activePath: null, files: {}, wrap: false },
      transport: { status: 'ready' },
      useProjects: (sessionId, selector) => selector({ registered: [], git: [], home: '/home/u' }),
      useModalTerminal: (selector) => selector({
        sessionId: null, key: T.MODAL_TERMINAL_KEY, contentId: null, model: null,
        available: false, phase: 'idle', error: null,
      }),
      setTerminalActive: (sessionId) => active.push(sessionId),
      closeTerminal: () => { closed += 1 },
      view: 'terminal',
      t: tf,
      openProject() {}, close() {}, refresh() {}, toggleDirectory() {}, openFile() {}, closeFile() {},
      setActiveFile() {}, loadMoreFile() {}, reloadFile() {}, setWrap() {}, setMarkdownSource() {},
      openInPreview() {}, canOpenPreview() { return false; },
      renderFactorySlot() { return null },
    })
    captured.stop()
    const cleanups = captured.run()
    assert.deepEqual(active, ['s1'])
    for (const cleanup of cleanups) cleanup()
    assert.deepEqual(active, ['s1', null])
    assert.equal(closed, 0)
  } finally {
    captured.stop()
    doc.restore()
  }
})

test('parseWorkspaceFileAddress decodes session/absolute file resources and rejects others', () => {
  assert.deepEqual(T.parseWorkspaceFileAddress(T.sessionFileAddress('s1', '/a/proj/a.txt')), {
    scope: 'session', sessionId: 's1', path: '/a/proj/a.txt',
  })
  assert.deepEqual(T.parseWorkspaceFileAddress('dsh-resource://file/absolute/home/u/a.txt'), {
    scope: 'absolute', path: '/home/u/a.txt',
  })
  assert.deepEqual(T.parseWorkspaceFileAddress('dsh-resource://file/absolute/C:/x/y.txt'), {
    scope: 'absolute', path: 'C:/x/y.txt',
  })
  assert.deepEqual(T.parseWorkspaceFileAddress('dsh-resource://file/absolute//server/share/a.txt'), {
    scope: 'absolute', path: '//server/share/a.txt',
  })
  assert.equal(T.parseWorkspaceFileAddress('dsh-resource://plan/session/s1/x'), null)
  assert.equal(T.parseWorkspaceFileAddress('dsh-resource://file/session/s1'), null)
  assert.equal(T.parseWorkspaceFileAddress('dsh-resource://file/session/s1/%E0%A4%A'), null)
  assert.equal(T.parseWorkspaceFileAddress(null), null)
})

test('workspace tab openResourceIn opens file resources in the dialog and forwards other resources', async () => {
  const fixture = makeApplyContext({
    provideOverlay: true,
    provideSidebar: true,
    provideFilesRemote: true,
  })
  try {
    plugin.apply(fixture.ctx)
    const modalReg = fixture.registrations.find((entry) =>
      entry.definition.name === 'shell.overlay' && entry.definition.id === 'cross-project-access.files-modal')
    assert.ok(modalReg)
    const face = modalReg.definition.inject()
    await waitFor(() => face.useFilesTransport((value) => value).status === 'ready')
    const service = fixture.remotes.sidebarRight
    assert.notEqual(service.openResourceIn, undefined)
    service.openResourceIn('s1', T.sessionFileAddress('s1', '/a/proj/src/b.js'))
    let modal = face.useModal((value) => value)
    assert.equal(modal.open, true)
    assert.equal(modal.sessionId, 's1')
    assert.equal(modal.root, '/a/proj')
    assert.equal(modal.view, 'files')
    let viewer = face.useViewer('s1', (value) => value)
    assert.deepEqual(viewer.tabs, ['/a/proj/src/b.js'])
    assert.equal(viewer.activePath, '/a/proj/src/b.js')
    assert.equal(fixture.resourceCalls.openIn.length, 0)
    service.openResourceIn('s1', 'dsh-resource://plan/session/s1/plan')
    assert.equal(fixture.resourceCalls.openIn.length, 1)
    service.openResourceIn('s1', T.sessionFileAddress('s1', 'src/c.js'))
    viewer = face.useViewer('s1', (value) => value)
    assert.equal(viewer.activePath, '/a/proj/src/c.js')
    assert.equal(fixture.resourceCalls.openIn.length, 1)
    service.openResourceIn('s1', 'dsh-resource://file/absolute/a/proj/src/d.js')
    viewer = face.useViewer('s1', (value) => value)
    assert.equal(viewer.activePath, '/a/proj/src/d.js')
    assert.equal(fixture.resourceCalls.openIn.length, 1)
  } finally {
    for (const effect of fixture.effects) {
      if (effect.cleanup) effect.cleanup()
    }
  }
})

test('parseChangeReviewAddress decodes changes-review resources and rejects malformed addresses', () => {
  assert.deepEqual(T.parseChangeReviewAddress('dsh-resource://changes-review/session/s1/12/3'), {
    sessionId: 's1', seq: 12, turn: 3,
  })
  assert.deepEqual(T.parseChangeReviewAddress('dsh-resource://changes-review/session/s%201/0/1?x=1'), {
    sessionId: 's 1', seq: 0, turn: 1,
  })
  assert.equal(T.parseChangeReviewAddress('dsh-resource://changes-review/session/s1/12'), null)
  assert.equal(T.parseChangeReviewAddress('dsh-resource://changes-review/session/s1/x/3'), null)
  assert.equal(T.parseChangeReviewAddress('dsh-resource://changes-review/session/s1/12/0'), null)
  assert.equal(T.parseChangeReviewAddress('dsh-resource://changes-review/session/%E0%A4%A/1/2'), null)
  assert.equal(T.parseChangeReviewAddress('dsh-resource://file/session/s1/a'), null)
  assert.equal(T.parseChangeReviewAddress(null), null)
})

test('change review manager loads summary and diff, switches files, reloads, and reports errors', async () => {
  const calls = []
  let fail = false
  const manager = T.createChangeReviewManager({
    fetchJson: async (url) => {
      calls.push(url)
      if (fail) throw new Error('network failed')
      if (url.startsWith('api/changes.summary?')) {
        return { cwd: '/a/proj', files: [{ path: 'a.js', display: 'a.js' }, { path: 'b.js', display: 'b.js' }] }
      }
      const params = new URL(url, 'https://example.test/').searchParams
      const index = Number(params.get('index'))
      return {
        kind: 'text', path: index === 0 ? 'a.js' : 'b.js', display: index === 0 ? 'a.js' : 'b.js',
        before: true, after: true, coarse: false,
        hunks: [{ oldStart: 1, oldLines: 1, newStart: 1, newLines: 1, lines: ['-old' + index, '+new' + index] }],
      }
    },
  })
  manager.open('s1', 5, 2, 0)
  await waitFor(() => manager.store.get().diffStatus === 'ready')
  assert.equal(manager.store.get().status, 'ready')
  assert.equal(manager.store.get().summary.files.length, 2)
  assert.equal(manager.store.get().wrap, true)
  manager.toggleWrap()
  assert.equal(manager.store.get().wrap, false)
  manager.toggleWrap()
  assert.equal(manager.store.get().wrap, true)
  assert.equal(calls[0], 'api/changes.summary?sessionId=s1&seq=5')
  assert.equal(calls[1], 'api/changes.diff?sessionId=s1&seq=5&index=0')
  manager.select(1)
  await waitFor(() => manager.store.get().index === 1 && manager.store.get().diffStatus === 'ready')
  assert.equal(calls[calls.length - 1], 'api/changes.diff?sessionId=s1&seq=5&index=1')
  assert.match(manager.store.get().diff.hunks[0].lines[1], /new1/)
  manager.reload()
  await waitFor(() => manager.store.get().diffStatus === 'ready')
  assert.equal(calls[calls.length - 2], 'api/changes.summary?sessionId=s1&seq=5')
  manager.close()
  assert.equal(manager.store.get().status, 'idle')
  assert.equal(manager.store.get().wrap, true)
  fail = true
  manager.open('s1', 5, 2, 0)
  await waitFor(() => manager.store.get().status === 'error')
  assert.equal(manager.store.get().diffStatus, 'idle')
  manager.dispose()
})

test('ChangeReviewPanel renders loading, error, binary, oversized, and unified diff rows', () => {
  const base = {
    sessionId: 's1', seq: 5, turn: 2, index: 0,
    summary: { files: [{ path: 'a.js', display: 'a.js' }, { path: 'b.js', display: 'b.js' }] },
    status: 'ready', diffStatus: 'ready', wrap: true,
    diff: {
      kind: 'text', path: 'a.js', display: 'a.js',
      hunks: [{ oldStart: 3, oldLines: 2, newStart: 3, newLines: 2, lines: [' context', '-old', '+new'] }],
    },
  }
  const element = T.ChangeReviewPanel({ state: base, t: tf, onSelect() {}, onClose() {} })
  assert.ok(findNodes(element, (node) => node.props && node.props['data-cpa-review'] !== undefined).length === 1)
  assert.match(textOf(element), /files.reviewTitle/)
  assert.match(textOf(element), /files.reviewOld/)
  assert.match(textOf(element), /files.reviewNew/)
  assert.match(textOf(element), /@@ -3,2 \+3,2 @@/)
  assert.equal(findNodes(element, (node) => node.props && node.props.className === 'dsh-cpa-diff-split-row').length, 2)
  assert.equal(findNodes(element, (node) => node.props && node.props.className === 'dsh-cpa-diff-split-cell dsh-cpa-diff-del').length, 1)
  assert.equal(findNodes(element, (node) => node.props && node.props.className === 'dsh-cpa-diff-split-cell dsh-cpa-diff-add').length, 1)
  assert.match(textOf(element), /new/)
  const wrapButton = findNodes(element, (node) => node.type === 'button' && node.props['aria-label'] === 'files.reviewWrap')[0]
  assert.ok(wrapButton)
  assert.equal(wrapButton.props['aria-pressed'], true)
  assert.equal(findNodes(element, (node) => node.props && node.props.className === 'dsh-cpa-review-body dsh-cpa-review-wrap').length, 1)
  const unwrapped = T.ChangeReviewPanel({ state: { ...base, wrap: false }, t: tf })
  assert.equal(findNodes(unwrapped, (node) => node.props && node.props.className === 'dsh-cpa-review-body dsh-cpa-review-wrap').length, 0)
  assert.equal(findNodes(unwrapped, (node) => node.type === 'button' && node.props['aria-label'] === 'files.reviewWrap')[0].props['aria-pressed'], false)
  const loading = T.ChangeReviewPanel({ state: { ...base, status: 'loading' }, t: tf })
  assert.match(textOf(loading), /files.reviewLoading/)
  const error = T.ChangeReviewPanel({ state: { ...base, diffStatus: 'error' }, t: tf })
  assert.match(textOf(error), /files.reviewError/)
  const binary = T.ChangeReviewPanel({ state: { ...base, diff: { kind: 'binary' } }, t: tf })
  assert.match(textOf(binary), /files.reviewBinary/)
  const oversized = T.ChangeReviewPanel({ state: { ...base, diff: { kind: 'oversized' } }, t: tf })
  assert.match(textOf(oversized), /files.reviewOversized/)
})

test('sidebarRight.openResource opens chat file links and renders change reviews in the diff tree view', async () => {
  const previousFetch = globalThis.fetch
  const fetchCalls = []
  globalThis.fetch = async (url) => {
    fetchCalls.push(String(url))
    if (String(url).startsWith('api/changes.summary?')) {
      return {
        ok: true,
        async json() {
          return {
            cwd: '/a/proj',
            files: [{ path: 'src/a.js', display: 'src/a.js', added: 1, deleted: 1 }],
          }
        },
      }
    }
    return {
      ok: true,
      async json() {
        return {
          kind: 'text', path: 'src/a.js', display: 'src/a.js',
          hunks: [{ oldStart: 1, oldLines: 1, newStart: 1, newLines: 1, lines: ['-old', '+new'] }],
        }
      },
    }
  }
  const fixture = makeApplyContext({
    provideOverlay: true,
    provideSidebar: true,
    provideFilesRemote: true,
  })
  try {
    plugin.apply(fixture.ctx)
    const modalReg = fixture.registrations.find((entry) =>
      entry.definition.name === 'shell.overlay' && entry.definition.id === 'cross-project-access.files-modal')
    assert.ok(modalReg)
    const face = modalReg.definition.inject()
    await waitFor(() => face.useFilesTransport((value) => value).status === 'ready')
    const service = fixture.remotes.sidebarRight
    service.openResource(T.sessionFileAddress('s1', '/a/proj/src/e.js'))
    let modal = face.useModal((value) => value)
    assert.equal(modal.open, true)
    assert.equal(modal.root, '/a/proj')
    assert.equal(face.useViewer('s1', (value) => value).activePath, '/a/proj/src/e.js')
    assert.equal(fixture.resourceCalls.open.length, 0)
    assert.equal(face.openInPreview('s1', '/a/proj/src/e.js'), true)
    assert.equal(fixture.resourceCalls.open.length, 1)
    service.openResource('dsh-resource://changes-review/session/s1/7/2', { params: { index: 0 } })
    modal = face.useModal((value) => value)
    assert.equal(modal.open, true)
    assert.equal(modal.view, 'diff')
    assert.equal(modal.root, '/a/proj')
    await waitFor(() => {
      const review = face.useChangeReview((value) => value)
      return review.status === 'ready' && review.diffStatus === 'ready'
    })
    const review = face.useChangeReview((value) => value)
    assert.equal(review.sessionId, 's1')
    assert.equal(review.seq, 7)
    assert.equal(review.turn, 2)
    assert.equal(review.summary.files[0].path, 'src/a.js')
    assert.equal(review.diff.kind, 'text')
    assert.equal(face.useGitDiff((value) => value).status, 'idle')
    assert.equal(fixture.resourceCalls.open.length, 1)
    assert.ok(fetchCalls.some((url) => url.startsWith('api/changes.summary?sessionId=s1&seq=7')))
    service.openResource('dsh-resource://plan/session/s1/plan')
    assert.equal(fixture.resourceCalls.open.length, 2)
  } finally {
    globalThis.fetch = previousFetch
    for (const effect of fixture.effects) {
      if (effect.cleanup) effect.cleanup()
    }
  }
})

test('ProjectFilesModal renders an active turn review as the diff view tree', () => {
  const review = {
    sessionId: 's1', seq: 5, turn: 2, index: 0, status: 'ready', diffStatus: 'ready', wrap: true,
    treeVisible: true, collapsed: [],
    summary: { files: [{ path: 'src/a.js', display: 'src/a.js', added: 1, deleted: 1 }] },
    diff: {
      kind: 'text', hunks: [{ oldStart: 1, oldLines: 1, newStart: 1, newLines: 1, lines: ['-old', '+new'] }],
    },
  }
  const element = T.ProjectFilesModal({
    state: { open: true, sessionId: 's1', root: '/a/proj', title: 'Proj', view: 'diff' },
    treeState: { root: '/a/proj', title: 'Proj', entries: [], directories: {}, expanded: [], error: null },
    viewerState: { sessionId: 's1', tabs: [], activePath: null, files: {}, wrap: false },
    transport: { status: 'ready' },
    useProjects: (sessionId, selector) => selector({ registered: [], git: [], home: '/home/u' }),
    useChangeReview: (selector) => selector(review),
    view: 'diff',
    closeChangeReview() {},
    selectChangeReviewIndex() {},
    toggleChangeReviewWrap() {},
    toggleChangeReviewTree() {},
    toggleChangeReviewDir() {},
    refreshChangeReview() {},
    t: tf,
    openProject() {}, close() {}, refresh() {}, toggleDirectory() {}, openFile() {}, closeFile() {},
    setActiveFile() {}, loadMoreFile() {}, reloadFile() {}, setWrap() {}, setMarkdownSource() {},
    openInPreview() {}, canOpenPreview() { return false; },
    renderFactorySlot() { return null },
  })
  assert.equal(findNodes(element, (node) => node.type === T.GitDiffPanel).length, 1)
  assert.equal(findNodes(element, (node) => node.type === T.GitDiffTree).length, 1)
  assert.equal(findNodes(element, (node) => node.type === T.ChangeReviewPanel).length, 0)
  assert.equal(findNodes(element, (node) => node.props && node.props.className === 'dsh-cpa-ide-editor').length, 0)
  assert.equal(findNodes(element, (node) => node.props && node.props.className === 'dsh-cpa-ide-explorer').length, 1)
  assert.equal(findNodes(element, (node) => node.props && node.props['data-window-drag-exclude'] === '').length, 2)
})

test('splitReviewHunkRows aligns deletions with additions beside context lines', () => {
  const rows = T.splitReviewHunkRows({
    oldStart: 10, oldLines: 4, newStart: 10, newLines: 3,
    lines: [' same', '-old-a', '-old-b', '+new-a'],
  })
  assert.equal(rows.length, 3)
  assert.deepEqual(rows[0], {
    left: { no: 10, text: 'same', kind: 'context' },
    right: { no: 10, text: 'same', kind: 'context' },
  })
  assert.deepEqual(rows[1], {
    left: { no: 11, text: 'old-a', kind: 'del' },
    right: { no: 11, text: 'new-a', kind: 'add' },
  })
  assert.deepEqual(rows[2], {
    left: { no: 12, text: 'old-b', kind: 'del' },
    right: null,
  })
})

test('git diff manager loads local changes, selects files, toggles wrap/tree, reloads, and reports errors', async () => {
  const calls = []
  let fail = false
  const manager = T.createGitDiffManager({
    loadDiff: async (sessionId, signal) => {
      calls.push({ sessionId, aborted: signal ? false : true })
      if (fail) throw new Error('git unavailable')
      return {
        base: 'HEAD', omitted: 0,
        files: [
          { path: 'src/a.js', status: 'modified', additions: 2, deletions: 1, binary: false, untracked: false, oversized: false, hunks: [] },
          { path: 'src/b.js', status: 'added', additions: 3, deletions: 0, binary: false, untracked: true, oversized: false, hunks: [] },
        ],
      }
    },
  })
  manager.load('s1')
  await waitFor(() => manager.store.get().status === 'ready')
  assert.equal(manager.store.get().selectedPath, 'src/a.js')
  assert.equal(manager.store.get().files.length, 2)
  assert.equal(calls[0].sessionId, 's1')
  manager.select('src/b.js')
  assert.equal(manager.store.get().selectedPath, 'src/b.js')
  manager.toggleWrap()
  assert.equal(manager.store.get().wrap, false)
  manager.toggleDir('src')
  assert.deepEqual(manager.store.get().collapsed, ['src'])
  manager.toggleDir('src')
  assert.deepEqual(manager.store.get().collapsed, [])
  manager.toggleTree()
  assert.equal(manager.store.get().treeVisible, false)
  manager.toggleTree()
  assert.equal(manager.store.get().treeVisible, true)
  manager.reload()
  await waitFor(() => manager.store.get().status === 'ready')
  assert.equal(calls.length, 2)
  assert.equal(manager.store.get().selectedPath, 'src/b.js')
  manager.clear()
  assert.equal(manager.store.get().status, 'idle')
  assert.equal(manager.store.get().wrap, true)
  assert.equal(manager.store.get().treeVisible, true)
  assert.deepEqual(manager.store.get().collapsed, [])
  fail = true
  manager.load('s1')
  await waitFor(() => manager.store.get().status === 'error')
  assert.equal(manager.store.get().files.length, 0)
  assert.equal(manager.store.get().error, 'git unavailable')
  manager.dispose()
})

test('GitDiffPanel renders loading, error, empty, binary, and two-column diff states', () => {
  const base = {
    sessionId: 's1', status: 'ready', omitted: 0, selectedPath: 'a.js', wrap: true, treeVisible: true,
    files: [{
      path: 'a.js', status: 'modified', additions: 1, deletions: 1, binary: false, untracked: false, oversized: false,
      hunks: [{ oldStart: 1, oldLines: 1, newStart: 1, newLines: 1, lines: ['-old', '+new'] }],
    }],
  }
  const element = T.GitDiffPanel({ state: base, t: tf, onToggleWrap() {}, onToggleTree() {} })
  assert.equal(findNodes(element, (node) => node.props && node.props['data-cpa-git-diff'] !== undefined).length, 1)
  assert.match(textOf(element), /a\.js/)
  assert.equal(findNodes(element, (node) => node.props && node.props.className === 'dsh-cpa-diff-split-row').length, 1)
  const wrapButton = findNodes(element, (node) => node.type === 'button' && node.props['aria-label'] === 'files.reviewWrap')[0]
  assert.equal(wrapButton.props['aria-pressed'], true)
  const treeButton = findNodes(element, (node) => node.type === 'button' && node.props['aria-label'] === 'files.diffToggleTree')[0]
  assert.equal(treeButton.props['aria-pressed'], true)
  const loading = T.GitDiffPanel({ state: { ...base, status: 'loading' }, t: tf })
  assert.match(textOf(loading), /files.diffLoading/)
  const error = T.GitDiffPanel({ state: { ...base, status: 'error' }, t: tf })
  assert.match(textOf(error), /files.diffError/)
  const notRepo = T.GitDiffPanel({ state: { ...base, status: 'error', error: 'forgePanel/not-a-checkout' }, t: tf })
  assert.match(textOf(notRepo), /files.diffNotRepo/)
  const tooLarge = T.GitDiffPanel({ state: { ...base, status: 'error', error: 'forgePanel/diff-too-large' }, t: tf })
  assert.match(textOf(tooLarge), /files.diffTooLarge/)
  const unavailable = T.GitDiffPanel({ state: { ...base, status: 'error', error: 'git-diff-unavailable' }, t: tf })
  assert.match(textOf(unavailable), /files.diffUnavailable/)
  const empty = T.GitDiffPanel({ state: { ...base, files: [], selectedPath: null }, t: tf })
  assert.match(textOf(empty), /files.diffEmpty/)
  const binary = T.GitDiffPanel({
    state: { ...base, files: [{ ...base.files[0], binary: true, hunks: [] }] }, t: tf,
  })
  assert.match(textOf(binary), /files.reviewBinary/)
  const unwrapped = T.GitDiffPanel({ state: { ...base, wrap: false }, t: tf })
  assert.equal(findNodes(unwrapped, (node) => node.props && node.props.className === 'dsh-cpa-review-body dsh-cpa-review-wrap').length, 0)
})

test('GitDiffTree lists changed files with statuses, counts, and selection', () => {
  const selected = []
  const state = {
    sessionId: 's1', status: 'ready', omitted: 0, selectedPath: 'src/a.js', wrap: true, treeVisible: true,
    files: [
      { path: 'src/a.js', status: 'modified', additions: 2, deletions: 1, binary: false, untracked: false, hunks: [] },
      { path: 'src/b.js', status: 'added', additions: 3, deletions: 0, binary: false, untracked: true, hunks: [] },
      { path: 'src/c.js', status: 'deleted', additions: 0, deletions: 4, binary: false, untracked: false, hunks: [] },
      { path: 'src/bin.dat', status: 'modified', additions: 0, deletions: 0, binary: true, untracked: false, hunks: [] },
    ],
  }
  const toggled = []
  const element = T.GitDiffTree({
    state, t: tf, onSelect: (path) => selected.push(path), onToggleDir: (path) => toggled.push(path),
  })
  assert.equal(findNodes(element, (node) => node.props && node.props.role === 'treeitem').length, 5)
  assert.match(textOf(element), /\+2/)
  assert.match(textOf(element), /−1/)
  assert.match(textOf(element), /bin/)
  assert.equal(findNodes(element, (node) => node.props && node.props['aria-selected'] === true).length, 1)
  const dirRow = findNodes(element, (node) => node.type === 'button' && node.props.title === 'src')[0]
  assert.equal(dirRow.props['aria-expanded'], true)
  dirRow.props.onClick()
  assert.deepEqual(toggled, ['src'])
  const bButton = findNodes(element, (node) => node.type === 'button' && node.props.title === 'src/b.js')[0]
  bButton.props.onClick()
  assert.deepEqual(selected, ['src/b.js'])
  const collapsed = T.GitDiffTree({
    state: { ...state, collapsed: ['src'] }, t: tf, onSelect: () => {}, onToggleDir: () => {},
  })
  assert.match(textOf(collapsed), /src\//)
  assert.doesNotMatch(textOf(collapsed), /a\.js/)
  assert.equal(findNodes(collapsed, (node) => node.type === 'button' && node.props.title === 'src')[0].props['aria-expanded'], false)
  const loading = T.GitDiffTree({ state: { ...state, status: 'loading' }, t: tf })
  assert.match(textOf(loading), /files.diffLoading/)
  const empty = T.GitDiffTree({ state: { ...state, files: [], selectedPath: null }, t: tf })
  assert.match(textOf(empty), /files.diffEmpty/)
})

test('ProjectFilesModal renders the git diff view and toggles the changed-files tree', () => {
  const gitDiff = {
    sessionId: 's1', status: 'ready', omitted: 0, selectedPath: 'src/a.js', wrap: true, treeVisible: true,
    files: [{
      path: 'src/a.js', status: 'modified', additions: 1, deletions: 1, binary: false, untracked: false, oversized: false,
      hunks: [{ oldStart: 1, oldLines: 1, newStart: 1, newLines: 1, lines: ['-old', '+new'] }],
    }],
  }
  const base = {
    state: { open: true, sessionId: 's1', root: '/a/proj', title: 'Proj', view: 'diff' },
    treeState: { root: '/a/proj', title: 'Proj', entries: [], directories: {}, expanded: [], error: null },
    viewerState: { sessionId: 's1', tabs: [], activePath: null, files: {}, wrap: false },
    transport: { status: 'ready' },
    useProjects: (sessionId, selector) => selector({ registered: [], git: [], home: '/home/u' }),
    useGitDiff: (selector) => selector(gitDiff),
    loadGitDiff() {}, refreshGitDiff() {}, selectGitDiffFile() {}, toggleGitDiffDir() {},
    toggleGitDiffWrap() {}, toggleGitDiffTree() {},
    view: 'diff',
    t: tf,
    openProject() {}, close() {}, refresh() {}, toggleDirectory() {}, openFile() {}, closeFile() {},
    setActiveFile() {}, loadMoreFile() {}, reloadFile() {}, setWrap() {}, setMarkdownSource() {},
    openInPreview() {}, canOpenPreview() { return false; },
    renderFactorySlot() { return { type: 'normal-tree' } },
  }
  const element = T.ProjectFilesModal(base)
  assert.equal(findNodes(element, (node) => node.type === T.GitDiffPanel).length, 1)
  assert.equal(findNodes(element, (node) => node.type === T.GitDiffTree).length, 1)
  assert.equal(findNodes(element, (node) => node.type === 'normal-tree').length, 0)
  const diffButton = findNodes(element, (node) => node.type === 'button' && node.props['aria-label'] === 'files.gitDiff')[0]
  assert.equal(diffButton.props['aria-pressed'], true)
  const withoutTree = T.ProjectFilesModal({
    ...base,
    useGitDiff: (selector) => selector({ ...gitDiff, treeVisible: false }),
  })
  assert.equal(findNodes(withoutTree, (node) => node.type === T.GitDiffTree).length, 0)
  assert.equal(findNodes(withoutTree, (node) => node.type === 'normal-tree').length, 1)
})

test('apply loads local git changes for the diff view through forgePanel.localDiff', async () => {
  const calls = []
  const fixture = makeApplyContext({
    provideOverlay: true,
    provideSidebar: true,
    provideFilesRemote: true,
  })
  fixture.ctx.remote.forgePanel = {
    async localDiff(sessionId, scope, signal) {
      calls.push({ sessionId, scope, hasSignal: signal !== undefined })
      return {
        ok: true,
        value: {
          base: 'HEAD', omitted: 0,
          files: [{
            path: 'src/a.js', status: 'modified', additions: 1, deletions: 1,
            binary: false, untracked: false, oversized: false,
            hunks: [{ oldStart: 1, oldLines: 1, newStart: 1, newLines: 1, lines: ['-old', '+new'] }],
          }],
        },
      }
    },
  }
  try {
    plugin.apply(fixture.ctx)
    const modalReg = fixture.registrations.find((entry) =>
      entry.definition.name === 'shell.overlay' && entry.definition.id === 'cross-project-access.files-modal')
    assert.ok(modalReg)
    const face = modalReg.definition.inject()
    face.openProject('s1', '/a/proj', 'Proj')
    face.setModalView('diff')
    assert.equal(face.useModal((value) => value).view, 'diff')
    face.loadGitDiff('s1')
    await waitFor(() => face.useGitDiff((value) => value).status === 'ready')
    const diff = face.useGitDiff((value) => value)
    assert.equal(diff.files[0].path, 'src/a.js')
    assert.equal(diff.selectedPath, 'src/a.js')
    assert.deepEqual(calls[0], { sessionId: 's1', scope: { kind: 'uncommitted' }, hasSignal: true })
    face.selectGitDiffFile('src/a.js')
    face.toggleGitDiffWrap()
    assert.equal(face.useGitDiff((value) => value).wrap, false)
    face.toggleGitDiffTree()
    assert.equal(face.useGitDiff((value) => value).treeVisible, false)
    face.toggleGitDiffDir('src')
    assert.deepEqual(face.useGitDiff((value) => value).collapsed, ['src'])
  } finally {
    for (const effect of fixture.effects) {
      if (effect.cleanup) effect.cleanup()
    }
  }
})

test('GitDiffTree groups nested paths into folders with counts and collapses them', () => {
  const state = {
    sessionId: 's1', status: 'ready', omitted: 0, selectedPath: null, wrap: true, treeVisible: true,
    collapsed: [], error: null,
    files: [
      { path: 'README.md', status: 'modified', additions: 1, deletions: 0, binary: false, untracked: false, hunks: [] },
      { path: 'src/a.js', status: 'modified', additions: 2, deletions: 1, binary: false, untracked: false, hunks: [] },
      { path: 'src/nested/b.js', status: 'added', additions: 3, deletions: 0, binary: false, untracked: false, hunks: [] },
    ],
  }
  const toggled = []
  const tree = T.buildGitDiffTree(state.files)
  assert.equal(tree.count, 3)
  assert.equal(tree.dirs.get('src').count, 2)
  assert.equal(tree.dirs.get('src').dirs.get('nested').count, 1)
  const element = T.GitDiffTree({ state, t: tf, onSelect() {}, onToggleDir: (path) => toggled.push(path) })
  assert.equal(findNodes(element, (node) => node.props && node.props.role === 'treeitem').length, 5)
  const src = findNodes(element, (node) => node.type === 'button' && node.props.title === 'src')[0]
  assert.equal(src.props['aria-expanded'], true)
  assert.match(textOf(element), /nested\//)
  src.props.onClick()
  assert.deepEqual(toggled, ['src'])
})

