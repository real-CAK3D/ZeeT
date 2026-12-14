// v0.31: the bot walks at a normal speed (the frame timer was broken), tap the floor to send it there,
// and first person: see through your bot's eyes, turn its head with your phone (or a drag), and the gang sees it.
// SQL handshake: GANG=<A>,<B>: give both t_ users a Bot Room (zt_bot_home) and 60000 aura, make them gang (accepted), then create G:/ZeeT-work/go-v31.txt
// Run: node tests/v31.mjs
import { chromium } from 'playwright'
import { createServer } from 'vite'
import { mkdirSync } from 'node:fs'
import { passSignup } from './signup.mjs'
import { waitGo, refresh, furnish } from './roomkit.mjs'

const PORT = 5216
const SHOTS = 'G:/ZeeT-work/v31'
const GO = 'G:/ZeeT-work/go-v31.txt'
mkdirSync(SHOTS, { recursive: true })
const server = await createServer({ root: 'G:/ZeeT', server: { port: PORT, strictPort: true, host: '127.0.0.1' }, logLevel: 'error' })
await server.listen()
const BASE = `http://127.0.0.1:${PORT}`
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
let fails = 0
const ok = (name, pass, extra = '') => { if (!pass) fails++; console.log((pass ? 'PASS ' : 'FAIL ') + name + (extra ? ' - ' + extra : '')) }
const errors = []
const J = (s) => JSON.stringify(s)
const vis = (l, t = 8000) => l.first().waitFor({ timeout: t }).then(() => true, () => false)
async function user(name) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 } })
  await ctx.addInitScript(() => localStorage.setItem('zeet:tour-done', '1'))
  const page = await ctx.newPage()
  page.on('pageerror', (e) => { errors.push(name + ': ' + e.message); console.log(`[${name} pageerror]`, e.message) })
  page.on('dialog', (d) => d.accept())
  await page.goto(BASE)
  await page.getByRole('button', { name: "Let's go" }).click({ timeout: 30000 })
  await page.locator('.legalbox').evaluate((el) => (el.scrollTop = el.scrollHeight))
  await page.locator('.legalcheck [role=checkbox]').check()
  await page.getByRole('button', { name: 'I agree' }).click()
  await page.getByPlaceholder('Your name').fill(name)
  await page.locator('input.in').nth(1).fill('t_v31' + Math.floor(Math.random() * 1e6))
  await passSignup(page)
  await page.getByRole('button', { name: 'Next' }).click()
  await page.getByRole('button', { name: 'Pull up', exact: true }).click()
  await page.getByText("Who's around").waitFor({ timeout: 15000 })
  return { page, id: await page.evaluate(async () => (await import('/src/lib/app.ts')).app.get().userId) }
}
const B_ = (P, fn, arg) => P.evaluate(([f, a]) => document.querySelector('.botroom-canvas').__bot[f](a), [fn, arg])
const openRoom = async (P, visit) => { await P.evaluate((v) => window.dispatchEvent(new CustomEvent('zeet:bot-room', { detail: { visit: v } })), visit || null); await P.locator('.botroom-canvas canvas').waitFor({ timeout: 30000 }); await P.waitForTimeout(2000) }
const ori = (P, a, b, g) => P.evaluate(([a, b, g]) => window.dispatchEvent(new DeviceOrientationEvent('deviceorientation', { alpha: a, beta: b, gamma: g })), [a, b, g])
const ROOM = [['door', 3.5, -6, 0], ['window', -6, -1, 3], ['couch', 0, 1.5, 3], ['plant', -5.3, -5.3, 0], ['lamp', -0.2, 3.6, 0]]

