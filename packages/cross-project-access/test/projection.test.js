import test from 'node:test'
import assert from 'node:assert/strict'
import * as host from '../index.js'

const init = (cwd = '/a/proj', inherited = 0, platform = 'posix') =>
  host.initState({ cwd }, inherited, platform)

function call(name, args, seq = 1) {
  return {
    seq,
    type: 'tool/call',
    data: {
      name,
      arguments: typeof args === 'string' ? args : JSON.stringify(args),
    },
  }
}

function change(cwd, seq = 1, extra = {}) {
  return { seq, type: 'workspace-root/change', data: { cwd, ...extra } }
}

test('initState normalizes an absolute header cwd and rejects missing or relative cwd', () => {
  const state = host.initState({ cwd: '/a/../a/proj/' }, 2, 'posix')
  assert.equal(state.inherited, 2)
  assert.equal(state.cwd, '/a/proj')
  assert.deepEqual(state.view, {
    root: '/a/proj',
    accesses: [],
    truncated: false,
    remoteSkipped: false,
  })
  assert.equal(state.remote, false)
  assert.equal(host.initState({}, 0, 'posix').view.root, null)
  assert.equal(host.initState({ cwd: 'relative/path' }, 0, 'posix').view.root, null)
})

test('extractAccesses maps supported tools to raw paths and access levels', () => {
  assert.deepEqual(host.extractAccesses('read', { file_path: 'a.txt' }, '/w'), [{ raw: 'a.txt', access: 'read' }])
  assert.deepEqual(host.extractAccesses('read_image', { file_path: 'b.png' }, '/w'), [{ raw: 'b.png', access: 'read' }])
  assert.deepEqual(host.extractAccesses('write', { file_path: 'c.txt' }, '/w'), [{ raw: 'c.txt', access: 'write' }])
  assert.deepEqual(host.extractAccesses('edit', { file_path: 'd.txt' }, '/w'), [{ raw: 'd.txt', access: 'write' }])
  assert.deepEqual(host.extractAccesses('glob', { pattern: '*' }, '/w'), [{ raw: '/w', access: 'read' }])
  assert.deepEqual(host.extractAccesses('grep', { pattern: 'x', path: 'sub' }, '/w'), [{ raw: 'sub', access: 'read' }])
  assert.deepEqual(host.extractAccesses('glob', { pattern: '*', path: 42 }, '/w'), [])
  assert.deepEqual(host.extractAccesses('grep', { pattern: 'x', path: null }, '/w'), [])
  assert.deepEqual(
    host.extractAccesses('apply_patch', {
      input: '*** Begin Patch\n*** Add File: x/one.txt\n+a\n*** Update File: x/two.txt\n-b\n*** Delete File: x/three.txt\n*** Move to: x/four.txt\n*** End Patch',
    }, '/w'),
    [
      { raw: 'x/one.txt', access: 'write' },
      { raw: 'x/two.txt', access: 'write' },
      { raw: 'x/three.txt', access: 'write' },
      { raw: 'x/four.txt', access: 'write' },
    ],
  )
  assert.deepEqual(host.extractAccesses('bash', { command: 'cat /other' }, '/w'), [])
  assert.deepEqual(host.extractAccesses('read', { file_path: '' }, '/w'), [])
})

test('foldEvent records external paths from file and search tools and ignores internal ones', () => {
  let state = init('/a/proj')
  state = host.foldEvent(state, call('read', { file_path: 'src/a.js' }), 'posix')
  assert.deepEqual(state.view.accesses, [])
  state = host.foldEvent(state, call('read_image', { file_path: '/b/assets/x.png' }), 'posix')
  state = host.foldEvent(state, call('edit', { file_path: '../proj2/x.js' }), 'posix')
  state = host.foldEvent(state, call('glob', { pattern: '*', path: '/b/search' }), 'posix')
  assert.deepEqual(state.view.accesses, [
    { path: '/b/assets/x.png', access: 'read' },
    { path: '/a/proj2/x.js', access: 'write' },
    { path: '/b/search', access: 'read' },
  ])
})

test('glob and grep without path use the current cwd', () => {
  let state = init('/a/proj')
  state = host.foldEvent(state, change('/b/work', 1), 'posix')
  state = host.foldEvent(state, call('glob', { pattern: '*.js' }, 2), 'posix')
  state = host.foldEvent(state, call('grep', { pattern: 'x', path: '' }, 3), 'posix')
  assert.deepEqual(state.view.accesses, [{ path: '/b/work', access: 'read' }])
})

