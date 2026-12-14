// v0.32: room look (floor, live face), walk speed, first person (tap the floor, tap the TV, D-pad), emote wheel,
// care side quests, pet looks in Decorate. Handshake: ROOM_ME -> go-v32.txt
import { chromium } from 'playwright'
import { createServer } from 'vite'
import { mkdirSync } from 'node:fs'
import { passSignup } from './signup.mjs'
import { waitGo, refresh, furnish } from './roomkit.mjs'
const PORT = 5218, SHOTS = 'G:/ZeeT-work/v32', GO = 'G:/ZeeT-work/go-v32.txt'
mkdirSync(SHOTS, { recursive: true })
const server = await createServer({ root: 'G:/ZeeT', server: { port: PORT, strictPort: true, host: '127.0.0.1' }, logLevel: 'error' })
await server.listen()
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 } })
await ctx.addInitScript(() => localStorage.setItem('zeet:tour-done', '1'))
const P = await ctx.newPage()
let fails = 0
const ok = (name, pass, extra = '') => { if (!pass) fails++; console.log((pass ? 'PASS ' : 'FAIL ') + name + (extra ? ' - ' + extra : '')) }
const errors = []
P.on('pageerror', (e) => { errors.push(e.message); console.log('[pageerror]', e.message) })
const B_ = (fn, arg) => P.evaluate(([f, a]) => document.querySelector('.botroom-canvas').__bot[f](a), [fn, arg])
const ROOM = [['door', 3.5, -6, 0], ['window', -6, -1, 3], ['tv', 0, -6, 0], ['couch', 0, -3, 0], ['robo_cat', 2.5, 2, 0], ['robo_dog', -2.5, 2, 0], ['snake_tank', -1.6, 5.4, 2], ['bird_cage', 3.2, 5.4, 2], ['chameleon_tank', 5.4, 2, 1], ['fish_tank', -5.4, 2, 3], ['rug', 0, 0, 0], ['lamp', -3, -5, 0]]
try {
  await P.goto(`http://127.0.0.1:${PORT}`)
  await P.getByRole('button', { name: "Let's go" }).click({ timeout: 30000 })
  await P.locator('.legalbox').evaluate((el) => (el.scrollTop = el.scrollHeight))
  await P.locator('.legalcheck [role=checkbox]').check()
  await P.getByRole('button', { name: 'I agree' }).click()
  await P.getByPlaceholder('Your name').fill('Looker')
  await P.locator('input.in').nth(1).fill('t_v32_' + Math.floor(Math.random() * 1e6))
  await passSignup(P)
  await P.getByRole('button', { name: 'Next' }).click()
  await P.getByRole('button', { name: 'Pull up', exact: true }).click()
  await P.getByText("Who's around").waitFor({ timeout: 15000 })
  console.log('ROOM_ME=' + await P.evaluate(async () => (await import('/src/lib/app.ts')).app.get().userId))
  await waitGo(GO)
  await refresh(P)
  console.log('furnish', await furnish(P, ROOM))
  await P.evaluate(() => window.dispatchEvent(new CustomEvent('zeet:bot-room', { detail: {} })))
  await P.locator('.botroom-canvas canvas').waitFor({ timeout: 30000 }); await P.waitForTimeout(2500)
  for (const h of [14, 22]) { await B_('hour', h); await P.waitForTimeout(1500); await P.screenshot({ path: `${SHOTS}/1-room-${h}.png` }) }
  await B_('hour', 14)
  // oil it first so it isn't creaky (creaky bots walk slower on purpose)
  await P.locator('.botcare-btn').click(); await P.getByRole('button', { name: 'Oil it' }).click(); await P.waitForTimeout(1200); await P.locator('.botcare-btn').click()
  // the face moves on its own: three shots a moment apart
  await B_('focus', true)
  for (let i = 0; i < 3; i++) { await P.waitForTimeout(900); await P.screenshot({ path: `${SHOTS}/2-face-${i}.png` }) }
  await B_('focus', false)
  // walk speed: a bit quicker than before, still not zooming
  await B_('walkTo', { x: -4, z: 4 })
  let speed = 0
  for (let i = 0; i < 30; i++) { await P.waitForTimeout(150); speed = Math.max(speed, (await B_('pos')).v) }
  ok('walks at a relaxed pace (0.6 to 1.8 m/s)', speed > 0.6 && speed < 1.8, speed.toFixed(2) + ' m/s')
  await P.waitForTimeout(4000)
  // first person: tap the floor ahead to walk there
  await P.getByRole('button', { name: 'First person' }).click(); await P.waitForTimeout(1500)
  const f0 = await B_('fpv')
  await P.mouse.click(640, 700); await P.waitForTimeout(3500)
  const f1 = await B_('fpv')
  ok('tapping the floor in first person walks there', Math.hypot(f1.bot[0] - f0.bot[0], f1.bot[1] - f0.bot[1]) > 0.3, JSON.stringify([f0.bot, f1.bot]))
  await P.screenshot({ path: `${SHOTS}/3-fpv.png` })
  // the D-pad: turn, then walk forward while held
  const yaw0 = (await B_('fpv')).yaw
  const turn = P.getByRole('button', { name: 'Turn left' }); const tb = await turn.boundingBox()
  await P.mouse.move(tb.x + tb.width / 2, tb.y + tb.height / 2); await P.mouse.down(); await P.waitForTimeout(600); await P.mouse.up()
  ok('the D-pad turns the view', Math.abs((await B_('fpv')).yaw - yaw0) > 0.5, (await B_('fpv')).yaw + ' vs ' + yaw0)
  const g0 = await B_('fpv')
  const fwd = P.getByRole('button', { name: 'Walk forward' }); const fb = await fwd.boundingBox()
  await P.mouse.move(fb.x + fb.width / 2, fb.y + fb.height / 2); await P.mouse.down(); await P.waitForTimeout(2000); await P.mouse.up(); await P.waitForTimeout(800)
  const g1 = await B_('fpv')
  ok('holding forward on the D-pad walks', Math.hypot(g1.bot[0] - g0.bot[0], g1.bot[1] - g0.bot[1]) > 0.4, JSON.stringify([g0.bot, g1.bot]))
  await P.screenshot({ path: `${SHOTS}/4-fpv-pad.png` })
  // tapping the TV in first person sends the bot to watch it
  // turn with the pad until the TV is in view
  let tvAt = await B_('screen', 'tv')
  const tl = await P.getByRole('button', { name: 'Turn left' }).boundingBox()
  for (let i = 0; i < 24 && !tvAt; i++) { await P.mouse.move(tl.x + tl.width / 2, tl.y + tl.height / 2); await P.mouse.down(); await P.waitForTimeout(160); await P.mouse.up(); await P.waitForTimeout(150); tvAt = await B_('screen', 'tv') }
  await P.screenshot({ path: `${SHOTS}/4b-fpv-tv.png` })
  if (tvAt) { await P.mouse.click(tvAt.x, tvAt.y); await P.waitForTimeout(800); const st = await B_('state'); ok('tapping a thing in first person walks to it (the couch is in front of the TV here)', ['tv', 'couch'].includes(st.going) || st.tv === true, JSON.stringify(st).slice(0, 200)) }
  else console.log('note: TV not on screen from here')
  await P.getByRole('button', { name: 'Leave first person' }).click(); await P.waitForTimeout(1200)
  // emote wheel
  await P.getByRole('button', { name: 'Emotes' }).first().click(); await P.waitForTimeout(400)
  await P.screenshot({ path: `${SHOTS}/5-emotes.png` })
  await P.getByRole('menuitem', { name: /Dance/ }).click(); await P.waitForTimeout(1500)
  await P.screenshot({ path: `${SHOTS}/6-dance.png` })
  // care side quests
  await P.locator('.botcare-btn').click(); await P.waitForTimeout(1500)
  await P.screenshot({ path: `${SHOTS}/7-care.png` })
  ok('care side quests show up', await P.locator('.carequests').count() > 0)
  await P.locator('.botcare-btn').click()
  // Decorate: pet looks
  await P.getByRole('button', { name: /Decorate/ }).first().click(); await P.waitForTimeout(800)
  const cat = await B_('screen', 'robo_cat'); ok('the cat is on screen in Decorate', !!cat); if (cat) await P.mouse.click(cat.x, cat.y); await P.waitForTimeout(600)
  ok('pets have looks to pick in Decorate', await P.getByRole('radio', { name: 'Calico' }).count() > 0)
  await P.getByRole('radio', { name: 'Calico' }).click().catch(() => {}); await P.waitForTimeout(1200)
  await P.screenshot({ path: `${SHOTS}/8-calico.png` })
  ok('no page errors', errors.length === 0, errors.join(' | '))
} catch (e) { console.log('CRASH', e); fails++ } finally {
  console.log(fails ? `\n${fails} FAILED` : '\nALL PASSED')
  await browser.close(); await server.close(); process.exit(fails ? 1 : 0)
}
