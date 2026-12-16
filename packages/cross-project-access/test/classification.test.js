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

test('client factory exports the required services and path helpers', () => {
  assert.equal(captured.id, '@eomecon/dsh-cross-project-access')
  assert.deepEqual(plugin.inject, ['slots', 'locale', 'sessions', 'workspaces', 'remote'])
  for (const name of [
    'normalizeAbsolute',
    'parentOf',
    'isWithin',
    'pathKey',
    'matchWorkspace',
    'abbreviatePath',
  ]) {
    assert.equal(typeof T[name], 'function', `missing __testing.${name}`)
  }
})

test('normalizeAbsolute handles POSIX, drive, UNC, dot segments, and duplicate separators', () => {
  assert.equal(T.normalizeAbsolute('/a/./b/../c//'), '/a/c')
  assert.equal(T.normalizeAbsolute('C:/Repo/Sub/../Proj/'), 'C:\\Repo\\Proj')
  assert.equal(T.normalizeAbsolute('\\\\Server\\Share\\Dir\\..\\x'), '\\\\Server\\Share\\x')
  assert.equal(T.normalizeAbsolute('relative/path'), 'relative/path')
})

test('parentOf stops at POSIX, drive, and UNC roots', () => {
  assert.equal(T.parentOf('/a/b'), '/a')
  assert.equal(T.parentOf('/'), '/')
  assert.equal(T.parentOf('C:\\'), 'C:\\')
  assert.equal(T.parentOf('C:\\a\\b'), 'C:\\a')
  assert.equal(T.parentOf('\\\\server\\share\\dir'), '\\\\server\\share')
  assert.equal(T.parentOf('\\\\server\\share\\'), '\\\\server\\share\\')
})

test('isWithin and pathKey follow segment boundaries and Windows case folding', () => {
  assert.equal(T.isWithin('/a/proj', '/a/proj'), true)
  assert.equal(T.isWithin('/a/proj', '/a/proj/x'), true)
  assert.equal(T.isWithin('/a/proj', '/a/proj2'), false)
  assert.equal(T.isWithin('C:\\Repo\\Proj', 'c:\\repo\\proj\\X', 'win32'), true)
  assert.equal(T.pathKey('C:\\Repo\\X', 'win32'), 'c:\\repo\\x')
  assert.equal(T.pathKey('/A/./b/../X', 'posix'), '/A/X')
})

test('matchWorkspace prefers the longest prefix and excludes the current workspace', () => {
  const workspaces = [
    { workspaceId: 'w-outer', path: '/a/proj', title: 'Outer', sessionIds: ['s1'] },
    { workspaceId: 'w-inner', path: '/a/proj/pkg', title: 'Inner', sessionIds: [] },
    { workspaceId: 'w-other', path: '/a/proj2', title: 'Other', sessionIds: [] },
  ]
  assert.equal(T.matchWorkspace('/a/proj/pkg/x', workspaces, undefined)?.workspaceId, 'w-inner')
  assert.equal(T.matchWorkspace('/a/proj/x', workspaces, 'w-outer'), undefined)
  assert.equal(T.matchWorkspace('/a/proj/pkg/x', workspaces, 'w-outer')?.workspaceId, 'w-inner')
  assert.equal(T.matchWorkspace('/a/proj2', workspaces, undefined)?.workspaceId, 'w-other')
  assert.equal(T.matchWorkspace('/a/proj3/x', workspaces, undefined), undefined)
})

test('abbreviatePath uses the Host home only for paths inside it', () => {
  assert.equal(T.abbreviatePath('/home/u/proj/x', '/home/u'), '~/proj/x')
  assert.equal(T.abbreviatePath('/home/u', '/home/u'), '~')
  assert.equal(T.abbreviatePath('/home/user/x', '/home/u'), '/home/user/x')
  assert.equal(T.abbreviatePath('/home/u2/x', '/home/u'), '/home/u2/x')
  assert.equal(T.abbreviatePath('/home/u/x', undefined), '/home/u/x')
})

test('client factory exposes the classifier helpers in __testing', () => {
  for (const name of ['splitByWorkspace', 'discoverGitRoot', 'resolvePending', 'mapLimit']) {
    assert.equal(typeof T[name], 'function', `missing __testing.${name}`)
  }
})

test('splitByWorkspace groups registered matches, upgrades access, and keeps pending order', () => {
  const workspaces = [
    { workspaceId: 'w-current', path: '/a/proj', title: 'Current', sessionIds: ['s1'] },
    { workspaceId: 'w-lib', path: '/b/lib', title: 'Lib', sessionIds: [] },
  ]
  const result = T.splitByWorkspace([
    { path: '/b/lib/a.js', access: 'read' },
    { path: '/c/solo/a.js', access: 'read' },
    { path: '/b/lib/b.js', access: 'write' },
    { path: '/c/solo/b.js', access: 'write' },
    { path: oddEntry(), access: 'read' },
    { path: '/d/ignore', access: 'delete' },
  ], workspaces, 'w-current')
  assert.deepEqual(result.registered, [
    { workspaceId: 'w-lib', title: 'Lib', root: '/b/lib', access: 'write' },
  ])
  assert.deepEqual(result.pending, [
    { path: '/c/solo/a.js', access: 'read' },
    { path: '/c/solo/b.js', access: 'write' },
  ])
})

