// v0.23/v0.24: bot brains, the 3D Bot Room, its key in the Swag shop, your own bot locked until then, ZeeT Bot is the app helper (no room since v0.27).
// Run: node tests/v23.mjs
//  - it prints AGE_ME=<uid>: in SQL make that t_ user 2 days old with 5000 aura, then create G:/ZeeT-work/go-v23.txt
import { chromium } from 'playwright'
import { createServer } from 'vite'
import { mkdirSync, existsSync, rmSync } from 'node:fs'
import { passSignup } from './signup.mjs'

const PORT = 5205
const SHOTS = 'G:/ZeeT-work/v23'
const GO = 'G:/ZeeT-work/go-v23.txt'
if (existsSync(GO)) rmSync(GO)
mkdirSync(SHOTS, { recursive: true })
const server = await createServer({ root: 'G:/ZeeT', server: { port: PORT, strictPort: true, host: '127.0.0.1' }, logLevel: 'error' })
await server.listen()
const BASE = `http://127.0.0.1:${PORT}`
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
let fails = 0
const ok = (name, pass, extra = '') => { if (!pass) fails++; console.log((pass ? 'PASS ' : 'FAIL ') + name + (extra ? ' - ' + extra : '')) }
const vis = (loc, t = 10000) => loc.first().waitFor({ timeout: t }).then(() => true, () => false)
const errors = []

async function user(name, viewport = { width: 1280, height: 860 }) {
  const ctx = await browser.newContext({ viewport })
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
  const handle = 't_v23' + Math.floor(Math.random() * 1e6)
  await page.locator('input.in').nth(1).fill(handle)
  await passSignup(page)
  await page.getByRole('button', { name: 'Next' }).click()
  await page.getByRole('button', { name: 'Pull up', exact: true }).click()
  await page.getByText("Who's around").waitFor({ timeout: 15000 })
  const id = await page.evaluate(async () => (await import('/src/lib/app.ts')).app.get().userId)
  return { page, handle, id }
}
const rpc = (p, fn, args) => p.evaluate(async ([f, a]) => { const { sb } = await import('/src/lib/supabase.ts'); const r = await sb.rpc(f, a); return { data: r.data, error: r.error?.message || null } }, [fn, args])
const brainRows = (p, who) => p.evaluate(async (w) => (await (await import('/src/lib/supabase.ts')).sb.from('zt_bot_brain').select('k,v,kind,source').eq('bot', w)).data || [], who)
const tell = async (P, label, t) => { const box = P.getByLabel(label); await box.fill(t); await box.press('Enter'); await P.waitForTimeout(1300) }
const lastBot = (P) => P.locator('.brain-line.bot .brain-bubble').last().innerText()

