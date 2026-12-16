# Cross-project access visibility plugin implementation plan

> **For agentic workers:** REQUIRED: Use superpowers:subagent-driven-development (if subagents available) or superpowers:executing-plans to implement this plan. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the `@eomecon/dsh-cross-project-access` DSH Web plugin that derives attempted cross-project tool access from the session log, shows it in the Session panel's Environment rows, and offers workspace registration for unregistered git roots.

**Architecture:** A Host plugin registers the `crossProjectAccess` session projection (pure fold over `tool/call` and `workspace-root/change` events using zod schemas). A self-contained Web module reads that projection through the Client session/workspace stores, classifies external paths with existing workspace data plus `remote.directoryPicker.list` / `remote.workspaceFiles.stat`, renders rows into the `conversation.session.panel.environment.row` slot, and shows a `shell.overlay` registration dialog driven by a shared prompt store. Tests run in Node with `node:test`; the Client module is loaded through a `window.__ModuleLoader__` stub and exposes its internals under `__testing`.

**Tech Stack:** Node ESM, DSH plugin bundle (`dsh.bundle.patch`, `dsh.client`), zod `4.6.6`, browser ModuleLoader factory with a minimal React stub in tests, `node:test`.

---

## Chunk 1: Package scaffold and Host projection

### Task 1: Package manifest, display metadata, and icon

**Files:**
- Create: `packages/cross-project-access/package.json`
- Create: `packages/cross-project-access/cordis.patch.yml`
- Create: `packages/cross-project-access/locale/en.json`
- Create: `packages/cross-project-access/locale/zh.json`
- Create: `packages/cross-project-access/icon.svg`
- Test: `packages/cross-project-access/test/package.test.js`

- [ ] **Step 1: Write the failing package metadata test**

Create `packages/cross-project-access/test/package.test.js`:

```js
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

const root = new URL('../', import.meta.url)
const readText = (name) => readFile(new URL(name, root), 'utf8')
const readJson = async (name) => JSON.parse(await readText(name))

test('package manifest declares the bundle, client entry, and zod dependency', async () => {
  const pkg = await readJson('package.json')
  assert.equal(pkg.name, '@eomecon/dsh-cross-project-access')
  assert.equal(pkg.type, 'module')
  assert.equal(pkg.exports['.'], './index.js')
  assert.equal(pkg.exports['./client'], './client.js')
  assert.equal(pkg.exports['./locale/*.json'], './locale/*.json')
  assert.equal(pkg.exports['./icon'], './icon.svg')
  assert.equal(pkg.engines.dsh, '^0.3.0-rc.2')
  assert.equal(pkg.dependencies.zod, '4.6.6')
  assert.equal(pkg.dsh.bundle.patch, './cordis.patch.yml')
  assert.equal(pkg.dsh.client.platform, 'web')
  for (const name of [
    '@deepseek-ai/dsh-api-remotes',
    '@deepseek-ai/dsh-api-session-controller',
    '@deepseek-ai/dsh-api-workspace-controller',
    '@deepseek-ai/dsh-api-workspace-files',
    '@deepseek-ai/dsh-client-ui-layout',
    '@deepseek-ai/dsh-client-ui-session-panel',
  ]) {
    assert.ok(pkg.dsh.client.inject.includes(name), `missing client inject ${name}`)
  }
  for (const name of [
    'index.js',
    'client.js',
    'cordis.patch.yml',
    'locale/*.json',
    'icon.svg',
    'README.md',
    'README.zh.md',
  ]) {
    assert.ok(pkg.files.includes(name), `missing published file ${name}`)
  }
})

test('locales carry plugin card metadata and the patch inserts the package row', async () => {
  const zh = await readJson('locale/zh.json')
  const en = await readJson('locale/en.json')
  assert.equal(zh.meta.title, '跨项目访问')
  assert.equal(en.meta.title, 'Cross-project access')
  assert.ok(zh.meta.description.length > 0)
  assert.ok(en.meta.description.length > 0)
  const patch = await readText('cordis.patch.yml')
  assert.match(patch, /id: cross-project-access/)
  assert.match(patch, /name: '@eomecon\/dsh-cross-project-access'/)
})

test('icon is a self-contained 36px SVG', async () => {
  const svg = await readText('icon.svg')
  assert.match(svg, /width="36"/)
  assert.match(svg, /height="36"/)
  assert.match(svg, /viewBox="0 0 36 36"/)
  assert.doesNotMatch(svg, /<script|<style|<image|<foreignObject|\son\w+=/)
})
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `node --test packages/cross-project-access/test/package.test.js`
Expected: FAIL with `ENOENT` for `packages/cross-project-access/package.json`.

- [ ] **Step 3: Create the package metadata and assets**

Create `packages/cross-project-access/package.json`:

```json
{
  "name": "@eomecon/dsh-cross-project-access",
  "version": "0.1.0",
  "type": "module",
  "description": "Show attempted cross-project tool access in the Session Environment panel and offer workspace registration for unregistered git roots.",
  "license": "MIT",
  "keywords": [
    "dsh",
    "dsh-plugin",
    "deepseek-harness",
    "workspace",
    "session",
    "cross-project"
  ],
  "repository": {
    "type": "git",
    "url": "git+https://github.com/eomecon/rhizome.git",
    "directory": "packages/cross-project-access"
  },
  "bugs": {
    "url": "https://github.com/eomecon/rhizome/issues"
  },
  "homepage": "https://github.com/eomecon/rhizome#readme",
  "publishConfig": {
    "registry": "https://npm.pkg.github.com"
  },
  "exports": {
    ".": "./index.js",
    "./client": "./client.js",
    "./locale/*.json": "./locale/*.json",
    "./icon": "./icon.svg"
  },
  "files": [
    "index.js",
    "client.js",
    "cordis.patch.yml",
    "locale/*.json",
    "icon.svg",
    "README.md",
    "README.zh.md"
  ],
  "engines": {
    "dsh": "^0.3.0-rc.2"
  },
  "dependencies": {
    "zod": "4.6.6"
  },
  "dsh": {
    "bundle": {
      "patch": "./cordis.patch.yml"
    },
    "client": {
      "platform": "web",
      "inject": [
        "@deepseek-ai/dsh-api-remotes",
        "@deepseek-ai/dsh-api-session-controller",
        "@deepseek-ai/dsh-api-workspace-controller",
        "@deepseek-ai/dsh-api-workspace-files",
        "@deepseek-ai/dsh-client-ui-layout",
        "@deepseek-ai/dsh-client-ui-session-panel"
      ]
    }
  }
}
```

Create `packages/cross-project-access/cordis.patch.yml`:

```yaml
- insert:
    - id: cross-project-access
      name: '@eomecon/dsh-cross-project-access'
```

Create `packages/cross-project-access/locale/en.json`:

```json
{
  "meta": {
    "title": "Cross-project access",
    "description": "Shows attempted cross-project tool access in the Environment rows of the Session panel and offers to register unregistered git roots as workspaces."
  }
}
```

Create `packages/cross-project-access/locale/zh.json`:

```json
{
  "meta": {
    "title": "跨项目访问",
    "description": "在会话面板的 Environment 行中显示工具尝试访问的跨项目路径，并提示把未注册的 git 根目录注册为工作区。"
  }
}
```

Create `packages/cross-project-access/icon.svg` (original two-link path motif, no tile or text):

```svg
<svg xmlns="http://www.w3.org/2000/svg" width="36" height="36" viewBox="0 0 36 36" fill="none">
  <rect x="6" y="11" width="11" height="14" rx="3" stroke="#3D6FD6" stroke-width="2.4"/>
  <rect x="19" y="11" width="11" height="14" rx="3" stroke="#3D6FD6" stroke-width="2.4"/>
  <path d="M17 18h2" stroke="#3D6FD6" stroke-width="2.4" stroke-linecap="round"/>
  <path d="M25.5 5.5l5 3-3.2 1.1 1.1-3.2" stroke="#3D6FD6" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>
</svg>
```

- [ ] **Step 4: Install workspace dependencies**

Run from the repository root: `pnpm install`
Expected: completed install; `zod` is resolvable from the new package (pnpm links it under `packages/cross-project-access/node_modules/zod`). If the network is unavailable, stop and report the install failure instead of replacing zod with a hand-written schema.

- [ ] **Step 5: Run the package metadata test to verify it passes**

Run: `node --test packages/cross-project-access/test/package.test.js`
Expected: PASS (3 tests).

- [ ] **Step 6: Commit**

```bash
git add packages/cross-project-access/package.json packages/cross-project-access/cordis.patch.yml packages/cross-project-access/locale/en.json packages/cross-project-access/locale/zh.json packages/cross-project-access/icon.svg packages/cross-project-access/test/package.test.js
git commit -m "feat: scaffold cross-project access plugin package"
```

### Task 2: Host path helpers and projection fold

**Files:**
- Create: `packages/cross-project-access/index.js`
- Create: `packages/cross-project-access/test/projection.test.js`

- [ ] **Step 1: Write the failing fold tests**

Create `packages/cross-project-access/test/projection.test.js`:

```js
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
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `node --test packages/cross-project-access/test/projection.test.js`
Expected: FAIL with `ERR_MODULE_NOT_FOUND` for `packages/cross-project-access/index.js`.

