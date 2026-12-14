// v0.41: edit/delete rooms from inside the room, the stat bar, crystal ball hides after a spin, card effects,
// social chips with @handles (ticket 28), "Fresh spawn" instead of NPC, ZSX buyouts + for-sale + paused stocks.
// The buyout part needs balances the test can't give itself: it writes the user ids to G:/ZeeT-work/v41/ids.txt
// and waits for G:/ZeeT-work/v41/go.txt (the operator runs the setup SQL in between).
// Run: node tests/v41.mjs   (prints TESTUSERS=... for cleanup)
import { chromium } from 'playwright'
import { createServer } from 'vite'
import { mkdirSync, writeFileSync, existsSync, rmSync } from 'node:fs'
import { passSignup } from './signup.mjs'

const OUT = 'G:/ZeeT-work/v41'
mkdirSync(OUT, { recursive: true })
if (existsSync(OUT + '/go.txt')) rmSync(OUT + '/go.txt')
const PORT = 5243
const server = await createServer({ root: 'G:/ZeeT', server: { port: PORT, strictPort: true, host: '127.0.0.1' }, logLevel: 'error' })
await server.listen()
const BASE = `http://127.0.0.1:${PORT}`
const browser = await chromium.launch()
let fails = 0
const ok = (name, pass, extra = '') => { if (!pass) fails++; console.log((pass ? 'PASS ' : 'FAIL ') + name + (extra ? ' - ' + extra : '')) }
const vis = (l, t = 8000) => l.first().waitFor({ timeout: t }).then(() => true, () => false)
const gone = (l, t = 8000) => l.first().waitFor({ state: 'detached', timeout: t }).then(() => true, () => false)
const ids = []
const errors = []

async function user(name, viewport) {
  const ctx = await browser.newContext({ viewport })
  await ctx.addInitScript(() => { localStorage.setItem('zeet:tour-done', '1'); localStorage.setItem('zeet:buddy-met', '1'); localStorage.setItem('zeet:buddy-tips', JSON.stringify(['home', 'rooms', 'chats', 'friends', 'progress', 'shop', 'settings', 'board', 'admin', 'feed'])); sessionStorage.setItem('zeet:buddy-hi', '1') })
  const page = await ctx.newPage()
  page.on('pageerror', (e) => { errors.push(name + ': ' + e.message); console.log(`[${name} pageerror]`, e.message) })
  page.on('dialog', (d) => d.accept())
  await page.goto(BASE)
  await page.getByRole('button', { name: "Let's go" }).click({ timeout: 30000 })
  await page.locator('.legalbox').evaluate((el) => (el.scrollTop = el.scrollHeight))
  await page.locator('.legalcheck [role=checkbox]').check()
  await page.getByRole('button', { name: 'I agree' }).click()
  await page.getByPlaceholder('Your name').fill(name)
  await page.locator('input.in').nth(1).fill('t_v41' + Math.floor(Math.random() * 1e6))
  await passSignup(page)
  await page.getByRole('button', { name: 'Next' }).click()
  await page.getByRole('button', { name: 'Pull up', exact: true }).click()
  await page.getByText("Who's around").waitFor({ timeout: 15000 })
  const id = await page.evaluate(async () => (await import('/src/lib/app.ts')).app.get().userId)
  ids.push(id)
  return page
}
const go = (P, tab) => P.evaluate(async (t) => (await import('/src/lib/app.ts')).go(t), tab).then(() => P.waitForTimeout(1200))
const refresh = (P) => P.evaluate(async () => (await import('/src/lib/app.ts')).refreshMe())