function oddEntry() {
  return { toString() { return '/c/odd' } }
}

function dirListing(path, names) {
  return { ok: true, value: { path, entries: names.map((name) => ({ name, path: `${path}/${name}`, hidden: name.startsWith('.') })) } }
}

test('discoverGitRoot finds a .git directory walking through a file path', async () => {
  const picker = {
    async list(candidate) {
      if (candidate === '/b/repo/src/a.js') return { ok: false, error: { code: 'directory-picker/unreadable' } }
      if (candidate === '/b/repo/src') return dirListing(candidate, [])
      if (candidate === '/b/repo') return dirListing(candidate, ['.git'])
      if (candidate === '/b') return dirListing(candidate, ['repo'])
      return dirListing(candidate, [])
    },
  }
  const state = { degraded: false }
  const root = await T.discoverGitRoot('/b/repo/src/a.js', { picker, files: undefined, sessionId: 's1', state })
  assert.equal(root, '/b/repo')
  assert.equal(state.degraded, false)
})

test('discoverGitRoot finds a .git file through workspaceFiles.stat', async () => {
  const picker = {
    async list(candidate) {
      return dirListing(candidate, [])
    },
  }
  const files = {
    async stat(sessionId, target) {
      assert.equal(sessionId, 's1')
      return target === '/b/repo/.git' ? { ok: true, value: { absolutePath: target } } : { ok: false, error: { code: 'workspace-file/not-found' } }
    },
  }
  const root = await T.discoverGitRoot('/b/repo/src', { picker, files, sessionId: 's1', state: { degraded: false } })
  assert.equal(root, '/b/repo')
  const unreadablePicker = {
    async list() { return { ok: false, error: { code: 'directory-picker/unreadable' } } },
  }
  assert.equal(
    await T.discoverGitRoot('/b/repo', { picker: unreadablePicker, files, sessionId: 's1', state: { degraded: false } }),
    '/b/repo',
  )
})

test('discoverGitRoot degrades on unavailable listing and stops on other errors', async () => {
  const state = { degraded: false }
  const unavailable = {
    async list() { return { ok: false, error: { code: 'directory-picker/unavailable' } } },
  }
  assert.equal(await T.discoverGitRoot('/b/repo', { picker: unavailable, sessionId: 's1', state }), null)
  assert.equal(state.degraded, true)

  const brokenState = { degraded: false }
  const broken = {
    async list() { return { ok: false, error: { code: 'gateway/internal' } } },
  }
  assert.equal(await T.discoverGitRoot('/b/repo', { picker: broken, sessionId: 's1', state: brokenState }), null)
  assert.equal(brokenState.degraded, false)
})

test('resolvePending merges git projects, keeps other paths, and reports degradation', async () => {
  const picker = {
    async list(candidate) {
      if (candidate.endsWith('.js')) return { ok: false, error: { code: 'directory-picker/unreadable' } }
      if (candidate === '/b/repo/src') return dirListing(candidate, [])
      if (candidate === '/b/repo') return dirListing(candidate, ['.git'])
      if (candidate === '/c') return dirListing(candidate, [])
      if (candidate === '/') return dirListing(candidate, [])
      if (candidate === '/c/solo') return { ok: false, error: { code: 'directory-picker/unreadable' } }
      return dirListing(candidate, [])
    },
  }
  const result = await T.resolvePending([
    { path: '/b/repo/src/a.js', access: 'read' },
    { path: '/b/repo/src/b.js', access: 'write' },
    { path: '/c/solo', access: 'read' },
  ], { picker, sessionId: 's1' })
  assert.equal(result.degraded, false)
  assert.deepEqual(result.git, [{ root: '/b/repo', name: 'repo', access: 'write' }])
  assert.deepEqual(result.other, ['/c/solo'])

  const excluded = await T.resolvePending(
    [{ path: '/a/proj/src/x.js', access: 'read' }],
    {
      picker: {
        async list(candidate) {
          if (candidate.endsWith('.js')) return { ok: false, error: { code: 'directory-picker/unreadable' } }
          if (candidate === '/a/proj/src') return dirListing(candidate, [])
          if (candidate === '/a/proj') return dirListing(candidate, ['.git'])
          return dirListing(candidate, [])
        },
      },
      sessionId: 's1',
      excludeRoot: '/a/proj',
    },
  )
  assert.deepEqual(excluded, { degraded: false, git: [], other: ['/a/proj/src/x.js'] })

  const counts = new Map()
  const countingPicker = {
    async list(candidate) {
      counts.set(candidate, (counts.get(candidate) ?? 0) + 1)
      return picker.list(candidate)
    },
  }
  await T.resolvePending([
    { path: '/b/repo/src/a.js', access: 'read' },
    { path: '/b/repo/src/b.js', access: 'read' },
  ], { picker: countingPicker, sessionId: 's1' })
  assert.equal(counts.get('/b/repo'), 1)
  assert.equal(counts.get('/b/repo/src'), 1)

  const degraded = await T.resolvePending(
    [{ path: '/b/repo', access: 'read' }],
    { picker: { async list() { return { ok: false, error: { code: 'directory-picker/unavailable' } } } }, sessionId: 's1' },
  )
  assert.deepEqual(degraded, { degraded: true, git: [], other: ['/b/repo'] })
})

