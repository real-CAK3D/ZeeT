// v0.59: Form coach button in workout calls, centered update card, bug button fits, bot verify steps.
// Run: node tests/v59.mjs
import { chromium } from 'playwright'
import { createServer } from 'vite'
import { mkdirSync } from 'node:fs'
import { passSignup, passAge } from './signup.mjs'

const OUT = 'G:/ZeeT-work/v60'
mkdirSync(OUT, { recursive: true })
const PORT = 5261
const server = await createServer({ root: 'G:/ZeeT', server: { port: PORT, strictPort: true, host: '127.0.0.1' }, logLevel: 'error' })
await server.listen()
const BASE = `http://127.0.0.1:${PORT}`
const browser = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required'] })
let fails = 0
const ok = (name, pass, extra = '') => { if (!pass) fails++; console.log((pass ? 'PASS ' : 'FAIL ') + name + (extra ? ' - ' + extra : '')) }
const vis = (l, t = 8000) => l.first().waitFor({ timeout: t }).then(() => true, () => false)
const errors = []

async function user(name, standalone = false, ua) {
  const ctx = await browser.newContext({ viewport: { width: 360, height: 780 }, hasTouch: true, ...(ua ? { userAgent: ua } : {}) })
  await ctx.addInitScript((sa) => {
    localStorage.setItem('zeet:tour-done', '1'); localStorage.setItem('zeet:buddy-met', '1'); localStorage.setItem('zeet:buddy-tips', JSON.stringify(['home', 'rooms', 'chats', 'friends', 'progress', 'shop', 'settings', 'board', 'admin', 'feed'])); sessionStorage.setItem('zeet:buddy-hi', '1')
    if (sa) Object.defineProperty(navigator, 'standalone', { get: () => true })
  }, standalone)
  const page = await ctx.newPage()
  page.on('pageerror', (e) => { errors.push(e.message); console.log(`[${name} pageerror]`, e.message) })
  page.on('dialog', (d) => d.accept())
  await page.goto(BASE)
  await page.getByRole('button', { name: "Let's go" }).click({ timeout: 30000 })
  await passAge(page)
  await page.locator('.legalbox').evaluate((el) => (el.scrollTop = el.scrollHeight))
  await page.locator('.legalcheck [role=checkbox]').check()
  await page.getByRole('button', { name: 'I agree' }).click()
  await page.getByPlaceholder('Your name').fill(name)
  await page.locator('input.in').nth(1).fill('t_v60' + Math.floor(Math.random() * 1e6))
  await passSignup(page)
  await page.getByRole('button', { name: 'Next' }).click()
  await page.getByRole('button', { name: 'Pull up', exact: true }).click()
  await page.getByText("Who's around").waitFor({ timeout: 15000 })
  return page
}

const ANDROID = 'Mozilla/5.0 (Linux; Android 15; SM-S921U) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36'
try {
  const A = await user('Widget Kid', true, ANDROID)
  // Android without the app: Settings offers the download, served from ZeeT itself
  await A.evaluate(() => sessionStorage.setItem('zeet:settings-sec', 'about'))
  await A.evaluate(async () => (await import('/src/lib/app.ts')).go('settings'))
  const get = A.locator('a.getapp-btn').first()
  ok('Get the ZeeT app button on Android', await vis(get))
  ok('it downloads from ZeeT, not GitHub', (await get.getAttribute('href')) === '/zeet.apk')
  await get.scrollIntoViewIfNeeded(); await A.screenshot({ path: OUT + '/getapp.png' })
  const apk = await A.evaluate(async () => { const r = await fetch('/zeet.apk', { method: 'HEAD' }); return r.status + ' ' + r.headers.get('content-length') })
  ok('the app file is there', apk.startsWith('200'), apk)
  // widget links
  await A.goto(BASE + '/?drops=1')
  ok('?drops=1 opens Drops', await vis(A.getByText('📥 Drops').or(A.locator('.sheet').getByText('Drops')), 20000))
  await A.goto(BASE + '/?go=progress')
  ok('?go=progress opens My stats', await vis(A.locator('.pc-badgegrid'), 20000))
  await A.goto(BASE + '/?draw=1')
  ok('?draw=1 opens the drop composer', await vis(A.locator('canvas.drop-canvas, .drop-canvas canvas, .drop-compose canvas'), 20000))
  await A.goto(BASE + '/?go=chats')
  await A.waitForTimeout(3000)
  ok('?go=chats opens Chats', await A.evaluate(async () => (await import('/src/lib/app.ts')).app.get().tab === 'chats'))
  // slow mode: a burst of messages gets "slow down"
  const code = await A.evaluate(async () => {
    const { sb } = await import('/src/lib/supabase.ts'); const { app, loadRooms } = await import('/src/lib/app.ts')
    const r = await sb.rpc('zt_create_room', { p_name: 'Spam Lab', p_emoji: '💬', p_mode: 'chill', p_dropin: true })
    if (r.error) return 'ERR ' + r.error.message
    await loadRooms(); return app.get().rooms.find((x) => x.name === 'Spam Lab')?.code
  })
  await A.goto(`${BASE}/j/${code}`)
  await A.locator('.roomhome').waitFor({ timeout: 25000 })
  const box = A.getByPlaceholder('Message Spam Lab')
  for (let i = 1; i <= 7; i++) { await box.fill('msg ' + i); await box.press('Enter') }
  ok('slow mode kicks in', await vis(A.getByText(/Slow down, you can send again/), 5000))
  const server = await A.evaluate(async () => {
    const { sb, } = await import('/src/lib/supabase.ts'); const { app } = await import('/src/lib/app.ts')
    const room = app.get().rooms.find((x) => x.name === 'Spam Lab')
    const out = []
    for (let i = 0; i < 12; i++) { const r = await sb.rpc('zt_room_say', { p_room: room.id, p_client: crypto.randomUUID(), p_kind: 'text', p_text: 'burst ' + i, p_data: null, p_game: null }); out.push(r.error?.message || r.data?.reason || 'ok') }
    return out
  })
  ok('the server refuses a burst too', server.some((m) => /too fast|Slow down/.test(m)), server.join(','))
  ok('no page errors', errors.length === 0, errors.join(' | '))
} catch (e) {
  fails++
  console.log('FAIL crashed', e.message)
} finally {
  await browser.close()
  await server.close()
  console.log(fails ? `${fails} FAILED` : 'ALL PASS')
  process.exit(fails ? 1 : 0)
}
