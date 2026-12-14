// quick check: the profile card flips on a touch swipe (phone), no handshake
import { chromium } from 'playwright'
import { createServer } from 'vite'
import { passSignup } from './signup.mjs'
const PORT = 5223
const server = await createServer({ root: 'G:/ZeeT', server: { port: PORT, strictPort: true, host: '127.0.0.1' }, logLevel: 'error' })
await server.listen()
const browser = await chromium.launch()
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 })
await ctx.addInitScript(() => localStorage.setItem('zeet:tour-done', '1'))
const P = await ctx.newPage()
const errors = []; P.on('pageerror', (e) => errors.push(e.message))
try {
  await P.goto(`http://127.0.0.1:${PORT}`)
  await P.getByRole('button', { name: "Let's go" }).click({ timeout: 30000 })
  await P.locator('.legalbox').evaluate((el) => (el.scrollTop = el.scrollHeight))
  await P.locator('.legalcheck [role=checkbox]').check()
  await P.getByRole('button', { name: 'I agree' }).click()
  await P.getByPlaceholder('Your name').fill('Swiper')
  await P.locator('input.in').nth(1).fill('t_v34c' + Math.floor(Math.random() * 1e6))
  await passSignup(P)
  await P.getByRole('button', { name: 'Next' }).click()
  await P.getByRole('button', { name: 'Pull up', exact: true }).click()
  await P.getByText("Who's around").waitFor({ timeout: 15000 })
  const id = await P.evaluate(async () => (await import('/src/lib/app.ts')).app.get().userId)
  console.log('USER=' + id)
  await P.evaluate((id) => window.dispatchEvent(new CustomEvent('zeet:profile', { detail: id })), id); await P.waitForTimeout(2000)
  const front = () => P.locator('.holo-flip__face--front').getAttribute('aria-hidden')
  console.log('before', await front())
  await P.evaluate(() => { window.__ev = []; for (const t of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel']) document.querySelector('.pcard-outer').addEventListener(t, (e) => window.__ev.push(t + ':' + Math.round(e.clientX)), true) })
  const cb = await P.locator('.pcard-outer').boundingBox()
  const cdp = await ctx.newCDPSession(P)
  const y = cb.y + cb.height * 0.45
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: cb.x + cb.width * 0.8, y }] })
  for (let k = 1; k <= 8; k++) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: cb.x + cb.width * (0.8 - k * 0.08), y: y + k }] }); await P.waitForTimeout(16) }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  await P.waitForTimeout(1200)
  console.log('after', await front())
  console.log('events', (await P.evaluate(() => window.__ev)).join(' '))
  console.log('errors', errors.join(' | '))
} catch (e) { console.log('CRASH', e) } finally { await browser.close(); await server.close() }
