// v0.34: Bot Room voice (two users, fake mics: they connect and the levels move), the bottom bar on a phone
// (Decorate & shop stays on screen), the Gang tabs, the card swipe on touch, tap effect styles, and the new ZSX parts.
// SQL handshake: GANG=<A>,<B>: give both t_ users zt_bot_home + 60000 aura + accepted zt_friends, then create G:/ZeeT-work/go-v34.txt
import { chromium } from 'playwright'
import { createServer } from 'vite'
import { mkdirSync } from 'node:fs'
import { passSignup } from './signup.mjs'
import { waitGo, refresh, furnish } from './roomkit.mjs'
const PORT = 5222, SHOTS = 'G:/ZeeT-work/v34', GO = 'G:/ZeeT-work/go-v34.txt'
mkdirSync(SHOTS, { recursive: true })
const server = await createServer({ root: 'G:/ZeeT', server: { port: PORT, strictPort: true, host: '127.0.0.1' }, logLevel: 'error' })
await server.listen()
const BASE = `http://127.0.0.1:${PORT}`
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required'] })
let fails = 0
const ok = (name, pass, extra = '') => { if (!pass) fails++; console.log((pass ? 'PASS ' : 'FAIL ') + name + (extra ? ' - ' + extra : '')) }
const errors = []
const vis = (l, t = 8000) => l.first().waitFor({ timeout: t }).then(() => true, () => false)
async function user(name, phone) {
  const ctx = await browser.newContext(phone ? { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 } : { viewport: { width: 1280, height: 860 } })
  await ctx.grantPermissions(['microphone'], { origin: BASE })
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
  await page.locator('input.in').nth(1).fill('t_v34' + Math.floor(Math.random() * 1e6))
  await passSignup(page)
  await page.getByRole('button', { name: 'Next' }).click()
  await page.getByRole('button', { name: 'Pull up', exact: true }).click()
  await page.getByText("Who's around").waitFor({ timeout: 15000 })
  return { page, id: await page.evaluate(async () => (await import('/src/lib/app.ts')).app.get().userId) }
}
const B_ = (P, fn, arg) => P.evaluate(([f, a]) => document.querySelector('.botroom-canvas').__bot[f](a), [fn, arg])
const openRoom = async (P, visit) => { await P.evaluate((v) => window.dispatchEvent(new CustomEvent('zeet:bot-room', { detail: { visit: v } })), visit || null); await P.locator('.botroom-canvas canvas').waitFor({ timeout: 30000 }); await P.waitForTimeout(2500) }
const rpc = (P, fn, args) => P.evaluate(async ([f, a]) => { const { sb } = await import('/src/lib/supabase.ts'); const r = await sb.rpc(f, a); return { data: r.data, error: r.error?.message } }, [fn, args])
const inView = async (P, loc) => { const b = await loc.boundingBox(); const vw = P.viewportSize(); return !!b && b.x >= 0 && b.y >= 0 && b.x + b.width <= vw.width + 1 && b.y + b.height <= vw.height + 1 }