test('workspace-root/change updates cwd and later relative paths resolve against it', () => {
  let state = init('/a/proj')
  state = host.foldEvent(state, change('/b/work', 1), 'posix')
  assert.equal(state.cwd, '/b/work')
  state = host.foldEvent(state, call('read', { file_path: 'x.js' }, 2), 'posix')
  assert.deepEqual(state.view.accesses, [{ path: '/b/work/x.js', access: 'read' }])
  const reused = host.foldEvent(state, change('/b/work/sub', 3), 'posix')
  assert.equal(reused.view, state.view, 'cwd-only change must reuse the view object')
})

test('apply_patch records every path with write access and dedupes upgrades', () => {
  let state = init('/a/proj')
  state = host.foldEvent(state, call('read', { file_path: '/b/lib/a.js' }, 1), 'posix')
  state = host.foldEvent(state, call('apply_patch', {
    input: '*** Begin Patch\n*** Add File: /b/lib/b.js\n+x\n*** Update File: /b/lib/a.js\n-y\n*** End Patch',
  }, 2), 'posix')
  assert.deepEqual(state.view.accesses, [
    { path: '/b/lib/a.js', access: 'write' },
    { path: '/b/lib/b.js', access: 'write' },
  ])
  const again = host.foldEvent(state, call('read', { file_path: '/b/lib/a.js' }, 3), 'posix')
  assert.equal(again, state)
})

test('path containment uses segment boundaries and records sibling prefixes', () => {
  assert.equal(host.isInside('/a/proj', '/a/proj', 'posix'), true)
  assert.equal(host.isInside('/a/proj', '/a/proj/x', 'posix'), true)
  assert.equal(host.isInside('/a/proj', '/a/proj2/x', 'posix'), false)
  let state = init('/a/proj')
  state = host.foldEvent(state, call('read', { file_path: '/a/proj2/x' }, 1), 'posix')
  assert.deepEqual(state.view.accesses, [{ path: '/a/proj2/x', access: 'read' }])
})

test('access list caps at 100 paths while upgrades still apply', () => {
  let state = init('/a/proj')
  for (let i = 0; i < 100; i += 1) {
    state = host.foldEvent(state, call('read', { file_path: `/b/p${i}` }, i + 1), 'posix')
  }
  assert.equal(state.view.accesses.length, 100)
  assert.equal(state.view.truncated, false)
  state = host.foldEvent(state, call('write', { file_path: '/b/p0' }, 102), 'posix')
  assert.equal(state.view.accesses[0].access, 'write')
  state = host.foldEvent(state, call('read', { file_path: '/b/p100' }, 103), 'posix')
  assert.equal(state.view.accesses.length, 100)
  assert.equal(state.view.truncated, true)
  assert.equal(state.view.accesses.some((entry) => entry.path === '/b/p100'), false)
})

test('malformed calls and unrelated events leave state unchanged', () => {
  const state = init('/a/proj')
  assert.equal(host.foldEvent(state, call('read', '{bad json'), 'posix'), state)
  assert.equal(host.foldEvent(state, call('read', '[]'), 'posix'), state)
  assert.equal(host.foldEvent(state, call('read', {}), 'posix'), state)
  assert.equal(host.foldEvent(state, call('bash', { command: 'cat /b/x' }), 'posix'), state)
  assert.equal(host.foldEvent(state, { seq: 1, type: 'turn/start' }, 'posix'), state)
  assert.equal(host.foldEvent(init(null), call('read', { file_path: '/b/x' }), 'posix').view.accesses.length, 0)
  let shifted = host.foldEvent(init('/a/proj'), change('/b/work', 1), 'posix')
  assert.equal(host.foldEvent(shifted, call('glob', { pattern: '*', path: 42 }, 2), 'posix'), shifted)
  const attempted = host.foldEvent(init('/a/proj'), call('read', { file_path: '/b/x' }, 1), 'posix')
  assert.equal(host.foldEvent(attempted, { seq: 2, type: 'tool/result', data: {} }, 'posix'), attempted)
  const relativeChange = host.foldEvent(init('/a/proj'), change('relative', 1), 'posix')
  assert.equal(relativeChange.cwd, '/a/proj')
  const withoutCwd = { ...init('/a/proj'), cwd: null }
  assert.equal(host.foldEvent(withoutCwd, call('read', { file_path: 'relative.txt' }, 1), 'posix'), withoutCwd)
})

