// v0.37: crystal ball daily spin (3 a day) + it no longer vanishes after lots of taps, avatar decorations,
// new profile effects, 3 new headers, big animated names, card colors, and zoom in bot eyes.
// SQL handshake: V37=<id>: give the t_ user a Bot Room (zt_bot_home bought), 100000 aura, own every v0.37 item,
// flair {avatar_deco: ad_kitty, profile_fx: pf_snow, header_fx: hd_antigrav, name_fx: nf_pressure}, then create G:/ZeeT-work/go-v37.txt
// Run: node tests/v37.mjs
import { chromium } from 'playwright'
import { createServer } from 'vite'
import { mkdirSync } from 'node:fs'
import { passSignup } from './signup.mjs'
import { waitGo, refresh, furnish } from './roomkit.mjs'

const PORT = 5237
const SHOTS = 'G:/ZeeT-work/v37'
const GO = 'G:/ZeeT-work/go-v37.txt'
mkdirSync(SHOTS, { recursive: true })
const server = await createServer({ root: 'G:/ZeeT', server: { port: PORT, strictPort: true, host: '127.0.0.1' }, logLevel: 'error' })
await server.listen()
const BASE = `http://127.0.0.1:${PORT}`
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
let fails = 0
const ok = (name, pass, extra = '') => { if (!pass) fails++; console.log((pass ? 'PASS ' : 'FAIL ') + name + (extra ? ' - ' + extra : '')) }
const vis = (l, t = 8000) => l.first().waitFor({ timeout: t }).then(() => true, () => false)
const B_ = (P, fn, arg) => P.evaluate(([f, a]) => document.querySelector('.botroom-canvas').__bot[f](a), [fn, arg])

async function user(name) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 } })
  await ctx.addInitScript(() => localStorage.setItem('zeet:tour-done', '1'))
  const page = await ctx.newPage()
  page.on('pageerror', (e) => console.log(`[${name} pageerror]`, e.message))
  page.on('dialog', (d) => d.accept())
  await page.goto(BASE)
  await page.getByRole('button', { name: "Let's go" }).click({ timeout: 30000 })
  await page.locator('.legalbox').evaluate((el) => (el.scrollTop = el.scrollHeight))
  await page.locator('.legalcheck [role=checkbox]').check()
  await page.getByRole('button', { name: 'I agree' }).click()
  await page.getByPlaceholder('Your name').fill(name)
  await page.locator('input.in').nth(1).fill('t_v37' + Math.floor(Math.random() * 1e6))
  await passSignup(page)
  await page.getByRole('button', { name: 'Next' }).click()
  await page.getByRole('button', { name: 'Pull up', exact: true }).click()
  await page.getByText("Who's around").waitFor({ timeout: 15000 })
  return { page, id: await page.evaluate(async () => (await import('/src/lib/app.ts')).app.get().userId) }
}
const points = (P) => P.evaluate(async () => (await import('/src/lib/app.ts')).app.get().me.points)
const equip = (P, slot, id) => P.evaluate(async ([s, i]) => { const { sb } = await import('/src/lib/supabase.ts'); const { refreshMe } = await import('/src/lib/app.ts'); const r = await sb.rpc('zt_equip', { p_slot: s, p_item: i }); await refreshMe(); return r.error?.message || null }, [slot, id])
const openCard = async (P, id) => {
  await P.keyboard.press('Escape').catch(() => {})
  await P.evaluate((u) => window.dispatchEvent(new CustomEvent('zeet:profile', { detail: u })), id)
  await P.locator('.pcard').first().waitFor({ timeout: 15000 })
  await P.waitForTimeout(3000)
}
const closeCard = async (P) => { await P.locator('.pcard .pc-close').first().click().catch(() => {}); await P.waitForTimeout(800) }

