import { build } from 'esbuild'
import { writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const result = await build({
  entryPoints: [resolve(root, 'mermaid-entry.js')],
  bundle: true,
  format: 'iife',
  globalName: '__dshMermaidBundle',
  platform: 'browser',
  target: ['es2022'],
  minify: true,
  write: false,
  legalComments: 'none',
  loader: { '.css': 'text' },
})
const code = result.outputFiles[0].text
const wrapper = `window.__ModuleLoader__.load({
  id: '@eomecon/dsh-cross-project-access',
  chunk: 'client.mermaid.js',
  factory(require) {
    let loaded = null
    const load = () => {
      if (loaded === null) loaded = Promise.resolve().then(() => {
${code}
        return __dshMermaidBundle
      })
      return loaded
    }
    return {
      async renderMermaidSvg(source, id, colorScheme) {
        return (await load()).renderMermaidSvg(source, id, colorScheme)
      },
    }
  },
})
`
await writeFile(resolve(root, 'client.mermaid.js'), wrapper)
console.log(`built client.mermaid.js (${wrapper.length} bytes)`)
