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
