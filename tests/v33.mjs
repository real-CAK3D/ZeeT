// v0.33: Stonks (open a company, auto ticker, clean names, buy/sell, portfolio), badge market values,
// plus a look at the profile card (swipe to flip), the holo editor and the avatar drop-down. Handshake: ROOM_ME -> go-v33.txt
import { chromium } from 'playwright'
import { createServer } from 'vite'
import { mkdirSync } from 'node:fs'
import { passSignup } from './signup.mjs'
import { waitGo, refresh } from './roomkit.mjs'
const PORT = 5219, SHOTS = 'G:/ZeeT-work/v33', GO = 'G:/ZeeT-work/go-v33.txt'
mkdirSync(SHOTS, { recursive: true })
const server = await createServer({ root: 'G:/ZeeT', server: { port: PORT, strictPort: true, host: '127.0.0.1' }, logLevel: 'error' })
await server.listen()
const browser = await chromium.launch()
const ctx = await browser.newContext({ viewport: { width: 420, height: 900 }, deviceScaleFactor: 2 })
await ctx.addInitScript(() => localStorage.setItem('zeet:tour-done', '1'))
const P = await ctx.newPage()
let fails = 0
const ok = (name, pass, extra = '') => { if (!pass) fails++; console.log((pass ? 'PASS ' : 'FAIL ') + name + (extra ? ' - ' + extra : '')) }
const errors = []
P.on('pageerror', (e) => { errors.push(e.message); console.log('[pageerror]', e.message) })
const rpc = (fn, args) => P.evaluate(async ([f, a]) => { const { sb } = await import('/src/lib/supabase.ts'); const r = await sb.rpc(f, a); return { data: r.data, error: r.error?.message } }, [fn, args])
const points = () => P.evaluate(async () => { const { sb } = await import('/src/lib/supabase.ts'); const { app } = await import('/src/lib/app.ts'); const { data } = await sb.from('zt_profiles').select('points').eq('id', app.get().userId).single(); return data.points })
try {
  await P.goto(`http://127.0.0.1:${PORT}`)
  await P.getByRole('button', { name: "Let's go" }).click({ timeout: 30000 })
  await P.locator('.legalbox').evaluate((el) => (el.scrollTop = el.scrollHeight))
  await P.locator('.legalcheck [role=checkbox]').check()
  await P.getByRole('button', { name: 'I agree' }).click()
  await P.getByPlaceholder('Your name').fill('Stonker')
  await P.locator('input.in').nth(1).fill('t_v33_' + Math.floor(Math.random() * 1e6))
  await passSignup(P)
  await P.getByRole('button', { name: 'Next' }).click()
  await P.getByRole('button', { name: 'Pull up', exact: true }).click()
  await P.getByText("Who's around").waitFor({ timeout: 15000 })
  console.log('ROOM_ME=' + await P.evaluate(async () => (await import('/src/lib/app.ts')).app.get().userId))
  await waitGo(GO)
  await refresh(P)

  // ---- the server side rules
  const bad = await rpc('zt_open_company', { p_name: 'Sh1t Corp', p_ticker: 'SHT', p_blurb: '' })
  ok('swear names are refused', /clean/i.test(bad.error || ''), bad.error)
  const badT = await rpc('zt_open_company', { p_name: 'Nice Co', p_ticker: 'ab1', p_blurb: '' })
  ok('tickers must be 3-4 capital letters', /capital letters/i.test(badT.error || ''), badT.error)

  // ---- open a company in the app
  await P.evaluate(async () => { sessionStorage.setItem('zeet:shop-mode', 'stocks'); (await import('/src/lib/app.ts')).app.set({ tab: 'shop' }) })
  await P.getByText('Your portfolio').waitFor({ timeout: 15000 })
  await P.screenshot({ path: `${SHOTS}/1-stonks-empty.png`, fullPage: true })
  await P.getByRole('button', { name: 'Start a company' }).click()
  await P.getByPlaceholder('Skate Crew Labs').fill('Skate Crew Labs')
  const tk = await P.locator('.zsx-tkin').inputValue()
  ok('the ticker is made from the name', tk === 'SCL', tk)
  await P.locator('.zsx-tkin').fill('SKTR')
  await P.getByPlaceholder('Making the cleanest kickflips in the gang').fill('Kickflips all day')
  await P.screenshot({ path: `${SHOTS}/2-setup.png` })
  const p0 = await points()
  await P.getByRole('button', { name: /List SKTR/ }).click()
  await P.getByText('SKTR is live on the ZSX').waitFor({ timeout: 10000 })
  ok('opening costs 5,000 aura', p0 - (await points()) === 5000)
  await P.waitForTimeout(2500)
  await P.locator('.zsx-mine').click()
  await P.getByText('Kickflips all day').waitFor()
  // buy 10, the price climbs
  const before = await rpc('zt_stock_board', {})
  await P.getByLabel('Number of shares').fill('10')
  const buyBtn = P.getByRole('button', { name: /^Buy for/ }); const label = await buyBtn.textContent()
  const p1 = await points()
  await buyBtn.click(); await P.waitForTimeout(1500)
  const paid = p1 - (await points())
  ok('the buy price shown is what you pay', label.replace(/\D/g, '') === String(paid), label + ' vs ' + paid)
  const after = await rpc('zt_stock_board', {})
  const pr = (b) => +b.data.find((c) => c.ticker === 'SKTR').price
  ok('buying pushes the price up', pr(after) > pr(before), pr(before) + ' -> ' + pr(after))
  await P.waitForTimeout(800)
  await P.screenshot({ path: `${SHOTS}/3-stock.png`, fullPage: true })
  // sell 5
  await P.getByLabel('Number of shares').fill('5')
  await P.getByRole('button', { name: /^Sell for/ }).click(); await P.waitForTimeout(1500)
  const h = await P.evaluate(async () => { const { sb } = await import('/src/lib/supabase.ts'); const { data } = await sb.from('zt_holdings').select('shares,cost'); return data })
  ok('selling leaves 55 shares', h?.[0]?.shares === 55, JSON.stringify(h))
  const loop = await rpc('zt_trade_stock', { p_ticker: 'SKTR', p_side: 'sell', p_shares: 500, p_expect: null })
  ok('you can only trade up to 100 at a time', /1 to 100/.test(loop.error || ''), loop.error)
  // selling the founder shares straight back can't make aura
  ok('no instant profit from founding', (await points()) < p0, (await points()) + ' vs ' + p0)
  await P.keyboard.press('Escape'); await P.waitForTimeout(600)
  await P.screenshot({ path: `${SHOTS}/4-portfolio.png`, fullPage: true })
  ok('the portfolio shows SKTR', await P.locator('.zsx-row', { hasText: 'SKTR' }).count() > 0)

  // ---- badge values
  const v = await rpc('zt_badge_value', { p_key: 'og' })
  ok('badges have a market value and a price band', v.data && v.data.min > 0 && v.data.max >= v.data.value * 2 - 1, JSON.stringify(v.data))

  // ---- profile card, holo editor, avatar picker
  const me = await P.evaluate(async () => (await import('/src/lib/app.ts')).app.get().userId)
  await P.evaluate((id) => window.dispatchEvent(new CustomEvent('zeet:profile', { detail: id })), me)
  await P.waitForTimeout(2000)
  await P.screenshot({ path: `${SHOTS}/5-card.png` })
  const card = await P.locator('.pcard-outer').boundingBox()
  if (card) {
    await P.mouse.move(card.x + card.width * 0.8, card.y + card.height / 2); await P.mouse.down(); await P.mouse.move(card.x + card.width * 0.15, card.y + card.height / 2 + 5, { steps: 6 }); await P.mouse.up()
    await P.waitForTimeout(1200)
    await P.screenshot({ path: `${SHOTS}/6-card-flipped.png` })
  }
  ok('the card is on screen', !!card)
  await P.keyboard.press('Escape'); await P.waitForTimeout(500)
  // settings: avatar drop-down and the holo editor
  await P.evaluate(async () => (await import('/src/lib/app.ts')).app.set({ tab: 'settings' })); await P.waitForTimeout(1200)
  const ava = P.getByRole('button', { name: /Avatar emoji/ })
  if (await ava.count()) { await ava.scrollIntoViewIfNeeded(); await ava.click(); await P.waitForTimeout(400); await P.screenshot({ path: `${SHOTS}/7-avatar-menu.png` }); ok('avatar choices open as a drop-down', await P.getByRole('listbox').count() > 0); await P.getByRole('option').nth(3).click(); await P.waitForTimeout(500) }
  else ok('avatar picker is on the settings page', false)
  const holo = P.getByRole('button', { name: /Edit my holo card/ })
  if (await holo.count()) { await holo.scrollIntoViewIfNeeded(); await holo.click(); await P.waitForTimeout(1800); await P.screenshot({ path: `${SHOTS}/8-holo-editor.png` }); ok('holo editor has grouped controls', await P.locator('.holoed-group').count() >= 3); await P.keyboard.press('Escape') }
  else console.log('note: holo editor button not on this settings page')
  ok('no page errors', errors.length === 0, errors.join(' | '))
} catch (e) { console.log('CRASH', e); fails++ } finally {
  console.log(fails ? `\n${fails} FAILED` : '\nALL PASSED')
  await browser.close(); await server.close(); process.exit(fails ? 1 : 0)
}
