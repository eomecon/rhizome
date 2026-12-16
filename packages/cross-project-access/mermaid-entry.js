import mermaid from 'mermaid'

export const MAX_MERMAID_SOURCE = 100000

let queue = Promise.resolve()

function serialize(task) {
  const run = queue.then(task, task)
  queue = run.then(() => undefined, () => undefined)
  return run
}

export async function renderMermaidSvg(source, id, colorScheme) {
  if (typeof source !== 'string' || source.length > MAX_MERMAID_SOURCE) {
    throw new Error('mermaid-source-too-large')
  }
  return serialize(async () => {
    await mermaid.initialize({
      startOnLoad: false,
      securityLevel: 'strict',
      suppressErrorRendering: true,
      htmlLabels: false,
      flowchart: { htmlLabels: false },
      theme: colorScheme === 'dark' ? 'dark' : 'default',
    })
    const result = await mermaid.render(String(id), source)
    if (!result || typeof result.svg !== 'string' || result.svg === '') {
      throw new Error('mermaid-invalid-output')
    }
    return result.svg
  })
}
