import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, realpath, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createCrossProjectFilesService } from '../index.js'
import * as host from '../index.js'

function makeHostContext({ root, accesses = [], workspaces = [] }) {
  const session = { id: 's1' }
  const view = { root, accesses, truncated: false, remoteSkipped: false }
  return {
    ctx: {
      get(name) {
        if (name === 'sessions') return { get: (id) => (id === 's1' ? session : undefined) }
        if (name === 'workspaceRegistry') {
          return { list: () => workspaces.map((path) => ({ path, title: 'workspace' })) }
        }
        return undefined
      },
      sessionProjections: {
        getProjections() {
          return { values: { crossProjectAccess: view } }
        },
      },
    },
  }
}

test('crossProjectFiles lists only validated project directories and reports files, directories, and truncation', async () => {
  const base = await realpath(await mkdtemp(join(tmpdir(), 'cpa-files-')))
  try {
    const repo = join(base, 'repo')
    await mkdir(join(repo, '.git'), { recursive: true })
    await mkdir(join(repo, 'src'), { recursive: true })
    await writeFile(join(repo, 'a.txt'), 'hello')
    await writeFile(join(repo, 'src', 'b.js'), 'console.log(1)')
    const { ctx } = makeHostContext({
      root: join(base, 'current'),
      accesses: [{ path: join(repo, 'src', 'b.js'), access: 'read' }],
    })
    const service = createCrossProjectFilesService(ctx)
    assert.equal(service.typertRemote.service, service)
    assert.equal(service.typertRemote.serviceKey, 'crossProjectFiles')
    assert.equal(service.typertRemote.namespace, 'crossProjectFiles')
    assert.deepEqual(
      service['@deepseek-ai/dsh-typert-protocol/remote-methods'].methods.map((entry) => entry.method),
      ['list'],
    )

    const rootListing = await service.list('s1', repo, repo)
    assert.equal(rootListing.path, repo)
    assert.deepEqual(rootListing.entries.map((entry) => [entry.name, entry.type]), [
      ['.git', 'directory'],
      ['a.txt', 'file'],
      ['src', 'directory'],
    ])
    assert.equal(rootListing.truncated, false)

    const srcListing = await service.list('s1', repo, join(repo, 'src'))
    assert.deepEqual(srcListing.entries, [{ name: 'b.js', type: 'file' }])

    const limited = await createCrossProjectFilesService(ctx, { maxEntries: 1 }).list('s1', repo, repo)
    assert.deepEqual(limited.entries.map((entry) => entry.name), ['.git'])
    assert.equal(limited.truncated, true)
  } finally {
    await rm(base, { recursive: true, force: true })
  }
})

test('crossProjectFiles allows registered workspaces and the current workspace root', async () => {
  const base = await realpath(await mkdtemp(join(tmpdir(), 'cpa-files-')))
  try {
    const workspace = join(base, 'workspace')
    await mkdir(workspace, { recursive: true })
    await writeFile(join(workspace, 'file.txt'), 'x')
    const registered = makeHostContext({
      root: join(base, 'current'),
      accesses: [{ path: join(workspace, 'file.txt'), access: 'read' }],
      workspaces: [workspace],
    })
    const listing = await createCrossProjectFilesService(registered.ctx)
      .list('s1', workspace, workspace)
    assert.deepEqual(listing.entries, [{ name: 'file.txt', type: 'file' }])

    const current = makeHostContext({ root: workspace, accesses: [] })
    const currentListing = await createCrossProjectFilesService(current.ctx)
      .list('s1', workspace, workspace)
    assert.deepEqual(currentListing.entries, [{ name: 'file.txt', type: 'file' }])
  } finally {
    await rm(base, { recursive: true, force: true })
  }
})

test('crossProjectFiles rejects unlisted roots, outside paths, relative paths, and unknown sessions', async () => {
  const base = await realpath(await mkdtemp(join(tmpdir(), 'cpa-files-')))
  try {
    const repo = join(base, 'repo')
    const plain = join(base, 'plain')
    const outside = join(base, 'outside')
    await mkdir(join(repo, '.git'), { recursive: true })
    await mkdir(plain, { recursive: true })
    await mkdir(outside, { recursive: true })
    const { ctx } = makeHostContext({
      root: join(base, 'current'),
      accesses: [{ path: join(repo, 'a.txt'), access: 'read' }],
    })
    const service = createCrossProjectFilesService(ctx)
    await assert.rejects(service.list('s1', plain, plain), /not an allowed project root/)
    await assert.rejects(service.list('s1', repo, outside), /outside/)
    await assert.rejects(service.list('s1', repo, join(repo, '..', 'outside')), /outside/)
    await assert.rejects(service.list('s1', 'relative', 'relative'), /absolute/)
    await assert.rejects(service.list('missing', repo, repo), /session/)
    await assert.rejects(service.list('s1', repo, ''), /absolute/)
  } finally {
    await rm(base, { recursive: true, force: true })
  }
})

test('crossProjectFiles does not follow symlinks outside the allowed project root', async () => {
  const base = await realpath(await mkdtemp(join(tmpdir(), 'cpa-files-')))
  try {
    const repo = join(base, 'repo')
    const outside = join(base, 'outside')
    await mkdir(join(repo, '.git'), { recursive: true })
    await mkdir(outside, { recursive: true })
    await writeFile(join(outside, 'secret.txt'), 'secret')
    await symlink(outside, join(repo, 'link'), 'dir')
    const { ctx } = makeHostContext({
      root: join(base, 'current'),
      accesses: [{ path: join(repo, 'a.txt'), access: 'read' }],
    })
    const service = createCrossProjectFilesService(ctx)
    const listing = await service.list('s1', repo, repo)
    assert.equal(listing.entries.find((entry) => entry.name === 'link')?.type, 'other')
    await assert.rejects(service.list('s1', repo, join(repo, 'link')), /outside/)
  } finally {
    await rm(base, { recursive: true, force: true })
  }
})

test('Host apply provides the crossProjectFiles service when the Host context supports provision', async () => {
  const provided = {}
  const ctx = {
    fiber: {},
    provide(name, value) { provided[name] = value },
    sessionProjections: { async register() {} },
    inject(services, callback) {
      if (!services.includes('settings')) return
      callback({
        effect(fn) { return fn() },
        settings: { configure() { return () => {} } },
      })
    },
  }
  await host.apply(ctx)
  assert.ok(provided.crossProjectFiles)
  assert.equal(provided.crossProjectFiles.typertRemote.namespace, 'crossProjectFiles')
  assert.equal(typeof provided.crossProjectFiles.list, 'function')
  assert.deepEqual(
    provided.crossProjectFiles['@deepseek-ai/dsh-typert-protocol/remote-methods'].methods.map((entry) => entry.method),
    ['list'],
  )
})
