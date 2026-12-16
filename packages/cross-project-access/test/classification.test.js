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
