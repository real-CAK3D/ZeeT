// v0.25: the Bot Room shop (24+ things to buy), the bot's day (coffee in the morning, sleepy at night), things it uses.
// Run: node tests/v25.mjs
//  - ROOM_ME=<uid>: give that t_ user its Bot Room key and 3000 aura, then create G:/ZeeT-work/go-v25.txt
//  - RICH_ME=<uid>: set that t_ user to 30000 aura, then create G:/ZeeT-work/go-v25b.txt
import { chromium } from 'playwright'
import { createServer } from 'vite'
import { mkdirSync, existsSync, rmSync } from 'node:fs'
import { passSignup } from './signup.mjs'

const PORT = 5207
const SHOTS = 'G:/ZeeT-work/v25'
const GO = 'G:/ZeeT-work/go-v25.txt', GO2 = 'G:/ZeeT-work/go-v25b.txt'
for (const f of [GO, GO2]) if (existsSync(f)) rmSync(f)
mkdirSync(SHOTS, { recursive: true })
const server = await createServer({ root: 'G:/ZeeT', server: { port: PORT, strictPort: true, host: '127.0.0.1' }, logLevel: 'error' })
await server.listen()
const BASE = `http://127.0.0.1:${PORT}`
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
let fails = 0
const ok = (name, pass, extra = '') => { if (!pass) fails++; console.log((pass ? 'PASS ' : 'FAIL ') + name + (extra ? ' - ' + extra : '')) }
const vis = (loc, t = 10000) => loc.first().waitFor({ timeout: t }).then(() => true, () => false)
const errors = []
const waitGo = async (f) => { for (let i = 0; i < 1200 && !existsSync(f); i++) await new Promise((r) => setTimeout(r, 1000)) }

async function user(name) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 } })
  await ctx.addInitScript(() => localStorage.setItem('zeet:tour-done', '1'))
  const page = await ctx.newPage()
  page.on('pageerror', (e) => { errors.push(name + ': ' + e.message); console.log(`[${name} pageerror]`, e.message) })
  page.on('dialog', (d) => d.accept())
  await page.goto(BASE)
  await page.getByRole('button', { name: "Let's go" }).click({ timeout: 30000 })
  await page.locator('.legalbox').evaluate((el) => (el.scrollTop = el.scrollHeight))
  await page.locator('.legalcheck input').check()
  await page.getByRole('button', { name: 'I agree' }).click()
  await page.getByPlaceholder('Your name').fill(name)
  const handle = 't_v25' + Math.floor(Math.random() * 1e6)
  await page.locator('input.in').nth(1).fill(handle)
  await passSignup(page)
  await page.getByRole('button', { name: 'Next' }).click()
  await page.getByRole('button', { name: 'Pull up', exact: true }).click()
  await page.getByText("Who's around").waitFor({ timeout: 15000 })
  const id = await page.evaluate(async () => (await import('/src/lib/app.ts')).app.get().userId)
  return { page, handle, id }
}
const rpc = (p, fn, args) => p.evaluate(async ([f, a]) => { const { sb } = await import('/src/lib/supabase.ts'); const r = await sb.rpc(f, a); return { data: r.data, error: r.error?.message || null } }, [fn, args])
const bot = (P) => P.evaluate(() => document.querySelector('.botroom-canvas').__bot.state())
const send = (P, type) => P.evaluate((t) => document.querySelector('.botroom-canvas').__bot.send(t), type)
const hour = (P, h) => P.evaluate((x) => document.querySelector('.botroom-canvas').__bot.hour(x), h)
async function until(P, test, ms = 30000) { const end = Date.now() + ms; let s; while (Date.now() < end) { s = await bot(P); if (test(s)) return s; await P.waitForTimeout(400) } return s }
const openRoom = async (P, who = 'mine') => { await P.evaluate((w) => window.dispatchEvent(new CustomEvent('zeet:bot-room', { detail: { who: w } })), who); await P.locator('.botroom-canvas canvas').waitFor({ timeout: 30000 }); await P.waitForTimeout(1500) }
const close = async (P) => { await P.evaluate(() => window.dispatchEvent(new CustomEvent('zeet:bot-room-close'))); await P.waitForTimeout(400) }

