// v0.40: daily relay limit (voice-only past it), lower video in groups of 4+, Stonks market cycle + auto-sells,
// two-currency drip prices and the money guide, room chat alert switch. Both phones forced through the relay.
// Run: node tests/v40.mjs   (prints TESTUSERS=... for cleanup)
import { chromium } from 'playwright'
import { createServer } from 'vite'
import { mkdirSync } from 'node:fs'
import { passSignup } from './signup.mjs'

const OUT = 'G:/ZeeT-work/v40'
mkdirSync(OUT, { recursive: true })
const PORT = 5242
const server = await createServer({ root: 'G:/ZeeT', server: { port: PORT, strictPort: true, host: '127.0.0.1' }, logLevel: 'error' })
await server.listen()
const BASE = `http://127.0.0.1:${PORT}`
const browser = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required'] })
let fails = 0
const ok = (name, pass, extra = '') => { if (!pass) fails++; console.log((pass ? 'PASS ' : 'FAIL ') + name + (extra ? ' - ' + extra : '')) }
const vis = (l, t = 8000) => l.first().waitFor({ timeout: t }).then(() => true, () => false)
const ids = []

async function user(name, viewport) {
  const ctx = await browser.newContext({ viewport, permissions: ['camera', 'microphone'] })
  await ctx.addInitScript(() => { localStorage.setItem('zeet:tour-done', '1'); localStorage.setItem('zeet:buddy-met', '1'); localStorage.setItem('zeet:buddy-tips', JSON.stringify(['home', 'rooms', 'chats', 'friends', 'progress', 'shop', 'settings', 'board', 'admin', 'feed'])); sessionStorage.setItem('zeet:buddy-hi', '1'); localStorage.setItem('zeet:forceRelay', '1') })
  const page = await ctx.newPage()
  page.on('pageerror', (e) => console.log(`[${name} pageerror]`, e.message))
  page.on('dialog', (d) => d.accept())
  await page.goto(BASE)
  await page.getByRole('button', { name: "Let's go" }).click({ timeout: 30000 })
  await page.locator('.legalbox').evaluate((el) => (el.scrollTop = el.scrollHeight))
  await page.locator('.legalcheck [role=checkbox]').check()
  await page.getByRole('button', { name: 'I agree' }).click()
  await page.getByPlaceholder('Your name').fill(name)
  await page.locator('input.in').nth(1).fill('t_v40' + Math.floor(Math.random() * 1e6))
  await passSignup(page)
  await page.getByRole('button', { name: 'Next' }).click()
  await page.getByRole('button', { name: 'Pull up', exact: true }).click()
  await page.getByText("Who's around").waitFor({ timeout: 15000 })
  const id = await page.evaluate(async () => (await import('/src/lib/app.ts')).app.get().userId)
  ids.push(id)
  return page
}
const go = (P, tab) => P.evaluate(async (t) => (await import('/src/lib/app.ts')).go(t), tab).then(() => P.waitForTimeout(1200))