- [ ] **Step 3: Implement the Host helpers and fold**

Create `packages/cross-project-access/index.js`:

```js
/**
 * Host half of the cross-project access plugin.
 *
 * Registers the `crossProjectAccess` session projection, which derives attempted
 * external tool access from committed `tool/call` events. Classification and UI
 * live in the Client half.
 */
import path from 'node:path'
import { z } from 'zod'

export const name = 'cross-project-access'
export const inject = ['sessionProjections']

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
    inherited: typeof inherited === 'number' && inherited >= 0 ? inherited : 0,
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
```

- [ ] **Step 4: Run the projection tests to verify they pass**

Run: `node --test packages/cross-project-access/test/projection.test.js`
Expected: PASS (12 tests).

- [ ] **Step 5: Commit**

```bash
git add packages/cross-project-access/index.js packages/cross-project-access/test/projection.test.js
git commit -m "feat: fold attempted cross-project access in host projection"
```

### Task 3: Projection registration and schemas

**Files:**
- Modify: `packages/cross-project-access/index.js`
- Modify: `packages/cross-project-access/test/projection.test.js`

- [ ] **Step 1: Add the failing registration tests**

Append to `packages/cross-project-access/test/projection.test.js`:

```js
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
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `node --test packages/cross-project-access/test/projection.test.js`
Expected: FAIL with `host.apply is not a function` (or equivalent undefined error).

- [ ] **Step 3: Add schemas and the async plugin entry**

Append to `packages/cross-project-access/index.js`:

```js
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
```

- [ ] **Step 4: Run the projection tests to verify they pass**

Run: `node --test packages/cross-project-access/test/projection.test.js`
Expected: PASS (14 tests).

- [ ] **Step 5: Commit**

```bash
git add packages/cross-project-access/index.js packages/cross-project-access/test/projection.test.js
git commit -m "feat: register cross-project access session projection"
```

## Chunk 2: Client module shell, path helpers, and classification

### Task 4: Client module shell, dictionaries, and path helpers

**Files:**
- Create: `packages/cross-project-access/client.js`
- Create: `packages/cross-project-access/test/classification.test.js`

- [ ] **Step 1: Write the failing module and path helper tests**

Create `packages/cross-project-access/test/classification.test.js`:

```js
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
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `node --test packages/cross-project-access/test/classification.test.js`
Expected: FAIL with `ERR_MODULE_NOT_FOUND` for `packages/cross-project-access/client.js`.

- [ ] **Step 3: Create the Client module shell with dictionaries and path helpers**

Create `packages/cross-project-access/client.js`:

```js
window.__ModuleLoader__.load({
  id: '@eomecon/dsh-cross-project-access',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const NS = 'crossProjectAccess'
    const MAX_DEPTH = 64

    const zh = {
      'access.read': '只读',
      'access.write': '读写',
      'attempt.tip': '按工具调用参数统计的尝试访问',
      'other.label': '其他外部路径（{count}）',
      'git.unregistered': '未注册',
      'action.register': '注册为工作区',
      'note.remoteSkipped': '未跟踪远端执行主机上的访问',
      'note.truncated': '还有更多路径未列出',
      'fold.more': '还有 {count} 个',
      'fold.less': '收起',
      'fold.name': '跨项目访问条目',
      'dialog.title': '注册为工作区？',
      'dialog.description': '会话访问了未注册的 Git 项目 {name}（{path}）。确认后会把它添加为 DSH 工作区；当前会话的工作目录和权限不会改变。',
      'dialog.cancel': '取消',
      'dialog.confirm': '注册为工作区',
      'dialog.busy': '正在注册…',
      'error.registerFailed': '无法注册工作区。',
      'error.invalidPath': '该目录不能作为工作区。',
      'error.unavailable': '当前无法注册工作区。',
    }

    const en = {
      'access.read': 'Read',
      'access.write': 'Read-write',
      'attempt.tip': 'Attempted access from tool call arguments',
      'other.label': 'Other external paths ({count})',
      'git.unregistered': 'Unregistered',
      'action.register': 'Register as workspace',
      'note.remoteSkipped': 'Accesses on remote execution hosts are not tracked',
      'note.truncated': 'More paths are not listed',
      'fold.more': '{count} more',
      'fold.less': 'Show less',
      'fold.name': 'Cross-project access items',
      'dialog.title': 'Register as workspace?',
      'dialog.description': 'The session accessed unregistered Git project {name} ({path}). Confirming adds it as a DSH workspace; this session’s working directory and permissions stay unchanged.',
      'dialog.cancel': 'Cancel',
      'dialog.confirm': 'Register as workspace',
      'dialog.busy': 'Registering…',
      'error.registerFailed': 'Could not register the workspace.',
      'error.invalidPath': 'This directory cannot be used as a workspace.',
      'error.unavailable': 'Workspace registration is currently unavailable.',
    }

    function createStore(initial) {
      let value = initial
      const listeners = new Set()
      return {
        get() { return value },
        set(next) {
          value = next
          for (const listener of Array.from(listeners)) listener()
        },
        subscribe(listener) {
          listeners.add(listener)
          return () => { listeners.delete(listener) }
        },
      }
    }

    function useStore(store, selector) {
      const [, forceRender] = React.useState(0)
      React.useEffect(() => store.subscribe(() => forceRender((count) => count + 1)), [store])
      const value = selector ? selector(store.get()) : store.get()
      return value
    }

    function detectPlatform(value) {
      if (typeof value !== 'string') return 'posix'
      return /^[A-Za-z]:[\\/]/.test(value) || value.startsWith('\\\\') ? 'win32' : 'posix'
    }

    function normalizeAbsolute(input) {
      if (typeof input !== 'string' || input.length === 0) return input
      if (detectPlatform(input) === 'posix') {
        if (!input.startsWith('/')) return input
        const segments = []
        for (const segment of input.split('/')) {
          if (segment === '' || segment === '.') continue
          if (segment === '..') {
            if (segments.length > 0) segments.pop()
            continue
          }
          segments.push(segment)
        }
        return '/' + segments.join('/')
      }
      const value = input.replace(/\//g, '\\')
      let prefix
      let rest
      const drive = /^([A-Za-z]):\\/.exec(value)
      if (drive) {
        prefix = drive[1].toUpperCase() + ':\\'
        rest = value.slice(3)
      } else if (value.startsWith('\\\\')) {
        const parts = value.slice(2).split('\\')
        const server = parts.shift() ?? ''
        const share = parts.shift() ?? ''
        if (server === '' || share === '') return input
        prefix = '\\\\' + server + '\\' + share + '\\'
        rest = parts.join('\\')
      } else {
        return input
      }
      const segments = []
      for (const segment of rest.split('\\')) {
        if (segment === '' || segment === '.') continue
        if (segment === '..') {
          if (segments.length > 0) segments.pop()
          continue
        }
        segments.push(segment)
      }
      return prefix + segments.join('\\')
    }

    function parentOf(input) {
      const value = normalizeAbsolute(input)
      if (typeof value !== 'string' || value.length === 0) return value
      if (detectPlatform(value) === 'posix') {
        if (value === '/') return '/'
        const index = value.lastIndexOf('/')
        return index <= 0 ? '/' : value.slice(0, index)
      }
      if (/^[A-Za-z]:\\$/.test(value)) return value
      if (value.startsWith('\\\\')) {
        const match = /^(\\\\[^\\]+\\[^\\]+\\)(.*)$/.exec(value)
        if (match && match[2] === '') return value
      }
      const index = value.lastIndexOf('\\')
      if (index < 0) return value
      const parent = value.slice(0, index)
      if (/^[A-Za-z]:$/.test(parent)) return parent + '\\'
      if (parent === '') return value
      return parent
    }

    function pathKey(input, platform) {
      const normalized = normalizeAbsolute(input)
      const resolved = platform ?? detectPlatform(normalized)
      return resolved === 'win32' ? normalized.toLowerCase() : normalized
    }

    function isWithin(root, target, platform) {
      const rootNorm = normalizeAbsolute(root)
      const targetNorm = normalizeAbsolute(target)
      if (typeof rootNorm !== 'string' || typeof targetNorm !== 'string') return false
      if (rootNorm.length === 0 || targetNorm.length === 0) return false
      const resolved = platform ?? detectPlatform(rootNorm)
      const sep = resolved === 'win32' ? '\\' : '/'
      const r = pathKey(rootNorm, resolved)
      const t = pathKey(targetNorm, resolved)
      const prefix = r.endsWith(sep) ? r : r + sep
      return t === r || t.startsWith(prefix)
    }

    function joinChild(directory, name) {
      const sep = detectPlatform(directory) === 'win32' ? '\\' : '/'
      const base = normalizeAbsolute(directory)
      return normalizeAbsolute(base.endsWith(sep) ? base + name : base + sep + name)
    }

    function baseName(input) {
      const value = normalizeAbsolute(input)
      if (typeof value !== 'string' || value.length === 0) return ''
      const sep = detectPlatform(value) === 'win32' ? '\\' : '/'
      const trimmed = value.length > 1 && value.endsWith(sep) ? value.slice(0, -1) : value
      const index = trimmed.lastIndexOf(sep)
      return index >= 0 ? trimmed.slice(index + 1) : trimmed
    }

    function abbreviatePath(input, home) {
      const normalized = normalizeAbsolute(input)
      if (typeof normalized !== 'string' || normalized.length === 0) return ''
      if (typeof home !== 'string' || home.length === 0) return normalized
      const homeNorm = normalizeAbsolute(home)
      if (!isWithin(homeNorm, normalized)) return normalized
      const rest = normalized.slice(homeNorm.length)
      return rest === '' ? '~' : '~' + rest
    }

    function matchWorkspace(input, workspaces, currentWorkspaceId, platform) {
      if (!Array.isArray(workspaces)) return undefined
      const resolved = platform ?? detectPlatform(input)
      let best
      let bestLength = -1
      for (const workspace of workspaces) {
        if (!workspace || workspace.workspaceId === currentWorkspaceId) continue
        if (typeof workspace.path !== 'string') continue
        if (!isWithin(workspace.path, input, resolved)) continue
        const length = pathKey(workspace.path, resolved).length
        if (length > bestLength) {
          best = workspace
          bestLength = length
        }
      }
      return best
    }
```

