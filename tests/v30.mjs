// v0.30: 11 bot styles + an LED robot face, the new ZeeT Station controller, robo dog / snake / chameleon / bird,
// the big phrase bank + today's quote and joke, oil once a day (a can = 30 days, 150 aura) and your bot's mood.
// SQL handshake: ROOM_ME=<uid> -> zt_bot_home row (bought_at now, empty layout) + 60000 aura for that t_ user, then create G:/ZeeT-work/go-v30.txt
// Run: node tests/v30.mjs
import { chromium } from 'playwright'
import { createServer } from 'vite'
import { mkdirSync } from 'node:fs'
import { passSignup } from './signup.mjs'
import { waitGo, refresh, furnish } from './roomkit.mjs'

const PORT = 5212
const SHOTS = 'G:/ZeeT-work/v30'
const GO = 'G:/ZeeT-work/go-v30.txt'
mkdirSync(SHOTS, { recursive: true })
const server = await createServer({ root: 'G:/ZeeT', server: { port: PORT, strictPort: true, host: '127.0.0.1' }, logLevel: 'error' })
await server.listen()
const BASE = `http://127.0.0.1:${PORT}`
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] })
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
const bubble = () => P.locator('.botroom-bubble').first().innerText().catch(() => '')

const ROOM = [
  ['door', 3.5, -6, 0], ['window', -6, -1, 3], ['couch', 0, 1.5, 3], ['tv', 5.5, 1.5, 1], ['coffee_table', 2.6, 1.5, 1], ['rug', 2.6, 1.5, 1],
  ['game_console', 5.5, 2.8, 1], ['desk', -2.4, -5.35, 0], ['chair', -2.4, -4.2, 0],
  ['robo_dog', -3.4, 2.2, 0], ['snake_tank', -1.6, 5.4, 2], ['chameleon_tank', -5.1, 5.1, 2], ['bird_cage', 3.7, 5.4, 2],
]

