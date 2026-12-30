/** Lazy mermaid loader — heavy lib imported only on first render call. */
type MermaidApi = typeof import('mermaid')['default']

let mermaidPromise: Promise<MermaidApi> | null = null
let lastOperation: Promise<void> = Promise.resolve()
let configuredDark: boolean | null = null
let counter = 0

async function getMermaid(): Promise<MermaidApi> {
  // The renderer is large and should not load until the first diagram operation.
  if (!mermaidPromise) mermaidPromise = import('mermaid').then((m) => m.default)
  const api = await mermaidPromise
  const dark = typeof document !== 'undefined' && document.documentElement.classList.contains('dark')
  if (configuredDark !== dark) {
    api.initialize({
      startOnLoad: false,
      securityLevel: 'strict',
      // Mermaid inserts sanitized label HTML into a live DOM during rendering.
      // Drop inline HTML styles there; diagram style/classDef/theme CSS is checked separately.
      secure: ['secure', 'securityLevel', 'startOnLoad', 'maxTextSize', 'suppressErrorRendering', 'maxEdges', 'dompurifyConfig'],
      dompurifyConfig: {
        FORBID_TAGS: ['style', 'img', 'image', 'iframe', 'object', 'embed', 'video', 'audio', 'source'],
        FORBID_ATTR: ['style'],
      },
      theme: dark ? 'dark' : 'default',
      // Embed the contrast correction in SVG so exports match the preview.
      themeCSS: dark ? '.edgeLabel p { color: #ffffff; }' : '',
      fontFamily: 'ui-sans-serif, system-ui, sans-serif',
      // The preview scrolls at intrinsic size; fitting a wide label makes 100% unreadable.
      flowchart: { htmlLabels: true, curve: 'basis', useMaxWidth: false },
    })
    configuredDark = dark
  }
  return api
}

// Mermaid's configuration is global; serialize operations so a theme change
// cannot change it while an earlier diagram is still rendering.
function withMermaid<T>(operation: (api: MermaidApi) => Promise<T>): Promise<T> {
  const result = lastOperation.then(async () => operation(await getMermaid()))
  lastOperation = result.then(() => {}, () => {})
  return result
}

export interface RenderResult {
  svg: string
}

const resourceError = () => new Error('Images and embedded resources are not supported.')

// Examine CSS only after Mermaid has separated configuration and style fields
// from labels. Decode CSS escapes and comments before checking resource tokens.
function checkCss(value: unknown): void {
  if (typeof value !== 'string') return
  const css = value.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\\(?:\r\n|[\r\n\f])/g, '').replace(/\\([\da-f]{1,6})(?:\r\n|\s)?|\\([^\r\n\f])/gi, (_, hex: string | undefined, literal: string | undefined) => {
    if (hex) {
      const point = Number.parseInt(hex, 16)
      return point > 0 && point <= 0x10ffff ? String.fromCodePoint(point) : '\ufffd'
    }
    return literal ?? ''
  })
  if (/(?:\b(?:url|image|image-set|cross-fade|src)\s*\(|@(?:import|font-face|namespace)\b)/i.test(css)) throw resourceError()
}

function checkConfig(value: unknown): void {
  if (typeof value === 'string') checkCss(value)
  else if (Array.isArray(value)) value.forEach(checkConfig)
  else if (value && typeof value === 'object') Object.values(value).forEach(checkConfig)
}

async function parseWithoutImages(api: MermaidApi, code: string): Promise<void> {
  const parsed = await api.parse(code)
  checkConfig(parsed.config)
  // SVG sanitization happens too late for Mermaid's image-shaped nodes.
  const diagram = await api.mermaidAPI.getDiagramFromText(code)
  type Styled = { img?: string; styles?: string[]; textStyles?: string[]; style?: string[]; cssStyles?: string[]; cssCompiledStyles?: string[]; stylesStr?: string; labelStyle?: string }
  const db = diagram.db as typeof diagram.db & {
    getVertices?: () => Map<string, Styled>
    getEdges?: () => (Styled[] & { defaultStyle?: string[] })
    getClasses?: () => Map<string, Styled>
    getEntities?: () => Map<string, Styled>
    getSubGraphs?: () => Styled[]
    getStates?: () => Map<string, Styled>
    getRequirements?: () => Map<string, Styled>
    getElements?: () => Map<string, Styled>
    getBlocksFlat?: () => Styled[]
    getActors?: () => Map<string, { properties?: { icon?: string } }>
  }
  const checkStyled = (item: Styled) => {
    if (item.img) throw resourceError()
    item.styles?.forEach(checkCss)
    item.textStyles?.forEach(checkCss)
    item.style?.forEach(checkCss)
    item.cssStyles?.forEach(checkCss)
    item.cssCompiledStyles?.forEach(checkCss)
    checkCss(item.stylesStr)
    checkCss(item.labelStyle)
  }
  // The installed diagram DBs expose parsed nodes and style classes separately
  // from labels. Inspect those fields before Mermaid inserts any SVG or CSS.
  for (const entries of [db.getVertices?.(), db.getClasses?.(), db.getEntities?.(), db.getStates?.(), db.getRequirements?.(), db.getElements?.()]) {
    if (entries) for (const item of entries.values()) checkStyled(item)
  }
  const edges = db.getEdges?.()
  edges?.defaultStyle?.forEach(checkCss)
  edges?.forEach(checkStyled)
  db.getBlocksFlat?.().forEach(checkStyled)
  db.getSubGraphs?.().forEach(checkStyled)
  if (diagram.type === 'sequence') {
    for (const actor of db.getActors!().values()) {
      if (actor.properties?.icon) throw resourceError()
    }
  }
}

/** Validate + render mermaid code to SVG. Throws on syntax error (message = parser error). */
export async function renderMermaid(code: string): Promise<RenderResult> {
  return withMermaid(async (api) => {
    await parseWithoutImages(api, code)
    const id = `dg-${Date.now()}-${counter++}`
    const { svg } = await api.render(id, code)
    return { svg }
  })
}

/** Validate only. Returns null on ok, or the parser error message. */
export async function validateMermaid(code: string): Promise<string | null> {
  try {
    await withMermaid(async (api) => { await parseWithoutImages(api, code) })
    return null
  } catch (e) {
    return e instanceof Error ? e.message : String(e)
  }
}
