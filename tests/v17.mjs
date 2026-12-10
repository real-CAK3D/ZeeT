// v0.17: the ZeeT Bot face on / commands, ZeeT coin, Bitmoji avatar, the ZeeT command pack (owner-only
// personal commands, room switches) and room doors. Two fresh t_ users; no SQL handshakes needed.
// Run: node tests/v17.mjs
import { chromium } from 'playwright'
import { createServer } from 'vite'
import { writeFileSync, mkdirSync } from 'node:fs'
import { passSignup } from './signup.mjs'

const PORT = 5197
const SHOTS = 'G:/ZeeT-work/v17'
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
  const ctx = await browser.newContext(mobile ? { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } : { viewport: { width: 1280, height: 860 } })
  await ctx.addInitScript(() => localStorage.setItem('zeet:tour-done', '1'))
  const page = await ctx.newPage()
  page.on('pageerror', (e) => { errors.push(name + ': ' + e.message); console.log(`[${name} pageerror]`, e.message) })
  await page.goto(BASE)
  await page.getByRole('button', { name: "Let's go" }).click({ timeout: 15000 })
  await page.locator('.legalbox').evaluate((el) => (el.scrollTop = el.scrollHeight))
  await page.locator('.legalcheck input').check()
  await page.getByRole('button', { name: 'I agree' }).click()
  await page.getByPlaceholder('Your name').fill(name)
  const handle = 't_v17' + Math.floor(Math.random() * 1e6)
  await page.locator('input.in').nth(1).fill(handle)
  await passSignup(page)
  await page.getByRole('button', { name: 'Next' }).click()
  await page.getByRole('button', { name: 'Pull up', exact: true }).click()
  await page.getByText("Who's around").waitFor({ timeout: 15000 })
  const id = await page.evaluate(async () => (await import('/src/lib/app.ts')).app.get().userId)
  return { page, handle, id }
}
const go = (p, tab) => p.evaluate((t) => import('/src/lib/app.ts').then((m) => m.app.set({ tab: t, openDM: null })), tab)
const openDM = (p, id) => p.evaluate((fid) => import('/src/lib/app.ts').then((m) => m.app.set({ tab: 'chats', openDM: fid })), id)
const rpc = (p, fn, args) => p.evaluate(async ([f, a]) => { const { sb } = await import('/src/lib/supabase.ts'); const r = await sb.rpc(f, a); return { data: r.data, error: r.error?.message || null } }, [fn, args])
async function say(p, text) {
  const box = p.getByPlaceholder('Message (type /)')
  await box.fill(text)
  await box.press('Enter')
  await p.waitForTimeout(1500)
}
const cardText = async (p) => (await p.locator('.gcard').last().innerText().catch(() => '')).replace(/\s+/g, ' ')