try {
  await P.goto(BASE)
  await P.getByRole('button', { name: "Let's go" }).click({ timeout: 30000 })
  await P.locator('.legalbox').evaluate((el) => (el.scrollTop = el.scrollHeight))
  await P.locator('.legalcheck [role=checkbox]').check()
  await P.getByRole('button', { name: 'I agree' }).click()
  await P.getByPlaceholder('Your name').fill('Oily')
  await P.locator('input.in').nth(1).fill('t_v30' + Math.floor(Math.random() * 1e6))
  await passSignup(P)
  await P.getByRole('button', { name: 'Next' }).click()
  await P.getByRole('button', { name: 'Pull up', exact: true }).click()
  await P.getByText("Who's around").waitFor({ timeout: 15000 })
  const id = await P.evaluate(async () => (await import('/src/lib/app.ts')).app.get().userId)
  console.log('ROOM_ME=' + id)
  await waitGo(GO)
  await refresh(P)
  const nm = await rpc('zt_bot_set', { p_name: 'Bolt', p_face: null, p_vibe: null })
  ok('named the bot', !nm.error, nm.error)
  await refresh(P)

  // ---------- the phrase bank ----------
  const bank = await P.evaluate(async () => {
    const { PHRASES, chatter } = await import('/src/lib/brain/phrases.ts')
    const sizes = Object.fromEntries(Object.entries(PHRASES).map(([k, v]) => [k, v.length]))
    const said = new Set(); for (let i = 0; i < 40; i++) said.add(chatter())
    return { sizes, distinct: said.size }
  })
  ok('a big phrase bank (jokes, sass, sayings, facts…)', bank.sizes.joke >= 50 && bank.sizes.sass >= 30 && bank.sizes.saying >= 30 && bank.sizes.fact >= 30, J(bank.sizes))
  ok('40 lines of chatter barely repeat', bank.distinct >= 34, bank.distinct + ' different')
  const replies = await P.evaluate(async () => {
    const { reply } = await import('/src/lib/brain/brain.ts')
    const c = { who: 'mine', bot: { name: 'Bolt', vibe: 'hype' }, me: { name: 'Oily' }, facts: [], memory: [], daily: { quote: 'Test quote', author: 'Someone', joke: 'Test joke' } }
    return ['tell me a joke', 'give me a quote', 'fun fact', 'roast me', 'motivate me', 'i’m bored', 'joke of the day'].map((t) => { const o = reply(t, c); return o.intent + ': ' + o.text })
  })
  ok('the bot answers jokes, quotes, facts, sass, hype and boredom', ['joke', 'quote', 'fact', 'sass', 'hype', 'thought'].every((k) => replies.some((r) => r.startsWith(k + ':'))) && /Test joke/.test(replies[6]), J(replies))
  const daily = await P.evaluate(async () => { const { loadDaily } = await import('/src/lib/brain/daily.ts'); return loadDaily() })
  ok('today’s quote and joke load', !!daily.day && !!daily.quote && !!daily.joke, J(daily))

  // ---------- oil ----------
  let b = (await rpc('zt_bot_get', {})).data
  ok('a new bot comes with a full can (30 days), never oiled', b?.oil_left === 30 && !b?.oiled_at, J({ oil: b?.oil_left, at: b?.oiled_at }))
  const bad = await furnish(P, ROOM)
  ok('bought the dog, snake, chameleon and bird and set up the room', bad.length === 0, bad.join(' '))
  await openRoom()
  await B_('hour', 14)
  ok('the care button says it needs oil', await vis(P.getByRole('button', { name: /^Bot care: .*needs oil/ })))
  let creak = ''
  for (let i = 0; i < 20 && !creak; i++) { const t = await bubble(); if (/oil|creak|squeak|joints|fumes|knees/i.test(t)) creak = t; await P.waitForTimeout(300) }
  ok('it tells you it needs oil when you walk in', !!creak, creak)
  await P.getByRole('button', { name: /^Bot care/ }).click()
  ok('the care panel shows its mood and why', await vis(P.locator('.botcare-why li')) && await vis(P.getByText('Needs oil today')))
  await P.screenshot({ path: SHOTS + '/1-care-needs-oil.png' })
  await P.getByRole('button', { name: 'Oil it' }).click()
  await P.waitForTimeout(1500)
  b = (await rpc('zt_bot_get', {})).data
  ok('oiling uses one day from the can', b?.oil_left === 29 && !!b?.oiled_at, J({ oil: b?.oil_left, at: b?.oiled_at }))
  ok('…and the panel says it’s oiled', await vis(P.getByText('Oiled today', { exact: true })) && await vis(P.getByRole('button', { name: 'Oiled' })))
  const again = await rpc('zt_bot_oil', {})
  ok('only once a day', again.data?.ok === false && /today/.test(again.data?.reason), J(again.data))
  const pts0 = (await P.evaluate(async () => { const { sb } = await import('/src/lib/supabase.ts'); const { app } = await import('/src/lib/app.ts'); return (await sb.from('zt_profiles').select('points').eq('id', app.get().userId).single()).data.points }))
  await P.getByRole('button', { name: /Buy a can/ }).click()
  await P.waitForTimeout(1500)
  b = (await rpc('zt_bot_get', {})).data
  const pts1 = (await P.evaluate(async () => { const { sb } = await import('/src/lib/supabase.ts'); const { app } = await import('/src/lib/app.ts'); return (await sb.from('zt_profiles').select('points').eq('id', app.get().userId).single()).data.points }))
  ok('a new can adds 30 days for 150 aura', b?.oil_left === 59 && pts0 - pts1 === 150, J({ oil: b?.oil_left, paid: pts0 - pts1 }))
  await rpc('zt_bot_buy_oil', {})
  const full = await rpc('zt_bot_buy_oil', {})
  ok('you can only hold 3 cans', full.data?.ok === false && /full/.test(full.data?.reason), J(full.data))
  await P.waitForTimeout(500)
  await P.screenshot({ path: SHOTS + '/2-care-oiled.png' })
  await P.getByRole('button', { name: 'Close bot care' }).click()

  // ---------- the new pets ----------
  for (const [type, act, shot] of [['robo_dog', 'pet', '3-robo-dog'], ['snake_tank', 'feed', '4-snake'], ['chameleon_tank', 'fish', '5-chameleon'], ['bird_cage', 'feed', '6-bird']]) {
    await B_('send', type)
    const s = await until((x) => x.mode === 'act' && x.act === act && x.item === type, 40000)
    ok(`the bot goes to the ${type.replace('_', ' ')} (${act})`, s.act === act && s.item === type, J({ mode: s.mode, act: s.act, item: s.item }))
    await P.waitForTimeout(act !== 'pet' ? 3500 : 2000)
    await B_('focus', true); await P.waitForTimeout(1500)
    await P.screenshot({ path: `${SHOTS}/${shot}.png` })
    await B_('focus', false)
  }

  // ---------- the controller ----------
  await B_('send', 'game_console')
  let s = await until((x) => x.console && x.props.includes('pad'), 30000)
  ok('the bot plays with the new controller', s.props.includes('pad'), J(s))
  await B_('focus', true); await P.waitForTimeout(1800)
  await P.screenshot({ path: SHOTS + '/7-controller.png' })
  await B_('focus', false)
  await P.evaluate(async () => { const { padShot } = await import('/tests/padshot.ts'); padShot() })
  await P.locator('#padshot').screenshot({ path: SHOTS + '/7b-controller-close.png' })
  await P.evaluate(() => document.getElementById('padshot')?.remove())

  // ---------- 11 styles + the LED face ----------
  await P.getByRole('button', { name: 'Bot look' }).click()
  ok('look picker shows 11 styles', await P.locator('.botroom-styles [role=radio]').count() === 11)
  for (const st of ['Pup', 'Retro', 'Drone', 'Bear', 'Knight', 'Alien']) {
    await P.getByRole('radio', { name: st }).click()
    await P.waitForFunction((n) => document.querySelector(`.botroom-styles [aria-checked=true]`)?.textContent === n, st, { timeout: 10000 }).catch(() => {})
    await P.locator('.botroom-canvas canvas').waitFor({ timeout: 15000 })
    await P.waitForTimeout(1200)
    await B_('focus', true); await P.waitForTimeout(1500)
    await P.screenshot({ path: `${SHOTS}/8-style-${st.toLowerCase()}.png` })
    await B_('focus', false)
  }
  b = (await rpc('zt_bot_get', {})).data
  ok('the last style saves (Alien)', b?.style === 'alien', b?.style)
  await P.evaluate(async () => {
    const { faceTex } = await import('/src/ui/botroom/bot.ts')
    const wrap = document.createElement('div'); wrap.id = 'faceshot'; wrap.style.cssText = 'position:fixed;left:10px;top:70px;z-index:99999;display:grid;grid-template-columns:repeat(5,200px);gap:6px;background:#07050c;padding:6px'
    for (const m of ['look', 'happy', 'love', 'wow', 'talk', 'tired', 'sleep', 'sad', 'grumpy', 'blink']) { const t = faceTex(m, m === 'love' ? '#ff9fd9' : '#9ff7ff'); const c = t.image; c.style.cssText = 'width:192px;height:120px;image-rendering:pixelated'; wrap.appendChild(c) }
    document.body.appendChild(wrap)
  })
  await P.locator('#faceshot').screenshot({ path: SHOTS + '/9-led-faces.png' })
  await P.evaluate(() => document.getElementById('faceshot')?.remove())
  const badLook = await rpc('zt_bot_look', { p_color: null, p_style: 'chef' })
  ok('the database only takes the 11 real styles', !!badLook.error, badLook.error)

  // ---------- oil in the Swag shop ----------
  await leave()
  await P.evaluate(async () => { const { app } = await import('/src/lib/app.ts'); app.set({ tab: 'shop' }) })
  ok('the Swag shop sells oil cans', await vis(P.getByText('Oil can', { exact: true }), 15000))
  await P.locator('[data-help="bot-oil"]').screenshot({ path: SHOTS + '/10-shop-oil.png' }).catch(() => {})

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
