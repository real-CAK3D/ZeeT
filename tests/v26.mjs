// v0.26: the bot moves like it means it. A face and accents, jointed arms and legs, hopping up onto seats,
// the TV remote, lamps on and off, feeding the fish, mouse + keyboard, the record player, walking around furniture.
// Runs in your own room, furnished like ZeeT Bot's old one. SQL handshake:
//  - ROOM_ME=<uid>: give that t_ user its Bot Room (zt_bot_home) and 60000 aura, then create G:/ZeeT-work/go-v26.txt
// Run: node tests/v26.mjs
import { chromium } from 'playwright'
import { createServer } from 'vite'
import { mkdirSync } from 'node:fs'
import { passSignup } from './signup.mjs'
import { waitGo, refresh, furnish } from './roomkit.mjs'
const GO = 'G:/ZeeT-work/go-v26.txt'

const PORT = 5208
const SHOTS = 'G:/ZeeT-work/v26'
mkdirSync(SHOTS, { recursive: true })
const server = await createServer({ root: 'G:/ZeeT', server: { port: PORT, strictPort: true, host: '127.0.0.1' }, logLevel: 'error' })
await server.listen()
const BASE = `http://127.0.0.1:${PORT}`
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
let fails = 0
const ok = (name, pass, extra = '') => { if (!pass) fails++; console.log((pass ? 'PASS ' : 'FAIL ') + name + (extra ? ' - ' + extra : '')) }
const errors = []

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
  await page.locator('input.in').nth(1).fill('t_v26' + Math.floor(Math.random() * 1e6))
  await passSignup(page)
  await page.getByRole('button', { name: 'Next' }).click()
  await page.getByRole('button', { name: 'Pull up', exact: true }).click()
  await page.getByText("Who's around").waitFor({ timeout: 15000 })
  return page
}
const B = (P, fn, arg) => P.evaluate(([f, a]) => document.querySelector('.botroom-canvas').__bot[f](a), [fn, arg])
const bot = (P) => B(P, 'state')
async function until(P, test, ms = 30000) { const end = Date.now() + ms; let s; while (Date.now() < end) { s = await bot(P); if (test(s)) return s; await P.waitForTimeout(250) } return s }
const J = (s) => JSON.stringify(s)

try {
  const P = await user('Bot Mover')
  console.log('ROOM_ME=' + await P.evaluate(async () => (await import('/src/lib/app.ts')).app.get().userId))
  await waitGo(GO)
  await refresh(P)
  const bad = await furnish(P)
  ok('furnished the room', bad.length === 0, bad.join(' '))
  await P.evaluate(() => window.dispatchEvent(new CustomEvent('zeet:bot-room', { detail: {} })))
  await P.locator('.botroom-canvas canvas').waitFor({ timeout: 30000 })
  await P.waitForTimeout(1500)
  await B(P, 'hour', 14)
  let s = await bot(P)
  ok('daytime: lamps start off', s.lamps === 0, J(s))

  // ---- the couch + the TV remote
  await B(P, 'send', 'couch')
  s = await until(P, (x) => x.seated && x.item === 'couch', 15000)
  ok('hops up and sits on the couch', s.seated && s.y > 0.2, J(s))
  s = await until(P, (x) => x.tv, 8000)
  ok('clicks the TV on with the remote', s.tv && s.props.includes('remote'), J(s))
  await P.waitForTimeout(1200)
  await P.screenshot({ path: SHOTS + '/1-couch-tv.png' })

  // ---- tapped away: it turns the TV off and hops down first, then goes to the lamp
  await B(P, 'tap', 'lamp')
  s = await until(P, (x) => !x.tv, 6000)
  ok('turns the TV off before leaving', !s.tv, J(s))
  s = await until(P, (x) => !x.seated && x.y < 0.05, 6000)
  ok('hops down off the couch', !s.seated, J(s))
  s = await until(P, (x) => x.lamps > 0, 25000)
  ok('walks over and turns the lamp on', s.lamps > 0, J(s))
  await P.waitForTimeout(800)
  await P.screenshot({ path: SHOTS + '/2-lamp-on.png' })

  // ---- the fish
  await B(P, 'send', 'fish_tank')
  s = await until(P, (x) => x.fed, 15000)
  ok('feeds the fish', s.fed && s.act === 'fish', J(s))
  s = await until(P, (x) => x.props.includes('food'), 4000)
  ok('shakes the fish food', s.props.includes('food'), J(s))
  await P.waitForTimeout(1500)
  await P.screenshot({ path: SHOTS + '/3-fish.png' })

  // ---- the computer: sits in the chair, screen on, mouse moving
  await B(P, 'send', 'desk')
  s = await until(P, (x) => x.screen && x.item === 'desk', 15000)
  ok('turns the computer on', s.screen, J(s))
  ok('sitting in the desk chair', s.seated, J(s))
  await P.waitForTimeout(1500)
  await P.screenshot({ path: SHOTS + '/4-computer.png' })

  // ---- the record player
  await B(P, 'send', 'record_player')
  s = await until(P, (x) => x.music, 15000)
  ok('drops the needle: music plays', s.music, J(s))
  await P.waitForTimeout(1500)
  await P.screenshot({ path: SHOTS + '/5-music.png' })
  await B(P, 'tap', 'fish_tank')
  s = await until(P, (x) => !x.music, 6000)
  ok('lifts the needle before leaving', !s.music, J(s))

  // ---- walking goes around furniture (the path has turns)
  await B(P, 'send', 'arcade')
  await B(P, 'tap', 'desk')
  s = await until(P, (x) => x.mode === 'walk', 6000)
  ok('walks a path to get there', s.mode === 'walk' && s.path >= 1, J(s))

  // ---- morning coffee
  await B(P, 'hour', 8)
  await B(P, 'send', 'coffee_maker')
  s = await until(P, (x) => x.mug, 20000)
  ok('morning: grabs a coffee mug', s.mug, J(s))

  // ---- night: lights off, then sleep
  await B(P, 'hour', 22)
  s = await bot(P)
  ok('night: lamps come on', s.lamps > 0, J(s))
  s = await until(P, (x) => x.lamps === 0, 40000)
  ok('turns the lights off before bed', s.lamps === 0, J(s))
  s = await until(P, (x) => x.act === 'sleep', 45000)
  ok('then goes to sleep', s.act === 'sleep', J(s))
  await P.waitForTimeout(1500)
  await P.screenshot({ path: SHOTS + '/6-night-sleep.png' })

  // ---- the face, up close
  await B(P, 'hour', 14)
  await B(P, 'send', 'fish_tank')
  await until(P, (x) => x.act === 'fish', 15000)
  await B(P, 'focus', true)
  await P.waitForTimeout(2500)
  await P.screenshot({ path: SHOTS + '/7-face-closeup.png' })
  await B(P, 'focus', false)
  ok('no page errors', errors.length === 0, errors.join(' | '))
} catch (e) {
  fails++
  console.log('FAIL crashed - ' + (e.message || e).split('\n').slice(0, 3).join(' | '))
}
await browser.close()
await server.close()
console.log(fails ? fails + ' FAILED' : 'ALL PASSED')
process.exit(fails ? 1 : 0)
