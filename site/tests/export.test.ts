import { describe, it, expect } from 'vitest'
import { normalizeSvg, svgDimensions } from '../src/lib/export'

describe('normalizeSvg', () => {
  it('strips a max-width style so intrinsic size wins', () => {
    const svg = '<svg style="max-width: 100px; color: red" width="200" height="100"></svg>'
    expect(normalizeSvg(svg)).not.toMatch(/max-width/)
  })
  it('leaves clean svg untouched', () => {
    const svg = '<svg width="200" height="100"></svg>'
    expect(normalizeSvg(svg)).toBe(svg)
  })
  it('preserves rendering styles and child constraints when removing the root max-width', () => {
    const svg = '<svg style="max-width: 100px; color: red"><text style="max-width: 20px; fill: blue">label</text></svg>'
    expect(normalizeSvg(svg)).toBe('<svg style="color: red"><text style="max-width: 20px; fill: blue">label</text></svg>')
  })
})

describe('svgDimensions', () => {
  it('reads width/height attrs', () => {
    expect(svgDimensions('<svg width="640" height="480"></svg>')).toEqual({ w: 640, h: 480 })
  })
  it('reads px-suffixed dimensions', () => {
    expect(svgDimensions('<svg width="320px" height="240px"></svg>')).toEqual({ w: 320, h: 240 })
  })
  it('falls back to viewBox', () => {
    expect(svgDimensions('<svg viewBox="0 0 800 600"></svg>')).toEqual({ w: 800, h: 600 })
  })
  it('defaults when nothing parses', () => {
    expect(svgDimensions('<svg></svg>')).toEqual({ w: 800, h: 600 })
  })
  it('ignores child dimensions when the root has a percentage width', () => {
    expect(svgDimensions('<svg width="100%" viewBox="0 0 800 600"><rect width="40" height="20" /></svg>')).toEqual({ w: 800, h: 600 })
  })
  it('supports single-quoted root attributes and comma-separated viewBox values', () => {
    expect(svgDimensions("<svg width='100%' viewBox='0, 0, 320, 240'></svg>")).toEqual({ w: 320, h: 240 })
  })
})
