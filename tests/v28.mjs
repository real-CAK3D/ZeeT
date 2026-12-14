// v0.28: a new room starts empty (door + 3 random basics), the bot notices, more room stuff, holiday stuff in season only.
// SQL handshake: ROOM_ME=<uid> -> zt_bot_home row (bought_at now, empty layout) + 60000 aura for that t_ user, then create G:/ZeeT-work/go-v28.txt
// Run: node tests/v28.mjs
import { chromium } from 'playwright'
import { createServer } from 'vite'
import { mkdirSync } from 'node:fs'
import { passSignup } from './signup.mjs'
import { waitGo, refresh, furnish } from './roomkit.mjs'

const PORT = 5210
const SHOTS = 'G:/ZeeT-work/v28'
const GO = 'G:/ZeeT-work/go-v28.txt'
mkdirSync(SHOTS, { recursive: true })
const server = await createServer({ root: 'G:/ZeeT', server: { port: PORT, strictPort: true, host: '127.0.0.1' }, logLevel: 'error' })
await server.listen()
const BASE = `http://127.0.0.1:${PORT}`
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
let fails = 0
const ok = (name, pass, extra = '') => { if (!pass) fails++; console.log((pass ? 'PASS ' : 'FAIL ') + name + (extra ? ' - ' + extra : '')) }
const errors = []
const vis = (l, t = 8000) => l.first().waitFor({ timeout: t }).then(() => true, () => false)
const J = (s) => JSON.stringify(s)

const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 } })
await ctx.addInitScript(() => localStorage.setItem('zeet:tour-done', '1'))
const P = await ctx.newPage()
P.on('pageerror', (e) => { errors.push(e.message); console.log('[pageerror]', e.message) })
P.on('dialog', (d) => d.accept())
const rpc = (fn, args) => P.evaluate(async ([f, a]) => { const { sb } = await import('/src/lib/supabase.ts'); const r = await sb.rpc(f, a); return { data: r.data, error: r.error?.message } }, [fn, args])
const B_ = (fn, arg) => P.evaluate(([f, a]) => document.querySelector('.botroom-canvas').__bot[f](a), [fn, arg])
const bot = () => B_('state')
async function until(test, ms = 30000) { const end = Date.now() + ms; let s; while (Date.now() < end) { s = await bot(); if (test(s)) return s; await P.waitForTimeout(250) } return s }
const openRoom = async () => { await P.evaluate(() => window.dispatchEvent(new CustomEvent('zeet:bot-room', { detail: {} }))); await P.locator('.botroom-canvas canvas').waitFor({ timeout: 30000 }); await P.waitForTimeout(1500) }
const leave = async () => { await P.getByRole('button', { name: 'Leave the Bot Room' }).click(); await P.waitForTimeout(500) }

// everything new in one room (plus a few basics), the Christmas set since it's in season
const SHOW = [
  ['door', 3.5, -6, 0], ['window', -6, -1, 3], ['couch', 0, 1.5, 3], ['tv', 5.5, 1.5, 1], ['coffee_table', 2.6, 1.5, 1], ['rug', 2.6, 1.5, 1], ['lamp', -0.2, 3.8, 0],
  ['christmas_tree', -4.9, -4.9, 0], ['presents', -3.4, -5.2, 0], ['snowman', 4.9, -4.9, 0], ['stocking', 0.6, -6, 0], ['xmas_lights', 6, -1.5, 1],
  ['robo_cat', -3.4, 2.2, 0], ['punching_bag', 4.4, 3.4, 0], ['disco_ball', 0, -1.6, 0], ['easel', -1.6, -3.6, 0], ['telescope', -5, 1.6, 0],
  ['reef_tank', 1.4, 5.4, 2], ['jelly_tank', -5.1, 5.1, 2], ['fish_bowl', 3.7, 5.4, 2], ['bonsai', 5.3, -2.6, 1], ['sunflower', -0.9, -5.4, 0],
]