try {
  const A = await user('Spin Tester')
  const P = A.page
  console.log(`V37=${A.id}`)
  await waitGo(GO)
  await refresh(P)
  await P.waitForTimeout(1500)

  // ---------- crystal ball: tap it a lot, it stays; 3 spins a day ----------
  await P.locator('.ballcard').click()
  ok('ball opens from Home', await vis(P.locator('.crystal-stage canvas'), 20000))
  await P.waitForTimeout(1500)
  const stage = P.locator('.crystal-stage')
  const box = await stage.boundingBox()
  for (let i = 0; i < 40; i++) await P.mouse.click(box.x + box.width / 2 + (i % 5) * 8, box.y + box.height / 2)
  for (let i = 0; i < 6; i++) { await P.mouse.move(box.x + 40, box.y + 100); await P.mouse.down(); await P.mouse.move(box.x + box.width - 40, box.y + 140, { steps: 4 }); await P.mouse.up() }
  await P.getByRole('tab', { name: /Ask/ }).click()
  await P.getByPlaceholder('Will we win tonight?').pressSequentially('does the ball survive all this typing', { delay: 10 })
  await P.getByRole('tab', { name: /Daily spin/ }).click()
  const alive = await P.evaluate(() => { const c = document.querySelector('.crystal-stage .crystalized-ball canvas'); const g = c && c.getContext('webgl2'); return !!(c && c.isConnected && g && !g.isContextLost()) })
  ok('ball survives 40 taps, 6 swipes and typing', alive)
  await P.screenshot({ path: SHOTS + '/A-1-ball-stirred.png' })
  const p0 = await points(P)
  for (let i = 0; i < 3; i++) {
    await P.getByRole('button', { name: 'Spin the crystal ball' }).click()
    const won = await vis(P.locator('.crystal-answer.prize'), 10000)
    ok('spin ' + (i + 1) + ' gives a prize', won, won ? await P.locator('.crystal-answer.prize').innerText() : '')
    await P.waitForTimeout(i === 0 ? 1800 : 600)
    if (i === 0) await P.screenshot({ path: SHOTS + '/A-2-spin-prize.png' })
  }
  await P.waitForTimeout(1500)
  const p1 = await points(P)
  ok('aura went up', p1 > p0, `${p0} -> ${p1}`)
  ok('4th spin blocked', await P.getByRole('button', { name: 'Spin the crystal ball' }).isDisabled() && (await P.getByText('Out of spins').count()) > 0)
  const again = await P.evaluate(async () => (await (await import('/src/lib/supabase.ts')).sb.rpc('zt_ball_spin')).data)
  ok('server refuses a 4th spin too', again && again.ok === false, JSON.stringify(again))
  await P.screenshot({ path: SHOTS + '/A-3-out-of-spins.png' })
  await P.keyboard.press('Escape')
  await P.waitForTimeout(800)

  // ---------- card colors (Settings) ----------
  await P.getByRole('button', { name: 'Settings' }).first().click()
  await P.locator('.cardcolors').scrollIntoViewIfNeeded()
  await P.locator('.cardcolors input[type=color]').nth(0).fill('#ff4dd8')
  await P.locator('.cardcolors input[type=color]').nth(1).fill('#22c55e')
  await P.getByRole('button', { name: 'Save colors' }).click()
  await P.waitForTimeout(1500)
  const theme = await P.evaluate(async () => (await import('/src/lib/app.ts')).app.get().me.flair?.card_theme)
  ok('card colors saved', theme === '#ff4dd8,#22c55e', theme)

  // ---------- profile card: deco, effect, header, big name, colors ----------
  await openCard(P, A.id)
  ok('card uses your colors', (await P.locator('.pcard.themed').count()) > 0)
  ok('kitty ears on the avatar', (await P.locator('.pcard .adeco-ad_kitty').count()) > 0)
  ok('snowfall effect', (await P.locator('.pcard .pfx-pf_snow').count()) > 0)
  ok('antigravity header draws', await vis(P.locator('.pc-hdbg canvas'), 8000))
  ok('pressure name', await vis(P.locator('.pc-bigname .text-pressure-title'), 8000))
  await P.screenshot({ path: SHOTS + '/A-4-card.png' })
  await closeCard(P)
  for (const [hd, nf, deco] of [['hd_terminal', 'nf_particles', 'ad_headset'], ['hd_letters', 'nf_masked', 'ad_halo']]) {
    ok('equip ' + hd + ' ' + nf + ' ' + deco, !(await equip(P, 'header_fx', hd)) && !(await equip(P, 'name_fx', nf)) && !(await equip(P, 'avatar_deco', deco)))
    await openCard(P, A.id)
    ok(hd + ' draws', await vis(P.locator('.pc-hdbg canvas'), 8000))
    ok(nf + ' shows', await vis(P.locator(nf === 'nf_particles' ? '.pc-bigname .particle-text canvas' : '.pc-bigname .masked-heading'), 8000))
    ok(deco + ' on', (await P.locator('.pcard .adeco-' + deco).count()) > 0)
    await P.screenshot({ path: SHOTS + `/A-5-card-${hd}.png` })
    await closeCard(P)
  }

  // ---------- shop shows Decorations ----------
  await P.evaluate(() => window.dispatchEvent(new CustomEvent('zeet:go', { detail: 'shop' })))
  await P.waitForTimeout(1500)

  // ---------- bot eyes zoom ----------
  ok('room furnished', (await furnish(P)).length === 0)
  await P.evaluate(() => window.dispatchEvent(new CustomEvent('zeet:bot-room', { detail: { visit: null } })))
  await P.locator('.botroom-canvas canvas').waitFor({ timeout: 30000 })
  await P.waitForTimeout(2500)
  await P.getByRole('button', { name: 'First person' }).click()
  await P.waitForTimeout(1500)
  const f0 = (await B_(P, 'fpv')).fov
  await P.getByRole('slider', { name: 'Zoom level' }).fill('4')
  await P.waitForTimeout(1500)
  const f1 = (await B_(P, 'fpv')).fov
  ok('slider zooms in (fov 72 -> 18)', f0 > 60 && f1 < 22, `${f0} -> ${f1}`)
  await P.screenshot({ path: SHOTS + '/A-6-fpv-zoom4.png' })
  await P.getByRole('button', { name: 'Reset zoom' }).click()
  await P.waitForTimeout(1200)
  await P.mouse.move(640, 400)
  for (let i = 0; i < 6; i++) { await P.mouse.wheel(0, -200); await P.waitForTimeout(80) }
  await P.waitForTimeout(1200)
  const f2 = (await B_(P, 'fpv')).fov
  ok('mouse wheel zooms in bot eyes', f2 < 50, String(f2))
  await P.getByRole('button', { name: 'Zoom out' }).click()
  await P.waitForTimeout(1000)
  ok('zoom out button', (await B_(P, 'fpv')).fov > f2, String((await B_(P, 'fpv')).fov))

  // ---------- phone size ----------
  await P.setViewportSize({ width: 390, height: 844 })
  await P.waitForTimeout(1200)
  await P.getByRole('slider', { name: 'Zoom level' }).fill('3')
  await P.waitForTimeout(1500)
  await P.screenshot({ path: SHOTS + '/P-1-fpv-zoom.png' })
  await P.getByRole('button', { name: 'Leave first person' }).click().catch(() => {})
  await P.keyboard.press('Escape').catch(() => {})
  await P.waitForTimeout(800)
  await openCard(P, A.id)
  await P.screenshot({ path: SHOTS + '/P-2-card.png' })
} catch (e) {
  ok('no crash', false, e.message.slice(0, 300))
}
console.log(fails ? fails + ' FAILED' : 'ALL PASSED')
await browser.close()
await server.close()