try {
  const A = await user('Host'), Bu = await user('Guest')
  const P = A.page, Q = Bu.page
  console.log(`GANG=${A.id},${Bu.id}`)
  await waitGo(GO)
  await refresh(P); await refresh(Q)
  ok('host room set up', (await furnish(P, ROOM)).length === 0)
  await openRoom(P)
  await B_(P, 'hour', 14)

  // ---------- speed ----------
  await B_(P, 'walkTo', { x: -4, z: -3 }); await P.waitForTimeout(800)
  await B_(P, 'walkTo', { x: 4, z: 4 }); await P.waitForTimeout(2500)
  const p0 = await B_(P, 'pos'); await P.waitForTimeout(2000); const p1 = await B_(P, 'pos')
  const speed = Math.hypot(p1.x - p0.x, p1.z - p0.z) / 2
  ok('the bot walks at a relaxed speed (under 1.8 m/s)', speed > 0.15 && speed < 1.8, speed.toFixed(2) + ' per second')

  // ---------- tap the floor ----------
  await B_(P, 'focus', false); await P.waitForTimeout(1500)
  const before = await B_(P, 'pos')
  await P.mouse.click(640, 700) // the floor near the front of the room
  await P.waitForTimeout(400)
  const st = await B_(P, 'state')
  ok('tap the floor: the bot heads there', st.mode === 'walk' && st.path > 0, J({ mode: st.mode, path: st.path, before }))
  await P.screenshot({ path: SHOTS + '/1-tap-floor.png' })

  // ---------- first person (host, no phone sensor -> drag) ----------
  await P.getByRole('button', { name: 'First person' }).click()
  await P.waitForTimeout(2200)
  let f = await B_(P, 'fpv')
  ok('first person: the camera sits in the bot’s head', f.on && Math.hypot(f.cam[0] - f.bot[0], f.cam[2] - f.bot[1]) < 0.6 && f.cam[1] > 0.6 && f.cam[1] < 2.2, J(f))
  ok('…with a chat bar and a hint', await vis(P.getByPlaceholder('Talk to the gang')) && await vis(P.getByText(/Drag to look around/)))
  await P.screenshot({ path: SHOTS + '/2-fpv.png' })
  const y0 = f.yaw
  await P.mouse.move(640, 400); await P.mouse.down(); await P.mouse.move(520, 380, { steps: 6 }); await P.mouse.up(); await P.waitForTimeout(900)
  f = await B_(P, 'fpv')
  ok('drag to look: the head turns', Math.abs(f.yaw - y0) > 0.4 && Math.abs(f.headNy) > 0.3, J({ y0, f }))

  // ---------- the guest visits and sees the host's head move ----------
  await openRoom(Q, A.id)
  await Q.waitForTimeout(3000)
  // phone moves (host): turn to the left by 35 degrees, then look down a bit
  await ori(P, 0, 90, 0); await P.waitForTimeout(500)
  ok('a phone sensor turns on (drag still works too)', await vis(P.getByText(/Move your phone or drag to look around/), 4000))
  await ori(P, 35, 90, 0); await P.waitForTimeout(1500)
  const fh = await B_(P, 'fpv')
  let fq = await B_(Q, 'fpv')
  // the guest's copy walks over at a normal pace now: give it time to get there
  for (let i = 0; i < 40 && Math.hypot(fq.bot[0] - fh.bot[0], fq.bot[1] - fh.bot[1]) >= 0.7; i++) { await Q.waitForTimeout(500); await ori(P, 35, 90, 0); fq = await B_(Q, 'fpv') }
  ok('phone turned: the host bot’s head turned', Math.abs(fh.headNy) > 0.35, J(fh))
  ok('the guest sees the host bot where the host has it…', Math.hypot(fq.bot[0] - fh.bot[0], fq.bot[1] - fh.bot[1]) < 0.7, J({ host: fh.bot, guest: fq.bot }))
  ok('…looking the same way', Math.abs(fq.headNy - fh.headNy) < 0.35, J({ host: fh.headNy, guest: fq.headNy }))
  await Q.screenshot({ path: SHOTS + '/3-guest-sees-host.png' })
  // drag on top of the phone: like a 360 view
  const yawB = (await B_(P, "fpv")).yaw
  await P.mouse.move(640, 400); await P.mouse.down(); await P.mouse.move(500, 400, { steps: 6 }); await P.mouse.up(); await P.waitForTimeout(800)
  const afterDrag = (await B_(P, 'fpv')).yaw
  ok('drag still turns the view while the phone steers', Math.abs(afterDrag - yawB) > 0.4, J({ yawB, afterDrag }))
  await ori(P, 35, 90, 0); await P.waitForTimeout(400)
  ok('…and the phone keeps working from there', Math.abs((await B_(P, 'fpv')).yaw - afterDrag) < 0.15)
  await P.getByRole('button', { name: 'Look straight ahead' }).click(); await P.waitForTimeout(300); await ori(P, 35, 90, 0); await P.waitForTimeout(400)
  const rc = await B_(P, 'fpv')
  ok('Recenter points you straight ahead again', Math.abs(Math.atan2(Math.sin(rc.yaw - yawB), Math.cos(rc.yaw - yawB))) < 0.9, J({ rc: rc.yaw, yawB }))

  // ---------- the guest in first person: the host sees it ----------
  await Q.getByRole('button', { name: 'First person' }).click(); await Q.waitForTimeout(1500)
  await Q.mouse.move(640, 400); await Q.mouse.down(); await Q.mouse.move(780, 400, { steps: 6 }); await Q.mouse.up(); await Q.waitForTimeout(1500)
  const g = (await B_(P, 'fpv')).guests.find((x) => x.id === Bu.id)
  ok('the host sees the guest’s bot steered by them', !!g?.ctl, J(g))
  await Q.screenshot({ path: SHOTS + '/4-guest-fpv.png' })
  await Q.getByPlaceholder('Talk to the gang').fill('yo, I can see you')
  await Q.getByRole('button', { name: 'Send', exact: true }).click()
  ok('talk to the gang from first person', await vis(P.locator('.fpv-line', { hasText: 'yo, I can see you' }), 12000))
  await P.screenshot({ path: SHOTS + '/5-host-fpv-chat.png' })

  // ---------- leave first person ----------
  await P.getByRole('button', { name: 'Leave first person' }).click(); await P.waitForTimeout(1000)
  f = await B_(P, 'fpv')
  ok('leaving first person puts the camera back', !f.on && f.cam[1] > 3, J(f))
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
