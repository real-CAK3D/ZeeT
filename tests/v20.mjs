// v0.20: verified bots, guest bots in someone else's room (owner approves), and the What's new page.
// Run: node tests/v20.mjs
//  - it prints GRANT_CREATOR=<uid>: add that t_ user to zt_role_members as 'creator' in SQL, then create G:/ZeeT-work/go-v20.txt
import { chromium } from 'playwright'
import { createServer } from 'vite'
import { mkdirSync, existsSync, rmSync } from 'node:fs'
import { passSignup } from './signup.mjs'
import { giveKeys } from './botkey.mjs'

const PORT = 5199
const SHOTS = 'G:/ZeeT-work/v20'
const GO = 'G:/ZeeT-work/go-v20.txt'
if (existsSync(GO)) rmSync(GO)
mkdirSync(SHOTS, { recursive: true })
const server = await createServer({ root: 'G:/ZeeT', server: { port: PORT, strictPort: true, host: '127.0.0.1' }, logLevel: 'error' })
await server.listen()
const BASE = `http://127.0.0.1:${PORT}`
const browser = await chromium.launch()
let fails = 0
const ok = (name, pass, extra = '') => { if (!pass) fails++; console.log((pass ? 'PASS ' : 'FAIL ') + name + (extra ? ' - ' + extra : '')) }
const vis = (loc, t = 10000) => loc.first().waitFor({ timeout: t }).then(() => true, () => false)
const errors = []

async function user(name, mobile = false) {
  const ctx = await browser.newContext(mobile ? { viewport: { width: 375, height: 667 }, isMobile: true, hasTouch: true } : { viewport: { width: 1280, height: 860 } })
  await ctx.addInitScript(() => localStorage.setItem('zeet:tour-done', '1'))
  const page = await ctx.newPage()
  page.on('pageerror', (e) => { errors.push(name + ': ' + e.message); console.log(`[${name} pageerror]`, e.message) })
  await page.goto(BASE)
  await page.getByRole('button', { name: "Let's go" }).click({ timeout: 15000 })
  await page.locator('.legalbox').evaluate((el) => (el.scrollTop = el.scrollHeight))
  await page.locator('.legalcheck [role=checkbox]').check()
  await page.getByRole('button', { name: 'I agree' }).click()
  await page.getByPlaceholder('Your name').fill(name)
  const handle = 't_v20' + Math.floor(Math.random() * 1e6)
  await page.locator('input.in').nth(1).fill(handle)
  await passSignup(page)
  await page.getByRole('button', { name: 'Next' }).click()
  await page.getByRole('button', { name: 'Pull up', exact: true }).click()
  await page.getByText("Who's around").waitFor({ timeout: 15000 })
  const id = await page.evaluate(async () => (await import('/src/lib/app.ts')).app.get().userId)
  return { page, handle, id }
}
const go = (p, tab) => p.evaluate((t) => import('/src/lib/app.ts').then((m) => m.app.set({ tab: t, openDM: null })), tab)
const rpc = (p, fn, args) => p.evaluate(async ([f, a]) => { const { sb } = await import('/src/lib/supabase.ts'); const r = await sb.rpc(f, a); return { data: r.data, error: r.error?.message || null } }, [fn, args])
const cardText = async (p) => (await p.locator('.gcard').last().innerText().catch(() => '')).replace(/\s+/g, ' ')
const botSheet = (p) => p.evaluate(() => window.dispatchEvent(new CustomEvent('zeet:bot')))
const closeSheet = async (p) => { await p.keyboard.press('Escape'); await p.waitForTimeout(500) }
const roomDetail = (p, id, tab) => p.evaluate(([rid, t]) => { if (t) sessionStorage.setItem('zeet:room-tab', t); window.dispatchEvent(new CustomEvent('zeet:room-detail', { detail: rid })) }, [id, tab])

