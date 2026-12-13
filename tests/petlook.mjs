// Pet look check: renders pets from several angles into one contact sheet, no account needed.
// Run: node tests/petlook.mjs <out-dir> <shots.json>   (shots = [[type, cam, look, feedAt, name, waitMs, variant], ...])
import { chromium } from 'playwright'
import { createServer } from 'vite'
import { mkdirSync, readFileSync } from 'node:fs'
const [OUT, LIST] = process.argv.slice(2)
const PORT = 5221
mkdirSync(OUT, { recursive: true })
const shots = JSON.parse(readFileSync(LIST, 'utf8'))
const server = await createServer({ root: 'G:/ZeeT', server: { port: PORT, strictPort: true, host: '127.0.0.1' }, logLevel: 'error' })
await server.listen()
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
const P = await (await browser.newContext({ viewport: { width: 700, height: 500 } })).newPage()
const errors = []
P.on('pageerror', (e) => errors.push(e.message))
P.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
try {
  await P.goto(`http://127.0.0.1:${PORT}/tests/blank.html`).catch(() => {})
  await P.setContent('<html><body style="margin:0;background:#000"></body></html>')
  await P.addScriptTag({ type: 'module', content: `import { petShot } from 'http://127.0.0.1:${PORT}/tests/petshot.ts'; window.petShot = petShot` })
  await P.waitForFunction(() => !!window.petShot, null, { timeout: 60000 })
  for (const s of shots) {
    const [type, cam, look, feed, name, wait, v] = s
    await P.evaluate(([t, c, l, f, vv]) => window.petShot(t, c, l, f, vv), [type, cam, look, feed, v])
    await P.waitForTimeout(wait)
    await P.locator('#petshot').screenshot({ path: `${OUT}/${name}.png` })
  }
  // one contact sheet of every shot
  const imgs = shots.map((s) => readFileSync(`${OUT}/${s[4]}.png`).toString('base64'))
  const cols = Math.min(3, imgs.length)
  await P.setViewportSize({ width: cols * 324, height: Math.ceil(imgs.length / cols) * 244 })
  await P.setContent(`<body style="margin:0;background:#111;display:grid;grid-template-columns:repeat(${cols},320px);gap:4px">${imgs.map((b, i) => `<div style="position:relative"><img style="width:320px;height:220px" src="data:image/png;base64,${b}"><div style="color:#fff;font:12px sans-serif">${shots[i][4]}</div></div>`).join('')}</body>`)
  await P.screenshot({ path: `${OUT}/sheet.png`, fullPage: true })
  console.log(errors.length ? 'ERRORS ' + errors.join(' | ') : 'OK')
} catch (e) { console.log('CRASH', e) } finally { await browser.close(); await server.close() }
