// v0.39: three currencies (Aura, ZeeT Points, ZeeTCoin) and the live ZSX: index chart, candles, headlines,
// trading in ZeeTCoin, legendary drip priced in ZP. No SQL handshake. Run: node tests/v39.mjs
import { chromium } from 'playwright'
import { createServer } from 'vite'
import { mkdirSync } from 'node:fs'
import { passSignup } from './signup.mjs'

const OUT = 'G:/ZeeT-work/v39'
mkdirSync(OUT, { recursive: true })
const PORT = 5241
const server = await createServer({ root: 'G:/ZeeT', server: { port: PORT, strictPort: true, host: '127.0.0.1' }, logLevel: 'error' })
await server.listen()
const BASE = `http://127.0.0.1:${PORT}`
const browser = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required'] })
let fails = 0
const ok = (name, pass, extra = '') => { if (!pass) fails++; console.log((pass ? 'PASS ' : 'FAIL ') + name + (extra ? ' - ' + extra : '')) }
const vis = (l, t = 8000) => l.first().waitFor({ timeout: t }).then(() => true, () => false)

async function user(name, viewport = { width: 1280, height: 860 }) {
  const ctx = await browser.newContext({ viewport, permissions: ['camera', 'microphone'] })
  await ctx.addInitScript(() => { localStorage.setItem('zeet:tour-done', '1'); localStorage.setItem('zeet:buddy-met', '1'); localStorage.setItem('zeet:buddy-tips', JSON.stringify(['home', 'rooms', 'chats', 'friends', 'progress', 'shop', 'settings', 'board', 'admin', 'feed'])); sessionStorage.setItem('zeet:buddy-hi', '1') })
  const page = await ctx.newPage()
  page.on('pageerror', (e) => console.log(`[${name} pageerror]`, e.message))
  page.on('dialog', (d) => d.accept())
  await page.goto(BASE)
  await page.getByRole('button', { name: "Let's go" }).click({ timeout: 30000 })
  await page.locator('.legalbox').evaluate((el) => (el.scrollTop = el.scrollHeight))
  await page.locator('.legalcheck [role=checkbox]').check()
  await page.getByRole('button', { name: 'I agree' }).click()
  await page.getByPlaceholder('Your name').fill(name)
  await page.locator('input.in').nth(1).fill('t_v39' + Math.floor(Math.random() * 1e6))
  await passSignup(page)
  await page.getByRole('button', { name: 'Next' }).click()
  await page.getByRole('button', { name: 'Pull up', exact: true }).click()
  await page.getByText("Who's around").waitFor({ timeout: 15000 })
  return { page, ctx, id: await page.evaluate(async () => (await import('/src/lib/app.ts')).app.get().userId) }
}
const go = (P, tab) => P.evaluate(async (t) => (await import('/src/lib/app.ts')).go(t), tab).then(() => P.waitForTimeout(1200))

