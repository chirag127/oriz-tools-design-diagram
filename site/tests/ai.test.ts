import { beforeEach, expect, it, vi } from 'vitest'
import type { ChatRequest } from '@chirag127/oriz-ai'

const transport = vi.hoisted(() => ({ chat: vi.fn() }))
vi.mock('@chirag127/oriz-ai', () => ({ createAiClient: () => ({ chat: transport.chat }) }))
beforeEach(() => { transport.chat.mockReset() })

function cancelOnSignal(request: ChatRequest) {
  const { promise, reject } = Promise.withResolvers<string>()
  request.signal!.addEventListener('abort', () => reject(request.signal!.reason), { once: true })
  return { text: promise }
}

import { describeToMermaid, fixMermaid } from '../src/lib/ai'

it('assembles and cleans generated Mermaid while preserving prompt and signal', async () => {
  transport.chat.mockReturnValue({ text: Promise.resolve('```mermaid\nflowchart TD\n A-->B\n```') })
  const controller = new AbortController()
  await expect(describeToMermaid('A leads to B', controller.signal)).resolves.toBe('flowchart TD\n A-->B')
  const request = transport.chat.mock.calls[0][0] as ChatRequest
  expect(request.signal).toBe(controller.signal)
  expect(request.messages[0].content).toContain('output ONLY valid Mermaid diagram code')
  expect(request.messages[1]).toEqual({ role: 'user', content: 'A leads to B' })
})

it('keeps parser evidence and the original code in a repair request', async () => {
  transport.chat.mockReturnValue({ text: Promise.resolve('flowchart TD\n A-->B') })
  await expect(fixMermaid('A->B', 'bad arrow')).resolves.toBe('flowchart TD\n A-->B')
  expect(transport.chat.mock.calls[0][0].messages[1]).toEqual({ role: 'user', content: 'Parser error:\nbad arrow\n\nCode:\nA->B' })
})

it('propagates provider failure instead of manufacturing a diagram', async () => {
  transport.chat.mockReturnValue({ text: Promise.reject(new Error('offline')) })
  await expect(describeToMermaid('a process')).rejects.toThrow('offline')
})

it('passes cancellation through to the pending repair request', async () => {
  transport.chat.mockImplementation(cancelOnSignal)
  const controller = new AbortController()
  const result = fixMermaid('A->B', undefined, controller.signal)
  const aborted = expect(result).rejects.toMatchObject({ name: 'AbortError' })
  controller.abort()
  await aborted
})
