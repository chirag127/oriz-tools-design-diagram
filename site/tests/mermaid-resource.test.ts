import { expect, it, vi } from 'vitest'
import { renderMermaid, validateMermaid } from '../src/lib/mermaid'

it('rejects real Mermaid image nodes before rendering for every flowchart variant', async () => {
  const image = vi.fn(() => { throw new Error('Unexpected image load') })
  vi.stubGlobal('Image', image)
  try {
    for (const kind of ['graph', 'flowchart', 'flowchart-elk']) {
      for (const resource of ['https://example.invalid/tracker.png', '../tracker.png']) {
        const code = `${kind} TD\nA@{ img: "${resource}" }`
        expect(await validateMermaid(code)).toMatch(/resources/i)
        await expect(renderMermaid(code)).rejects.toThrow(/resources/i)
      }
    }
    expect(await validateMermaid('flowchart TD\nA@{ shape: rect }')).toBeNull()
    expect(image).not.toHaveBeenCalled()
  } finally {
    vi.unstubAllGlobals()
  }
}, 15000)