try {
  const A = await user('Alpha'), B = await user('Bravo', { width: 390, height: 844 })
  const P = A.page, Q = B.page
  console.log('IDS', A.id, B.id)

  // ---------- the Stonks screen ----------
  await go(P, 'shop')
  await P.getByRole('button', { name: 'Stonks' }).click()
  await P.locator('.zsx-market').waitFor({ timeout: 15000 })
  await P.waitForTimeout(3000)
  ok('wallet shows starter ZeeTCoin', /250/.test(await P.locator('.wallet-pill.w-zc').innerText()), await P.locator('.wallet-pill.w-zc').innerText())
  ok('market is live', await vis(P.locator('.zsx-live')))
  ok('index chart drawn', (await P.locator('.zsx-market .zsx-chart2 svg').count()) === 1)
  ok('high and low marked', (await P.locator('.zsx-market .zsx-mark text').evaluateAll((els) => els.map((e) => e.textContent || ''))).some((t) => t.startsWith('H ')))
  ok('house companies on the board', await vis(P.locator('.zsx-row', { hasText: 'ZeeT Corp' })))
  ok('headlines shown', (await P.locator('.zsx-news-row').count()) > 0)
  ok('bot trades on the tape', (await P.locator('.zsx-tape-row').count()) > 3)
  // crosshair
  const svg = P.locator('.zsx-market .zsx-chart2 svg')
  const bb = await svg.boundingBox()
  await P.mouse.move(bb.x + bb.width * 0.6, bb.y + 80)
  ok('crosshair tooltip shows OHLC', await vis(P.locator('.zsx-market .zsx-tip', { hasText: 'Close' }), 3000))
  await P.screenshot({ path: OUT + '/A-1-market.png' })
  for (const r of ['1H', '1W', '1M']) {
    await P.locator('.zsx-market [role=tab]', { hasText: r }).click()
    await P.waitForTimeout(1500)
  }
  ok('1M range draws', (await P.locator('.zsx-market .zsx-chart2 svg').count()) === 1)
  await P.locator('.zsx-market').screenshot({ path: OUT + '/A-2-index-1M.png' })

  // ---------- buy and sell with ZeeTCoin ----------
  await P.locator('.zsx-row', { hasText: 'NoCap Networks' }).click()
  await P.locator('.sheet .zsx-chart2 svg').waitFor({ timeout: 15000 })
  await P.waitForTimeout(1200)
  await P.getByRole('textbox', { name: 'Number of shares' }).fill('3')
  await P.getByRole('button', { name: /^Buy for/ }).click()
  await P.waitForTimeout(2500)
  ok('bought shares', await vis(P.locator('.sheet', { hasText: 'You own' })), '')
  const zcAfter = await P.evaluate(async () => +(await import('/src/lib/app.ts')).app.get().me.zc)
  ok('ZeeTCoin went down', zcAfter < 250 && zcAfter > 100, String(zcAfter))
  await P.locator('.sheet').screenshot({ path: OUT + '/A-3-stock.png' })
  await P.getByRole('textbox', { name: 'Number of shares' }).fill('1')
  await P.getByRole('button', { name: /^Sell for/ }).click()
  await P.waitForTimeout(2500)
  ok('sold one', await vis(P.locator('.sheet', { hasText: '2 shares' })))
  await P.keyboard.press('Escape')
  await P.waitForTimeout(800)

  // ---------- wallet sheet ----------
  await P.locator('.statbar-cash').first().click()
  ok('wallet explains all three', (await P.locator('.wallet-row').count()) === 3)
  await P.screenshot({ path: OUT + '/A-4-wallet.png' })
  await P.keyboard.press('Escape')

  // ---------- legendary drip costs ZP ----------
  await go(P, 'shop')
  await P.getByRole('button', { name: 'Drip', exact: true }).first().click()
  await P.waitForTimeout(1500)
  const zpPrices = await P.locator('.shopcell.legendary .price, .shopcell.mythic .price').allInnerTexts()
  ok('legendary or mythic priced in ZP', zpPrices.some((t) => /ZP/.test(t)), zpPrices.slice(0, 2).join(' | '))
  const commonPrice = await P.locator('.shopcell.common .price').first().innerText().catch(() => '')
  ok('common still aura', !/ZP/.test(commonPrice), commonPrice)
  await P.screenshot({ path: OUT + '/A-5-shop.png' })

  // ---------- phone layout ----------
  await go(Q, 'shop')
  await Q.getByRole('button', { name: 'Stonks' }).click()
  await Q.locator('.zsx-market .zsx-chart2 svg').waitFor({ timeout: 15000 })
  await Q.waitForTimeout(2000)
  await Q.screenshot({ path: OUT + '/B-1-phone-market.png' })
  const over = await Q.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 2)
  ok('no sideways scroll on phone', !over)
  await Q.locator('.zsx-row', { hasText: 'Moonshot' }).click()
  await Q.locator('.sheet .zsx-chart2 svg').waitFor({ timeout: 15000 })
  await Q.waitForTimeout(1500)
  await Q.screenshot({ path: OUT + '/B-2-phone-stock.png' })
} catch (e) { ok('no crash', false, e.message.slice(0, 400)) }
console.log(fails ? fails + ' FAILED' : 'ALL PASSED')
await browser.close()
await server.close()
