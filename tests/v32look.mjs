// quick look at a room with every pet (for the floor lines + animals). Handshake: ROOM_ME -> go-v32look.txt
import { chromium } from 'playwright'
import { createServer } from 'vite'
import { mkdirSync } from 'node:fs'
import { passSignup } from './signup.mjs'
import { waitGo, refresh, furnish } from './roomkit.mjs'
const PORT = 5218, SHOTS = 'G:/ZeeT-work/v32look', GO = 'G:/ZeeT-work/go-v32look.txt'
mkdirSync(SHOTS, { recursive: true })
const server = await createServer({ root: 'G:/ZeeT', server: { port: PORT, strictPort: true, host: '127.0.0.1' }, logLevel: 'error' })
await server.listen()
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 } })
await ctx.addInitScript(() => localStorage.setItem('zeet:tour-done', '1'))
const P = await ctx.newPage()
P.on('pageerror', (e) => console.log('[pageerror]', e.message))
const B_ = (fn, arg) => P.evaluate(([f, a]) => document.querySelector('.botroom-canvas').__bot[f](a), [fn, arg])
const ROOM = [['door', 3.5, -6, 0], ['window', -6, -1, 3], ['robo_cat', 1.5, 1.5, 0], ['robo_dog', -2.5, 1.5, 0], ['snake_tank', -1.6, 5.4, 2], ['bird_cage', 3.2, 5.4, 2], ['chameleon_tank', 5.4, 2, 1], ['fish_tank', -5.4, 2, 3], ['fish_bowl', 0.8, -5.4, 0], ['rug', 0, 0, 0], ['couch', 0, -3, 0], ['lamp', -3, -5, 0]]
try {
  await P.goto(`http://127.0.0.1:${PORT}`)
  await P.getByRole('button', { name: "Let's go" }).click({ timeout: 30000 })
  await P.locator('.legalbox').evaluate((el) => (el.scrollTop = el.scrollHeight))
  await P.locator('.legalcheck [role=checkbox]').check()
  await P.getByRole('button', { name: 'I agree' }).click()
  await P.getByPlaceholder('Your name').fill('Looker')
  await P.locator('input.in').nth(1).fill('t_v32l' + Math.floor(Math.random() * 1e6))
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
  for (const h of [14, 22]) { await B_('hour', h); await P.waitForTimeout(1500); await P.screenshot({ path: `${SHOTS}/room-${h}.png` }) }
  await B_('focus', true); await P.waitForTimeout(1500); await P.screenshot({ path: `${SHOTS}/bot-face.png` })
} catch (e) { console.log('CRASH', e) } finally { await browser.close(); await server.close(); process.exit(0) }
