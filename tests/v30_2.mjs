// v0.30.2: feed the pets the right food. Tap the robo cat or dog -> Pet / Cat food / Dog food. Snake gets a mouse, bird gets seed.
// SQL handshake: ROOM_ME=<uid> -> zt_bot_home row (bought_at now) + 60000 aura for that t_ user, then create G:/ZeeT-work/go-v302.txt
// Run: node tests/v30_2.mjs
import { chromium } from 'playwright'
import { createServer } from 'vite'
import { mkdirSync } from 'node:fs'
import { passSignup } from './signup.mjs'
import { waitGo, refresh, furnish } from './roomkit.mjs'

const PORT = 5215
const SHOTS = 'G:/ZeeT-work/v30_2'
const GO = 'G:/ZeeT-work/go-v302.txt'
mkdirSync(SHOTS, { recursive: true })
const server = await createServer({ root: 'G:/ZeeT', server: { port: PORT, strictPort: true, host: '127.0.0.1' }, logLevel: 'error' })
await server.listen()
const BASE = `http://127.0.0.1:${PORT}`
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
let fails = 0
const ok = (name, pass, extra = '') => { if (!pass) fails++; console.log((pass ? 'PASS ' : 'FAIL ') + name + (extra ? ' - ' + extra : '')) }
const errors = []
const J = (s) => JSON.stringify(s)
const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 } })
await ctx.addInitScript(() => localStorage.setItem('zeet:tour-done', '1'))
const P = await ctx.newPage()
P.on('pageerror', (e) => { errors.push(e.message); console.log('[pageerror]', e.message) })
const B_ = (fn, arg) => P.evaluate(([f, a]) => document.querySelector('.botroom-canvas').__bot[f](a), [fn, arg])
const bot = () => B_('state')
async function until(test, ms = 30000) { const end = Date.now() + ms; let s; while (Date.now() < end) { s = await bot(); if (test(s)) return s; await P.waitForTimeout(200) } return s }
const ROOM = [['door', 3.5, -6, 0], ['window', -6, -1, 3], ['robo_cat', 1.5, 1.5, 0], ['robo_dog', -2.5, 1.5, 0], ['snake_tank', -1.6, 5.4, 2], ['bird_cage', 3.2, 5.4, 2]]

try {
  await P.goto(BASE)
  await P.getByRole('button', { name: "Let's go" }).click({ timeout: 30000 })
  await P.locator('.legalbox').evaluate((el) => (el.scrollTop = el.scrollHeight))
  await P.locator('.legalcheck [role=checkbox]').check()
  await P.getByRole('button', { name: 'I agree' }).click()
  await P.getByPlaceholder('Your name').fill('Feeder')
  await P.locator('input.in').nth(1).fill('t_v302' + Math.floor(Math.random() * 1e6))
  await passSignup(P)
  await P.getByRole('button', { name: 'Next' }).click()
  await P.getByRole('button', { name: 'Pull up', exact: true }).click()
  await P.getByText("Who's around").waitFor({ timeout: 15000 })
  console.log('ROOM_ME=' + await P.evaluate(async () => (await import('/src/lib/app.ts')).app.get().userId))
  await waitGo(GO)
  await refresh(P)
  const bad = await furnish(P, ROOM)
  ok('set up a room with a cat, dog, snake and bird', bad.length === 0, bad.join(' '))
  await P.evaluate(() => window.dispatchEvent(new CustomEvent('zeet:bot-room', { detail: {} })))
  await P.locator('.botroom-canvas canvas').waitFor({ timeout: 30000 }); await P.waitForTimeout(1500)
  await B_('hour', 14)

  // tap the cat: a Pet / Cat food choice
  for (const [type, food, label, prop, shot] of [['robo_cat', 'Cat food', 'cat', 'catfood', '1-cat'], ['robo_dog', 'Dog food', 'dog', 'dogfood', '2-dog']]) {
    const at = await B_('screen', type)
    await P.mouse.click(at.x, at.y)
    const menu = P.locator('.petmenu')
    ok(`tapping the ${label} asks: pet or feed`, await menu.waitFor({ timeout: 5000 }).then(() => true, () => false) && await P.getByRole('menuitem', { name: 'Pet' }).isVisible() && await P.getByRole('menuitem', { name: food }).isVisible())
    const top = await P.evaluate(() => { const m = document.querySelector('.petmenu'); if (!m) return null; const r = m.getBoundingClientRect(); return { r: [r.x, r.y, r.width], top: m.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)) } })
    ok('…the choice shows on top, by your finger', !!top?.top && Math.abs(top.r[1] + 64 - at.y) < 80, J({ top, at }))
    await P.waitForTimeout(500)
    await P.screenshot({ path: `${SHOTS}/${shot}-menu.png` })
    await P.getByRole('menuitem', { name: food }).click()
    let s = await until((x) => x.mode === 'act' && x.act === 'feed' && x.item === type, 40000)
    ok(`the bot goes to feed the ${label}`, s.act === 'feed' && s.item === type, J(s))
    s = await until((x) => x.props.includes(prop), 8000)
    ok(`…holding ${label} food`, s.props.includes(prop), J(s.props))
    s = await until((x) => x.fed, 8000)
    ok(`…and fills the ${label}'s bowl`, s.fed)
    await B_('focus', true); await P.waitForTimeout(1200)
    await P.mouse.move(640, 600); await P.mouse.down(); await P.mouse.move(470, 600, { steps: 8 }); await P.mouse.up(); await P.waitForTimeout(1500)
    await P.screenshot({ path: `${SHOTS}/${shot}-eating.png` })
    await B_('focus', false)
    await until((x) => !x.fed, 15000)
  }
  // still pettable
  const at = await B_('screen', 'robo_dog'); await P.mouse.click(at.x, at.y)
  await P.getByRole('menuitem', { name: 'Pet' }).click()
  let s = await until((x) => x.act === 'pet' && x.item === 'robo_dog', 40000)
  ok('Pet still pets', s.act === 'pet', J(s))

  for (const [type, prop, label, shot] of [['snake_tank', 'mouse', 'snake gets a mouse', '3-snake'], ['bird_cage', 'seeds', 'bird gets seed', '4-bird']]) {
    await B_('send', 'door'); await P.waitForTimeout(300)
    await B_('feed', type)
    s = await until((x) => x.act === 'feed' && x.item === type && x.props.includes(prop), 40000)
    ok(`the ${label}`, s.props.includes(prop), J(s))
    s = await until((x) => x.fed, 8000)
    ok(`…and it eats`, s.fed)
    await B_('focus', true); await P.waitForTimeout(type === 'snake_tank' ? 2500 : 3000)
    await P.screenshot({ path: `${SHOTS}/${shot}-a.png` })
    if (type === 'snake_tank') { await P.waitForTimeout(3500); await P.screenshot({ path: `${SHOTS}/${shot}-b.png` }) }
    await B_('focus', false)
  }
  ok('no page errors', errors.length === 0, errors.join(' | '))
} catch (e) {
  console.log('CRASH', e)
  fails++
} finally {
  console.log(fails ? `\n${fails} FAILED` : '\nALL PASSED')
  await browser.close()
  await server.close()
  process.exit(fails ? 1 : 0)
}