test('mapLimit bounds concurrency and preserves result order', async () => {
  let active = 0
  let maxActive = 0
  const releases = []
  const promise = T.mapLimit([0, 1, 2, 3, 4, 5], 4, async (value) => {
    active += 1
    maxActive = Math.max(maxActive, active)
    await new Promise((resolve) => releases.push(resolve))
    active -= 1
    return value * 2
  })
  await new Promise((resolve) => setImmediate(resolve))
  assert.equal(active, 4)
  while (releases.length > 0) {
    releases.shift()()
    await new Promise((resolve) => setImmediate(resolve))
  }
  assert.deepEqual(await promise, [0, 2, 4, 6, 8, 10])
  assert.equal(maxActive, 4)
})

function isAbortError(error) {
  return Boolean(error) && error.name === 'AbortError'
}

test('mapLimit rejects with AbortError for a pre-aborted signal and starts no work', async () => {
  const controller = new AbortController()
  controller.abort()
  let calls = 0
  await assert.rejects(
    T.mapLimit([0, 1, 2], 2, async (value) => {
      calls += 1
      return value * 2
    }, controller.signal),
    isAbortError,
  )
  assert.equal(calls, 0)
})

test('discoverGitRoot rejects with AbortError when aborted while listing resolves', async () => {
  const controller = new AbortController()
  let release
  const picker = {
    list(candidate) {
      return new Promise((resolve) => {
        release = () => resolve(dirListing(candidate, ['.git']))
      })
    },
  }
  const promise = T.discoverGitRoot('/b/repo', {
    picker,
    sessionId: 's1',
    signal: controller.signal,
    state: { degraded: false },
  })
  await new Promise((resolve) => setImmediate(resolve))
  controller.abort()
  release()
  await assert.rejects(promise, isAbortError)
})

test('discoverGitRoot rejects with AbortError when aborted while file stat resolves', async () => {
  const controller = new AbortController()
  let release
  const picker = {
    async list() { return { ok: false, error: { code: 'directory-picker/unreadable' } } },
  }
  const files = {
    stat(sessionId, target) {
      return new Promise((resolve) => {
        release = () => resolve({ ok: true, value: { absolutePath: target } })
      })
    },
  }
  const promise = T.discoverGitRoot('/b/repo', {
    picker,
    files,
    sessionId: 's1',
    signal: controller.signal,
    state: { degraded: false },
  })
  await new Promise((resolve) => setImmediate(resolve))
  controller.abort()
  release()
  await assert.rejects(promise, isAbortError)
})

test('resolvePending rejects with AbortError when aborted mid-flight instead of partial results', async () => {
  const controller = new AbortController()
  const releases = []
  const picker = {
    list(candidate) {
      return new Promise((resolve) => {
        releases.push(() => resolve(dirListing(candidate, ['.git'])))
      })
    },
  }
  const promise = T.resolvePending([
    { path: '/b/repo/src/a.js', access: 'read' },
    { path: '/b/repo/src/b.js', access: 'write' },
  ], { picker, sessionId: 's1', signal: controller.signal, limit: 2 })
  await new Promise((resolve) => setImmediate(resolve))
  assert.equal(releases.length, 2)
  controller.abort()
  for (const release of releases.splice(0)) release()
  await assert.rejects(promise, isAbortError)
})

test('resolvePending rejects with AbortError for a pre-aborted signal', async () => {
  const controller = new AbortController()
  controller.abort()
  let calls = 0
  await assert.rejects(
    T.resolvePending(
      [{ path: '/b/repo', access: 'read' }],
      {
        picker: {
          async list(candidate) {
            calls += 1
            return dirListing(candidate, ['.git'])
          },
        },
        sessionId: 's1',
        signal: controller.signal,
      },
    ),
    isAbortError,
  )
  assert.equal(calls, 0)
})
