// v0.31.1: pet close-ups (the snake stays out of the log, more detail on every pet). No SQL handshake.
// Run: node tests/v31_1.mjs
import { chromium } from 'playwright'
import { createServer } from 'vite'
import { mkdirSync } from 'node:fs'
const PORT = 5217, SHOTS = 'G:/ZeeT-work/v32pets'
mkdirSync(SHOTS, { recursive: true })
const server = await createServer({ root: 'G:/ZeeT', server: { port: PORT, strictPort: true, host: '127.0.0.1' }, logLevel: 'error' })
await server.listen()
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
let fails = 0
const ok = (name, pass, extra = '') => { if (!pass) fails++; console.log((pass ? 'PASS ' : 'FAIL ') + name + (extra ? ' - ' + extra : '')) }
const errors = []
const P = await (await browser.newContext({ viewport: { width: 700, height: 500 } })).newPage()
P.on('pageerror', (e) => { errors.push(e.message); console.log('[pageerror]', e.message) })
P.on('console', (m) => { if (m.type() === 'error') { errors.push(m.text()); console.log('[console]', m.text()) } })
try {
  await P.goto(`http://127.0.0.1:${PORT}/tests/blank.html`).catch(() => {})
  await P.setContent('<html><body style="margin:0;background:#000"></body></html>')
  await P.addScriptTag({ type: 'module', content: `import { petShot } from 'http://127.0.0.1:${PORT}/tests/petshot.ts'; window.petShot = petShot` })
  await P.waitForFunction(() => !!window.petShot, null, { timeout: 30000 })
  const shots = [
    ['snake_tank', [0, 1.35, 1.25], [0, 0.85, 0], -1, '1-snake', 2500],
    ['snake_tank', [0, 1.6, 0.9], [0, 0.82, 0], 0, '1b-snake-feeding', 5200],
    ['snake_tank', [0.6, 1.0, 0.7], [0.1, 0.84, 0.05], -1, '1c-snake-close', 6000],
    ['robo_cat', [0.6, 0.7, 1.0], [0, 0.25, 0.1], -1, '2-cat', 1500],
    ['robo_dog', [0.7, 0.75, 1.0], [0, 0.32, 0.1], -1, '3-dog', 1500],
    ['chameleon_tank', [0.2, 1.3, 1.2], [0, 1.1, 0], -1, '4-chameleon', 1500],
    ['bird_cage', [0, 1.45, 0.85], [0, 1.28, 0], -1, '5-bird', 1500],
    ['bird_cage', [0, 1.45, 0.85], [0, 1.28, 0], -1, '5b-bird-swing', 21000],
    ['bird_cage', [0.15, 1.35, 0.45], [-0.05, 1.28, 0], -1, '5c-bird-close', 1500],
    ['robo_cat', [0.25, 0.45, 0.6], [0, 0.33, 0.2], -1, '2b-cat-face', 1500],
    ['robo_dog', [0.25, 0.6, 0.75], [0, 0.52, 0.25], -1, '3b-dog-face', 1500],
    ['chameleon_tank', [0.25, 1.15, 0.5], [0.08, 1.12, -0.04], -1, '4b-chameleon-close', 1500],
    ['fish_tank', [0, 1.2, 1.9], [0, 1.1, 0], -1, '6-fish-tank', 2500],
    ['fish_tank', [0.1, 1.15, 0.7], [0, 1.1, 0], 0, '6b-fish-feed', 4500],
    ['reef_tank', [0, 1.3, 2.6], [0, 1.2, 0], -1, '7-reef', 3000],
    ['reef_tank', [0.3, 1.0, 0.8], [0.3, 0.95, 0], -1, '7b-reef-close', 3000],
    ['fish_bowl', [0, 1.15, 0.9], [0, 0.88, 0], -1, '8-bowl', 2000],
    ['robo_cat', [0.6, 0.7, 1.0], [0, 0.25, 0.1], -1, '9a-cat-calico', 1200, 3],
    ['robo_cat', [0.6, 0.7, 1.0], [0, 0.25, 0.1], -1, '9b-cat-siamese', 1200, 5],
    ['robo_dog', [0.7, 0.75, 1.0], [0, 0.32, 0.1], -1, '9c-dog-husky', 1200, 4],
    ['robo_dog', [0.7, 0.75, 1.0], [0, 0.32, 0.1], -1, '9d-dog-spotted', 1200, 3],
    ['snake_tank', [0, 1.35, 1.25], [0, 0.85, 0], -1, '9e-snake-piebald', 2000, 2],
    ['snake_tank', [0, 1.35, 1.25], [0, 0.85, 0], -1, '9f-snake-greentree', 2000, 4],
    ['bird_cage', [0.15, 1.35, 0.45], [-0.05, 1.28, 0], -1, '9g-bird-blue', 1200, 2],
  ]
  for (const shot of shots) {
    const [type, cam, look, feed, name, wait] = shot
    await P.evaluate(([t, c, l, f, v]) => window.petShot(t, c, l, f, v), [type, cam, look, feed, shot[6]])
    await P.waitForTimeout(wait)
    await P.locator('#petshot').screenshot({ path: `${SHOTS}/${name}.png` })
  }
  // the snake never goes into the log strip at the back (z < -0.11 in the tank)
  const worst = await P.evaluate(async (port) => {
    const THREE = await import(`http://127.0.0.1:${port}/node_modules/.vite/deps/three.js`).catch(() => null)
    const { buildItem, CATALOG } = await import(`http://127.0.0.1:${port}/src/ui/botroom/scene.ts`)
    const b = buildItem({ id: 's', type: 'snake_tank', x: 0, z: 0, rot: 0, color: CATALOG.find((c) => c.type === 'snake_tank').color }, '#8b5cf6', 'day')
    let minZ = 9
    for (let t = 0; t < 60000; t += 250) { b.anim(t, false); const body = b.group.children.find((o) => o.geometry?.attributes?.color && !o.isInstancedMesh); const p = body.geometry.attributes.position; for (let i = 0; i < p.count; i += 11) minZ = Math.min(minZ, p.getZ(i)) }
    return +minZ.toFixed(3)
  }, PORT)
  ok('the snake stays in front of the log (never reaches the back strip)', worst > -0.15, 'deepest z ' + worst)
  ok('no page errors', errors.length === 0, errors.join(' | '))
} catch (e) { console.log('CRASH', e); fails++ } finally {
  console.log(fails ? `\n${fails} FAILED` : '\nALL PASSED')
  await browser.close(); await server.close(); process.exit(fails ? 1 : 0)
}
