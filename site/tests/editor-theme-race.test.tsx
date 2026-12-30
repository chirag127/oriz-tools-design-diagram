import { afterEach, expect, it, vi } from 'vitest'
import type { ReactElement, ReactNode } from 'react'
import type * as React from 'react'

const hooks = vi.hoisted(() => {
  const slots: { value?: unknown; current?: unknown; deps?: unknown[]; cleanup?: () => void }[] = []
  let cursor = 0
  let pending: (() => void)[] = []
  let mounted = true
  let writesAfterUnmount = 0
  const changed = (a: unknown[] | undefined, b: unknown[]) => !a || a.length !== b.length || a.some((v, i) => v !== b[i])
  return {
    begin() { cursor = 0; pending = [] },
    commit() { for (const run of pending) run() },
    unmount() { mounted = false; for (const slot of slots) slot?.cleanup?.() },
    get writesAfterUnmount() { return writesAfterUnmount },
    useState(initial: unknown) {
      const index = cursor++
      if (!(index in slots)) slots[index] = { value: typeof initial === 'function' ? initial() : initial }
      return [slots[index].value, (value: unknown) => {
        if (!mounted) writesAfterUnmount++
        slots[index].value = typeof value === 'function' ? value(slots[index].value) : value
      }]
    },
    useRef(initial: unknown) {
      const index = cursor++
      if (!(index in slots)) slots[index] = { current: initial }
      return slots[index]
    },
    useMemo(factory: () => unknown, deps: unknown[]) {
      const index = cursor++
      if (!slots[index] || changed(slots[index].deps, deps)) slots[index] = { value: factory(), deps }
      return slots[index].value
    },
    useEffect(effect: () => void | (() => void), deps: unknown[]) {
      const index = cursor++
      if (!slots[index] || changed(slots[index].deps, deps)) {
        const old = slots[index]
        slots[index] = { deps }
        pending.push(() => { old?.cleanup?.(); slots[index].cleanup = effect() || undefined })
      }
    },
  }
})
const external = vi.hoisted(() => ({ render: vi.fn(), download: vi.fn(), png: vi.fn() }))
vi.mock('react', async (original) => ({
  ...await original<typeof React>(),
  useState: hooks.useState,
  useRef: hooks.useRef,
  useMemo: hooks.useMemo,
  useCallback: (fn: unknown, deps: unknown[]) => hooks.useMemo(() => fn, deps),
  useEffect: hooks.useEffect,
}))
vi.mock('@chirag127/oriz-ui', () => ({ Alert: 'Alert', AlertDescription: 'AlertDescription', AlertTitle: 'AlertTitle', Badge: 'Badge', Button: 'Button', Card: 'Card', Label: 'Label', Textarea: 'Textarea' }))
vi.mock('../src/lib/mermaid', () => ({ renderMermaid: external.render }))
vi.mock('../src/lib/file', () => ({ downloadBlob: external.download, onDropZone: vi.fn(), readAsText: vi.fn() }))
vi.mock('../src/lib/export', () => ({ svgToBlob: (svg: string) => new Blob([svg]), svgToPngBlob: external.png }))

import Editor from '../src/components/Editor'

type Element = ReactElement<{
  children?: ReactNode
  'aria-label'?: string
  dangerouslySetInnerHTML?: { __html: string }
  disabled?: boolean
  onChange: (event: { target: { value: string } }) => void
  onClick: () => void | Promise<void>
}>
function elements(node: ReactNode): Element[] {
  if (Array.isArray(node)) return node.flatMap(elements)
  if (!node || typeof node !== 'object' || !('props' in node)) return []
  const element = node as Element
  return [element, ...elements(element.props.children)]
}
function view() {
  hooks.begin()
  const tree = elements(Editor())
  hooks.commit()
  return tree
}
function control(tree: Element[], label: string) {
  const found = tree.find(e => e.props['aria-label'] === label || (e.type === 'Button' && e.props.children === label))
  if (!found) throw new Error(`Missing control ${label}`)
  return found.props
}

// Explicitly drain import and rendering promise continuations.
async function flush() { for (let i = 0; i < 12; i++) await Promise.resolve() }

afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals() })

it('prevents stale renders and delayed exports after source, theme, and unmount changes', async () => {
  vi.useFakeTimers()
  let dark = false
  let onThemeChange: (() => void) | undefined
  vi.stubGlobal('document', { documentElement: { classList: { contains: () => dark } } })
  vi.stubGlobal('localStorage', { getItem: () => null, setItem: vi.fn() })
  vi.stubGlobal('MutationObserver', class {
    constructor(callback: () => void) { onThemeChange = callback }
    observe() {}
    disconnect() { onThemeChange = undefined }
  })
  const first = Promise.withResolvers<{ svg: string }>()
  external.render.mockReturnValueOnce(first.promise)
  let tree = view()
  await vi.advanceTimersByTimeAsync(350)
  await flush()
  control(tree, 'Mermaid diagram source').onChange({ target: { value: 'graph TD\nX-->Y' } })
  first.resolve({ svg: '<svg>old</svg>' })
  await flush()
  tree = view()
  expect(control(tree, 'Export SVG').disabled).toBe(true)
  expect(tree.some(e => e.props.dangerouslySetInnerHTML?.__html === '<svg>old</svg>')).toBe(false)

  external.render.mockResolvedValueOnce({ svg: '<svg>new</svg>' })
  await vi.advanceTimersByTimeAsync(350)
  await flush()
  tree = view()
  expect(control(tree, 'Export SVG').disabled).toBe(false)
  const png = Promise.withResolvers<Blob>()
  external.png.mockReturnValueOnce(png.promise)
  const exporting = control(tree, 'Export PNG').onClick()
  const themed = Promise.withResolvers<{ svg: string }>()
  external.render.mockReturnValueOnce(themed.promise)
  dark = true
  onThemeChange!()
  // Even an event handler captured before React commits cannot export stale SVG.
  control(tree, 'Export SVG').onClick()
  png.resolve(new Blob(['old']))
  await exporting
  expect(external.download).not.toHaveBeenCalled()
  tree = view()
  expect(control(tree, 'Export SVG').disabled).toBe(true)
  themed.resolve({ svg: '<svg>dark</svg>' })
  await flush()
  tree = view()
  expect(control(tree, 'Export SVG').disabled).toBe(false)
  control(tree, 'Export SVG').onClick()
  expect(external.download).toHaveBeenCalledOnce()

  const pending = Promise.withResolvers<{ svg: string }>()
  external.render.mockReturnValueOnce(pending.promise)
  control(tree, 'Mermaid diagram source').onChange({ target: { value: 'graph TD\nC-->D' } })
  tree = view()
  await vi.advanceTimersByTimeAsync(350)
  await flush()
  hooks.unmount()
  pending.resolve({ svg: '<svg>after unmount</svg>' })
  await flush()
  expect(hooks.writesAfterUnmount).toBe(0)
})
