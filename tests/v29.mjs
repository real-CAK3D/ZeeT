// v0.29: your bot's look (5 styles + colors), room sound on/off, the ZeeT Station by the TV (bought in the shop),
// your socials on the bot's computer, and your own command cards come from you.
// SQL handshake: ROOM_ME=<uid> -> zt_bot_home row (bought_at now, empty layout) + 60000 aura for that t_ user, then create G:/ZeeT-work/go-v29.txt
// Run: node tests/v29.mjs
import { chromium } from 'playwright'
import { createServer } from 'vite'
import { mkdirSync } from 'node:fs'
import { passSignup } from './signup.mjs'
import { waitGo, refresh, furnish } from './roomkit.mjs'

const PORT = 5211
const SHOTS = 'G:/ZeeT-work/v29'
const GO = 'G:/ZeeT-work/go-v29.txt'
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

const ROOM = [
  ['door', 3.5, -6, 0], ['window', -6, -1, 3], ['couch', 0, 1.5, 3], ['tv', 5.5, 1.5, 1], ['coffee_table', 2.6, 1.5, 1], ['rug', 2.6, 1.5, 1], ['lamp', -0.2, 3.8, 0],
  ['game_console', 5.5, 2.8, 1], ['desk', -2.4, -5.35, 0], ['chair', -2.4, -4.2, 0], ['plant', -5.3, -5.3, 0],
]