try {
  const A = await user('Room Shopper')
  const P = A.page
  console.log('ROOM_ME=' + A.id)
  await waitGo(GO)
  await P.evaluate(async () => { const { app } = await import('/src/lib/app.ts'); const { sb } = await import('/src/lib/supabase.ts'); const { myBot } = await import('/src/lib/commands.ts'); const { data } = await sb.from('zt_profiles').select('*').eq('id', app.get().userId).single(); app.set({ me: data }); await myBot(true) })

  // ---------- the shop lives in Decorate ----------
  await openRoom(P)
  await P.getByRole('button', { name: 'Decorate' }).click()
  ok('room shop shows', await vis(P.getByText('Room shop')))
  ok('shows your aura', await vis(P.locator('.botroom-aura', { hasText: '3,000' })))
  ok('starter stuff is free to add', await vis(P.getByRole('button', { name: 'Add Couch' })))
  const tabs = await P.locator('.botroom-tabs [role=tab]').allInnerTexts()
  ok('7 shop tabs', tabs.length === 7, tabs.join(','))
  const shop = (await rpc(P, 'zt_bot_room_shop', {})).data
  ok('39 things in the catalog, 29 to buy', shop.length === 39 && shop.filter((s) => !s.owned).length === 29, `${shop.length} / ${shop.filter((s) => !s.owned).length}`)
  await P.getByRole('tab', { name: 'Fun' }).click()
  ok('Fun tab has the coffee maker for 800', await vis(P.getByRole('button', { name: 'Buy Coffee maker' }).filter({ hasText: '800' })))
  await P.waitForTimeout(600)
  await P.screenshot({ path: SHOTS + '/1-shop.png' })

  // the database won't save stuff you haven't bought
  const sneaky = await rpc(P, 'zt_bot_room_save', { p_layout: { items: [{ id: 'x', type: 'arcade', x: 0, z: 0, rot: 0, color: '#b026ff' }] } })
  ok('can’t place things you didn’t buy', /Buy that first/.test(sneaky.data?.reason || ''), JSON.stringify(sneaky.data))

  // buy the coffee maker
  await P.getByRole('button', { name: 'Buy Coffee maker' }).click()
  ok('buy box shows', await vis(P.getByRole('dialog', { name: 'Buy Coffee maker' })))
  await P.getByRole('dialog', { name: 'Buy Coffee maker' }).getByRole('button', { name: /800/ }).click()
  ok('bought: it’s placed and selected', await vis(P.locator('.botroom-panel b', { hasText: 'Coffee maker' })))
  // move it to the left wall, facing in
  for (let i = 0; i < 10; i++) await P.getByRole('button', { name: 'Move left' }).click()
  for (let i = 0; i < 5; i++) await P.getByRole('button', { name: 'Move forward' }).click()
  for (let i = 0; i < 3; i++) await P.getByRole('button', { name: 'Turn it' }).click()
  await P.getByRole('button', { name: 'Done with this' }).click()
  ok('bought: aura goes down', await vis(P.locator('.botroom-aura', { hasText: '2,200' })))
  ok('now it says Add', await vis(P.getByRole('button', { name: 'Add Coffee maker' })))
  // and a bed
  await P.getByRole('tab', { name: 'Seats' }).click()
  await P.getByRole('button', { name: 'Buy Bed' }).click()
  await P.getByRole('dialog', { name: 'Buy Bed' }).getByRole('button', { name: /1,500/ }).click()
  for (let i = 0; i < 9; i++) await P.getByRole('button', { name: 'Move left' }).click()
  for (let i = 0; i < 9; i++) await P.getByRole('button', { name: 'Move forward' }).click()
  for (let i = 0; i < 3; i++) await P.getByRole('button', { name: 'Turn it' }).click()
  await P.getByRole('button', { name: 'Done with this' }).click()
  ok('bought a bed', await vis(P.locator('.botroom-aura', { hasText: '700' })))
  await P.getByRole('tab', { name: 'Tech' }).click()
  await P.getByRole('button', { name: 'Buy Gaming rig' }).click()
  ok('too pricey: the buy button is off', await P.getByRole('dialog', { name: 'Buy Gaming rig' }).getByRole('button', { name: /2,500/ }).isDisabled())
  ok('and it says how much more you need', await vis(P.getByText('You need 1,800 more aura')))
  await P.getByRole('button', { name: 'Nah' }).click()
  await P.getByRole('button', { name: 'Save room' }).click()
  ok('room saves with bought stuff', await vis(P.getByText('Bet, saved.')))
  const st = (await rpc(P, 'zt_bot_room_status', {})).data
  ok('saved layout has the coffee maker and bed', ['coffee_maker', 'bed'].every((t) => st.layout.items.some((i) => i.type === t)))
  const owned = (await rpc(P, 'zt_bot_room_shop', {})).data.filter((s) => s.owned && s.price > 0).map((s) => s.type).sort().join(',')
  ok('you own exactly what you bought', owned === 'bed,coffee_maker', owned)
  const again = (await rpc(P, 'zt_bot_room_buy_item', { p_type: 'bed' })).data
  ok('can’t buy the same thing twice', /already/.test(again.reason || ''), JSON.stringify(again))

  // ---------- its day: coffee in the morning ----------
  await hour(P, 8)
  let s = await bot(P)
  ok('morning in the room', s.phase === 'morning')
  await send(P, 'coffee_maker')
  s = await until(P, (x) => x.act === 'coffee', 20000)
  ok('bot makes coffee in the morning', s.act === 'coffee', JSON.stringify(s))
  await P.waitForTimeout(3600)
  await P.screenshot({ path: SHOTS + '/2-morning-coffee.png' })
  s = await until(P, (x) => x.mug, 8000)
  ok('and carries its mug around after', s.mug, JSON.stringify(s))
  // and it picks the coffee maker by itself on a fresh morning
  await close(P); await openRoom(P); await hour(P, 7)
  s = await until(P, (x) => x.going === 'coffee_maker' || x.item === 'coffee_maker', 45000)
  ok('first thing in the morning it heads for coffee', s.going === 'coffee_maker' || s.item === 'coffee_maker', JSON.stringify(s))

  // ---------- sleepy at night ----------
  await hour(P, 23)
  s = await until(P, (x) => x.act === 'sleep', 45000)
  ok('at night it goes to sleep', s.act === 'sleep', JSON.stringify(s))
  ok('in its bed', s.item === 'bed', JSON.stringify(s))
  s = await until(P, (x) => x.lie, 5000)
  ok('lying down', s.lie, JSON.stringify(s))
  await P.waitForTimeout(1200)
  await P.screenshot({ path: SHOTS + '/3-night-sleep.png' })
  ok('it says it’s sleepy', /Zzz|sleep|late|Bedtime|night/i.test(await P.locator('.botroom-bubble').innerText()), await P.locator('.botroom-bubble').innerText())
  await close(P)

  // ---------- ZeeT Bot's room has the fun stuff, and he uses it ----------
  await openRoom(P, 'zeet')
  await hour(P, 14)
  ok('ZeeT Bot’s room: still no decorating', !(await P.getByRole('button', { name: 'Decorate' }).isVisible()))
  for (const [type, act] of [['arcade', 'game'], ['fish_tank', 'fish'], ['guitar', 'guitar']]) {
    await send(P, type)
    s = await until(P, (x) => x.act === act, 20000)
    ok(`ZeeT Bot uses the ${type}`, s.act === act, JSON.stringify(s))
    await P.waitForTimeout(1200)
    await P.screenshot({ path: `${SHOTS}/4-zeet-${type}.png` })
  }
  await close(P)

  // ---------- a showcase room with everything ----------
  console.log('RICH_ME=' + A.id)
  await waitGo(GO2)
  const left = await P.evaluate(async () => {
    const { sb } = await import('/src/lib/supabase.ts')
    const { data } = await sb.rpc('zt_bot_room_shop')
    const bad = []
    for (const s of data) if (!s.owned) { const r = await sb.rpc('zt_bot_room_buy_item', { p_type: s.type }); if (!r.data?.ok) bad.push(s.type + ':' + (r.data?.reason || r.error?.message)) }
    return bad
  })
  ok('bought everything', left.length === 0, left.join(' '))
  const it = (type, x, z, rot = 0) => ({ id: type + Math.random().toString(36).slice(2, 6), type, x, z, rot, color: { coffee_maker: '#6b4a2f' }[type] || '' })
  const items = [
    it('door', 3.5, -6), it('window', -6, -1, 3), it('desk', -2.4, -5.35), it('chair', -2.4, -4.2), it('tv', 5.5, 1.5, 1), it('rug', 2.6, 1.5, 1), it('coffee_table', 2.6, 1.5, 1), it('couch', 0, 1.5, 3),
    it('plant', -5.4, -2.8), it('lamp', -0.2, 3.6), it('poster_space', -6, -4.2, 3), it('wall_clock', -2.4, -6), it('neon_sign', 0.2, -6), it('string_lights', 0, -6), it('poster_music', 5.2, -6),
    it('poster_game', -6, 4.6, 3), it('poster', -6, 2.6, 3), it('cactus', -5.4, -5.4), it('rug_round', 1.8, -2.2), it('round_table', 1.8, -2.2), it('stool', 2.8, -2.2), it('lava_lamp', -3.6, -0.6),
    it('arc_lamp', -4.8, 0.6, 3), it('armchair', -3.6, 0.6, 3), it('side_table', 0, -0.7), it('beanbag', 4.0, -0.9), it('bed', -4.8, 4.6, 3), it('bookshelf', -4.4, -5.75), it('laptop_desk', 1.0, -5.5),
    it('retro_pc', 5.4, -5.05, 1), it('gaming_rig', 5.4, -2.8, 1), it('chair', 4.3, -2.8, 1), it('speaker', -1.3, 5.5, 2), it('record_player', -0.4, 5.5, 2), it('coffee_maker', -5.4, 2.6, 3), it('mini_fridge', -5.4, 1.3, 3),
    it('guitar', -2.2, 5.3, 2), it('fish_tank', 1.6, 5.4, 2), it('arcade', 3.8, 5.2, 2), it('treadmill', 5.3, 3.8),
  ]
  const cat = await P.evaluate(async () => (await import('/src/ui/botroom/scene.ts')).CATALOG.map((c) => [c.type, c.color]))
  for (const i of items) i.color = i.color || Object.fromEntries(cat)[i.type]
  const sv = await rpc(P, 'zt_bot_room_save', { p_layout: { wall: '#3a2f52', floor: '#7a5538', accent: '#b026ff', items } })
  ok('a room with all ' + items.length + ' things saves', sv.data?.ok === true, JSON.stringify(sv.data))
  await openRoom(P)
  await hour(P, 19)
  await P.waitForTimeout(2500)
  await P.screenshot({ path: SHOTS + '/5-showcase-evening.png' })
  for (const [type, act] of [['treadmill', 'run'], ['mini_fridge', 'snack'], ['record_player', 'music'], ['gaming_rig', 'game'], ['armchair', 'read'], ['retro_pc', 'computer'], ['laptop_desk', 'computer'], ['stool', 'sit']]) {
    await send(P, type)
    s = await until(P, (x) => x.act === act && x.item === type, 20000)
    ok(`your bot uses the ${type}`, s.act === act && s.item === type, JSON.stringify(s))
    if (['treadmill', 'mini_fridge', 'gaming_rig'].includes(type)) { await P.waitForTimeout(1500); await P.screenshot({ path: `${SHOTS}/6-${type}.png` }) }
  }
  await hour(P, 12)
  await P.waitForTimeout(2000)
  await P.screenshot({ path: SHOTS + '/7-showcase-day.png' })
  ok('no page errors', errors.length === 0, errors.join(' | '))
} catch (e) {
  fails++
  console.log('FAIL crashed - ' + (e.message || e).split('\n').slice(0, 3).join(' | '))
}
await browser.close()
await server.close()
console.log(fails ? fails + ' FAILED' : 'ALL PASSED')
process.exit(fails ? 1 : 0)
