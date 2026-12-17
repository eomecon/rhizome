import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { runInNewContext } from 'node:vm'

const root = new URL('../', import.meta.url)
const readText = (name) => readFile(new URL(name, root), 'utf8')
const readJson = async (name) => JSON.parse(await readText(name))

test('package manifest declares the bundle, client entry, and schema dependencies', async () => {
  const pkg = await readJson('package.json')
  assert.equal(pkg.name, '@eomecon/dsh-cross-project-access')
  assert.equal(pkg.type, 'module')
  assert.equal(pkg.exports['.'], './index.js')
  assert.equal(pkg.exports['./client'], './client.js')
  assert.equal(pkg.exports['./locale/*.json'], './locale/*.json')
  assert.equal(pkg.exports['./icon'], './icon.svg')
  assert.equal(
    pkg.engines.dsh,
    '>=0.2.0-rc.1 <0.2.1 || >=0.2.1-alpha.1 <0.2.2 || >=0.2.2-alpha.2 <0.2.3 '
      + '|| >=0.2.3-alpha.1 <0.3.0 || >=0.3.0-alpha.1 <0.4.0',
  )
  assert.equal(pkg.dependencies['@deepseek-ai/schemastery'], '3.20.0')
  assert.equal(pkg.dependencies.zod, '4.6.6')
  assert.equal(pkg.scripts['build:mermaid'], 'node scripts/build-mermaid.mjs')
  assert.ok(pkg.devDependencies.esbuild)
  assert.ok(pkg.devDependencies.mermaid)
  assert.equal(pkg.dependencies.esbuild, undefined)
  assert.equal(pkg.dependencies.mermaid, undefined)
  assert.equal(pkg.dsh.bundle.patch, './cordis.patch.yml')
  assert.equal(pkg.dsh.client.platform, 'web')
  for (const name of [
    '@deepseek-ai/dsh-api-remotes',
    '@deepseek-ai/dsh-api-session-controller',
    '@deepseek-ai/dsh-api-workspace-controller',
    '@deepseek-ai/dsh-api-workspace-files',
    '@deepseek-ai/dsh-client-ui-layout',
    '@deepseek-ai/dsh-client-ui-settings',
    '@deepseek-ai/dsh-client-ui-sidebar-files',
    '@deepseek-ai/dsh-client-ui-sidebar-right',
    '@deepseek-ai/dsh-api-terminal-controller',
    '@deepseek-ai/dsh-client-ui-sidebar-terminal',
    '@deepseek-ai/dsh-client-ui-theme',
    '@deepseek-ai/dsh-client-shortcuts',
  ]) {
    assert.ok(pkg.dsh.client.inject.includes(name), `missing client inject ${name}`)
  }
  assert.ok(!pkg.dsh.client.inject.includes('@deepseek-ai/dsh-client-ui-session-panel'))
  for (const name of [
    'index.js',
    'client.js',
    'cordis.patch.yml',
    'locale/*.json',
    'icon.svg',
    'README.md',
    'README.zh.md',
    'CHANGELOG.md',
    'CHANGELOG.zh.md',
    'client.mermaid.js',
    'LICENSE',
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

test('Mermaid chunk registers the lazy renderer without network loading', async () => {
  const source = await readText('client.mermaid.js')
  let registration = null
  const fakeWindow = { __ModuleLoader__: { load(value) { registration = value } } }
  runInNewContext(source, { window: fakeWindow })
  assert.ok(registration)
  assert.equal(registration.id, '@eomecon/dsh-cross-project-access')
  assert.equal(registration.chunk, 'client.mermaid.js')
  const chunk = registration.factory(() => {
    throw new Error('unexpected external require')
  })
  assert.equal(typeof chunk.renderMermaidSvg, 'function')
  const entry = await readText('mermaid-entry.js')
  const build = await readText('scripts/build-mermaid.mjs')
  for (const text of [entry, build]) {
    assert.doesNotMatch(text, /fetch\(|XMLHttpRequest|https?:\/\//)
  }
})