Close the factory without a trailing export yet; add this at the end of the same file:

```js
    const __testing = {
      normalizeAbsolute,
      parentOf,
      isWithin,
      pathKey,
      matchWorkspace,
      abbreviatePath,
      createStore,
    }

    return {
      inject: ['slots', 'locale', 'sessions', 'workspaces', 'remote'],
      apply(ctx) {
        ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'cross-project-access.locale')
      },
      __testing,
    }
  },
})
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `node --test packages/cross-project-access/test/classification.test.js`
Expected: PASS (6 tests).

- [ ] **Step 5: Commit the module shell and helpers**

```bash
git add packages/cross-project-access/client.js packages/cross-project-access/test/classification.test.js
git commit -m "feat: add client module shell and path helpers"
```

### Task 5: Client classifier, git discovery, and bounded concurrency

**Files:**
- Modify: `packages/cross-project-access/client.js`
- Modify: `packages/cross-project-access/test/classification.test.js`

- [ ] **Step 1: Add failing classifier tests**

Append to `packages/cross-project-access/test/classification.test.js`:

```js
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
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `node --test packages/cross-project-access/test/classification.test.js`
Expected: FAIL because `__testing.splitByWorkspace`, `discoverGitRoot`, `resolvePending`, and `mapLimit` are undefined.

- [ ] **Step 3: Implement the classifier helpers**

Insert before `const __testing = {` in `packages/cross-project-access/client.js`:

```js
    function abortError() {
      const error = new Error('aborted')
      error.name = 'AbortError'
      return error
    }

    function splitByWorkspace(accesses, workspaces, currentWorkspaceId) {
      const registered = []
      const registeredByKey = new Map()
      const pending = []
      const entries = Array.isArray(accesses) ? accesses : []
      for (const entry of entries) {
        if (!entry || typeof entry.path !== 'string') continue
        const access = entry.access === 'write' ? 'write' : entry.access === 'read' ? 'read' : null
        if (access === null) continue
        const path = normalizeAbsolute(entry.path)
        if (typeof path !== 'string' || path.length === 0 || !isAbsolute(path)) continue
        const workspace = matchWorkspace(path, workspaces, currentWorkspaceId)
        if (workspace) {
          let item = registeredByKey.get(workspace.workspaceId)
          if (!item) {
            item = {
              workspaceId: workspace.workspaceId,
              title: workspace.title,
              root: normalizeAbsolute(workspace.path),
              access,
            }
            registeredByKey.set(workspace.workspaceId, item)
            registered.push(item)
          } else if (access === 'write') {
            item.access = 'write'
          }
        } else {
          pending.push({ path, access })
        }
      }
      return { registered, pending }
    }

    function isAbsolute(value) {
      if (typeof value !== 'string' || value.length === 0) return false
      return detectPlatform(value) === 'win32'
        ? /^([A-Za-z]:\\|\\\\)/.test(value)
        : value.startsWith('/')
    }

    async function mapLimit(items, limit, fn, signal) {
      const results = new Array(items.length)
      let next = 0
      const size = Math.min(Math.max(1, limit), items.length)
      const workers = []
      for (let worker = 0; worker < size; worker += 1) {
        workers.push((async () => {
          for (;;) {
            if (signal && signal.aborted) return
            const index = next
            next += 1
            if (index >= items.length) return
            results[index] = await fn(items[index], index)
          }
        })())
      }
      await Promise.all(workers)
      return results
    }

    async function discoverGitRoot(startPath, options) {
      const {
        picker,
        files,
        sessionId,
        signal,
        state = { degraded: false },
        depthLimit = MAX_DEPTH,
        excludeRoot,
      } = options
      let candidate = normalizeAbsolute(startPath)
      for (let depth = 0; depth < depthLimit; depth += 1) {
        if (state.degraded) return null
        if (signal && signal.aborted) throw abortError()
        let listed
        try {
          listed = await picker.list(candidate, signal)
        } catch (error) {
          if (error && error.name === 'AbortError') throw error
          listed = { ok: false, error }
        }
        if (listed && listed.ok === true) {
          const entries = listed.value && Array.isArray(listed.value.entries) ? listed.value.entries : []
          if (entries.some((entry) => entry && entry.name === '.git')) {
            const found = normalizeAbsolute(listed.value.path || candidate)
            if (typeof excludeRoot === 'string' && pathKey(found) === pathKey(excludeRoot)) return null
            return found
          }
        } else {
          const code = listed && listed.error ? listed.error.code : undefined
          if (code === 'directory-picker/unavailable') {
            state.degraded = true
            return null
          }
          if (code !== 'directory-picker/unreadable') return null
        }
        if (files && typeof files.stat === 'function') {
          if (state.degraded) return null
          if (signal && signal.aborted) throw abortError()
          let statResult
          try {
            statResult = await files.stat(sessionId, joinChild(candidate, '.git'), signal)
          } catch (error) {
            if (error && error.name === 'AbortError') throw error
            statResult = { ok: false }
          }
          if (statResult && statResult.ok === true) {
            if (typeof excludeRoot === 'string' && pathKey(candidate) === pathKey(excludeRoot)) return null
            return candidate
          }
        }
        const parent = normalizeAbsolute(parentOf(candidate))
        if (parent === candidate) return null
        candidate = parent
      }
      return null
    }

    async function resolvePending(pending, options) {
      const { picker, files, sessionId, signal, limit = 4, excludeRoot } = options
      const state = { degraded: false }
      const listCache = new Map()
      const statCache = new Map()
      const cachedPicker = {
        list(candidate, requestSignal) {
          const key = pathKey(candidate)
          if (!listCache.has(key)) listCache.set(key, picker.list(candidate, requestSignal))
          return listCache.get(key)
        },
      }
      const cachedFiles = files && typeof files.stat === 'function'
        ? {
            stat(id, target, requestSignal) {
              const key = id + '\0' + pathKey(target)
              if (!statCache.has(key)) statCache.set(key, files.stat(id, target, requestSignal))
              return statCache.get(key)
            },
          }
        : undefined
      const results = await mapLimit(pending, limit, async (entry) => {
        if (state.degraded) return { path: entry.path, access: entry.access, git: null }
        const root = await discoverGitRoot(entry.path, {
          picker: cachedPicker,
          files: cachedFiles,
          sessionId,
          signal,
          state,
          excludeRoot,
        })
        return { path: entry.path, access: entry.access, git: root }
      }, signal)
      const gitByKey = new Map()
      const otherByKey = new Map()
      if (state.degraded) {
        for (const entry of pending) {
          const key = pathKey(entry.path)
          if (!otherByKey.has(key)) otherByKey.set(key, entry.path)
        }
        return { degraded: true, git: [], other: Array.from(otherByKey.values()) }
      }
      for (const result of results) {
        if (!result) continue
        if (typeof result.git === 'string') {
          const key = pathKey(result.git)
          const existing = gitByKey.get(key)
          if (existing) {
            if (result.access === 'write') existing.access = 'write'
          } else {
            gitByKey.set(key, {
              root: normalizeAbsolute(result.git),
              name: baseName(result.git),
              access: result.access,
            })
          }
        } else {
          const key = pathKey(result.path)
          if (!otherByKey.has(key)) otherByKey.set(key, result.path)
        }
      }
      return { degraded: false, git: Array.from(gitByKey.values()), other: Array.from(otherByKey.values()) }
    }
```

Replace the `const __testing = { ... }` block with:

```js
    const __testing = {
      normalizeAbsolute,
      parentOf,
      isWithin,
      pathKey,
      matchWorkspace,
      abbreviatePath,
      createStore,
      splitByWorkspace,
      discoverGitRoot,
      resolvePending,
      mapLimit,
    }
```

- [ ] **Step 4: Run the classification tests to verify they pass**

