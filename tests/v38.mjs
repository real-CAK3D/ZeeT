// v0.38: report button away from Add to gang, tap sound setting, room chat catches up after you were away,
// reps marked tapped/camera with a speed limit, Aura leaderboard, live status (streaming) on the card and on vibes.
// No SQL handshake. Run: node tests/v38.mjs
import { chromium } from 'playwright'
import { createServer } from 'vite'
import { mkdirSync } from 'node:fs'
import { passSignup } from './signup.mjs'

const OUT = 'G:/ZeeT-work/v38'
mkdirSync(OUT, { recursive: true })
const PORT = 5239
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
  await page.locator('input.in').nth(1).fill('t_v38' + Math.floor(Math.random() * 1e6))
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

  // ---------- report is not next to Add to gang ----------
  await P.evaluate((u) => window.dispatchEvent(new CustomEvent('zeet:profile', { detail: u })), B.id)
  await P.locator('.pcard').first().waitFor({ timeout: 15000 })
  await P.waitForTimeout(1500)
  const rep = await P.locator('.pc-report').boundingBox()
  const add = await P.getByRole('button', { name: /Add to gang/ }).first().boundingBox()
  const gap = rep && add ? Math.hypot(rep.x - add.x, rep.y - add.y) : 0
  ok('report flag is far from Add to gang', gap > 150, Math.round(gap) + 'px')
  ok('no Report button in the action row', (await P.locator('.pcard .btn', { hasText: 'Report' }).count()) === 0)
  await P.screenshot({ path: OUT + '/A-1-card-report.png' })
  await P.locator('.pc-close').first().click()

  // ---------- tap sound switch sits by tap effects ----------
  await go(P, 'settings')
  let found = await P.getByText('Tap sound', { exact: true }).count()
  for (const t of await P.locator('main [role=tab], main .seg button, main .tabs button').all()) {
    if (found) break
    await t.click().catch(() => {}); await P.waitForTimeout(400)
    found = await P.getByText('Tap sound', { exact: true }).count()
  }
  ok('Tap sound setting shown', found > 0)
  if (found) { await P.getByText('Tap sound', { exact: true }).scrollIntoViewIfNeeded(); await P.screenshot({ path: OUT + '/A-1b-tap-sound.png' }) }
  await P.evaluate(async () => { const { settings } = await import('/src/lib/settings.ts'); settings.set({ sounds: true, tapSounds: true }) })

  // ---------- Aura leaderboard ----------
  await go(P, 'progress')
  await P.locator('main .seg').getByRole('button', { name: 'Aura', exact: true }).click()
  await P.waitForTimeout(1200)
  ok('Aura board lists people', (await P.getByText('Alpha', { exact: true }).count()) > 0)
  await P.screenshot({ path: OUT + '/A-2-aura-board.png' })

  // ---------- room chat catch-up ----------
  await go(P, 'home')
  await P.getByRole('button', { name: /New room/ }).first().click()
  await P.getByPlaceholder(/Room name/).fill('Gym Rats')
  await P.locator('.sheet .card', { hasText: 'Workout' }).click()
  await P.getByRole('button', { name: 'Create room' }).click()
  await P.locator('.sheet .code').waitFor({ timeout: 15000 })
  const code = (await P.locator('.sheet .code').innerText()).trim()
  await P.getByRole('button', { name: 'Go in →' }).click()
  await P.getByPlaceholder('Message Gym Rats').waitFor({ timeout: 15000 })
  await Q.goto(`${BASE}/j/${code}`)
  await Q.getByPlaceholder('Message Gym Rats').waitFor({ timeout: 25000 })
  await P.waitForTimeout(2500)
  await A.ctx.setOffline(true)
  await P.waitForTimeout(1500)
  await Q.getByPlaceholder('Message Gym Rats').fill('sent while you were away')
  await Q.getByPlaceholder('Message Gym Rats').press('Enter')
  await Q.waitForTimeout(2500)
  await A.ctx.setOffline(false)
  ok('message sent while away shows up when back', await vis(P.getByText('sent while you were away'), 20000))
  await P.screenshot({ path: OUT + '/A-3-caught-up.png' })

  // ---------- reps ----------
  await P.getByRole('button', { name: 'Join video' }).click({ timeout: 15000 })
  await P.getByRole('button', { name: /Start the hangout|Pull up to the hangout/ }).click({ timeout: 15000 })
  await P.locator('.call .tile').first().waitFor({ timeout: 20000 })
  await P.getByRole('button', { name: 'Activities' }).click()
  await P.waitForTimeout(800)
  console.log('TABS', JSON.stringify(await P.locator('.tabs .chip').allInnerTexts()))
  await P.screenshot({ path: OUT + '/A-4a-activities.png' })
  await P.locator('.tabs .chip', { hasText: 'Workout' }).click()
  const addRep = P.getByRole('button', { name: 'Add a rep' })
  await addRep.waitFor({ timeout: 8000 })
  const t0 = Date.now()
  for (let i = 0; i < 8; i++) await addRep.click({ delay: 0 })
  const took = Date.now() - t0
  await P.waitForTimeout(600)
  const n = Number((await addRep.innerText()).trim())
  ok('rapid taps are slowed down', n >= 1 && n < 8 && n <= Math.ceil(took / 450) + 1, `${n} reps from 8 taps in ${took}ms`)
  ok('tapped reps are labelled', await vis(P.locator('.chip', { hasText: 'tapped' })))
  const camBtn = P.getByRole('button', { name: /Let my camera count/ })
  ok('camera counting is offered with the camera on', await vis(camBtn) && !(await camBtn.isDisabled()))
  await camBtn.click()
  ok('camera counting runs', await vis(P.locator('.repcam-meter')))
  await P.screenshot({ path: OUT + '/A-4-reps.png' })
  await P.getByRole('button', { name: 'Leave' }).click().catch(() => {})
  await P.waitForTimeout(1500)
  await P.getByRole('button', { name: 'Back', exact: true }).first().click({ timeout: 8000 }).catch(() => {})
  await P.waitForTimeout(1000)

  // ---------- live status ----------
  await P.evaluate(async () => { const { updateProfile } = await import('/src/lib/app.ts'); await updateProfile({ streaming: { title: 'Ranked grind', platform: 'Twitch', url: 'https://twitch.tv/example', at: Date.now(), source: 'manual' }, game: { title: 'Rocket League', platform: 'PC', at: Date.now(), source: 'manual' } }) })
  await Q.evaluate((u) => window.dispatchEvent(new CustomEvent('zeet:profile', { detail: u })), A.id)
  await Q.locator('.pcard').first().waitFor({ timeout: 15000 })
  ok('card shows LIVE', await vis(Q.locator('.pcard .np-live', { hasText: 'Ranked grind' })))
  ok('card shows the game too', await vis(Q.locator('.pcard', { hasText: 'Rocket League' })))
  await Q.screenshot({ path: OUT + '/B-1-card-live.png' })
  await Q.keyboard.press('Escape')
  await go(P, 'feed')
  await P.screenshot({ path: OUT + '/A-5a-before-compose.png' })
  await P.keyboard.press('Escape')
  await P.locator('.vibe-open').click({ timeout: 10000 })
  await P.getByRole('button', { name: /Live: Ranked grind/ }).click()
  await P.getByRole('button', { name: /Playing Rocket League/ }).click()
  await P.getByRole('button', { name: 'Post', exact: true }).click()
  ok('live-only vibe posts with its status', await vis(P.locator('.vibe .vibe-live', { hasText: 'Ranked grind' }), 15000))
  await P.screenshot({ path: OUT + '/A-5-live-vibe.png' })
  await go(Q, 'feed')
  ok('others see the live chip', await vis(Q.locator('.vibe .vibe-live', { hasText: 'Rocket League' }), 15000))
  await Q.screenshot({ path: OUT + '/B-2-feed-live.png' })
} catch (e) {
  ok('no crash', false, e.message.slice(0, 400))
}
console.log(fails ? fails + ' FAILED' : 'ALL PASSED')
await browser.close()
await server.close()
