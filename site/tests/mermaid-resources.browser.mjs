import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'

const require = createRequire(new URL('../../../../../../site/package.json', import.meta.url))
const { chromium } = require('playwright')
const root = fileURLToPath(new URL('../', import.meta.url))
const server = await createServer({ root, configFile: false, server: { host: '127.0.0.1', port: 0 }, plugins: [{
  name: 'mermaid-resource-fixture',
  configureServer(server) {
    server.middlewares.use('/fixture', (_req, res) => {
      res.setHeader('Content-Type', 'text/html')
      res.end('<!doctype html><body><script type="module">import {renderMermaid} from "/src/lib/mermaid.ts"; window.renderMermaid = renderMermaid</script></body>')
    })
  },
}] })
let browser
try {
  await server.listen()
  browser = await chromium.launch({ headless: true })
  const page = await browser.newPage()
  const requests = []
  await page.route('**/*', route => {
    const url = new URL(route.request().url())
    if (url.pathname.endsWith('/tracker.png') || url.hostname === 'example.invalid') {
      requests.push(url.href)
      return route.abort()
    }
    if (url.hostname === '127.0.0.1') return route.continue()
    requests.push(url.href)
    return route.abort()
  })
  const address = server.httpServer.address()
  await page.goto(`http://127.0.0.1:${address.port}/fixture`)
  await page.waitForFunction(() => typeof window.renderMermaid === 'function')
  for (const kind of ['graph', 'flowchart', 'flowchart-elk']) {
    for (const resource of ['https://example.invalid/tracker.png', '../tracker.png']) {
      const outcome = await page.evaluate(async code => {
        try { await window.renderMermaid(code); return 'accepted' } catch (e) { return e.message }
      }, `${kind} TD\nA@{ img: "${resource}" }`)
      assert.match(outcome, /resources/i, `${kind}: ${resource}`)
    }
  }
  const ordinary = await page.evaluate(async () => {
    const result = await window.renderMermaid('---\nconfig:\n  theme: forest\n---\nflowchart TD\nA["url(example) &amp; image(test)"]-->B\nclassDef accent fill:#fff,stroke:#333\nclass A accent\nstyle B fill:#eee\nlinkStyle 0 stroke:#444')
    return result.svg.includes('<svg')
  })
  assert.equal(ordinary, true)
  for (const resource of ['https://example.invalid/tracker.png', '../tracker.png']) {
    const code = `sequenceDiagram\nparticipant A\nproperties A: ${JSON.stringify({ icon: resource })}`
    const result = await page.evaluate(async source => {
      try { await window.renderMermaid(source); return 'accepted' } catch (e) { return e.message }
    }, code)
    assert.match(result, /resources/i, code)
  }
  for (const css of ['u\\72 l(https://example.invalid/tracker.png)', 'u/**/rl(../tracker.png)', 'u\\\nrl(../tracker.png)']) {
    const result = await page.evaluate(async code => {
      try { await window.renderMermaid(code); return 'accepted' } catch (e) { return e.message }
    }, `---\nconfig:\n  themeCSS: ${JSON.stringify(`.node { fill: ${css}; }`)}\n---\nflowchart TD\nA-->B`)
    assert.match(result, /resources/i, css)
  }
  for (const code of [
    'classDiagram\nclass A\nstyle A fill:url(../tracker.png)',
    'stateDiagram-v2\nstate A\nstyle A fill:url(../tracker.png)',
    'block-beta\ncolumns 1\nA\nstyle A fill:url(../tracker.png)',
  ]) {
    const result = await page.evaluate(async source => {
      try { await window.renderMermaid(source); return 'accepted' } catch (e) { return e.message }
    }, code)
    assert.match(result, /resources/i, code)
  }
  // The installed ER parser does not accept URL functions in this style syntax.
  const erResult = await page.evaluate(async source => {
    try { await window.renderMermaid(source); return 'accepted' } catch (e) { return e.message }
  }, 'erDiagram\nA ||--o{ B : has\nstyle A fill:url(../tracker.png)')
  assert.match(erResult, /lexical error/i)
  for (const label of ['<img src="https://example.invalid/tracker.png">', '![image](../tracker.png)']) {
    await page.evaluate(async code => {
      try { await window.renderMermaid(code) } catch { /* Mermaid may reject the label syntax. */ }
    }, `flowchart TD\nA[\`${label}\`]`)
  }
  for (const label of [
    "<span style='background-image:url(https://example.invalid/tracker.png)'>remote label</span>",
    "<span style='background-image:u&#114;l(../tracker.png)'>relative label</span>",
    "<span style='background-image:u\\72 l(../tracker.png)'>escaped label</span>",
  ]) {
    const result = await page.evaluate(async code => {
      const { svg } = await window.renderMermaid(code)
      const preview = document.createElement('div')
      preview.innerHTML = svg
      document.body.append(preview)
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
      const state = { label: preview.textContent, spans: [...preview.querySelectorAll('span')].map(span => span.getAttribute('style')) }
      preview.remove()
      return state
    }, `flowchart TD\nA["\`${label}\`"]`)
    assert.match(result.label, /label/)
    assert.ok(result.spans.every(style => !style || !/background-image/i.test(style)))
  }
  assert.deepEqual(requests, [])
  console.log('PASS real Mermaid renderer: flowchart variants, remote/relative images, escaped/commented CSS, benign styles, zero resource requests')
} finally {
  await browser?.close()
  await server.close()
}