Run: `node --test packages/cross-project-access/test/classification.test.js`
Expected: PASS (13 tests). If the `splitByWorkspace` test fails on the `oddEntry()` case, inspect the `typeof entry.path !== 'string'` guard; the helper object must be skipped without calling `toString()`.

- [ ] **Step 5: Commit**

```bash
git add packages/cross-project-access/client.js packages/cross-project-access/test/classification.test.js
git commit -m "feat: classify external paths and discover git roots"
```

## Chunk 3: Prompt persistence and registration prompt manager

### Task 6: Prompt record storage and prompt manager

**Files:**
- Modify: `packages/cross-project-access/client.js`
- Create: `packages/cross-project-access/test/plugin.test.js`

- [ ] **Step 1: Write the failing prompt manager tests**

Create `packages/cross-project-access/test/plugin.test.js`:

```js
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
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `node --test packages/cross-project-access/test/plugin.test.js`
Expected: FAIL with `TypeError: Cannot read properties of undefined` for `T.createPromptManager` (or equivalent undefined helper error).

- [ ] **Step 3: Implement prompt storage and the prompt manager**

Add these constants after `const NS = 'crossProjectAccess'` in `packages/cross-project-access/client.js`:

```js
    const STORAGE_KEY = 'dsh.crossProjectAccess.prompted.v1'
    const MAX_PROMPTS = 200