try {
  const A = await user('Alpha', { width: 390, height: 844 })
  const B = await user('Bravo', { width: 1280, height: 860 })

  // ---------- stat bar ----------
  ok('stat bar on Home', await vis(A.locator('.statbar .statbar-pill')))
  const pills = await A.locator('.statbar .statbar-pill').count()
  ok('stat bar shows aura, ZP and ZeeTCoin', pills === 3, String(pills))
  await go(A, 'shop')
  ok('stat bar on the Swag shop', await vis(A.locator('.statbar')))
  ok('no second wallet strip on the Swag shop', (await A.locator('.wallet-bar').count()) === 0)
  await A.locator('.statbar-cash').click()
  ok('tapping the balances opens the wallet', await vis(A.getByText('What drip costs')))
  await A.keyboard.press('Escape')
  await A.waitForTimeout(500)
  await A.locator('.statbar-lvl').click()
  await A.waitForTimeout(1200)
  ok('tapping the level opens Grind', await vis(A.getByRole('heading', { name: 'Grind' })))
  ok('level 1 title is Fresh spawn', await vis(A.getByText('Fresh spawn')))
  ok('no NPC anywhere', (await A.getByText(/\bNPC\b/).count()) === 0)
  await A.screenshot({ path: OUT + '/A-1-statbar.png' })

  // ---------- crystal ball ----------
  await go(A, 'home')
  ok('ball card shows before the first spin', await vis(A.getByRole('button', { name: 'Crystal ball daily spin' })))
  await A.getByRole('button', { name: 'Crystal ball daily spin' }).click()
  await A.getByRole('button', { name: 'Spin the crystal ball' }).click({ timeout: 10000 })
  await A.getByText(/2 left today/).first().waitFor({ timeout: 15000 }).catch(() => {})
  await A.waitForTimeout(1500)
  await A.keyboard.press('Escape')
  await A.waitForTimeout(1500)
  ok('ball card is gone after a spin', (await A.getByRole('button', { name: 'Crystal ball daily spin' }).count()) === 0)
  ok('small orb up top with spins left', await vis(A.getByRole('button', { name: /Crystal ball, 2 spins left/ })))
  await A.getByRole('button', { name: /Crystal ball, 2 spins left/ }).click()
  ok('the orb opens the ball', await vis(A.getByRole('button', { name: 'Spin the crystal ball' })))
  await A.keyboard.press('Escape')
  await A.waitForTimeout(600)

  // ---------- card effect ----------
  await A.getByRole('button', { name: 'Card effect' }).click()
  await A.getByRole('button', { name: 'Sparkles', exact: true }).click()
  ok('locked effects say their level', await vis(A.getByRole('button', { name: /Embers · Lv 6/ })))
  ok('locked effect is disabled', await A.getByRole('button', { name: /Embers · Lv 6/ }).isDisabled())
  await A.keyboard.press('Escape')
  await A.waitForTimeout(600)
  ok('sparkles on the home card', (await A.locator('.hero .herofx-sparkle i').count()) > 5)
  await A.screenshot({ path: OUT + '/A-2-home.png' })

  // ---------- socials (ticket 28) ----------
  await A.evaluate(async () => { const m = await import('/src/lib/app.ts'); await m.updateProfile({ socials: [{ id: 'tiktok', handle: '@uwggirlz' }, { id: 'youtube', handle: 'https://www.youtube.com/@MrBeast' }] }); await m.refreshMe() })
  await A.evaluate(async () => window.dispatchEvent(new CustomEvent('zeet:profile', { detail: (await import('/src/lib/app.ts')).app.get().userId })))
  await A.locator('.pc-flip').first().click({ timeout: 10000 })
  await A.waitForTimeout(900)
  ok('social chip shows the @handle', await vis(A.locator('.pc-social', { hasText: '@uwggirlz' })))
  ok('pasted YouTube link becomes @MrBeast', await vis(A.locator('.pc-social', { hasText: '@MrBeast' })))
  const [pop] = await Promise.all([A.context().waitForEvent('page', { timeout: 8000 }).catch(() => null), A.locator('.pc-social', { hasText: '@uwggirlz' }).click()])
  const popUrl = pop ? pop.url() : ''
  ok('tapping it opens TikTok', /tiktok\.com\/@uwggirlz/.test(popUrl) || (pop && /about:blank/.test(popUrl)), popUrl)
  if (pop) await pop.close().catch(() => {})
  await A.screenshot({ path: OUT + '/A-3-socials.png' })
  await A.keyboard.press('Escape')
  await A.waitForTimeout(600)

  // ---------- rooms: edit + delete from inside ----------
  await go(A, 'home')
  await A.getByRole('button', { name: /New room/ }).first().click()
  await A.getByPlaceholder(/Room name/).fill('v41 Room')
  await A.locator('.sheet .card', { hasText: 'Study' }).click()
  await A.getByRole('button', { name: 'Create room' }).click()
  await A.locator('.sheet .code').waitFor({ timeout: 15000 })
  await A.getByRole('button', { name: 'Go in →' }).click()
  ok('gear button in the room', await vis(A.getByRole('button', { name: 'Room settings' }), 15000))
  await A.getByRole('button', { name: 'Room settings' }).click()
  ok('opens straight to Settings', await vis(A.getByRole('textbox', { name: 'Room name' })))
  await A.getByRole('textbox', { name: 'Room name' }).fill('v41 Renamed')
  await A.locator('.sheet').getByRole('button', { name: 'Save', exact: true }).first().click()
  await A.waitForTimeout(1500)
  await A.getByRole('button', { name: 'Use 🎮' }).click()
  await A.waitForTimeout(1500)
  await A.screenshot({ path: OUT + '/A-4-roomsettings.png' })
  await A.keyboard.press('Escape')
  await A.waitForTimeout(800)
  ok('room title renamed in the room', await vis(A.locator('.roomhome-title', { hasText: 'v41 Renamed' })))
  ok('room icon changed', (await A.locator('.roomhome').first().innerText().catch(() => '')).includes('🎮') || (await A.content()).includes('🎮'))
  await A.getByRole('button', { name: 'Room settings' }).click()
  await A.getByRole('button', { name: 'Delete room' }).click({ timeout: 8000 })
  ok('deleting closes the room', await gone(A.locator('.roomhome-title'), 10000))
  await go(A, 'rooms')
  ok('deleted room is gone from the list', (await A.locator('.page').getByText('v41 Renamed').count()) === 0)

  // ---------- Stonks: for sale, ZEET, paused, buyouts ----------
  await go(B, 'shop')
  await B.getByRole('button', { name: /Stonks/ }).click()
  await B.locator('.zsx-row').first().waitFor({ timeout: 20000 })
  ok('board marks companies for sale', await vis(B.locator('.zsx-flag.sale')))
  await B.locator('.card.zsx-row', { hasText: 'MOON' }).first().click()
  ok('MOON can be bought at level 12', await vis(B.getByRole('button', { name: /Unlocks at level 12/ })))
  await B.keyboard.press('Escape'); await B.waitForTimeout(600)
  await B.locator('.card.zsx-row', { hasText: 'ZEET' }).first().click()
  ok('ZEET is never for sale', await vis(B.getByText(/never for sale/)))
  await B.keyboard.press('Escape'); await B.waitForTimeout(600)
  ok('the rules are on the page', await vis(B.getByText(/can't be crashed or pumped/)))

  writeFileSync(OUT + '/ids.txt', ids.join(','))
  console.log('WAITING for setup SQL: ids', ids.join(','))
  const t0 = Date.now()
  while (!existsSync(OUT + '/go.txt') && Date.now() - t0 < 300000) await new Promise((r) => setTimeout(r, 2000))
  ok('setup done', existsSync(OUT + '/go.txt'))
  const tk = 'TV' + ids[0].replace(/[^a-f]/g, '').slice(0, 2).toUpperCase().padEnd(2, 'A')
  await refresh(A); await refresh(B)

  await go(A, 'home'); await go(A, 'shop')
  await A.getByRole('button', { name: /Stonks/ }).click()
  ok('owner sees the buyout offer', await vis(A.getByText(/Bravo wants to buy/), 20000))
  await A.screenshot({ path: OUT + '/A-5-offer.png' })
  await A.getByRole('button', { name: 'Take it' }).click()
  ok('sold toast', await vis(A.getByText(/Sold .* for/), 10000))
  await go(B, 'home'); await go(B, 'shop')
  await B.getByRole('button', { name: /Stonks/ }).click()
  await B.locator('.zsx-row').first().waitFor({ timeout: 20000 })
  ok('buyer now owns it', await vis(B.locator('.zsx-mine', { hasText: tk }), 15000))
  ok('news says new boss', await vis(B.getByText(/New boss just dropped/), 10000))
  ok('paused flag on the board', await vis(B.locator('.card.zsx-row', { hasText: 'ZOOM' }).locator('.zsx-flag.paused')))
  await B.locator('.card.zsx-row', { hasText: 'ZOOM' }).first().click()
  ok('paused stock explains itself', await vis(B.getByText(/is paused for about/)))
  ok('buy button off while paused', await B.locator('.zsx-trade .btn.primary').isDisabled())
  await B.screenshot({ path: OUT + '/B-6-paused.png' })
  await B.keyboard.press('Escape'); await B.waitForTimeout(600)
  ok('no page errors', errors.length === 0, errors.join(' | '))
} catch (e) {
  fails++
  console.log('FAIL crashed -', e.message)
} finally {
  console.log('TESTUSERS=' + ids.join(','))
  console.log(fails ? `${fails} FAILED` : 'ALL PASSED')
  await browser.close()
  await server.close()
  process.exit(fails ? 1 : 0)
}