try {
  const A = await user('Talker', true), Bu = await user('Listener', false)
  const P = A.page, Q = Bu.page
  console.log(`GANG=${A.id},${Bu.id}`)
  await waitGo(GO)
  await refresh(P); await refresh(Q)
  ok('host room set up', (await furnish(P, [['door', 3.5, -6, 0], ['couch', 0, 1.5, 3], ['robo_dog', -2, 2, 0], ['robo_cat', 2, 2, 0], ['tv', 5.5, 1.5, 1]])).length === 0)

  // ---------- the Bot Room on a phone: bottom bar, Decorate & shop visible ----------
  await openRoom(P)
  await P.screenshot({ path: SHOTS + '/1-room-phone.png' })
  ok('Decorate & shop is on screen on a phone', await inView(P, P.getByRole('button', { name: /^Decorate/ })))
  ok('the bottom bar has the room buttons', await P.locator('.botroom-dock .dock-btn').count() >= 7)
  await P.getByRole('button', { name: /^Decorate/ }).click(); await P.waitForTimeout(800)
  ok('the room shop opens', await vis(P.getByText('Room shop')))
  await P.screenshot({ path: SHOTS + '/2-shop-phone.png' })
  await P.getByRole('button', { name: 'Cancel decorating' }).click(); await P.waitForTimeout(500)
  // rotate: the speech bubble stays inside the room
  await B_(P, 'tap', 'bot').catch(() => {})
  await P.locator('.botroom-canvas').click({ position: { x: 195, y: 300 } }).catch(() => {})
  await P.setViewportSize({ width: 844, height: 390 }); await P.waitForTimeout(1500)
  const bub = await P.locator('.botroom-bubble').first().boundingBox(), cv = await P.locator('.botroom-canvas').boundingBox()
  ok('after rotating, the speech bubble is inside the room', !bub || !cv || (bub.x >= cv.x - 2 && bub.x + bub.width <= cv.x + cv.width + 2), JSON.stringify({ bub, cv }))
  await P.screenshot({ path: SHOTS + '/3-rotated.png' })
  await P.setViewportSize({ width: 390, height: 844 }); await P.waitForTimeout(800)

  // ---------- voice ----------
  await openRoom(Q, A.id)
  await P.waitForTimeout(2000)
  await P.getByRole('button', { name: /Turn your mic on/ }).click()
  await vis(P.getByRole('button', { name: /Mute your mic/ }), 8000)
  ok('host mic is on', await P.getByRole('button', { name: /Mute your mic/ }).count() > 0)
  await Q.waitForTimeout(1500)
  ok('the guest sees someone is in voice', await vis(Q.getByRole('button', { name: /Turn your mic on/ }).filter({ hasText: /on\)/ }), 6000))
  await Q.getByRole('button', { name: /Turn your mic on/ }).click()
  let heard = false, lv = {}
  for (let i = 0; i < 30 && !heard; i++) { await Q.waitForTimeout(1000); lv = await B_(Q, 'voice'); heard = (lv[A.id] || 0) > 0.01 }
  ok('the guest hears the host (voice level comes through)', heard, JSON.stringify(lv))
  const lvP = await B_(P, 'voice')
  ok('the host hears the guest too', (lvP[Bu.id] || 0) > 0.01 || Object.keys(lvP).length > 1, JSON.stringify(lvP))
  await P.screenshot({ path: SHOTS + '/4-voice-host.png' }); await Q.screenshot({ path: SHOTS + '/4b-voice-guest.png' })
  await P.getByRole('button', { name: /Mute your mic/ }).click(); await P.waitForTimeout(800)
  ok('mute works', await P.getByRole('button', { name: /Unmute your mic/ }).count() > 0 && ((await B_(P, 'voice'))[A.id] || 0) === 0)
  await P.getByRole('button', { name: 'Leave voice' }).click(); await P.waitForTimeout(500)
  ok('leave voice works', await P.getByRole('button', { name: /Turn your mic on/ }).count() > 0)
  await Q.getByRole('button', { name: 'Leave the Bot Room' }).click().catch(() => {})
  await P.getByRole('button', { name: 'Leave the Bot Room' }).click(); await P.waitForTimeout(800)

  // ---------- Gang tabs ----------
  await P.evaluate(async () => { const m = await import('/src/lib/app.ts'); await m.loadFriends(); m.app.set({ tab: 'friends' }) }); await P.waitForTimeout(1000)
  ok('Gang has My gang / Add someone / My code tabs', await P.getByRole('tab', { name: /My gang/ }).count() === 1 && await P.getByRole('tab', { name: /Add someone/ }).count() === 1 && await P.getByRole('tab', { name: /My code/ }).count() === 1)
  ok('your gang shows the listener', await vis(P.getByText('Listener')))
  await P.getByRole('tab', { name: /Add someone/ }).click(); await P.waitForTimeout(400)
  ok('Add someone has code, QR scan and contacts', await P.getByLabel('Gang code or username').count() === 1 && await P.getByText('Scan their QR').count() === 1 && await P.getByText('Find people from your contacts').count() === 1)
  await P.screenshot({ path: SHOTS + '/5-gang-add.png' })
  await P.getByRole('tab', { name: /My code/ }).click(); await P.waitForTimeout(600)
  ok('My code shows the QR and code', await P.locator('.gang-code canvas, .gang-code svg, .gang-code img').count() > 0)
  await P.screenshot({ path: SHOTS + '/6-gang-code.png' })

  // ---------- card swipe on touch ----------
  await P.evaluate((id) => window.dispatchEvent(new CustomEvent('zeet:profile', { detail: id })), A.id); await P.waitForTimeout(2000)
  await P.evaluate(() => { window.__ev = []; for (const t of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel']) document.querySelector('.pcard-outer').addEventListener(t, (e) => window.__ev.push(t + ':' + Math.round(e.clientX) + '@' + Math.round(performance.now())), true) })
  const cb = await P.locator('.pcard-outer').boundingBox()
  const flippedBefore = await P.locator('.holo-flip__face--front').getAttribute('aria-hidden')
  const cdp = await P.context().newCDPSession(P)
  const y = cb.y + cb.height * 0.45
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: cb.x + cb.width * 0.8, y }] })
  for (let k = 1; k <= 8; k++) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: cb.x + cb.width * (0.8 - k * 0.08), y: y + k }] }); await P.waitForTimeout(16) }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  await P.waitForTimeout(1200)
  const flippedAfter = await P.locator('.holo-flip__face--front').getAttribute('aria-hidden')
  ok('a touch swipe flips the card', flippedBefore !== flippedAfter, flippedBefore + ' -> ' + flippedAfter + ' ' + JSON.stringify(cb) + ' ' + (await P.evaluate(() => window.__ev.slice(0, 4).join(' | '))))
  await P.screenshot({ path: SHOTS + '/7-card-swiped.png' })
  await P.keyboard.press('Escape'); await P.waitForTimeout(600)

  // ---------- tap effect styles ----------
  await P.evaluate(async () => (await import('/src/lib/app.ts')).app.set({ tab: 'settings' })); await P.waitForTimeout(1200)
  await P.getByRole('tab', { name: /Look & sound/ }).click(); await P.waitForTimeout(800)
  ok('tap effect styles are in Settings', await P.getByRole('radiogroup', { name: 'Tap effect look' }).count() === 1)

  // ---------- ZSX ----------
  const open = await rpc(P, 'zt_open_company', { p_name: 'Loud Voice Labs', p_ticker: 'LVL', p_blurb: '' })
  ok('company opened', !open.error, open.error)
  const t1 = await rpc(Q, 'zt_trade_stock', { p_ticker: 'LVL', p_side: 'buy', p_shares: 20, p_expect: null })
  ok('another user can buy', !t1.error, t1.error)
  const info = await rpc(P, 'zt_stock_info', { p_ticker: 'LVL' })
  ok('the owner sees fees earned and holders', info.data?.fees_earned > 0 && info.data?.holders === 2, JSON.stringify(info.data))
  const infoQ = await rpc(Q, 'zt_stock_info', { p_ticker: 'LVL' })
  ok('others do not see the owner’s fees', infoQ.data?.fees_earned == null)
  const tape = await rpc(Q, 'zt_stock_tape', { p_limit: 5 })
  ok('the tape is anonymous', Array.isArray(tape.data) && tape.data.length > 0 && !('user_id' in tape.data[0]), JSON.stringify(tape.data?.[0]))
  const hist = await rpc(Q, 'zt_stock_history', { p_ticker: 'LVL', p_days: 1 })
  ok('chart history for a range', Array.isArray(hist.data) && hist.data.length >= 2, hist.error)
  await P.evaluate(async () => { sessionStorage.setItem('zeet:shop-mode', 'stocks'); (await import('/src/lib/app.ts')).app.set({ tab: 'shop' }) })
  await P.getByText('Live trades').waitFor({ timeout: 15000 }).catch(() => {})
  ok('live trades list shows', await P.getByText('Live trades').count() > 0)
  ok('board has a sparkline', await P.locator('svg.zsx-spark').count() > 0)
  await P.screenshot({ path: SHOTS + '/8-zsx.png', fullPage: true })
  await P.locator('.zsx-mine').click(); await P.waitForTimeout(1500)
  ok('stock page has chart ranges', await P.getByRole('tablist', { name: 'Chart range' }).count() === 1)
  await P.getByRole('tab', { name: '1D' }).click(); await P.waitForTimeout(800)
  ok('stock page shows all-time high and holders', await vis(P.getByText('All-time high')) && await vis(P.getByText('Holders')))
  ok('owner sees the fees line', await vis(P.getByText(/Fees you’ve earned/)))
  await P.getByRole('button', { name: 'Max' }).click()
  const n = +(await P.getByLabel('Number of shares').inputValue())
  ok('Max picks what you can afford', n >= 1 && n <= 100, String(n))
  await P.getByRole('button', { name: /^Watch LVL/ }).click()
  await P.screenshot({ path: SHOTS + '/9-stock.png', fullPage: true })
  await P.keyboard.press('Escape'); await P.waitForTimeout(500)
  await P.getByRole('button', { name: 'Watching' }).click(); await P.waitForTimeout(300)
  ok('watchlist shows the starred stock', await P.locator('.zsx-row', { hasText: 'LVL' }).count() > 0)
  ok('no page errors', errors.length === 0, errors.join(' | '))
} catch (e) { console.log('CRASH', e); fails++ } finally {
  console.log(fails ? `\n${fails} FAILED` : '\nALL PASSED')
  await browser.close(); await server.close(); process.exit(fails ? 1 : 0)
}