try {
  await P.goto(BASE)
  await P.getByRole('button', { name: "Let's go" }).click({ timeout: 30000 })
  await P.locator('.legalbox').evaluate((el) => (el.scrollTop = el.scrollHeight))
  await P.locator('.legalcheck [role=checkbox]').check()
  await P.getByRole('button', { name: 'I agree' }).click()
  await P.getByPlaceholder('Your name').fill('Looker')
  await P.locator('input.in').nth(1).fill('t_v29' + Math.floor(Math.random() * 1e6))
  await passSignup(P)
  await P.getByRole('button', { name: 'Next' }).click()
  await P.getByRole('button', { name: 'Pull up', exact: true }).click()
  await P.getByText("Who's around").waitFor({ timeout: 15000 })
  const id = await P.evaluate(async () => (await import('/src/lib/app.ts')).app.get().userId)
  console.log('ROOM_ME=' + id)
  await waitGo(GO)
  // a social on your profile, and a name for your bot
  await P.evaluate(async () => { const { updateProfile } = await import('/src/lib/app.ts'); await updateProfile({ socials: [{ id: 'twitch', handle: 'looker_live' }] }) })
  await refresh(P)
  const nm = await rpc('zt_bot_set', { p_name: 'Bloop', p_face: null, p_vibe: null })
  ok('named the bot', !nm.error, nm.error)
  await refresh(P)

  // ---------- your own command cards come from you ----------
  const card = await P.evaluate(async (me) => {
    const { cardHead } = await import('/tests/cardkit.tsx')
    const g = { own: true, bot: 'Bloop', face: 'bot', title: 'Did the thing', icon: 'sparkles' }
    return { mine: await cardHead(g, me, true), theirs: await cardHead(g, me, false) }
  }, id)
  ok('your own card says it’s from you, your bot did it', /You/.test(card.mine.head) && /Bloop did it/.test(card.mine.head) && !card.mine.botTag, J(card.mine))
  ok('your gang sees your name on it', /Looker/.test(card.theirs.head) && /Bloop did it/.test(card.theirs.head), J(card.theirs))

  // ---------- the room, with the ZeeT Station from the shop ----------
  await openRoom()
  await P.getByRole('button', { name: /^Decorate/ }).click()
  await P.getByRole('tab', { name: 'Tech' }).click()
  ok('the ZeeT Station is in the shop for 1,500', await vis(P.getByRole('button', { name: 'Buy ZeeT Station' }).filter({ hasText: '1,500' })))
  await P.getByRole('button', { name: 'Cancel decorating' }).click()
  await leave()
  const bad = await furnish(P, ROOM)
  ok('bought the ZeeT Station and set up the room', bad.length === 0, bad.join(' '))
  await openRoom()
  await B_('hour', 14)

  // ---------- sound switch ----------
  const sb0 = P.getByRole('button', { name: /^Room sound (on|off)$/ })
  ok('room sound switch is there', await vis(sb0))
  const before = await P.evaluate(() => localStorage.getItem('zeet:room-sound'))
  await sb0.click()
  const after = await P.evaluate(() => localStorage.getItem('zeet:room-sound'))
  ok('it turns room sound off and remembers', before !== '0' && after === '0', before + ' -> ' + after)
  await P.getByRole('button', { name: 'Room sound on' }).click()
  ok('and back on', await P.evaluate(() => localStorage.getItem('zeet:room-sound')) === '1')

  // ---------- console by the TV, controller on the table ----------
  await B_('send', 'game_console')
  let s = await until((x) => x.console && x.tvMode === 'console' && x.props.includes('pad'), 30000)
  ok('the bot plays the ZeeT Station from the couch', s.console && s.props.includes('pad'), J(s))
  await P.waitForTimeout(1500)
  await P.screenshot({ path: SHOTS + '/1-station-by-tv.png' })

  // ---------- socials on the computer ----------
  let social = ''
  for (let i = 0; i < 6 && !social; i++) {
    await B_('send', 'desk')
    const st = await until((x) => x.mode === 'act' && x.act === 'computer', 30000)
    for (let k = 0; k < 16 && !social; k++) { const t = await P.locator('.botroom-bubble').first().innerText().catch(() => ''); if (/Twitch/.test(t)) social = t; await P.waitForTimeout(250) }
    if (!social) { await B_('send', 'couch'); await until((x) => x.act !== 'computer', 20000) }
    else { await B_('focus', true); await P.waitForTimeout(2000); await P.screenshot({ path: SHOTS + '/2-socials-on-pc.png' }); await B_('focus', false) }
    if (st.act !== 'computer') break
  }
  ok('the bot pulls up your Twitch on its computer', !!social, social)
  // what's on the screen (drawn on its own, big, so you can see it)
  await P.evaluate(async () => {
    const { drawSocial } = await import('/src/ui/botroom/BotRoomView.tsx')
    const c = document.createElement('canvas'); c.width = 160; c.height = 90; c.id = 'socshot'
    c.style.cssText = 'position:fixed;left:20px;top:80px;width:640px;height:360px;z-index:99999;image-rendering:pixelated'
    drawSocial(c.getContext('2d'), 160, 90, 1000, { id: 'twitch', handle: 'looker_live' }); document.body.appendChild(c)
  })
  await P.locator('#socshot').screenshot({ path: SHOTS + '/2b-social-screen.png' })
  await P.evaluate(() => document.getElementById('socshot')?.remove())

  // ---------- the look: 5 styles and colors ----------
  await P.getByRole('button', { name: 'Bot look' }).click()
  ok('look picker shows at least 5 styles', await P.locator('.botroom-styles [role=radio]').count() >= 5)
  for (const st of ['Bubble', 'Blocky', 'Kitty', 'Astro', 'Classic']) {
    await P.getByRole('radio', { name: st }).click()
    await P.waitForFunction((n) => document.querySelector(`.botroom-styles [aria-checked=true]`)?.textContent === n, st, { timeout: 10000 }).catch(() => {})
    await P.locator('.botroom-canvas canvas').waitFor({ timeout: 15000 })
    await P.waitForTimeout(1200)
    await B_('focus', true); await P.waitForTimeout(1500)
    await P.screenshot({ path: `${SHOTS}/3-style-${st.toLowerCase()}.png` })
    await B_('focus', false)
  }
  await P.getByRole('radio', { name: 'Kitty' }).click(); await P.waitForTimeout(1500)
  await P.getByRole('radio', { name: 'Color #2fd1c5' }).click(); await P.waitForTimeout(2000)
  const b = (await rpc('zt_bot_get', {})).data
  ok('the look saves: Kitty in teal', b?.style === 'kitty' && b?.color === '#2fd1c5', J({ style: b?.style, color: b?.color }))
  const badLook = await rpc('zt_bot_look', { p_color: 'red', p_style: 'dragon' })
  ok('the database only takes real colors and styles', !!badLook.error, badLook.error)
  await P.waitForTimeout(1500)
  await P.screenshot({ path: SHOTS + '/4-kitty-teal.png' })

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