try {
  const A = await user('Bot Ace')
  const B = await user('Bot Bee', true)

  // ---------- ZeeT coin ----------
  await go(A.page, 'home')
  ok('home aura uses the ZeeT coin', await vis(A.page.locator('.points svg.ico-zc')))
  await go(A.page, 'shop')
  ok('shop prices use the ZeeT coin', await vis(A.page.locator('svg.ico-zc')))
  ok('no old coin icons left', (await A.page.locator('svg.lucide-coins').count()) === 0)
  await A.page.screenshot({ path: SHOTS + '/coin.png' })

  // ---------- Bitmoji ----------
  await go(A.page, 'settings')
  await A.page.getByRole('button', { name: 'Use my Bitmoji' }).click()
  ok('Bitmoji sheet links to bitmoji.com', await vis(A.page.locator('.sheet a[href="https://www.bitmoji.com/"]')))
  await A.page.screenshot({ path: SHOTS + '/bitmoji.png' })
  const png = SHOTS + '/fake-bitmoji.png'
  writeFileSync(png, Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAEAAAABACAYAAACqaXHeAAAAQklEQVR42u3OMQ0AAAgDsM2/aDDBQ1IFTXc6k5ULAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgIC9wvqOAABk2C3TwAAAABJRU5ErkJggg==', 'base64'))
  await A.page.locator('.sheet input[type=file]').setInputFiles(png)
  await A.page.getByRole('button', { name: 'Use this' }).click({ timeout: 10000 })
  await A.page.waitForTimeout(3000)
  const meNow = await A.page.evaluate(() => import('/src/lib/app.ts').then((m) => { const me = m.app.get().me; return { url: me.avatar_url, photo: me.map_avatar?.photo } }))
  ok('Bitmoji became the profile pic', !!meNow.url, JSON.stringify(meNow))
  ok('and the gang map pin', meNow.photo === true)

  // ---------- gang up, then the ZeeT pack ----------
  await A.page.evaluate((h) => import('/src/lib/app.ts').then((m) => m.addFriend(h)), B.handle)
  await B.page.evaluate(async (aid) => { const m = await import('/src/lib/app.ts'); await m.loadFriends(); await m.acceptFriend(aid) }, A.id)
  await A.page.evaluate(() => import('/src/lib/app.ts').then((m) => m.loadFriends()))
  await openDM(A.page, B.id)
  await openDM(B.page, A.id)
  ok('no walking helper any more', (await A.page.locator('.buddy').count()) === 0)
  await A.page.getByPlaceholder('Message (type /)').fill('/hu')
  ok('/ menu shows the bot face', await vis(A.page.locator('.slash-menu .slash-head .bot-av svg.zb')))
  await A.page.screenshot({ path: SHOTS + '/slash-menu.png' })
  ok('menu suggests /hug from the ZeeT pack', await vis(A.page.locator('.slash-item', { hasText: '/hug' }).locator('.slash-group', { hasText: 'ZeeT pack' })))
  await A.page.getByPlaceholder('Message (type /)').fill('')
  await say(A.page, '/hug')
  ok('command card signed with the bot face', await vis(A.page.locator('.gcard').last().locator('.gcard-bot .bot-av svg.zb')))
  ok('/hug works for everyone', /Bot Ace gave Bot Bee a big hug/.test(await cardText(A.page)), await cardText(A.page))
  ok('B sees it checked as real', await vis(B.page.locator('.gcard', { hasText: 'a big hug' }).locator('.gcard-tag.ok'), 12000))
  await say(A.page, '/dub')
  await say(A.page, '/dub')
  ok('/dub counts', /That's 2 Ws/.test(await cardText(A.page)), await cardText(A.page))
  await say(B.page, '/rizz')
  ok('/rizz meter', /Bot Ace has \d+% rizz/.test(await cardText(B.page)), await cardText(B.page))

  // personal commands are the owner's only
  await say(A.page, '/make zap {me} zapped {target}')
  await B.page.evaluate(() => import('/src/lib/commands.ts').then((m) => m.dropCustomCache()))
  await say(B.page, '/zap')
  ok("B can't run A's command", /No command called \/zap/.test(await cardText(B.page)), await cardText(B.page))
  const own = await rpc(A.page, 'zt_cmd_save', { p_name: 'hug', p_kind: 'reply', p_template: '{me} gave {target} a custom hug' })
  await A.page.evaluate(() => import('/src/lib/commands.ts').then((m) => m.dropCustomCache()))
  await say(A.page, '/hug')
  ok('your own command beats the pack one for you', own.data?.ok && /custom hug/.test(await cardText(A.page)), await cardText(A.page))
  await say(B.page, '/hug')
  ok('everyone else still gets the pack one', /Bot Bee gave Bot Ace a big hug/.test(await cardText(B.page)), await cardText(B.page))
  await A.page.screenshot({ path: SHOTS + '/pack.png' })

  // staff-only official command tools are locked for regular users
  const prop = await rpc(A.page, 'zt_ocmd_propose', { p_name: 'sneaky', p_kind: 'reply', p_template: 'x', p_about: '' })
  ok("regular users can't add official commands", prop.data?.ok === false && /Only admins/.test(prop.data.reason), JSON.stringify(prop))
  const rev = await rpc(A.page, 'zt_ocmd_review', { p_id: 1, p_status: 'retired' })
  ok("regular users can't approve or retire", /Only a creator/.test(rev.error || ''), JSON.stringify(rev))
  const lst = await rpc(A.page, 'zt_ocmd_list', {})
  ok("regular users can't list the review queue", /not allowed/.test(lst.error || ''), JSON.stringify(lst))

  // ---------- rooms: doors + command switches ----------
  await go(A.page, 'rooms')
  const room = await rpc(A.page, 'zt_create_room', { p_name: 'Door Test', p_emoji: '🚪', p_mode: 'gaming', p_dropin: true })
  const roomId = room.data?.id
  ok('room made', !!roomId, JSON.stringify(room))
  const other = await rpc(A.page, 'zt_create_room', { p_name: 'Other Side', p_emoji: '🌀', p_mode: 'chill', p_dropin: true })
  await A.page.evaluate(() => import('/src/lib/app.ts').then((m) => m.loadRooms()))
  await A.page.evaluate((id) => window.dispatchEvent(new CustomEvent('zeet:room-detail', { detail: id })), roomId)
  await A.page.locator('.sheet .chip', { hasText: 'Doors' }).click()
  await A.page.getByRole('button', { name: 'Add a door' }).click()
  await A.page.getByPlaceholder('Game night, Our playlist…').fill('Our site')
  await A.page.getByPlaceholder('https://…').fill('example.com')
  await A.page.getByRole('button', { name: 'Add door', exact: true }).click()
  ok('website door added', await vis(A.page.locator('.door', { hasText: 'Our site' })))
  await A.page.getByRole('button', { name: 'Add a door' }).click()
  await A.page.getByPlaceholder('Game night, Our playlist…').fill('Next room')
  await A.page.locator('.sheet .seg button', { hasText: 'Another room' }).click()
  await A.page.getByPlaceholder('Room code, like AB12CD').fill(other.data?.code || 'ZZZZZZ')
  await A.page.getByRole('button', { name: 'Add door', exact: true }).click()
  ok('room door added', await vis(A.page.locator('.door', { hasText: 'Next room' })))
  await A.page.getByRole('button', { name: 'Add a door' }).click()
  await A.page.getByPlaceholder('Game night, Our playlist…').fill('Draw')
  await A.page.locator('.sheet .seg button', { hasText: 'Activity' }).click()
  await A.page.locator('.sheet .chip', { hasText: 'Draw board' }).click()
  await A.page.getByRole('button', { name: 'Add door', exact: true }).click()
  ok('activity door added', await vis(A.page.locator('.door', { hasText: 'Draw' }).first()))
  await A.page.screenshot({ path: SHOTS + '/doors.png' })
  const bad = await rpc(A.page, 'zt_door_save', { p_room: roomId, p_id: null, p_label: 'x', p_kind: 'url', p_target: 'javascript:alert(1)', p_icon: 'door', p_color: '#8b5cf6' })
  ok('non-https doors refused', /https/.test(bad.error || ''), JSON.stringify(bad))
  const loop = await rpc(A.page, 'zt_door_save', { p_room: roomId, p_id: null, p_label: 'x', p_kind: 'room', p_target: room.data?.code, p_icon: 'door', p_color: '#8b5cf6' })
  ok("a door can't lead back to its own room", /back to this room/.test(loop.error || ''), JSON.stringify(loop))
  // B isn't in the room: can't see or change its doors
  const bDoors = await B.page.evaluate(async (rid) => { const { sb } = await import('/src/lib/supabase.ts'); const { data } = await sb.from('zt_room_doors').select('id').eq('room_id', rid); return data?.length ?? -1 }, roomId)
  ok("outsiders can't see a room's doors", bDoors === 0, String(bDoors))
  const bSave = await rpc(B.page, 'zt_door_save', { p_room: roomId, p_id: null, p_label: 'spam', p_kind: 'url', p_target: 'https://spam.example', p_icon: 'door', p_color: '#8b5cf6' })
  ok("outsiders can't add doors", /owner or admins/.test(bSave.error || ''), JSON.stringify(bSave))

  // the room's switches for the ZeeT pack
  await A.page.locator('.sheet .chip', { hasText: 'Commands' }).click()
  const hugRow = A.page.locator('.cmd-switch', { hasText: '/vibecheck' })
  ok('room lists the ZeeT pack', await vis(hugRow))
  await hugRow.getByRole('switch').click()
  await A.page.waitForTimeout(1200)
  ok('switched off', (await hugRow.getByRole('switch').getAttribute('aria-checked')) === 'false')
  await A.page.screenshot({ path: SHOTS + '/room-cmds.png' })
  const offRun = await rpc(A.page, 'zt_cmd_run', { p_name: 'vibecheck', p_target: null, p_room: roomId })
  ok('switched-off command refused in that room', /switched off in this room/.test(offRun.data?.text || ''), JSON.stringify(offRun.data))
  const dmRun = await rpc(A.page, 'zt_cmd_run', { p_name: 'vibecheck', p_target: null, p_room: null })
  ok('still works everywhere else', /Vibe check on everyone/.test(dmRun.data?.text || ''), JSON.stringify(dmRun.data))
  const bSet = await rpc(B.page, 'zt_room_cmd_set', { p_room: roomId, p_cmd: 1, p_on: false })
  ok("outsiders can't flip room switches", /room mods/.test(bSet.error || ''), JSON.stringify(bSet))
  await A.page.keyboard.press('Escape')

  ok('no page errors', errors.length === 0, errors.join(' | '))
  writeFileSync(SHOTS + '/ids.txt', [A.id, B.id].join('\n'))
} catch (e) {
  ok('crashed', false, e.message.split('\n')[0])
}
console.log(fails ? `${fails} FAILED` : 'ALL PASSED')
await browser.close()
await server.close()
process.exit(fails ? 1 : 0)