try {
  const A = await user('Sam Brain')
  const P = A.page

  // ---------- ZeeT Bot: everyone can chat, it knows the app, it remembers ----------
  await P.evaluate(() => window.dispatchEvent(new CustomEvent('zeet:brain', { detail: { who: 'zeet' } })))
  ok('ZeeT Bot chat opens', await vis(P.getByText('Chat with ZeeT Bot')))
  await tell(P, 'Message ZeeT Bot', 'how do I earn aura?')
  ok('ZeeT Bot answers how the app works', /Aura/.test(await lastBot(P)), await lastBot(P))
  await tell(P, 'Message ZeeT Bot', 'my favorite food is tacos')
  ok('ZeeT Bot learns a fact', (await brainRows(P, 'zeet')).some((r) => r.k === 'favorite food' && r.v === 'tacos' && r.source === 'chat'))
  await tell(P, 'Message ZeeT Bot', "what's my favorite food?")
  ok('ZeeT Bot remembers it', /tacos/.test(await lastBot(P)), await lastBot(P))
  await tell(P, 'Message ZeeT Bot', 'remember that my number is 555 867 5309')
  ok('private stuff is refused', /private/i.test(await lastBot(P)) && !(await brainRows(P, 'zeet')).some((r) => /5309/.test(r.v)), await lastBot(P))
  const dbRefuse = await P.evaluate(async () => { const { sb } = await import('/src/lib/supabase.ts'); const { app } = await import('/src/lib/app.ts'); return (await sb.from('zt_bot_brain').insert({ owner_id: app.get().userId, bot: 'zeet', kind: 'note', v: 'email me at kid@example.com' })).error?.message || '' })
  ok('the database refuses private stuff too', /email/i.test(dbRefuse), dbRefuse)
  await P.getByRole('button', { name: /^Memory/ }).click()
  ok('memory shows how much is left', await vis(P.locator('.brain-meter', { hasText: /left/ })))
  ok('memory lists what it learned', await vis(P.locator('.brain-row', { hasText: 'favorite food' })))
  ok('memory shows the profile, in order', await vis(P.locator('.brain-prof', { hasText: 'Who you are' })) && await vis(P.locator('.brain-prof-row', { hasText: 'Sam Brain' })))
  await P.getByLabel('New note').fill('Practice guitar on Saturday')
  await P.getByRole('button', { name: 'Add note' }).click()
  ok('you can add a note', await vis(P.locator('.brain-row', { hasText: 'Practice guitar on Saturday' })))
  await P.getByRole('button', { name: 'Edit favorite food' }).click()
  await P.getByLabel('Memory text').fill('burritos')
  await P.getByRole('button', { name: 'Save', exact: true }).click()
  await P.waitForTimeout(800)
  ok('you can edit a memory', (await brainRows(P, 'zeet')).some((r) => r.k === 'favorite food' && r.v === 'burritos' && r.source === 'you'))
  await P.getByRole('button', { name: 'Delete Practice guitar on Saturday' }).click()
  await P.waitForTimeout(800)
  ok('you can delete a memory', !(await brainRows(P, 'zeet')).some((r) => /guitar/.test(r.v)))
  await P.screenshot({ path: SHOTS + '/1-zeet-memory.png' })
  await P.keyboard.press('Escape')

  // ---------- your bot is asleep until the Bot Room is bought ----------
  const early = await P.evaluate(async () => { const { sb } = await import('/src/lib/supabase.ts'); const { app } = await import('/src/lib/app.ts'); return (await sb.from('zt_bot_brain').insert({ owner_id: app.get().userId, bot: 'mine', kind: 'note', v: 'hi' })).error?.message || '' })
  ok('your bot’s brain is locked before the room', /Unlock your Bot Room/.test(early), early)
  ok('cannot buy before the key', (await rpc(P, 'zt_bot_room_buy', {})).data?.ok === false)
  await P.evaluate(() => window.dispatchEvent(new CustomEvent('zeet:bot-room')))
  ok('locked door shows the key countdown', await vis(P.getByText(/Key shows up in \d+h/)))
  await P.screenshot({ path: SHOTS + '/2-locked.png' })
  ok('ZeeT Bot is just the helper now: no room of his own', !(await vis(P.getByRole('button', { name: 'Visit ZeeT Bot’s room' }), 1500)))
  await P.keyboard.press('Escape')
  const set = await rpc(P, 'zt_bot_set', { p_name: 'Bloop', p_face: null, p_vibe: null })
  ok('your own bot is locked before the key', /Unlock your own bot/.test(set.error || ''), set.error)
  const cmd = await rpc(P, 'zt_cmd_save', { p_name: 'slap', p_kind: 'reply', p_template: '{me} slapped {target}' })
  ok('custom commands wait for the key too', /Unlock your own bot/.test(cmd.error || ''), cmd.error)
  ok('ZeeT Bot runs your commands until then', (await P.evaluate(async () => (await (await import('/src/lib/commands.ts')).myBot(true)).name)) === 'ZeeT Bot')
  await P.evaluate(() => window.dispatchEvent(new CustomEvent('zeet:bot')))
  ok('your bot sheet says it is locked', await vis(P.getByText('ZeeT Bot has you covered')))
  ok('no Studio before the key', !(await vis(P.getByRole('button', { name: 'Open Studio' }), 1000)))
  await P.keyboard.press('Escape')
  await P.evaluate(async () => (await import('/src/lib/app.ts')).app.set({ tab: 'shop' }))
  ok('the key is in the Swag shop, waiting a day', await vis(P.locator('.botkey', { hasText: /Ready in \d+h/ })))
  await P.screenshot({ path: SHOTS + '/2c-shop-locked.png' })

  // ---------- a day later, with aura ----------
  console.log('AGE_ME=' + A.id)
  for (let i = 0; i < 300 && !existsSync(GO); i++) await new Promise((r) => setTimeout(r, 1000))
  await P.reload(); await P.getByText("Who's around").waitFor({ timeout: 20000 })
  await P.evaluate(async () => (await import('/src/lib/app.ts')).app.set({ tab: 'shop' }))
  const keyBtn = P.locator('.botkey').getByRole('button', { name: /2,000/ })
  ok('after a day the key is for sale in the Swag shop', await vis(keyBtn))
  await P.screenshot({ path: SHOTS + '/2d-shop-key.png' })
  const before = (await rpc(P, 'zt_bot_room_status', {})).data
  await keyBtn.click()
  ok('buying the key opens your bot’s room', await vis(P.getByText('Sam Brain’s Bot Room'), 15000))
  const set2 = await rpc(P, 'zt_bot_set', { p_name: 'Bloop', p_face: null, p_vibe: null })
  ok('now you can name your own bot', !set2.error, set2.error)
  await P.getByRole('button', { name: 'Leave the Bot Room' }).click()
  await P.evaluate(async () => (await import('/src/lib/commands.ts')).myBot(true))
  await P.evaluate(() => window.dispatchEvent(new CustomEvent('zeet:bot-room')))
  ok('the room opens with its new name', await vis(P.getByText('Bloop’s room'), 15000))
  const after = (await rpc(P, 'zt_bot_room_status', {})).data
  ok('it cost the price in aura', before.points - after.points === before.price && after.owned, `${before.points} -> ${after.points}, price ${before.price}`)
  ok('cannot buy the key twice', (await rpc(P, 'zt_bot_room_buy', {})).data?.ok === false)
  ok('3D room draws', await vis(P.locator('.botroom-canvas canvas'), 20000))
  await P.waitForTimeout(4000)
  const lit = await P.locator('.botroom-canvas canvas').evaluate((c) => {
    const x = document.createElement('canvas'); x.width = 64; x.height = 64; const g = x.getContext('2d'); g.drawImage(c, 0, 0, 64, 64)
    const d = g.getImageData(0, 0, 64, 64).data; let n = 0; const seen = new Set()
    for (let i = 0; i < d.length; i += 4) { if (d[i + 3] > 0) n++; seen.add((d[i] >> 4) + ',' + (d[i + 1] >> 4) + ',' + (d[i + 2] >> 4)) }
    return { n, colors: seen.size }
  })
  ok('the room has stuff in it', lit.n > 1000 && lit.colors > 20, JSON.stringify(lit))
  ok('the bot says things', await vis(P.locator('.botroom-bubble.on'), 30000), await P.locator('.botroom-bubble').innerText())
  ok('…and notices its room is kinda empty', await vis(P.locator('.botroom-bubble', { hasText: /empty|bare|needs|stuff|decorat/i }), 40000), await P.locator('.botroom-bubble').innerText())
  await P.screenshot({ path: SHOTS + '/3-room.png' })

  // ---------- chat with your own bot in its room ----------
  await P.getByRole('button', { name: /^Talk to / }).click()
  await tell(P, 'Message Bloop', 'my favorite game is Minecraft')
  await tell(P, 'Message Bloop', 'remember that I have a math test Friday')
  const mine = await brainRows(P, 'mine')
  ok('your bot learns facts and notes', mine.some((r) => r.k === 'favorite game' && r.v === 'Minecraft') && mine.some((r) => r.kind === 'note' && /math test Friday/.test(r.v)))
  await tell(P, 'Message Bloop', 'what do you know about me')
  ok('your bot sums up what it knows', /Minecraft/.test(await lastBot(P)) && /Sam Brain/.test(await lastBot(P)), await lastBot(P))
  ok('ZeeT Bot and your bot have separate memories', !mine.some((r) => r.v === 'burritos'))
  await tell(P, 'Message Bloop', 'forget my favorite game')
  ok('forget works from chat', !(await brainRows(P, 'mine')).some((r) => r.k === 'favorite game'))
  await P.screenshot({ path: SHOTS + '/4-room-chat.png' })
  await P.getByRole('button', { name: 'Close chat' }).click()

  // ---------- decorate ----------
  await P.getByRole('button', { name: /Decorate/ }).click()
  await P.getByRole('button', { name: 'Add Floor lamp' }).click()
  ok('new thing is picked to move', await vis(P.locator('.botroom-panel b', { hasText: 'Floor lamp' })))
  await P.getByRole('button', { name: 'Move right' }).click(); await P.getByRole('button', { name: 'Move right' }).click()
  await P.getByRole('button', { name: 'Turn it' }).click()
  await P.getByLabel('Color', { exact: true }).evaluate((el) => { const s = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; s.call(el, '#00ff88'); el.dispatchEvent(new Event('input', { bubbles: true })) })
  await P.getByRole('button', { name: 'Done with this' }).click()
  await P.getByLabel('Walls color').evaluate((el) => { const s = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; s.call(el, '#123456'); el.dispatchEvent(new Event('input', { bubbles: true })) })
  await P.getByRole('button', { name: 'Save room' }).click()
  await P.waitForTimeout(1200)
  const lay = (await rpc(P, 'zt_bot_room_status', {})).data.layout
  const bb = (lay.items || []).find((i) => i.type === 'lamp' && i.color === '#00ff88')
  ok('decorating saves', !!bb && bb.x === 1 && bb.rot === 1 && bb.color === '#00ff88' && lay.wall === '#123456', JSON.stringify(bb) + ' wall ' + lay.wall)
  ok('a new room starts empty: the door, 3 random basics, and the lamp we just added', lay.items.some((i) => i.type === 'door') && lay.items.filter((i) => i.type !== 'door').length === 4, lay.items.map((i) => i.type).join(','))
  const starts = await P.evaluate(async () => { const { starterLayout } = await import('/src/ui/botroom/scene.ts'); return Array.from({ length: 6 }, () => starterLayout().items.map((i) => i.type + '@' + i.x + ',' + i.z).join(' ')) })
  ok('every new room starts different', new Set(starts).size >= 4 && starts.every((s) => s.split(' ').length === 4 && s.startsWith('door')), starts.join(' | '))
  const tooMany = await rpc(P, 'zt_bot_room_save', { p_layout: { items: Array.from({ length: 41 }, (_, i) => ({ id: 'x' + i, type: 'plant', x: 0, z: 0, rot: 0, color: '#00ff00' })) } })
  ok('the database caps the layout', tooMany.data?.ok === false, JSON.stringify(tooMany.data))
  const offRoom = await rpc(P, 'zt_bot_room_save', { p_layout: { items: [{ id: 'a', type: 'plant', x: 40, z: 0, rot: 0, color: '#00ff00' }] } })
  ok('the database keeps things inside the room', offRoom.data?.ok === false)
  await P.screenshot({ path: SHOTS + '/5-decorated.png' })

  // ---------- phone size ----------
  await P.setViewportSize({ width: 390, height: 844 })
  await P.waitForTimeout(1500)
  await P.screenshot({ path: SHOTS + '/6-phone.png' })
  ok('room fits a phone', await P.locator('.botroom-canvas canvas').evaluate((c) => c.getBoundingClientRect().width <= 390 && c.getBoundingClientRect().height > 300))
  await P.getByRole('button', { name: 'Leave the Bot Room' }).click()
  ok('leaving closes the room', !(await vis(P.locator('.botroom'), 1500)))

  ok('no page errors', errors.length === 0, errors.join(' | '))
} catch (e) {
  fails++
  console.log('CRASH', e.message)
}
await browser.close()
await server.close()
console.log(fails ? fails + ' FAILED' : 'ALL PASSED')
process.exit(fails ? 1 : 0)
