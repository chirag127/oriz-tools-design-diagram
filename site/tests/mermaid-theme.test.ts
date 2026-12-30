import { afterEach, expect, it, vi } from 'vitest'

const renderer = vi.hoisted(() => ({
  initialize: vi.fn(),
  parse: vi.fn(),
  render: vi.fn(),
  mermaidAPI: { getDiagramFromText: vi.fn(async (code: string) => ({
    type: 'flowchart-v2',
    db: {
      getVertices: () => new Map([['A', { img: code.includes('@{ img:') ? 'resource' : undefined }]]),
      getEdges: () => [],
      getClasses: () => new Map(),
    },
  })) },
}))
vi.mock('mermaid', () => ({ default: renderer }))

import { renderMermaid, validateMermaid } from '../src/lib/mermaid'
import { TEMPLATES } from '../src/lib/templates'

afterEach(() => vi.unstubAllGlobals())

it('renders with the current shell theme without changing an in-flight diagram', async () => {
  let dark = false
  let configuredTheme = ''
  vi.stubGlobal('document', {
    documentElement: { classList: { contains: (name: string) => name === 'dark' && dark } },
  })
  renderer.initialize.mockImplementation((config: { theme: string }) => { configuredTheme = config.theme })
  renderer.parse.mockResolvedValue({ config: {} })
  renderer.render.mockImplementation(async () => ({ svg: `<svg data-theme="${configuredTheme}"></svg>` }))

  expect((await renderMermaid('graph TD\nA-->B')).svg).toBe('<svg data-theme="default"></svg>')
  dark = true
  expect((await renderMermaid('graph TD\nA-->B')).svg).toBe('<svg data-theme="dark"></svg>')

  const started = Promise.withResolvers<void>()
  const inFlight = Promise.withResolvers<void>()
  renderer.render.mockImplementationOnce(async () => {
    started.resolve()
    await inFlight.promise
    return { svg: `<svg data-theme="${configuredTheme}"></svg>` }
  })

  const first = renderMermaid('graph TD\nA-->B')
  await started.promise
  dark = false
  const second = renderMermaid('graph TD\nA-->B')
  inFlight.resolve()
  expect((await first).svg).toBe('<svg data-theme="dark"></svg>')
  expect((await second).svg).toBe('<svg data-theme="default"></svg>')
})

it('rejects remote and relative resources before Mermaid renders them', async () => {
  renderer.parse.mockClear()
  renderer.render.mockClear()
  for (const resource of ['https://example.invalid/tracker.png', '../tracker.png']) {
    const code = `flowchart TD\nA@{ img: "${resource}" }`
    await expect(renderMermaid(code)).rejects.toThrow(/resources/i)
    expect(await validateMermaid(code)).toMatch(/resources/i)
  }
  expect(renderer.render).not.toHaveBeenCalled()
})

it('accepts the built-in diagrams and ordinary labels', async () => {
  renderer.parse.mockResolvedValue({ config: {} })
  renderer.render.mockResolvedValue({ svg: '<svg></svg>' })
  for (const { code } of TEMPLATES) {
    expect((await renderMermaid(code)).svg).toBe('<svg></svg>')
  }
  expect((await renderMermaid('flowchart TD\nA["Hello!<br/>World &amp; friends"]')).svg).toBe('<svg></svg>')
  expect((await renderMermaid('flowchart TD\nA@{ shape: rect }')).svg).toBe('<svg></svg>')
  expect((await renderMermaid('%%{init: {"theme": "dark"}}%%\nflowchart TD\nA-->B\nclassDef accent fill:#fff,stroke:#333\nclass A accent\nstyle B fill:#eee\nlinkStyle 0 stroke:#444')).svg).toBe('<svg></svg>')
  expect((await renderMermaid('---\nconfig:\n  theme: forest\n---\nflowchart TD\nA-->B')).svg).toBe('<svg></svg>')
})
