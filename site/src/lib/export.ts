/** Browser-only export helpers: SVG string -> download, SVG -> PNG blob. */

/** Remove only the root sizing constraint, preserving other rendering styles. */
export function normalizeSvg(svg: string): string {
  return svg.replace(/<svg\b[^>]*>/i, (root) =>
    root.replace(/\sstyle\s*=\s*(["'])(.*?)\1/i, (attribute, quote, style) => {
      const declarations = style.split(';').filter((declaration: string) =>
        !/^\s*max-width\s*:/i.test(declaration))
      if (declarations.length === style.split(';').length) return attribute
      const remaining = declarations.map((declaration: string) => declaration.trim()).filter(Boolean).join('; ')
      return remaining ? ` style=${quote}${remaining}${quote}` : ''
    }),
  )
}

export function svgToBlob(svg: string): Blob {
  return new Blob([normalizeSvg(svg)], { type: 'image/svg+xml;charset=utf-8' })
}

/** Parse width/height from an SVG string; fall back to viewBox, then defaults. */
export function svgDimensions(svg: string): { w: number; h: number } {
  const root = svg.match(/<svg\b[^>]*>/i)?.[0] ?? ''
  const wM = root.match(/\swidth\s*=\s*(["'])([\d.]+)(?:px)?\1/i)
  const hM = root.match(/\sheight\s*=\s*(["'])([\d.]+)(?:px)?\1/i)
  let w = wM ? Number(wM[2]) : NaN
  let h = hM ? Number(hM[2]) : NaN
  if (!Number.isFinite(w) || w <= 0 || !Number.isFinite(h) || h <= 0) {
    const vb = root.match(/\sviewBox\s*=\s*(["'])(.*?)\1/i)
    if (vb) {
      const parts = vb[2].trim().split(/[\s,]+/).map(Number)
      if (parts.length === 4 && parts.every(Number.isFinite)) {
        if (!Number.isFinite(w) || w <= 0) w = parts[2]
        if (!Number.isFinite(h) || h <= 0) h = parts[3]
      }
    }
  }
  if (!Number.isFinite(w) || w <= 0) w = 800
  if (!Number.isFinite(h) || h <= 0) h = 600
  return { w, h }
}

/** Rasterize an SVG string to a PNG Blob at the given scale. Browser only. */
export async function svgToPngBlob(svg: string, scale = 2, bg = '#ffffff'): Promise<Blob> {
  const norm = normalizeSvg(svg)
  const { w, h } = svgDimensions(norm)
  const url = URL.createObjectURL(new Blob([norm], { type: 'image/svg+xml;charset=utf-8' }))
  try {
    const img = new Image()
    img.decoding = 'async'
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve()
      img.onerror = () => reject(new Error('SVG failed to load for rasterization'))
      img.src = url
    })
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(w * scale))
    canvas.height = Math.max(1, Math.round(h * scale))
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('Canvas 2D context unavailable')
    if (bg) {
      ctx.fillStyle = bg
      ctx.fillRect(0, 0, canvas.width, canvas.height)
    }
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
    return await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('PNG encode failed'))), 'image/png')
    })
  } finally {
    URL.revokeObjectURL(url)
  }
}
