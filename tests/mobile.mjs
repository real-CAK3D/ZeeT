// Phone checks: touch taps on the dock, the More menu, and screenshots on iPhone and Android sizes.
// Run: node tests/mobile.mjs
import { chromium, devices } from 'playwright'
import { createServer } from 'vite'
import { passSignup } from './signup.mjs'

const PORT = 5196
const OUT = 'G:/ZeeT-work/shots'
const server = await createServer({ root: 'G:/ZeeT', server: { port: PORT, strictPort: true, host: '127.0.0.1' }, logLevel: 'error' })
await server.listen()
const browser = await chromium.launch()
let fails = 0
const ok = (name, pass, extra = '') => { if (!pass) fails++; console.log((pass ? 'PASS ' : 'FAIL ') + name + (extra ? ' - ' + extra : '')) }
const vis = (loc, t = 6000) => loc.waitFor({ timeout: t }).then(() => true, () => false)

async function phone(name, device) {
  const ctx = await browser.newContext({ ...device })
  await ctx.addInitScript(() => localStorage.setItem('zeet:tour-done', '1'))
  const page = await ctx.newPage()
  page.on('pageerror', (e) => console.log(`[${name} pageerror]`, e.message))
  await page.goto(`http://127.0.0.1:${PORT}`)
  await page.getByRole('button', { name: "Let's go" }).tap({ timeout: 15000 })
  await page.locator('.legalbox').evaluate((el) => (el.scrollTop = el.scrollHeight))
  await page.locator('.legalcheck [role=checkbox]').check()
  await page.getByRole('button', { name: 'I agree' }).tap()
  await page.getByPlaceholder('Your name').fill(name + ' Tester')
  await page.locator('input.in').nth(1).fill('t_mob' + Math.floor(Math.random() * 1e5))
  await passSignup(page, { tap: true })
  await page.getByRole('button', { name: 'Next' }).tap()
  await page.getByRole('button', { name: 'Pull up', exact: true }).tap()
  await page.getByText("Who's around").waitFor({ timeout: 15000 })
  await page.waitForTimeout(1200)
  await page.screenshot({ path: `${OUT}/M-${name}-home.png` })
  ok(`${name}: no ZeeT wordmark next to the logo`, (await page.locator('.brand .gradtext').count()) === 0)
  ok(`${name}: open page lit in the dock`, (await page.locator('.dock-item.on').count()) === 1)
  ok(`${name}: help button is in the dock`, await page.locator('.dock-help').isVisible())
  ok(`${name}: no floating help/bug buttons`, !(await page.locator('.helpfab').isVisible().catch(() => false)) && !(await page.locator('.bugfab').isVisible().catch(() => false)))
  const glow = await page.evaluate(() => { const b = document.querySelector('.bgfx'); return b ? getComputedStyle(b).backgroundImage : 'none' })
  ok(`${name}: glow background painted`, glow.includes('radial-gradient'), glow.slice(0, 60))
  const fs16 = await page.evaluate(() => { const i = document.createElement('input'); i.className = 'in'; document.body.append(i); const f = parseFloat(getComputedStyle(i).fontSize); i.remove(); return f })
  ok(`${name}: inputs are 16px (no iOS zoom)`, fs16 >= 16, fs16 + 'px')
  await page.locator('.dock-friends').tap()
  ok(`${name}: tapped page lights up`, await vis(page.locator('.dock-friends.on')))
  ok(`${name}: 7-digit gang code`, /^[0-9]{7}$/.test(((await page.locator('.code').first().textContent()) || '').trim()))
  await page.locator('.dock-home').tap()
  // the ☰ More button
  await page.locator('.dock-more').tap()
  const sheet = await vis(page.locator('.sheet').filter({ hasText: 'More' }))
  ok(`${name}: More sheet opens on tap`, sheet)
  // is the page still responsive? (a frozen page can't run timers or take taps)
  const t0 = Date.now()
  const alive = await page.evaluate(() => new Promise((r) => setTimeout(() => r(true), 50))).catch(() => false)
  ok(`${name}: page responsive after opening More`, alive && Date.now() - t0 < 2000, `${Date.now() - t0}ms`)
  await page.screenshot({ path: `${OUT}/M-${name}-more.png` })
  const cell = page.locator('.morecell').filter({ hasText: 'Settings' })
  const tapped = await cell.tap({ timeout: 5000 }).then(() => true, (e) => (console.log(e.message.split('\n')[0]), false))
  ok(`${name}: can tap an item in More`, tapped && (await vis(page.getByRole('heading', { name: 'Settings' }))))
  await ctx.close()
}

try {
  await phone('iPhone', devices['iPhone 15 Pro'])
  await phone('Android', devices['Pixel 7'])
} catch (e) {
  fails++
  console.log('CRASH', e.message)
} finally {
  console.log(fails ? `${fails} FAILED` : 'ALL PASSED')
  await browser.close()
  await server.close()
}