try {
  const A = await user('Alpha', { width: 1280, height: 860 })
  const B = await user('Bravo', { width: 390, height: 844 })

  // ---------- money guide + two-currency prices ----------
  await go(A, 'shop')
  await A.getByRole('button', { name: 'Drip', exact: true }).first().click()
  await A.waitForTimeout(1500)
  ok('shop explains the price rules', await vis(A.getByText(/Mythic: ZP and ZeeTCoin together/)))
  // find a slot with epic items and check an "or" price with ZeeTCoin
  let sawOr = false, sawPlus = false
  for (const tab of await A.locator('.sectabs button, [role=tab]').all().catch(() => [])) {
    if (sawOr && sawPlus) break
    await tab.click().catch(() => {})
    await A.waitForTimeout(400)
    const prices = await A.locator('.shopcell .price').allInnerTexts()
    if (prices.some((t) => / or .*ZC/.test(t))) sawOr = true
    if (prices.some((t) => /ZP \+ .*ZC/.test(t))) sawPlus = true
  }
  ok('epic/legendary show "or ZeeTCoin"', sawOr)
  ok('mythic shows "ZP + ZC"', sawPlus)
  const myth = A.locator('.shopcell.mythic').first()
  if (await myth.count()) {
    await myth.click()
    await A.waitForTimeout(500)
    ok('mythic buy bar asks for both', await vis(A.locator('button', { hasText: /^Need .*ZP.*ZC.* more/ }), 3000), await A.locator('.card.row button').allInnerTexts().then((t) => t.join(' | ')))
    await A.screenshot({ path: OUT + '/A-1-mythic.png' })
  }
  await A.locator('.statbar-cash').first().click()
  ok('money guide: what drip costs', await vis(A.locator('.sheet', { hasText: 'What drip costs' })))
  ok('money guide: earn lists', await vis(A.locator('.sheet .wallet-lists li', { hasText: 'Daily dividends' })))
  await A.locator('.sheet').screenshot({ path: OUT + '/A-2-guide.png' })
  await A.keyboard.press('Escape')
  await A.waitForTimeout(600)

  // ---------- Stonks: cycle + auto-sell ----------
  await go(A, 'shop')
  await A.getByRole('button', { name: 'Stonks' }).click()
  await A.locator('.zsx-market').waitFor({ timeout: 20000 })
  await A.waitForTimeout(2500)
  ok('market cycle shown', await vis(A.locator('.zsx-cycle')), await A.locator('.zsx-cycle').innerText().catch(() => ''))
  await A.locator('.zsx-row', { hasText: 'NoCap Networks' }).click()
  await A.locator('.sheet .zsx-chart2 svg').waitFor({ timeout: 15000 })
  await A.getByRole('textbox', { name: 'Number of shares' }).fill('5')
  await A.getByRole('button', { name: /^Buy for/ }).click()
  await A.waitForTimeout(2500)
  ok('auto-sell card after buying', await vis(A.locator('.sheet', { hasText: 'Auto-sell' })))
  await A.getByRole('button', { name: 'Set stop-loss' }).click()
  await A.waitForTimeout(1500)
  ok('stop-loss listed', await vis(A.locator('.sheet', { hasText: /Stop-loss: sell 5 at/ })))
  await A.getByRole('button', { name: 'Take-profit', exact: true }).click()
  await A.waitForTimeout(400)
  await A.getByRole('textbox', { name: 'Shares to sell' }).fill('2')
  await A.getByRole('button', { name: 'Set take-profit' }).click()
  await A.waitForTimeout(1500)
  ok('take-profit listed', await vis(A.locator('.sheet', { hasText: /Take-profit: sell 2 at/ })))
  await A.locator('.sheet').screenshot({ path: OUT + '/A-3-autosell.png' })
  await A.getByRole('button', { name: 'Cancel this auto-sell' }).first().click()
  await A.waitForTimeout(1500)
  ok('cancel removes one', (await A.locator('.sheet button[aria-label="Cancel this auto-sell"]').count()) === 1)
  await A.keyboard.press('Escape')

  // ---------- room chat alert switch ----------
  await B.evaluate(() => sessionStorage.setItem('zeet:settings-sec', 'alerts'))
  await go(B, 'settings')
  await B.waitForTimeout(800)
  ok('room chat alerts switch', await vis(B.getByText('Room chat alerts'), 5000))

  // ---------- relayed call, then the daily limit ----------
  await go(A, 'home')
  await A.getByRole('button', { name: /New room/ }).first().click()
  await A.getByPlaceholder(/Room name/).fill('v40 Room')
  await A.locator('.sheet .card', { hasText: 'Study' }).click()
  await A.getByRole('button', { name: 'Create room' }).click()
  await A.locator('.sheet .code').waitFor({ timeout: 15000 })
  const code = (await A.locator('.sheet .code').innerText()).trim()
  await A.getByRole('button', { name: 'Go in →' }).click()
  await A.getByRole('button', { name: 'Join video' }).click({ timeout: 15000 })
  await A.getByRole('button', { name: /Start the hangout|Pull up to the hangout/ }).click({ timeout: 15000 })
  await A.locator('.call .tile').first().waitFor({ timeout: 20000 })
  await B.goto(`${BASE}/j/${code}`)
  await B.getByRole('button', { name: 'Join video' }).click({ timeout: 25000 })
  await B.getByRole('button', { name: /Pull up to the hangout|Start the hangout/ }).click({ timeout: 25000 })
  const seesVideo = (page) => page.waitForFunction(() => [...document.querySelectorAll('.call video')].some((v) => v.dataset.peer && v.srcObject && v.srcObject.getVideoTracks().length && v.videoWidth > 0), null, { timeout: 30000 }).then(() => true, () => false)
  ok('A sees B (relayed)', await seesVideo(A))
  ok('B sees A (relayed)', await seesVideo(B))
  await A.waitForTimeout(3000)
  const sender = () => A.evaluate(async () => {
    const ses = window.__ses
    await ses.engine.checkRelayNow()
    const pc = [...ses.engine.map.values()][0].pc
    const v = pc.getSenders().find((s) => s.track && s.track.kind === 'video')
    const e = v?.getParameters().encodings?.[0] || {}
    return { relayed: ses.engine.relayedPeers().length, active: e.active !== false, maxBitrate: e.maxBitrate, scale: e.scaleResolutionDownBy }
  })
  const s0 = await sender()
  ok('relayed and sending video', s0.relayed === 1 && s0.active, JSON.stringify(s0))

  // A passes today's limit
  await A.evaluate(() => window.__relayDay(3e9))
  await A.waitForTimeout(7000)
  const s1 = await sender()
  ok('over the limit: A stops sending video on the relay', !s1.active, JSON.stringify(s1))
  ok('A sees the voice-only banner', await vis(A.locator('.banner', { hasText: "used today's relay data" }), 5000))
  ok('B sees A as voice only', await vis(B.locator('.tile .poor', { hasText: 'Voice only today' }), 8000))
  const bSendsToA = await B.evaluate(() => {
    const pc = [...window.__ses.engine.map.values()][0].pc
    const v = pc.getSenders().find((s) => s.track && s.track.kind === 'video')
    return v?.getParameters().encodings?.[0]?.active !== false
  })
  ok('B stops sending video to A too (A asked)', !bSendsToA)
  const aAudio = await A.evaluate(() => [...document.querySelectorAll('audio')].some((a) => a.srcObject && a.srcObject.getAudioTracks().some((t) => t.readyState === 'live')))
  ok('voice still flows', aAudio)
  await A.screenshot({ path: OUT + '/A-4-voiceonly.png' })
  await B.screenshot({ path: OUT + '/B-4-voiceonly.png' })

  // a new day / back under: video comes back
  await A.evaluate(() => window.__relayDay(0))
  await A.waitForTimeout(7000)
  const s2 = await sender()
  ok('back under: video on again', s2.active, JSON.stringify(s2))
  ok('B sees A video again', await seesVideo(B))

  // ---------- 4+ people: smaller video ----------
  const g = await A.evaluate(async () => {
    const ses = window.__ses
    const real = ses.store.get().peers
    const fake = { ...real, f1: { ...Object.values(real)[0], peerId: 'f1' }, f2: { ...Object.values(real)[0], peerId: 'f2' } }
    ses.store.set({ peers: fake })
    ses.applyBitrate()
    const four = { ...ses.engine.bitrate }
    ses.store.set({ peers: real })
    ses.applyBitrate()
    const two = { ...ses.engine.bitrate }
    return { four, two }
  })
  ok('4 people: video capped at 400 kbps, half size', g.four.kbps <= 400 && g.four.scale >= 2, JSON.stringify(g))
  ok('2 people: full size again', g.two.scale === 1 && g.two.kbps > 400, JSON.stringify(g.two))
} catch (e) {
  fails++
  console.log('CRASH', e.message)
}
console.log('TESTUSERS=' + ids.join(','))
console.log(fails ? fails + ' FAILED' : 'ALL PASSED')
await browser.close()
await server.close()