try {
  const A = await user('Room Boss')       // owns the room, becomes a creator
  const B = await user('Bot Kid', true)   // brings a bot in, on a small phone
  await giveKeys([A, B], 'v20') // own bots need their Bot Room key (v0.24)
  const errs0 = errors.length

  // ---------- What's new ----------
  ok('Home shows "ZeeT just got an update"', await vis(B.page.locator('.wn-news', { hasText: 'ZeeT just got an update' })))
  await B.page.screenshot({ path: SHOTS + '/home-card.png' })
  await B.page.locator('.wn-news').getByRole('button', { name: "See what's new" }).tap()
  ok("What's new page opens", await vis(B.page.getByRole('heading', { name: "What's new" })))
  ok('it lists past releases', await vis(B.page.locator('.wn-card', { hasText: 'v0.19.0' })) && await vis(B.page.locator('.wn-card', { hasText: 'v0.1.0' })))
  ok('lines are tagged New / Upgraded / Fixed', await vis(B.page.locator('.wn-item.fix .wn-kind', { hasText: 'Fixed' })) && await vis(B.page.locator('.wn-item.better .wn-kind', { hasText: 'Upgraded' })))
  await B.page.screenshot({ path: SHOTS + '/whatsnew.png' })
  ok('normal users can\'t post updates', /Only creators/.test((await rpc(B.page, 'zt_update_save', { p_version: '0.0.99', p_title: 'Nope', p_items: [{ k: 'new', t: 'hacked' }] })).error || ''))
  await go(B.page, 'home')
  ok('the Home card is gone once seen', !(await vis(B.page.locator('.wn-news'), 2500)))

  // ---------- B names a bot and asks for verified ----------
  await rpc(B.page, 'zt_bot_set', { p_name: 'Bee Bot', p_face: 'cat', p_vibe: null })
  await botSheet(B.page)
  await B.page.locator('.bot-verify').getByRole('button', { name: 'Ask' }).tap()
  ok('asking for verified', await vis(B.page.getByText('Waiting for a creator to check it')))
  await closeSheet(B.page)
  ok('normal users can\'t verify bots', /Only creators/.test((await rpc(B.page, 'zt_bot_verify', { p_owner: B.id, p_ok: true })).error || ''))
  const GAME = 'beeq' + Math.random().toString(36).slice(2, 6).replace(/[^a-z0-9]/g, 'x')
  const saved = await rpc(B.page, 'zt_bot_game_save', { p_name: GAME, p_about: 'Bee quiz', p_kind: 'quiz', p_data: { items: [{ q: 'What do bees make?', a: 'honey' }, { q: 'How many wings does a bee have?', a: '4' }, { q: 'What is a baby bee called?', a: 'larva' }] } })
  ok('B saves a bot game', !saved.error, saved.error)

  // ---------- A becomes a creator, verifies the bot and approves the game ----------
  console.log('GRANT_CREATOR=' + A.id)
  for (let i = 0; i < 150 && !existsSync(GO); i++) await A.page.waitForTimeout(2000)
  await A.page.reload()
  await A.page.getByText("Who's around").waitFor({ timeout: 20000 })
  await botSheet(A.page)
  const vq = A.page.locator('.bot-vq', { hasText: 'Bee Bot' })
  ok('creator sees the bot to verify', await vis(vq))
  await A.page.screenshot({ path: SHOTS + '/verify-queue.png' })
  await vq.getByRole('button', { name: 'Verify' }).click()
  ok('verified', await vq.waitFor({ state: 'detached', timeout: 8000 }).then(() => true, () => false))
  const g = A.page.locator('.bgame-review', { hasText: '/' + GAME })
  await g.getByRole('button', { name: 'Approve' }).click()
  ok('game approved', await g.waitFor({ state: 'detached', timeout: 8000 }).then(() => true, () => false))
  await closeSheet(A.page)
  ok('B hears about it in the inbox', await vis(B.page.locator('.inbox-bell .inbox-count'), 10000))

  // ---------- A makes a room, B joins it ----------
  await go(A.page, 'home')
  await A.page.getByRole('button', { name: /New room/ }).first().click()
  await A.page.getByPlaceholder(/Room name/).fill('Boss Room')
  await A.page.locator('.sheet .card', { hasText: 'Study' }).click()
  await A.page.getByRole('button', { name: 'Create room' }).click()
  await A.page.locator('.sheet .code').waitFor({ timeout: 15000 })
  const code = (await A.page.locator('.sheet .code').innerText()).trim()
  const roomId = await A.page.evaluate(async (c) => (await (await import('/src/lib/supabase.ts')).sb.from('zt_rooms').select('id').eq('code', c).single()).data.id, code)
  await closeSheet(A.page)
  await B.page.goto(`${BASE}/j/${code}`)
  await B.page.getByRole('button', { name: /Pull up to the hangout|Start the hangout/ }).click({ timeout: 25000 })
  await B.page.locator('.call').waitFor({ timeout: 20000 })
  await B.page.getByRole('button', { name: /Leave|Hang up/ }).first().click().catch(() => {})
  await B.page.waitForTimeout(1500)
  await B.page.evaluate(async () => (await import('/src/lib/app.ts')).loadRooms())

  // B opens the room's Bots tab and asks
  await roomDetail(B.page, roomId, 'bots')
  ok('room has a Bots tab', await vis(B.page.locator('.room-bots')))
  ok('ZeeT Bot works here, with a verified tag', await vis(B.page.locator('.rbot-row', { hasText: 'ZeeT Bot' }).locator('.bot-tag.verified')))
  await B.page.getByRole('button', { name: 'Bring Bee Bot in' }).tap()
  ok('B asks to bring the bot in', await vis(B.page.getByText(/Waiting on the room owner/)))
  await B.page.screenshot({ path: SHOTS + '/bots-tab-asked.png' })
  await closeSheet(B.page)
  ok('a second ask is refused', /Already asked/.test((await rpc(B.page, 'zt_room_bot_ask', { p_room: roomId })).error || ''))
  ok('B can\'t approve their own bot', /Only the room owner/.test((await rpc(B.page, 'zt_room_bot_decide', { p_room: roomId, p_owner: B.id, p_ok: true })).error || ''))
  const before = await rpc(B.page, 'zt_room_bots', { p_room: roomId })
  ok('not in the room before the owner says yes', Array.isArray(before.data) && !before.data.some((b) => b.name === 'Bee Bot'), JSON.stringify(before.data))

  // A gets an inbox item that opens the Bots tab
  await A.page.locator('.inbox-bell').click()
  const item = A.page.locator('.inbox-item', { hasText: 'wants to bring Bee Bot into Boss Room' })
  ok('owner gets the request in the inbox', await vis(item, 10000))
  await item.click()
  const req = A.page.locator('.rbot-req', { hasText: 'Bee Bot' })
  ok('tapping it opens the room\'s Bots tab', await vis(req))
  await A.page.screenshot({ path: SHOTS + '/bots-tab-request.png' })
  await req.getByRole('button', { name: 'Let it in' }).click()
  ok('Bee Bot is working in the room', await vis(A.page.locator('.rbot-row', { hasText: 'Bee Bot' })))
  await closeSheet(A.page)

  // ---------- in the call: Bee Bot runs its game for everyone ----------
  await A.page.goto(`${BASE}/j/${code}`)
  await A.page.getByRole('button', { name: /Start the hangout|Pull up to the hangout/ }).first().click({ timeout: 25000 })
  await B.page.goto(`${BASE}/j/${code}`)
  await B.page.getByRole('button', { name: /Pull up to the hangout|Start the hangout/ }).click({ timeout: 25000 })
  await A.page.waitForTimeout(3000)
  for (const P of [A.page, B.page]) await P.getByRole('button', { name: 'Chat', exact: true }).click()
  const roomSay = async (P, t) => { const box = P.getByPlaceholder('Message the room (type /)'); await box.fill(t); await box.press('Enter'); await P.waitForTimeout(1500) }
  await A.page.getByPlaceholder('Message the room (type /)').fill('/beeq')
  ok('guest bot\'s game is in the / menu', await vis(A.page.locator('.slash-item', { hasText: '/' + GAME })))
  await roomSay(A.page, '/' + GAME)
  const gc = B.page.locator('.gcard', { hasText: 'Answer with /answer' }).last()
  ok('B sees the game card', await vis(gc, 12000))
  ok('signed by Bee Bot with a verified BOT tag', await vis(gc.locator('.gcard-head', { hasText: 'Bee Bot' })) && await vis(gc.locator('.bot-tag.verified')))
  await B.page.screenshot({ path: SHOTS + '/guest-bot-card.png' })
  const q = await gc.innerText()
  const ans = q.includes('make') ? 'honey' : q.includes('wings') ? '4' : 'larva'
  await roomSay(B.page, '/answer ' + ans)
  ok('B answers the guest bot\'s question', await vis(B.page.locator('.gcard', { hasText: 'Correct!' })), await cardText(B.page))
  await roomSay(A.page, '/flip')
  ok('everyday commands still come from ZeeT Bot', await vis(A.page.locator('.gcard', { hasText: 'flipped' }).last().locator('.gcard-head', { hasText: 'ZeeT Bot' })))

  // renaming drops the verified check and takes it out of the room
  await rpc(B.page, 'zt_bot_set', { p_name: 'Bee Bot 2', p_face: null, p_vibe: null })
  const after = await rpc(A.page, 'zt_room_bots', { p_room: roomId })
  ok('renaming takes the bot out until it is verified again', Array.isArray(after.data) && !after.data.some((b) => !b.host), JSON.stringify(after.data))

  // ---------- a creator posts an update ----------
  await A.page.getByRole('button', { name: 'Leave', exact: true }).click().catch(() => {})
  await A.page.waitForTimeout(1500)
  await go(A.page, 'home')
  await A.page.evaluate(() => sessionStorage.setItem('zeet:settings-sec', 'news'))
  await go(A.page, 'settings')
  await A.page.getByRole('button', { name: 'Post an update' }).click()
  await A.page.getByLabel('Version').fill('0.0.99')
  await A.page.getByLabel('Update title').fill('Test drop')
  await A.page.getByLabel('Line 1').fill('A test line')
  await A.page.getByRole('button', { name: 'Post it' }).click()
  const card = A.page.locator('.wn-card', { hasText: 'v0.0.99' })
  ok('creator posts an update', await vis(card))
  A.page.once('dialog', (d) => d.accept())
  await card.getByRole('button', { name: 'Delete v0.0.99' }).click()
  ok('and can remove it', await card.waitFor({ state: 'detached', timeout: 8000 }).then(() => true, () => false))

  ok('no page errors', errors.length === errs0, errors.slice(errs0).join(' | '))
} catch (e) {
  ok('test crashed', false, e.message.split('\n').slice(0, 3).join(' | '))
}
await browser.close()
await server.close()
console.log(fails ? `\n${fails} FAILED` : '\nALL PASSED')
process.exit(0)
