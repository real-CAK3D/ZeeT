// badges on a narrow phone (S24 is 360 px wide in CSS): words must not pile up
import { chromium } from 'playwright'
import { createServer } from 'vite'
import { mkdirSync } from 'node:fs'
import { passSignup, passAge } from './signup.mjs'
const OUT = 'G:/ZeeT-work/v60'; mkdirSync(OUT, { recursive: true })
const server = await createServer({ root: 'G:/ZeeT', server: { port: 5260, strictPort: true, host: '127.0.0.1' }, logLevel: 'error' })
await server.listen()
const browser = await chromium.launch()
let fails = 0
const ok = (n, p, x = '') => { if (!p) fails++; console.log((p ? 'PASS ' : 'FAIL ') + n + (x ? ' - ' + x : '')) }
try {
  const ctx = await browser.newContext({ viewport: { width: 360, height: 780 }, deviceScaleFactor: 3, hasTouch: true })
  await ctx.addInitScript(() => { localStorage.setItem('zeet:tour-done', '1'); localStorage.setItem('zeet:buddy-met', '1'); localStorage.setItem('zeet:buddy-tips', JSON.stringify(['home','rooms','chats','friends','progress','shop','settings','board','admin','feed'])); sessionStorage.setItem('zeet:buddy-hi', '1') })
  const page = await ctx.newPage()
  await page.goto('http://127.0.0.1:5260')
  await page.getByRole('button', { name: "Let's go" }).click({ timeout: 30000 })
  await passAge(page)
  await page.locator('.legalbox').evaluate((el) => (el.scrollTop = el.scrollHeight))
  await page.locator('.legalcheck [role=checkbox]').check()
  await page.getByRole('button', { name: 'I agree' }).click()
  await page.getByPlaceholder('Your name').fill('Badge Kid')
  await page.locator('input.in').nth(1).fill('t_b60' + Math.floor(Math.random() * 1e6))
  await passSignup(page)
  await page.getByRole('button', { name: 'Next' }).click()
  await page.getByRole('button', { name: 'Pull up', exact: true }).click()
  await page.getByText("Who's around").waitFor({ timeout: 15000 })
  await page.evaluate(async () => (await import('/src/lib/app.ts')).go('progress'))
  const grid = page.locator('.pc-badgegrid').first()
  await grid.waitFor({ timeout: 10000 })
  await grid.scrollIntoViewIfNeeded()
  await page.waitForTimeout(500)
  await grid.screenshot({ path: OUT + '/badges-progress.png' })
  const bad = await page.evaluate(() => [...document.querySelectorAll('.pc-bcell')].map((c) => { const r = c.getBoundingClientRect(); return { w: Math.round(r.width), over: c.scrollWidth - c.clientWidth, words: [...c.querySelectorAll('b,div.tiny')].filter((e) => e.scrollWidth > e.clientWidth + 1).length } }))
  ok('cells wide enough', bad.every((b) => b.w >= 96), JSON.stringify(bad.slice(0, 3)))
  ok('no word sticks out', bad.every((b) => b.over <= 1 && b.words === 0), JSON.stringify(bad.filter((b) => b.over > 1 || b.words)))
  // own profile card badges tab
  await page.evaluate(async () => { const { app } = await import('/src/lib/app.ts'); window.dispatchEvent(new CustomEvent('zeet:profile', { detail: app.get().userId })) })
  await page.waitForTimeout(1500); await page.screenshot({ path: OUT + '/profile-open.png' }); await page.getByText('Flip or swipe').click(); await page.waitForTimeout(900); await page.locator('button', { hasText: /^Badges/ }).last().click({ timeout: 8000 })
  await page.waitForTimeout(800)
  const g2 = page.locator('.pc-badgegrid').last()
  await g2.scrollIntoViewIfNeeded()
  await page.screenshot({ path: OUT + '/badges-profile.png' })
  const cells = await g2.evaluate((g) => [...g.children].slice(0, 6).map((c) => ({ w: Math.round(c.getBoundingClientRect().width), over: [...c.querySelectorAll('b,div.tiny')].some((e) => e.scrollWidth > e.clientWidth + 1) })))
  ok('profile badge cells wide enough', cells.every((c) => c.w >= 110 && !c.over), JSON.stringify(cells))
  await page.keyboard.press('Escape')
  await page.evaluate(async () => { sessionStorage.setItem('zeet:shop-mode', 'badges'); (await import('/src/lib/app.ts')).go('shop') })
  await page.waitForTimeout(2500)
  await page.screenshot({ path: OUT + '/drip.png', fullPage: false })
  const tight = await page.evaluate(() => [...document.querySelectorAll('.screen *')].filter((e) => e.children.length === 0 && e.textContent.trim() && e.scrollWidth > e.clientWidth + 2 && getComputedStyle(e).overflow !== 'visible').map((e) => e.className + ':' + e.textContent.trim().slice(0, 30)).slice(0, 10))
  console.log('clipped text in shop:', JSON.stringify(tight))
} catch (e) { fails++; console.log('FAIL crashed', e.message) } finally {
  await browser.close(); await server.close()
  console.log(fails ? fails + ' FAILED' : 'ALL PASS'); process.exit(fails ? 1 : 0)
}