try {
  await P.goto(BASE)
  await P.getByRole('button', { name: "Let's go" }).click({ timeout: 30000 })
  await P.locator('.legalbox').evaluate((el) => (el.scrollTop = el.scrollHeight))
  await P.locator('.legalcheck [role=checkbox]').check()
  await P.getByRole('button', { name: 'I agree' }).click()
  await P.getByPlaceholder('Your name').fill('Decorator')
  await P.locator('input.in').nth(1).fill('t_v28' + Math.floor(Math.random() * 1e6))
  await passSignup(P)
  await P.getByRole('button', { name: 'Next' }).click()
  await P.getByRole('button', { name: 'Pull up', exact: true }).click()
  await P.getByText("Who's around").waitFor({ timeout: 15000 })
  const id = await P.evaluate(async () => (await import('/src/lib/app.ts')).app.get().userId)
  console.log('ROOM_ME=' + id)
  await waitGo(GO)
  await refresh(P)

  // ---------- a brand-new room: the door, your bot and 3 random basics ----------
  await openRoom()
  const lines = []
  for (let i = 0; i < 40 && !lines.some((t) => /empty|bare|needs|stuff|decorat/i.test(t)); i++) { const t = await P.locator('.botroom-bubble').first().innerText().catch(() => ''); if (t && !lines.includes(t)) lines.push(t); await P.waitForTimeout(250) }
  ok('your bot notices the room is empty', lines.some((t) => /empty|bare|needs|stuff|decorat/i.test(t)), lines.join(' | '))
  await B_('hour', 14); await P.waitForTimeout(1200)
  await P.screenshot({ path: SHOTS + '/1-starter-room.png' })
  await P.waitForTimeout(1500)
  const st = (await rpc('zt_bot_room_status', {})).data
  const types = (st.layout.items || []).map((i) => i.type)
  ok('it starts with the door and 3 basics', types[0] === 'door' && types.length === 4 && !types.includes('game_console'), types.join(','))

  // ---------- the shop: holiday stuff only in season ----------
  await P.getByRole('button', { name: /^Decorate/ }).click()
  await P.getByRole('tab', { name: 'Holiday' }).click()
  ok('Christmas stuff is in the shop now', await vis(P.getByRole('button', { name: 'Buy Christmas tree' })))
  const pumpkin = P.locator('.botroom-tile', { hasText: 'Jack-o’-lantern' })
  ok('Halloween stuff waits for Halloween', await pumpkin.isDisabled() && /Back Oct/.test(await pumpkin.innerText()), await pumpkin.innerText())
  await P.locator('.botroom-shop').screenshot({ path: SHOTS + '/2-holiday-shop.png' })
  const early = await rpc('zt_bot_room_buy_item', { p_type: 'pumpkin' })
  ok('the database won’t sell it early either', early.data?.ok === false && /holiday/.test(early.data?.reason || ''), J(early.data))
  await P.getByRole('button', { name: 'Buy Christmas tree' }).click()
  await P.getByRole('dialog', { name: 'Buy Christmas tree' }).getByRole('button', { name: /2,000/ }).click()
  ok('your bot loves the new thing', await vis(P.locator('.botroom-bubble', { hasText: /christmas tree/i }), 5000), await P.locator('.botroom-bubble').first().innerText())
  await P.getByRole('button', { name: 'Remove it' }).click()
  ok('…and notices when it’s gone', await vis(P.locator('.botroom-bubble', { hasText: /christmas tree/i }), 5000))
  await P.getByRole('button', { name: 'Cancel decorating' }).click()
  await leave()

  // ---------- everything new, in one room ----------
  const bad = await furnish(P, SHOW)
  ok('bought and placed all the new stuff', bad.length === 0, bad.join(' '))
  await openRoom()
  await B_('hour', 14)
  await P.waitForTimeout(1500)
  await P.screenshot({ path: SHOTS + '/3-showcase.png' })
  for (const [type, act, shot] of [['robo_cat', 'pet', '4-pet-cat'], ['christmas_tree', 'admire', '5-tree'], ['punching_bag', 'box', '6-boxing'], ['easel', 'paint', '7-painting'], ['telescope', 'stargaze', '8-telescope'], ['disco_ball', 'dance', '9-disco'], ['jelly_tank', 'fish', '10-jellies']]) {
    await B_('send', type)
    const s = await until((x) => x.mode === 'act' && x.act === act && x.item === type, 30000)
    ok(`the bot uses the ${type.replace('_', ' ')} (${act})`, s.mode === 'act' && s.act === act, J({ mode: s.mode, act: s.act, item: s.item, going: s.going }))
    await B_('focus', true); await P.waitForTimeout(2500)
    await P.screenshot({ path: `${SHOTS}/${shot}.png` })
    await B_('focus', false)
  }
  await B_('hour', 21); await P.waitForTimeout(2000)
  await P.screenshot({ path: SHOTS + '/11-night-lights.png' })

  ok('no page errors', errors.length === 0, errors.join(' | '))
} catch (e) {
  console.log('CRASH', e)
  fails++
} finally {
  console.log(fails ? `\n${fails} FAILED` : '\nALL PASSED')
  await browser.close()
  await server.close()
  process.exit(fails ? 1 : 0)
}