test('remote execution host selections skip calls and mark remoteSkipped', () => {
  let state = init('/a/proj')
  state = host.foldEvent(state, change('/a/proj', 1, { host: { id: 'h1', cwd: '/remote/work' } }), 'posix')
  assert.equal(state.remote, true)
  assert.equal(state.view.remoteSkipped, true)
  const skipped = host.foldEvent(state, call('read', { file_path: '/r/x' }, 2), 'posix')
  assert.equal(skipped, state)
  const back = host.foldEvent(state, change('/a/proj/sub', 3), 'posix')
  assert.equal(back.remote, false)
  assert.equal(back.view.remoteSkipped, true)
  assert.equal(back.view, state.view, 'leaving remote without a wire change reuses the view')
  const recorded = host.foldEvent(back, call('read', { file_path: '/b/x' }, 4), 'posix')
  assert.deepEqual(recorded.view.accesses, [{ path: '/b/x', access: 'read' }])
})

test('inherited prefix events are ignored', () => {
  let state = init('/a/proj', 3)
  state = host.foldEvent(state, call('read', { file_path: '/b/inherited' }, 1), 'posix')
  state = host.foldEvent(state, change('/b/work', 2), 'posix')
  assert.equal(state.cwd, '/a/proj')
  assert.deepEqual(state.view.accesses, [])
  state = host.foldEvent(state, call('read', { file_path: '/b/live' }, 3), 'posix')
  assert.deepEqual(state.view.accesses, [{ path: '/b/live', access: 'read' }])
})

test('Windows rules compare paths case-insensitively and dedupe case variants', () => {
  assert.equal(host.isInside('C:\\Repo\\Proj', 'c:\\repo\\proj\\Sub\\a.txt', 'win32'), true)
  assert.equal(host.isInside('C:\\Repo\\Proj', 'C:\\Repo\\Proj2\\a.txt', 'win32'), false)
  let state = host.initState({ cwd: 'C:\\Repo\\Proj' }, 0, 'win32')
  state = host.foldEvent(state, call('read', { file_path: 'c:\\repo\\proj\\sub\\a.txt' }, 1), 'win32')
  assert.deepEqual(state.view.accesses, [])
  state = host.foldEvent(state, call('read', { file_path: 'd:\\Other\\x.txt' }, 2), 'win32')
  state = host.foldEvent(state, call('write', { file_path: 'D:\\other\\X.TXT' }, 3), 'win32')
  assert.deepEqual(state.view.accesses, [{ path: 'd:\\Other\\x.txt', access: 'write' }])
})

test('apply registers crossProjectAccess with versioned schemas and a stable wire view', async () => {
  let captured
  const ctx = {
    sessionProjections: {
      async register(definition) {
        captured = definition
        return { async dispose() {} }
      },
    },
  }
  await host.apply(ctx)
  assert.equal(host.inject.includes('sessionProjections'), true)
  assert.equal(captured.key, 'crossProjectAccess')
  assert.equal(captured.stateVersion, 1)
  assert.equal(captured.wire.summary, false)
  const state = captured.init({ cwd: '/a/proj' }, 1)
  assert.equal(captured.stateSchema.parse(state).view.root, '/a/proj')
  assert.equal(captured.wire.viewSchema.parse(captured.wire.view(state)).root, '/a/proj')
  const next = captured.apply(state, {
    seq: 1,
    type: 'tool/call',
    data: { name: 'read', arguments: JSON.stringify({ file_path: '/b/x' }) },
  })
  assert.deepEqual(captured.wire.view(next).accesses, [{ path: '/b/x', access: 'read' }])
})

test('apply rejects when projection registration rejects', async () => {
  const ctx = {
    sessionProjections: {
      register: async () => {
        throw new Error('registration failed')
      },
    },
  }
  await assert.rejects(host.apply(ctx), /registration failed/)
})

test('initState sanitizes non-integer and infinite inherited counts to zero', () => {
  assert.equal(host.initState({ cwd: '/a/proj' }, 1.5, 'posix').inherited, 0)
  assert.equal(host.initState({ cwd: '/a/proj' }, Infinity, 'posix').inherited, 0)
})

test('Config exposes the Host-shared suppressed project roots', () => {
  assert.deepEqual(host.Config({}).suppressed.get(), [])
  assert.deepEqual(host.Config({ suppressed: ['/b/repo'] }).suppressed.get(), ['/b/repo'])
  assert.throws(() => host.Config({ suppressed: [1] }))
})

test('apply disables the auto-generated settings page when settings is available', async () => {
  let configured
  const ctx = {
    fiber: {},
    sessionProjections: { async register() {} },
    inject(services, callback) {
      assert.deepEqual(services, ['settings'])
      callback({
        effect(fn) { return fn() },
        settings: {
          configure(policy, owner) {
            configured = { policy, owner }
            return () => {}
          },
        },
      })
    },
  }
  await host.apply(ctx)
  assert.deepEqual(configured.policy, { auto: false })
  assert.equal(configured.owner, ctx.fiber)
})