```

Insert before `const __testing = {`:

```js
    function browserStorage() {
      try {
        return typeof localStorage !== 'undefined' ? localStorage : null
      } catch {
        return null
      }
    }

    function readPrompted(storage) {
      if (!storage || typeof storage.getItem !== 'function') return []
      try {
        const parsed = JSON.parse(storage.getItem(STORAGE_KEY) ?? '[]')
        return Array.isArray(parsed) ? parsed.filter((item) => typeof item === 'string') : []
      } catch {
        return []
      }
    }

    function writePrompted(storage, list) {
      if (!storage || typeof storage.setItem !== 'function') return
      try {
        storage.setItem(STORAGE_KEY, JSON.stringify(list.slice(-MAX_PROMPTS)))
      } catch {
        // Storage failures only lose the browser-local reminder history.
      }
    }

    function rememberPrompt(storage, key) {
      const next = readPrompted(storage).filter((item) => item !== key)
      next.push(key)
      writePrompted(storage, next)
    }

    function createPromptManager(options) {
      const { storage = null, t, getRemote, isOverlayAvailable, isRegistered } = options
      const store = createStore({ current: null, queue: [] })
      let disposed = false
      const promptKey = (sessionId, root) => sessionId + '\0' + root

      function canPrompt() {
        if (disposed) return false
        if (typeof isOverlayAvailable !== 'function' || !isOverlayAvailable()) return false
        const remote = typeof getRemote === 'function' ? getRemote() : undefined
        return !!(remote && typeof remote.create === 'function')
      }

      function isRegisteredRoot(root) {
        try {
          return typeof isRegistered === 'function' && isRegistered(root) === true
        } catch {
          return false
        }
      }

      function enqueue(sessionId, root, name, force) {
        if (!canPrompt()) return
        if (isRegisteredRoot(root)) return
        const key = promptKey(sessionId, root)
        if (!force && readPrompted(storage).includes(key)) return
        const snapshot = store.get()
        if (snapshot.current && promptKey(snapshot.current.sessionId, snapshot.current.root) === key) return
        if (snapshot.queue.some((item) => promptKey(item.sessionId, item.root) === key)) return
        store.set({
          current: snapshot.current,
          queue: snapshot.queue.concat({ sessionId, root, name, force: force === true }),
        })
        advance()
      }

      function advance() {
        if (!canPrompt()) return
        const snapshot = store.get()
        if (snapshot.current !== null) return
        const queue = snapshot.queue.slice()
        while (queue.length > 0) {
          const item = queue.shift()
          const key = promptKey(item.sessionId, item.root)
          if (isRegisteredRoot(item.root)) continue
          if (!item.force && readPrompted(storage).includes(key)) continue
          store.set({
            current: { sessionId: item.sessionId, root: item.root, name: item.name, busy: false, error: null },
            queue,
          })
          return
        }
        store.set({ current: null, queue })
      }

      function cancel() {
        const snapshot = store.get()
        const current = snapshot.current
        if (current === null || current.busy) return
        rememberPrompt(storage, promptKey(current.sessionId, current.root))
        store.set({ current: null, queue: snapshot.queue })
        advance()
      }

      async function confirm() {
        const snapshot = store.get()
        const current = snapshot.current
        if (current === null || current.busy) return
        const remote = typeof getRemote === 'function' ? getRemote() : undefined
        if (!remote || typeof remote.create !== 'function') {
          store.set({ current: { ...current, error: t('error.unavailable') }, queue: snapshot.queue })
          return
        }
        store.set({ current: { ...current, busy: true, error: null }, queue: snapshot.queue })
        let result
        try {
          result = await remote.create({ path: current.root })
        } catch (error) {
          result = { ok: false, error }
        }
        if (disposed) return
        const latest = store.get()
        const key = promptKey(current.sessionId, current.root)
        const stillCurrent = latest.current !== null
          && promptKey(latest.current.sessionId, latest.current.root) === key
        if (result && result.ok === true) {
          rememberPrompt(storage, key)
          if (stillCurrent) {
            store.set({ current: null, queue: latest.queue })
            advance()
          }
          return
        }
        const failure = result ? result.error : undefined
        const code = failure && typeof failure.code === 'string' ? failure.code : undefined
        let message = code === 'workspace/invalid-path' ? t('error.invalidPath') : t('error.registerFailed')
        if (code !== 'workspace/invalid-path' && failure && typeof failure.message === 'string' && failure.message.length > 0) {
          message += ' ' + failure.message
        }
        if (stillCurrent) {
          store.set({ current: { ...latest.current, busy: false, error: message }, queue: latest.queue })
        }
      }

      function dispose() {
        disposed = true
        store.set({ current: null, queue: [] })
      }

      return {
        store,
        canPrompt,
        enqueue: (sessionId, root, name) => enqueue(sessionId, root, name, false),
        openForce: (sessionId, root, name) => enqueue(sessionId, root, name, true),
        cancel,
        confirm,
        dispose,
      }
    }
```

Replace the `const __testing = { ... }` block with:

```js
    const __testing = {
      normalizeAbsolute,
      parentOf,
      isWithin,
      pathKey,
      matchWorkspace,
      abbreviatePath,
      createStore,
      splitByWorkspace,
      discoverGitRoot,
      resolvePending,
      mapLimit,
      readPrompted,
      writePrompted,
      rememberPrompt,
      createPromptManager,
    }
```

- [ ] **Step 4: Run the plugin tests to verify they pass**

Run: `node --test packages/cross-project-access/test/plugin.test.js`
Expected: PASS (4 tests).

- [ ] **Step 5: Commit**

```bash
git add packages/cross-project-access/client.js packages/cross-project-access/test/plugin.test.js
git commit -m "feat: add registration prompt manager and prompt records"
```

## Chunk 4: Session controller, readiness gating, and refresh lifecycle

### Task 7: Per-session controller and its tests

**Files:**
- Modify: `packages/cross-project-access/client.js`
- Modify: `packages/cross-project-access/test/plugin.test.js`

- [ ] **Step 1: Append the failing controller tests**

Append to `packages/cross-project-access/test/plugin.test.js`:

```js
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
  const calls = { refresh: 0, enqueue: [], openForce: [] }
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
  const delayedPicker = {
    async list(candidate) {
      if (candidate === '/b/delayed') {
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
  controller.detach()
  fixture.setView({
    root: '/a/proj',
    accesses: [{ path: '/b/repo/x', access: 'read' }, { path: '/b/repo2/y', access: 'read' }],
    truncated: false,
    remoteSkipped: false,
  })
  await waitFor(() => controller.store.get().phase === 'ready' && controller.store.get().git.length === 2)
  assert.equal(fixture.calls.enqueue.length, 1)
  controller.attach()
  assert.equal(fixture.calls.enqueue.length, 2)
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
```

- [ ] **Step 2: Run the plugin tests to verify they fail**

Run: `node --test packages/cross-project-access/test/plugin.test.js`
Expected: FAIL with `T.createSessionController is not a function` (or equivalent undefined error).

- [ ] **Step 3: Implement the session controller**

Insert before `const __testing = {` in `packages/cross-project-access/client.js`:

```js
    function createSessionController(ctx, sessionId, promptManager) {
      const store = createStore({
        phase: 'idle',
        registered: [],
        git: [],
        other: [],
        truncated: false,
        remoteSkipped: false,
        canRegister: false,
        expanded: false,
        home: currentHome(),
      })
      let started = false
      let disposed = false
      let mountedCount = 0
      let generation = 0
      let activeAbort = null
      let refreshCalled = false
      let refreshInFlight = false
      let refreshSettled = false
      let lastKey = null
      let promptAllowed = false
      let pickerUnavailable = false
      let lastReadySnapshot = null
      let expanded = false
      const cleanups = []

      function currentHome() {
        const home = ctx.remote && ctx.remote.$host ? ctx.remote.$host.home : undefined
        return typeof home === 'string' ? home : undefined
      }

      function canRegisterNow() {
        return promptManager !== null && promptManager !== undefined
          && typeof promptManager.canPrompt === 'function'
          && promptManager.canPrompt() === true
      }

      function publish(patch) {
        store.set({ ...store.get(), ...patch, expanded, home: currentHome() })
      }

      function cancelActive() {
        generation += 1
        if (activeAbort !== null) {
          activeAbort.abort()
          activeAbort = null
        }
      }

      function publishEmpty(phase) {
        cancelActive()
        lastKey = null
        promptAllowed = false
        publish({
          phase,
          registered: [],
          git: [],
          other: [],
          truncated: false,
          remoteSkipped: false,
          canRegister: false,
        })
      }

      function dedupePaths(pending) {
        const seen = new Set()
        const paths = []
        for (const entry of pending) {
          const key = pathKey(entry.path)
          if (seen.has(key)) continue
          seen.add(key)
          paths.push(entry.path)
        }
        return paths
      }

      function offerPrompts() {
        if (disposed || mountedCount <= 0 || !promptAllowed) return
        const snapshot = store.get()
        if (snapshot.phase !== 'ready') return
        if (!promptManager || typeof promptManager.enqueue !== 'function') return
        for (const entry of snapshot.git) promptManager.enqueue(sessionId, entry.root, entry.name)
      }

      function finish(gen, patch) {
        if (disposed || gen !== generation) return
        publish(patch)
        if (patch.phase === 'ready') {
          const current = store.get()
          lastReadySnapshot = {
            registered: current.registered,
            git: current.git,
            other: current.other,
            truncated: current.truncated,
            remoteSkipped: current.remoteSkipped,
          }
        }
        offerPrompts()
      }

      function startClassification(view, items) {
        cancelActive()
        const generationAtStart = generation
        const abort = new AbortController()
        activeAbort = abort
        const currentWorkspace = items.find((workspace) =>
          Array.isArray(workspace.sessionIds) && workspace.sessionIds.includes(sessionId))
        const split = splitByWorkspace(
          view.accesses,
          items,
          currentWorkspace ? currentWorkspace.workspaceId : undefined,
        )
        promptAllowed = true
        publish({
          phase: 'classifying',
          registered: split.registered,
          git: [],
          other: [],
          truncated: view.truncated === true,
          remoteSkipped: view.remoteSkipped === true,
          canRegister: canRegisterNow(),
        })
        const picker = typeof ctx.get === 'function' ? ctx.get('remote.directoryPicker') : undefined
        if (pickerUnavailable || !picker || typeof picker.list !== 'function') {
          finish(generationAtStart, {
            phase: 'degraded',
            registered: split.registered,
            git: [],
            other: dedupePaths(split.pending),
            truncated: view.truncated === true,
            remoteSkipped: view.remoteSkipped === true,
            canRegister: canRegisterNow(),
          })
          return
        }
        const files = typeof ctx.get === 'function' ? ctx.get('remote.workspaceFiles') : undefined
        const trackedPicker = {
          list(candidate, requestSignal) {
            let pending
            try {
              pending = Promise.resolve(picker.list(candidate, requestSignal))
            } catch (error) {
              pending = Promise.reject(error)
            }
            return pending.then(
              (result) => {
                if (result && result.ok !== true && result.error
                  && result.error.code === 'directory-picker/unavailable') {
                  pickerUnavailable = true
                }
                return result
              },
              (error) => {
                if (error && error.code === 'directory-picker/unavailable') pickerUnavailable = true
                throw error
              },
            )
          },
        }
        resolvePending(split.pending, {
          picker: trackedPicker,
          files: files && typeof files.stat === 'function' ? files : undefined,
          sessionId,
          signal: abort.signal,
          excludeRoot: view.root,
        }).then((result) => {
          if (disposed || generationAtStart !== generation) return
          activeAbort = null
          finish(generationAtStart, {
            phase: result.degraded ? 'degraded' : 'ready',
            registered: split.registered,
            git: result.degraded ? [] : result.git,
            other: result.other,
            truncated: view.truncated === true,
            remoteSkipped: view.remoteSkipped === true,
            canRegister: canRegisterNow(),
          })
        }).catch((error) => {
          if (disposed || generationAtStart !== generation) return
          if (error && error.name === 'AbortError') return
          activeAbort = null
          finish(generationAtStart, {
            phase: 'ready',
            registered: split.registered,
            git: [],
            other: dedupePaths(split.pending),
            truncated: view.truncated === true,
            remoteSkipped: view.remoteSkipped === true,
            canRegister: canRegisterNow(),
          })
        })
      }

      function evaluate() {
        if (disposed) return
        const sessionsState = ctx.sessions && ctx.sessions.list ? ctx.sessions.list.getSnapshot() : undefined
        const wsState = ctx.workspaces && ctx.workspaces.list ? ctx.workspaces.list.getSnapshot() : undefined
        const projection = sessionsState && sessionsState.projectionsBySession
          ? sessionsState.projectionsBySession[sessionId]
          : undefined
        const projectionState = projection ? projection.state : undefined
        const view = projection && projection.values ? projection.values.crossProjectAccess : undefined
        const usableView = view !== null && typeof view === 'object' && !Array.isArray(view)
        if (projectionState === 'error' || projectionState === 'migration-required') {
          publishEmpty('unavailable')
          return
        }
        if (projectionState === 'loading' && !refreshCalled) {
          refreshCalled = true
          refreshInFlight = true
          refreshSettled = false
          let pending
          try {
            pending = Promise.resolve(ctx.sessions.refreshProjections(sessionId))
          } catch (error) {
            pending = Promise.reject(error)
          }
          pending.then(
            () => { refreshInFlight = false; refreshSettled = true; evaluate() },
            () => { refreshInFlight = false; refreshSettled = true; evaluate() },
          )
          if (!usableView) {
            publishEmpty('idle')
            return
          }
        }
        if (!usableView) {
          if (!refreshCalled) {
            refreshCalled = true
            refreshInFlight = true
            refreshSettled = false
            publishEmpty('idle')
            let pending
            try {
              pending = Promise.resolve(ctx.sessions.refreshProjections(sessionId))
            } catch (error) {
              pending = Promise.reject(error)
            }
            pending.then(
              () => { refreshInFlight = false; refreshSettled = true; evaluate() },
              () => { refreshInFlight = false; refreshSettled = true; evaluate() },
            )
            return
          }
          if (refreshInFlight) {
            publishEmpty('idle')
            return
          }
          if (refreshSettled) {
            publishEmpty('unavailable')
            return
          }
          publishEmpty('idle')
          return
        }
        const workspacePhase = wsState ? wsState.phase : undefined
        const workspaceError = wsState ? wsState.state === 'error' : false
        if (workspacePhase !== 'ready') {
          if (workspaceError) publishEmpty('unavailable')
          else publishEmpty('idle')
          return
        }
        if (workspaceError) {
          cancelActive()
          lastKey = null
          promptAllowed = false
          if (lastReadySnapshot !== null) {
            publish({
              phase: 'ready',
              registered: lastReadySnapshot.registered,
              git: lastReadySnapshot.git,
              other: lastReadySnapshot.other,
              truncated: lastReadySnapshot.truncated,
              remoteSkipped: lastReadySnapshot.remoteSkipped,
              canRegister: false,
            })
          } else {
            publish({
              phase: 'unavailable',
              registered: [],
              git: [],
              other: [],
              truncated: false,
              remoteSkipped: false,
              canRegister: false,
            })
          }
          return
        }
        const items = wsState && Array.isArray(wsState.items) ? wsState.items : []
        const home = currentHome()
        let key
        try {
          key = JSON.stringify({
            view,
            workspaces: items.map((workspace) => ({
              id: workspace.workspaceId,
              title: workspace.title,
              path: workspace.path,
              sessions: workspace.sessionIds,
            })),
          })
        } catch {
          key = null
        }
        if (lastKey !== null && key === lastKey) {
          const canRegister = canRegisterNow()
          if (store.get().home !== home || store.get().canRegister !== canRegister) publish({ canRegister })
          offerPrompts()
          return
        }
        lastKey = key
        startClassification(view, items)
      }

      function ensure() {
        if (started || disposed) return
        started = true
        const offSessions = ctx.sessions.list.subscribe(() => evaluate())
        const offWorkspaces = ctx.workspaces.list.subscribe(() => evaluate())
        const offReset = typeof ctx.on === 'function'
          ? ctx.on('connection/reset', () => evaluate())
          : () => {}
        cleanups.push(offSessions, offWorkspaces, offReset)
        evaluate()
      }

      function attach() {
        if (disposed) return
        mountedCount += 1
        ensure()
        offerPrompts()
      }

      function detach() {
        if (mountedCount > 0) mountedCount -= 1
      }

      function setExpanded(value) {
        if (disposed) return
        expanded = value === true
        publish({})
      }

      function openRegister(root, name) {
        if (disposed) return
        if (promptManager && typeof promptManager.openForce === 'function') {
          promptManager.openForce(sessionId, root, name)
        }
      }

      function dispose() {
        if (disposed) return
        disposed = true
        mountedCount = 0
        cancelActive()
        for (const cleanup of cleanups) {
          try {
            if (typeof cleanup === 'function') cleanup()
          } catch {
            // Disposal continues even if one unsubscribe throws.
          }
        }
        cleanups.length = 0
      }

      function face() {
        return {
          useCross(selector) {
            return useStore(store, selector)
          },
          ensure,
          attach,
          detach,
          setExpanded,
          openRegister,
        }
      }

      return { store, ensure, attach, detach, setExpanded, openRegister, dispose, evaluate, face }
    }
```

Replace the `const __testing = { ... }` block with:

```js
    const __testing = {
      normalizeAbsolute,
      parentOf,
      isWithin,
      pathKey,
      matchWorkspace,
      abbreviatePath,
      createStore,
      splitByWorkspace,
      discoverGitRoot,
      resolvePending,
      mapLimit,
      readPrompted,
      writePrompted,
      rememberPrompt,
      createPromptManager,
      createSessionController,
    }
```

- [ ] **Step 4: Run the plugin tests to verify they pass**

Run: `node --test packages/cross-project-access/test/plugin.test.js`
Expected: PASS (14 tests).

- [ ] **Step 5: Commit**

```bash
git add packages/cross-project-access/client.js packages/cross-project-access/test/plugin.test.js
git commit -m "feat: add per-session cross-project controller"
```

## Chunk 5: Environment rows, fold rendering, and registration dialog UI

### Task 8: UI components and view-model tests

**Files:**
- Modify: `packages/cross-project-access/client.js`
- Modify: `packages/cross-project-access/test/plugin.test.js`

- [ ] **Step 1: Append the failing UI tests**

Append to `packages/cross-project-access/test/plugin.test.js`:

```js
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
```

- [ ] **Step 2: Run the plugin tests to verify they fail**

Run: `node --test packages/cross-project-access/test/plugin.test.js`
Expected: FAIL with undefined `T.buildRows` / `T.EnvironmentRow` / `T.RegistrationOverlay`.

- [ ] **Step 3: Implement the CSS, view model, row component, and dialog component**

Insert after the `en` dictionary in `packages/cross-project-access/client.js`:

```js
    const CSS = `
.dsh-cpa-place {
  display: flex;
  align-items: baseline;
  gap: 4px;
  min-width: 0;
  overflow: hidden;
  white-space: nowrap;
}
.dsh-cpa-name { min-width: 0; overflow: hidden; text-overflow: ellipsis; }
.dsh-cpa-path {
  min-width: 4em;
  flex: 1 1 0;
  overflow: hidden;
  text-overflow: ellipsis;
  color: var(--dsw-alias-label-tertiary);
  font-family: var(--ds-font-family-code);
}
.dsh-cpa-path::before { content: "·" / ""; padding: 0 4px; }
.dsh-cpa-badge { flex: none; color: var(--dsw-alias-label-tertiary); font-size: 12px; }
.dsh-cpa-trailing {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  flex: none;
  margin-left: auto;
}
.dsh-cpa-access { color: var(--dsw-alias-label-secondary); font-size: 12px; white-space: nowrap; }
.dsh-cpa-action {
  border: none;
  background: transparent;
  color: var(--dsw-alias-label-primary);
  cursor: pointer;
  font: inherit;
  font-size: 12px;
  padding: 0 2px;
}
.dsh-cpa-action:hover { text-decoration: underline; }
.dsh-cpa-note { color: var(--dsw-alias-label-tertiary); font-size: 12px; }
.dsh-cpa-root {
  pointer-events: auto;
  position: fixed;
  inset: 0;
  z-index: 1000;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: max(24px, var(--dsh-frame-overlay-top, 24px)) 24px;
}
.dsh-cpa-mask {
  position: absolute;
  inset: var(--dsh-frame-chrome-top, 0px) 0 0;
  backdrop-filter: var(--dsw-mask-blur);
  pointer-events: none;
}
.dsh-cpa-mask::after {
  content: '';
  position: absolute;
  inset: 0;
  background: var(--dsw-alias-bg-mask-1);
}
.dsh-cpa-dialog {
  box-sizing: border-box;
  position: relative;
  z-index: 1;
  display: flex;
  flex-direction: column;
  gap: 12px;
  width: min(420px, 100%);
  max-height: 100%;
  padding: 22px 24px;
  overflow: hidden;
  border-radius: var(--dsw-radius-panel);
  background: var(--dsw-alias-bg-layer-2);
  box-shadow: var(--dsw-elevation-prominent);
  color: var(--dsw-alias-label-primary);
}
.dsh-cpa-dialog:focus { outline: none; }
.dsh-cpa-title { margin: 0; font-size: 16px; line-height: 24px; font-weight: 500; }
.dsh-cpa-desc { margin: 0; font-size: 14px; line-height: 22px; }
.dsh-cpa-error { margin: 0; color: var(--dsw-alias-state-error-primary); font-size: 13px; line-height: 20px; }
.dsh-cpa-actions { display: flex; justify-content: flex-end; gap: 8px; margin-top: 8px; }
.dsh-cpa-btn {
  border: none;
  border-radius: var(--dsw-radius-md);
  background: transparent;
  color: var(--dsw-alias-label-primary);
  cursor: pointer;
  font: inherit;
  font-size: 14px;
  line-height: 22px;
  padding: 6px 14px;
  box-shadow: inset 0 0 0 var(--dsh-hairline-width, 0.5px) var(--dsw-alias-border-l3);
}
.dsh-cpa-btn:hover:not(:disabled) { background: var(--dsw-alias-interactive-bg-hover); }
.dsh-cpa-btn:disabled { cursor: not-allowed; opacity: 0.4; }
.dsh-cpa-primary {
  background: var(--dsw-alias-button-primary-fill);
  color: var(--dsw-alias-label-primary-foreground);
  box-shadow: none;
}
.dsh-cpa-primary:hover:not(:disabled) { background: var(--dsw-alias-button-primary-hover); }
`
```

Insert before `const __testing = {`:

```js
    function buildRows(snapshot, t, home) {
      const rows = []
      for (const item of snapshot.registered || []) {
        if (!item || typeof item.root !== 'string') continue
        rows.push({
          kind: 'workspace',
          key: 'workspace:' + item.workspaceId,
          title: item.title,
          detail: abbreviatePath(item.root, home),
          rawPath: item.root,
          access: item.access,
        })
      }
      for (const item of snapshot.git || []) {
        if (!item || typeof item.root !== 'string') continue
        rows.push({
          kind: 'git',
          key: 'git:' + pathKey(item.root),
          title: item.name,
          detail: abbreviatePath(item.root, home),
          rawPath: item.root,
          access: item.access,
        })
      }
      const other = Array.isArray(snapshot.other) ? snapshot.other : []
      if (other.length > 0) {
        rows.push({
          kind: 'other',
          key: 'other',
          title: t('other.label', { count: other.length }),
          detail: other.slice(0, 3).map((item) => abbreviatePath(item, home)).join(', '),
          fullPaths: other.slice(),
          access: null,
        })
      }
      return rows
    }

    function cpaIcon(kind) {
      const common = {
        width: 16,
        height: 16,
        viewBox: '0 0 16 16',
        fill: 'none',
        stroke: 'currentColor',
        strokeWidth: 1.4,
        strokeLinecap: 'round',
        strokeLinejoin: 'round',
        'aria-hidden': 'true',
      }
      if (kind === 'git') {
        return h('svg', common, h('path', { d: 'M5 3v6a2 2 0 0 0 2 2h2M5 3l2 2M5 3L3 5M9 9l2 2M9 9l2-2' }))
      }
      return h('svg', common, h('path', { d: 'M2 4h4l1.2 1.5H14v6.5H2z' }))
    }

    function renderNote(key, text) {
      return h('div', { key: key, 'data-session-panel-row': '' },
        h('span', { 'data-row-part': 'body' },
          h('span', { 'data-row-part': 'content' },
            h('span', { className: 'dsh-cpa-note' }, text))))
    }

    function renderRow(row, options) {
      const { t, canRegister, openRegister } = options
      const tipLines = [t('attempt.tip')]
      if (Array.isArray(row.fullPaths)) tipLines.push(...row.fullPaths)
      else if (typeof row.rawPath === 'string') tipLines.push(row.rawPath)
      const title = tipLines.join('\n')
      const trailing = []
      if (row.kind !== 'other') {
        trailing.push(h('span', { key: 'access', className: 'dsh-cpa-access' },
          row.access === 'write' ? t('access.write') : t('access.read')))
      }
      if (row.kind === 'git' && canRegister) {
        trailing.push(h('button', {
          key: 'register',
          type: 'button',
          className: 'dsh-cpa-action',
          onClick: () => openRegister(row.rawPath, row.title),
        }, t('action.register')))
      }
      const children = [
        h('span', { key: 'body', 'data-row-part': 'body' },
          h('span', { key: 'icon', 'data-row-part': 'icon', 'aria-hidden': 'true' }, cpaIcon(row.kind)),
          h('span', { key: 'content', 'data-row-part': 'content' },
            h('span', { className: 'dsh-cpa-place', title },
              h('span', { className: 'dsh-cpa-name' }, row.title),
              row.detail !== '' ? h('span', { className: 'dsh-cpa-path' }, row.detail) : null,
              row.kind === 'git' ? h('span', { className: 'dsh-cpa-badge' }, t('git.unregistered')) : null))),
      ]
      if (trailing.length > 0) {
        children.push(h('span', { key: 'trailing', 'data-row-part': 'trailing', className: 'dsh-cpa-trailing' }, ...trailing))
      }
      return h('div', { key: row.key, 'data-session-panel-row': '' }, ...children)
    }

    function EnvironmentRow(props) {
      const { useCross, ensure, attach, detach, setExpanded, openRegister, t, renderFactorySlot } = props
      const snapshot = useCross((value) => value)
      ensure()
      React.useEffect(() => {
        attach()
        return () => detach()
      }, [])
      if (snapshot.phase === 'idle' || snapshot.phase === 'unavailable') return null
      const rows = buildRows(snapshot, t, snapshot.home)
      if (rows.length === 0 && !snapshot.remoteSkipped && !snapshot.truncated) return null
      const fold = rows.length >= 7
      const visible = fold && !snapshot.expanded ? rows.slice(0, 5) : rows
      const children = [h('style', { key: 'style' }, CSS)]
      for (const row of visible) {
        children.push(renderRow(row, { t, canRegister: snapshot.canRegister, openRegister }))
      }
      if (fold) {
        children.push(renderFactorySlot('conversation.session.panel.fold', {
          expanded: !!snapshot.expanded,
          label: snapshot.expanded ? t('fold.less') : t('fold.more', { count: rows.length - 5 }),
          name: t('fold.name'),
          onToggle: () => setExpanded(!snapshot.expanded),
        }))
      }
      if (snapshot.truncated) children.push(renderNote('truncated', t('note.truncated')))
      if (snapshot.remoteSkipped) children.push(renderNote('remote-skipped', t('note.remoteSkipped')))
      return h(React.Fragment, null, ...children)
    }

    function RegistrationOverlay(props) {
      const { dialog, confirm, cancel, t } = props
      const state = useStore(dialog)
      const current = state.current
      const dialogRef = React.useRef(null)
      const previousFocus = React.useRef(null)
      const currentKey = current ? current.sessionId + '\0' + current.root : null
      React.useEffect(() => {
        if (current === null) return
        const doc = typeof document !== 'undefined' ? document : undefined
        previousFocus.current = doc ? doc.activeElement : null
        if (dialogRef.current && typeof dialogRef.current.focus === 'function') dialogRef.current.focus()
        return () => {
          const previous = previousFocus.current
          if (previous && typeof previous.focus === 'function') previous.focus()
        }
      }, [currentKey])
      React.useEffect(() => {
        if (current === null || typeof document === 'undefined') return
        const onKeyDown = (event) => {
          if (event.key === 'Escape' && current.busy !== true) {
            event.preventDefault()
            cancel()
          }
        }
        document.addEventListener('keydown', onKeyDown)
        return () => document.removeEventListener('keydown', onKeyDown)
      }, [currentKey, current ? current.busy : false, cancel])
      if (current === null) return null
      return h(React.Fragment, null,
        h('style', { key: 'style' }, CSS),
        h('div', {
          key: 'overlay',
          className: 'dsh-cpa-root',
          onMouseDown: (event) => {
            if (event.target === event.currentTarget && current.busy !== true) cancel()
          },
        },
          h('div', { key: 'mask', className: 'dsh-cpa-mask', 'aria-hidden': 'true' }),
          h('div', {
            key: 'dialog',
            className: 'dsh-cpa-dialog',
            role: 'dialog',
            'aria-modal': 'true',
            'aria-labelledby': 'dsh-cpa-dialog-title',
            tabIndex: -1,
            ref: dialogRef,
          },
            h('h2', { id: 'dsh-cpa-dialog-title', className: 'dsh-cpa-title' }, t('dialog.title')),
            h('p', { className: 'dsh-cpa-desc' },
              t('dialog.description', { name: current.name, path: current.root })),
            current.error ? h('p', { className: 'dsh-cpa-error', role: 'alert' }, current.error) : null,
            h('div', { className: 'dsh-cpa-actions' },
              h('button', {
                type: 'button',
                className: 'dsh-cpa-btn',
                disabled: current.busy === true,
                onClick: cancel,
              }, t('dialog.cancel')),
              h('button', {
                type: 'button',
                className: 'dsh-cpa-btn dsh-cpa-primary',
                disabled: current.busy === true,
                onClick: confirm,
              }, current.busy === true ? t('dialog.busy') : t('dialog.confirm'))))))
    }
```

Replace the `const __testing = { ... }` block with:

```js
    const __testing = {
      normalizeAbsolute,
      parentOf,
      isWithin,
      pathKey,
      matchWorkspace,
      abbreviatePath,
      createStore,
      splitByWorkspace,
      discoverGitRoot,
      resolvePending,
      mapLimit,
      readPrompted,
      writePrompted,
      rememberPrompt,
      createPromptManager,
      createSessionController,
      buildRows,
      EnvironmentRow,
      RegistrationOverlay,
    }
```

- [ ] **Step 4: Run the plugin tests to verify they pass**

Run: `node --test packages/cross-project-access/test/plugin.test.js`
Expected: PASS (19 tests).

- [ ] **Step 5: Commit**

```bash
git add packages/cross-project-access/client.js packages/cross-project-access/test/plugin.test.js
git commit -m "feat: render cross-project environment rows and dialog"
```

## Chunk 6: Plugin wiring, documentation, and final verification

### Task 9: Wire the Client plugin slots, controllers, and prompt manager

**Files:**
- Modify: `packages/cross-project-access/client.js`
- Modify: `packages/cross-project-access/test/plugin.test.js`

- [ ] **Step 1: Append the failing apply wiring tests**

Append to `packages/cross-project-access/test/plugin.test.js`:

```js
function makeApplyContext(options = {}) {
  const {
    provideOverlay = true,
    workspaces = [{ workspaceId: 'w1', title: 'Proj', path: '/a/proj', sessionIds: ['s1'] }],
    view = {
      root: '/a/proj',
      accesses: [{ path: '/b/x', access: 'read' }],
      truncated: false,
      remoteSkipped: false,
    },
  } = options
  const registrations = []
  const locales = []
  const effects = []
  const sessionsList = snapshotStore({
    projectionsBySession: { s1: { state: 'ready', values: { crossProjectAccess: view } } },
  })
  const workspacesList = snapshotStore({ items: workspaces, state: 'idle', phase: 'ready' })
  const remotes = {
    'remote.directoryPicker': {
      async list(candidate) { return { ok: true, value: { path: candidate, entries: [] } } },
    },
    'remote.workspace': {
      async create() { return { ok: true, value: { workspace: { workspaceId: 'w2' }, created: true } } },
    },
  }
  let overlayAvailable = false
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
        if (name === 'shell.overlay' && !provideOverlay) return () => {}
        const result = callback()
        return typeof result === 'function' ? result : () => {}
      },
      register(definition, component) {
        registrations.push({ definition, component })
        return () => {}
      },
      spec(name) {
        return name === 'shell.overlay' && overlayAvailable ? {} : undefined
      },
    },
    sessions: { list: sessionsList, async refreshProjections() {} },
    workspaces: { list: workspacesList },
    remote: { $host: { home: '/home/u' } },
    get(name) { return remotes[name] },
    on() { return () => {} },
  }
  return { ctx, registrations, locales, effects, sessionsList, workspacesList, remotes }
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
```

- [ ] **Step 2: Run the plugin tests to verify they fail**

Run: `node --test packages/cross-project-access/test/plugin.test.js`
Expected: FAIL because the registered environment row is missing (`rowReg` is undefined) and only the locale is registered.

- [ ] **Step 3: Replace the placeholder apply with full wiring**

Insert before `const __testing = {` in `packages/cross-project-access/client.js`:

```js
    function isWorkspaceRootRegistered(ctx, root) {
      const state = ctx.workspaces && ctx.workspaces.list ? ctx.workspaces.list.getSnapshot() : undefined
      const items = state && Array.isArray(state.items) ? state.items : []
      const key = pathKey(root)
      return items.some((workspace) =>
        workspace && typeof workspace.path === 'string' && pathKey(workspace.path) === key)
    }
```

Replace the existing `apply(ctx) { ... }` method in the returned plugin object with:

```js
      apply(ctx) {
        const t = ctx.locale.bind(NS)
        const storage = browserStorage()
        let overlayAvailable = false
        const controllers = new Map()
        ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'cross-project-access.locale')
        const promptManager = createPromptManager({
          storage,
          t,
          getRemote: () => (typeof ctx.get === 'function' ? ctx.get('remote.workspace') : undefined),
          isOverlayAvailable: () => overlayAvailable,
          isRegistered: (root) => isWorkspaceRootRegistered(ctx, root),
        })
        const controllerOf = (sessionId) => {
          let controller = controllers.get(sessionId)
          if (controller === undefined) {
            controller = createSessionController(ctx, sessionId, promptManager)
            controllers.set(sessionId, controller)
          }
          return controller
        }
        ctx.effect(() => () => {
          for (const controller of controllers.values()) controller.dispose()
          controllers.clear()
          promptManager.dispose()
        }, 'cross-project-access.controllers')
        ctx.slots.inject('shell.overlay', () => {
          overlayAvailable = true
          for (const controller of controllers.values()) controller.evaluate()
          const dispose = ctx.slots.register({
            name: 'shell.overlay',
            id: 'cross-project-access.dialog',
            locale: NS,
            inject: () => ({
              dialog: promptManager.store,
              confirm: promptManager.confirm,
              cancel: promptManager.cancel,
            }),
          }, RegistrationOverlay)
          return () => {
            overlayAvailable = false
            if (typeof dispose === 'function') dispose()
          }
        })
        ctx.slots.inject('conversation.session.panel.environment.row', () => ctx.slots.register({
          name: 'conversation.session.panel.environment.row',
          id: 'cross-project-access.external',
          order: 5,
          locale: NS,
          inject: (sessionId) => controllerOf(sessionId).face(),
        }, EnvironmentRow))
      },
```

- [ ] **Step 4: Run the plugin tests to verify they pass**

Run: `node --test packages/cross-project-access/test/plugin.test.js`
Expected: PASS (21 tests).

- [ ] **Step 5: Commit**

```bash
git add packages/cross-project-access/client.js packages/cross-project-access/test/plugin.test.js
git commit -m "feat: wire cross-project access plugin slots and controllers"
```

### Task 10: Package READMEs, root README entries, and full test run

**Files:**
- Create: `packages/cross-project-access/README.md`
- Create: `packages/cross-project-access/README.zh.md`
- Modify: `README.md`
- Modify: `README.zh.md`
- Modify: `packages/cross-project-access/test/package.test.js`

- [ ] **Step 1: Add the failing README tests**

Append to `packages/cross-project-access/test/package.test.js`:

```js
test('README files describe the plugin and appear in the root plugin table', async () => {
  const en = await readText('README.md')
  const zh = await readText('README.zh.md')
  assert.match(en, /Cross-project access/)
  assert.match(zh, /跨项目访问/)
  const rootEn = await readFile(new URL('../../../README.md', import.meta.url), 'utf8')
  const rootZh = await readFile(new URL('../../../README.zh.md', import.meta.url), 'utf8')
  assert.match(rootEn, /packages\/cross-project-access\/README\.md/)
  assert.match(rootZh, /packages\/cross-project-access\/README\.zh\.md/)
})
```

- [ ] **Step 2: Run the package test to verify it fails**

Run: `node --test packages/cross-project-access/test/package.test.js`
Expected: FAIL with `ENOENT` for the new package READMEs.

- [ ] **Step 3: Create both package READMEs**

Create `packages/cross-project-access/README.md`:

```markdown
# Cross-project access

Shows which projects a DSH Session has tried to access outside its own
workspace, directly in the **Environment** rows of the Session panel, and offers
to register unregistered Git roots as DSH workspaces.

## Install

From this monorepo:

```sh
dsh plugin --profile web add ./packages/cross-project-access
```

From GitHub Packages (requires a GitHub token with `read:packages`):

```sh
npm config set @eomecon:registry https://npm.pkg.github.com
npm config set //npm.pkg.github.com/:_authToken <GITHUB_TOKEN>
dsh plugin --profile web add @eomecon/dsh-cross-project-access
```

## Usage

Open a Session and show its Session panel. Rows under **Environment** appear
when the Session has attempted to use paths outside its workspace root:

- Registered workspaces show their title, abbreviated path, and `Read` or
  `Read-write` label.
- Unregistered Git roots show their directory name, path, an `Unregistered`
  badge, and a **Register as workspace** button. A confirmation dialog opens
  automatically once per Session and Git root in this browser.
- Other external paths are grouped into one row with a count, the first three
  paths, and the complete list in the row tooltip.

Access is counted from `tool/call` arguments only (`read`, `read_image`,
`write`, `edit`, `glob`, `grep`, `apply_patch`). It shows **attempted** access
from tool call arguments, not whether execution succeeded.

The confirmation dialog registers the Git root through the existing workspace
create API. It does not change the Session's workspace, working directory, or
permissions.

## Limitations

- Shell commands (`bash`, `pwsh`, `terminal`) are not parsed, so paths used only
  through a shell command are not shown.
- Only top-level `tool/call` events are counted; subagent Sessions, nested
  `tool/ptc-dispatch` events, and tools that do not emit `tool/call` are not
  tracked.
- Fork-inherited events (`seq < inheritedEventCount`) are ignored; only
  accesses after the fork are counted.
- Accesses on remote execution hosts are skipped and shown with a muted notice.
- Path handling is lexical; symlinks are not resolved.
- Git root discovery needs a Host directory-listing backend
  (`directoryPicker/list`). Without it, unmatched paths are grouped as other
  external paths and no registration dialog is offered.
- The automatic dialog only appears while the Session panel is mounted; opening
  the panel later shows it.
- Prompt records live in this browser's `localStorage`. Another browser or
  cleared storage prompts again.
```

Create `packages/cross-project-access/README.zh.md`:

```markdown
# 跨项目访问

在会话面板的 **Environment** 行中显示会话尝试访问的当前工作区之外的项目，并提示把未注册的 Git 根目录注册为 DSH 工作区。

## 安装

从本 monorepo 安装：

```sh
dsh plugin --profile web add ./packages/cross-project-access
```

从 GitHub Packages 安装（需要具有 `read:packages` 权限的 GitHub token）：

```sh
npm config set @eomecon:registry https://npm.pkg.github.com
npm config set //npm.pkg.github.com/:_authToken <GITHUB_TOKEN>
dsh plugin --profile web add @eomecon/dsh-cross-project-access
```

## 使用

打开一个会话并显示它的会话面板。当会话尝试访问工作区根目录之外的路径时，**Environment** 下会出现对应的行：

- 已注册工作区显示标题、缩写路径和“只读”或“读写”标签。
- 未注册的 Git 根目录显示目录名、路径、“未注册”标记和“注册为工作区”按钮。同一浏览器中，每个会话的每个 Git 根目录会自动弹出一次确认窗。
- 其他外部路径合并为一行，显示数量、前三个路径，完整列表在悬停提示中。

访问统计只来自 `tool/call` 参数（`read`、`read_image`、`write`、`edit`、`glob`、`grep`、`apply_patch`），表示模型**尝试**访问，不代表执行成功。

确认窗通过现有工作区创建接口注册 Git 根目录，不改变当前会话的工作区、工作目录或权限。

## 限制

- 不解析 shell 命令（`bash`、`pwsh`、`terminal`），仅通过 shell 使用的路径不会显示。
- 只统计顶层 `tool/call`；子代理会话、嵌套 `tool/ptc-dispatch` 和不产生 `tool/call` 的工具不会计入。
- 忽略 fork 继承的事件（`seq < inheritedEventCount`），只统计 fork 之后的访问。
- 跳过远端执行主机上的访问，并用弱化提示说明。
- 路径只做词法规范化，不解析符号链接。
- Git 根发现依赖 Host 目录列表后端（`directoryPicker/list`）；不可用时未匹配路径归入其他外部路径，也不弹注册确认窗。
- 自动弹窗只在会话面板挂载时出现；之后打开面板会补弹。
- 提示记录保存在当前浏览器的 `localStorage` 中；换浏览器或清空存储后会再次提示。
```

- [ ] **Step 4: Add the plugin to both root README tables**

In `README.md`, add this row after the existing `Session workspace migration` row:

```markdown
| [Cross-project access](packages/cross-project-access/README.md) | `@eomecon/dsh-cross-project-access` | Show attempted cross-project tool access in the Session Environment rows and offer workspace registration for unregistered git roots. |
```

In the same file, add this line to the `packages/` layout block after the existing entry:

```text
  cross-project-access/          # show and register cross-project access
```

In `README.zh.md`, add this row after the existing `会话迁移到其他工作区` row:

```markdown
| [跨项目访问](packages/cross-project-access/README.zh.md) | `@eomecon/dsh-cross-project-access` | 在会话环境行中显示工具尝试访问的跨项目路径，并提示把未注册的 git 根目录注册为工作区。 |
```

In the same file, add this line to the `packages/` layout block after the existing entry:

```text
  cross-project-access/          # 显示跨项目访问并提示注册
```

- [ ] **Step 5: Run the package tests, then the full test suite**

Run: `node --test packages/cross-project-access/test/package.test.js`
Expected: PASS (4 tests).

Run: `pnpm test`
Expected: PASS for all test files under `packages/*/test/*.test.js` (existing migration plugin tests plus the new package, projection, classification, and plugin tests).

Also run `git status --short`; expect only the intended new/modified package and README files, no stray files.

- [ ] **Step 6: Commit**

```bash
git add packages/cross-project-access/README.md packages/cross-project-access/README.zh.md packages/cross-project-access/test/package.test.js README.md README.zh.md
git commit -m "docs: document cross-project access plugin"
```
