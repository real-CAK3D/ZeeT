// v0.27: a calmer bot, TV channels (weather + Internet Archive), the game console, the live window and growing plants,
// visiting your gang's Bot Rooms with room chat, the command board, your own bot signing your commands,
// the phone back button, a draggable helper and the "Your bot" card on Home.
// SQL handshake (run each, then create the go file):
//  - GANG=<A>,<B>: give both t_ users a Bot Room (zt_bot_home) and 60000 aura, make them gang (accepted), then create G:/ZeeT-work/go-v27.txt
//  - APPROVE=<board id>: set that zt_cmd_board row to approved, then create G:/ZeeT-work/go-v27b.txt
// Run: node tests/v27.mjs
import { chromium } from 'playwright'
import { createServer } from 'vite'
import { mkdirSync } from 'node:fs'
import { passSignup } from './signup.mjs'
import { waitGo, refresh, furnish } from './roomkit.mjs'

const PORT = 5209
const SHOTS = 'G:/ZeeT-work/v27'
const GO = 'G:/ZeeT-work/go-v27.txt', GO2 = 'G:/ZeeT-work/go-v27b.txt'
mkdirSync(SHOTS, { recursive: true })
const server = await createServer({ root: 'G:/ZeeT', server: { port: PORT, strictPort: true, host: '127.0.0.1' }, logLevel: 'error' })
await server.listen()
const BASE = `http://127.0.0.1:${PORT}`
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] })
let fails = 0
const ok = (name, pass, extra = '') => { if (!pass) fails++; console.log((pass ? 'PASS ' : 'FAIL ') + name + (extra ? ' - ' + extra : '')) }
const errors = []
const vis = (l, t = 8000) => l.first().waitFor({ timeout: t }).then(() => true, () => false)

async function user(name) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 } })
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
  await page.locator('input.in').nth(1).fill('t_v27' + Math.floor(Math.random() * 1e6))
  await passSignup(page)
  await page.getByRole('button', { name: 'Next' }).click()
  await page.getByRole('button', { name: 'Pull up', exact: true }).click()
  await page.getByText("Who's around").waitFor({ timeout: 15000 })
  const id = await page.evaluate(async () => (await import('/src/lib/app.ts')).app.get().userId)
  return { page, id }
}
const B_ = (P, fn, arg) => P.evaluate(([f, a]) => document.querySelector('.botroom-canvas').__bot[f](a), [fn, arg])
const bot = (P) => B_(P, 'state')
async function until(P, test, ms = 30000) { const end = Date.now() + ms; let s; while (Date.now() < end) { s = await bot(P); if (test(s)) return s; await P.waitForTimeout(250) } return s }
const J = (s) => JSON.stringify(s)
const rpc = (P, fn, args) => P.evaluate(async ([f, a]) => { const { sb } = await import('/src/lib/supabase.ts'); const r = await sb.rpc(f, a); return { data: r.data, error: r.error?.message } }, [fn, args])
const openRoom = async (P, visit) => { await P.evaluate((v) => window.dispatchEvent(new CustomEvent('zeet:bot-room', { detail: { visit: v } })), visit || null); await P.locator('.botroom-canvas canvas').waitFor({ timeout: 30000 }); await P.waitForTimeout(1500) }
const goTab = (P, tab) => P.evaluate(async (t) => (await import('/src/lib/app.ts')).app.set({ tab: t }), tab)

try {
  const A = await user('Host'), Bu = await user('Guest')
  const P = A.page, Q = Bu.page
  console.log(`GANG=${A.id},${Bu.id}`)
  await waitGo(GO)
  await refresh(P); await refresh(Q)

  // ---------- Home: a quick way to your bot once it's unlocked ----------
  await goTab(P, 'home'); await P.evaluate(() => window.location.reload()); await P.getByText("Who's around").waitFor({ timeout: 20000 }).catch(() => {})
  const hb = await vis(P.locator('.home-bot'), 20000)
  if (!hb) { await P.screenshot({ path: SHOTS + '/0-after-reload.png' }); console.log('BODY', (await P.locator('body').innerText()).slice(0, 400)) }
  ok('Home shows a "Your bot" card', hb)
  await P.locator('.home-bot').screenshot({ path: SHOTS + '/1-home-bot.png' }).catch(() => {})

  // ---------- the draggable helper ----------
  const me = P.locator('.helper-me')
  if (await vis(me, 5000)) {
    const b = await me.boundingBox()
    await P.mouse.move(b.x + b.width / 2, b.y + b.height / 2); await P.mouse.down()
    await P.mouse.move(b.x + 300, b.y - 250, { steps: 8 }); await P.mouse.up()
    const pos = await P.evaluate(() => localStorage.getItem('zeet:helper-pos'))
    const b2 = await me.boundingBox()
    ok('drag the ZeeT Bot helper somewhere else', !!pos && Math.abs(b2.x - b.x) > 150, pos)
    ok('dragging doesn’t open its menu', !(await vis(P.locator('.helper-bubble'), 800)))
    await P.screenshot({ path: SHOTS + '/2-helper-moved.png' })
  } else ok('helper is showing', false)

  // ---------- the phone back button stays in the app ----------
  await P.evaluate(() => window.dispatchEvent(new CustomEvent('zeet:bot')))
  await P.locator('.backdrop').first().waitFor({ timeout: 8000 })
  await P.goBack()
  ok('back closes the open sheet', await P.locator('.backdrop').first().waitFor({ state: 'detached', timeout: 4000 }).then(() => true, () => false))
  ok('…and you are still in ZeeT', P.url().startsWith(BASE))
  await goTab(P, 'friends'); await P.waitForTimeout(300)
  await P.goBack(); await P.waitForTimeout(400)
  ok('back from another tab goes Home', (await P.evaluate(async () => (await import('/src/lib/app.ts')).app.get().tab)) === 'home')
  await P.goBack(); await P.waitForTimeout(400)
  ok('back on Home asks before leaving', P.url().startsWith(BASE) && await vis(P.getByText('Press back again to leave ZeeT'), 3000))

  // ---------- the room: furnished, plants growing, the console on the coffee table ----------
  const bad = await furnish(P)
  ok('furnished the host’s room', bad.length === 0, bad.join(' '))
  await P.locator('.home-bot').getByRole('button', { name: 'Bot Room' }).click()
  await P.locator('.botroom-canvas canvas').waitFor({ timeout: 30000 }); await P.waitForTimeout(1500)
  await B_(P, 'hour', 14)
  let s = await bot(P)
  ok('a brand new room’s plant is still small (it grows each day)', s.grow > 0.3 && s.grow < 0.45, J(s))
  ok('seats for visiting bots', s.seats >= 3, J(s))

  // ---------- the TV: weather channel, then a real channel ----------
  await P.getByRole('button', { name: 'TV remote' }).click()
  await P.locator('.botroom-remote').getByRole('button', { name: 'Off', exact: true }).click()
  s = await until(P, (x) => x.tvMode === 'weather', 5000)
  ok('channel 1 is ZeeT Weather (time, no location yet)', s.tvMode === 'weather', J(s))
  ok('weather asks before using your location', await vis(P.getByRole('button', { name: 'Use my location' })))
  await B_(P, 'focus', false); await P.waitForTimeout(1500)
  await P.screenshot({ path: SHOTS + '/3-weather-channel.png' })
  await P.getByRole('button', { name: 'Channel up' }).click()
  s = await until(P, (x) => x.tvMode === 'video', 5000)
  ok('channel 2 plays video', s.tvMode === 'video', J(s))
  await P.waitForTimeout(1500)
  const v = await P.evaluate(() => { const el = document.querySelector('.botroom-tv'); const vd = el.querySelector('video'); return { show: el.style.display, tf: el.style.transform, src: vd.currentSrc || vd.src } })
  ok('the video sits right on the TV screen', v.show === 'block' && /matrix3d/.test(v.tf), J(v))
  ok('it streams from the Internet Archive', /archive\.org\/download\//.test(v.src), v.src)
  const playing = await P.waitForFunction(() => { const vd = document.querySelector('.botroom-tv video'); return vd && vd.readyState >= 2 }, null, { timeout: 30000 }).then(() => true, () => false)
  ok('the channel actually loads', playing)
  await P.waitForTimeout(1500)
  await P.screenshot({ path: SHOTS + '/4-tv-toons.png' })
  for (let i = 0; i < 3; i++) { await P.getByRole('button', { name: 'Channel up' }).click(); await P.waitForTimeout(500) }
  ok('five channels to flip through', (await bot(P)).tvMode === 'video' && await P.locator('.botroom-chans .chip').count() === 5)
  await P.locator('.botroom-remote').getByRole('button', { name: 'On', exact: true }).click()
  s = await until(P, (x) => x.tvMode === 'off', 5000)
  ok('power off', s.tvMode === 'off' && await P.evaluate(() => document.querySelector('.botroom-tv').style.display) === 'none', J(s))
  await P.getByRole('button', { name: 'Close the remote' }).click()

  // ---------- the game console ----------
  await B_(P, 'send', 'game_console')
  s = await until(P, (x) => x.console && x.tvMode === 'console', 25000)
  ok('the bot turns the console on and the TV shows it', s.console && s.tvMode === 'console', J(s))
  s = await until(P, (x) => x.props.includes('pad') && x.seated, 8000)
  ok('sits on the couch with the controller', s.props.includes('pad') && s.seated, J(s))
  await B_(P, 'focus', true); await P.waitForTimeout(2500)
  await P.screenshot({ path: SHOTS + '/5-console-home.png' })
  await P.waitForTimeout(8000)
  await P.screenshot({ path: SHOTS + '/6-console-game.png' })
  await B_(P, 'focus', false)
  await B_(P, 'tap', 'fish_tank')
  s = await until(P, (x) => !x.console && !x.props.includes('pad'), 10000)
  ok('turns the console off before getting up', !s.console && !s.props.includes('pad'), J(s))
  await B_(P, 'hour', 21); await P.waitForTimeout(1500)
  await P.screenshot({ path: SHOTS + '/7-night-window.png' })
  await B_(P, 'hour', 14)

  // ---------- your own bot signs your own commands, ZeeT Bot keeps the app's ----------
  const CMD = 'wave' + Math.floor(Math.random() * 1e4)
  ok('make a command', (await rpc(P, 'zt_cmd_save', { p_name: CMD, p_kind: 'reply', p_template: '{me} waves at {target}' })).data?.ok === true)
  const cards = await P.evaluate(async ([cmd, fid]) => {
    const c = await import('/src/lib/commands.ts')
    c.dropCustomCache(); await c.myBot(true)
    const out = []
    const ctx = { where: 'dm', people: [{ id: fid, name: 'Guest' }], friendId: fid, post: (x) => out.push(x), local: (x) => out.push(x) }
    await c.runSlash('/' + cmd, ctx); await c.runSlash('/coinflip', ctx)
    return out
  }, [CMD, Bu.id])
  const mine = cards.find((c) => c.own), app_ = cards.find((c) => !c.own)
  ok('your command is signed by your own bot', !!mine && mine.bot !== 'ZeeT Bot', J(cards))
  ok('the app’s commands stay with ZeeT Bot', !!app_ && app_.bot === 'ZeeT Bot', J(app_))
  const card = await rpc(Q, 'zt_bot_card', { p_user: A.id })
  ok('your gang can check it really is your bot', card.data?.name === mine?.bot, J(card))

  // ---------- the command board ----------
  await P.getByRole('button', { name: 'Leave the Bot Room' }).click()
  await P.evaluate(() => window.dispatchEvent(new CustomEvent('zeet:cmd-board')))
  await P.getByRole('tab', { name: /Share yours/ }).click()
  await P.getByRole('button', { name: '/' + CMD }).click()
  await P.getByPlaceholder('Slaps your friend with a random fish').fill('Wave at someone')
  await P.getByRole('button', { name: 'Send it for a check' }).click()
  ok('a shared command waits for a check', await vis(P.getByText('Waiting for a check')))
  await P.screenshot({ path: SHOTS + '/8-board-post.png' })
  const browse = await rpc(Q, 'zt_cmd_board_list', { p_mode: 'board' })
  ok('nobody sees it before it’s checked', !(browse.data || []).some((c) => c.name === CMD))
  ok('regular people can’t approve', (await rpc(P, 'zt_cmd_board_review', { p_id: 1, p_status: 'approved', p_note: '' })).data?.ok === false)
  const mineList = await rpc(P, 'zt_cmd_board_list', { p_mode: 'mine' })
  console.log('APPROVE=' + mineList.data.find((c) => c.name === CMD).id)
  await waitGo(GO2)
  await P.keyboard.press('Escape')
  await Q.evaluate(() => window.dispatchEvent(new CustomEvent('zeet:cmd-board')))
  const row = Q.locator('.cmdboard-row', { hasText: '/' + CMD })
  ok('approved: it’s on the board', await vis(row, 10000))
  await row.getByRole('button', { name: 'Add' }).click()
  ok('add it to your own bot', await vis(row.getByText('Yours'), 8000))
  const qc = await Q.evaluate(async () => (await (await import('/src/lib/commands.ts')).customCommands(true)).filter((c) => c.mine).map((c) => c.name))
  ok('…it’s in your commands now', qc.includes(CMD), J(qc))
  await Q.screenshot({ path: SHOTS + '/9-board-add.png' })
  await Q.keyboard.press('Escape')

  // ---------- visiting: the door, the gang's room, the bots chatting ----------
  await openRoom(P)
  await openRoom(Q)
  await B_(Q, 'door')
  ok('tapping the door lists your gang’s rooms', await vis(Q.getByRole('button', { name: /Host/ }), 10000))
  await Q.screenshot({ path: SHOTS + '/10-door.png' })
  await Q.getByRole('button', { name: /Host/ }).click()
  ok('you’re in their room', await vis(Q.getByText('Host’s Bot Room'), 20000))
  await Q.locator('.botroom-canvas canvas').waitFor({ timeout: 30000 })
  ok('no decorating someone else’s room', !(await vis(Q.getByRole('button', { name: /^Decorate/ }), 1500)))
  await B_(P, 'hour', 14)
  s = await until(P, (x) => x.guests.length === 1, 20000)
  ok('your gang’s bot walks into your room', s.guests.length === 1, J(s))
  s = await until(P, (x) => x.guests[0]?.sat, 40000)
  ok('…and finds a seat', !!s.guests[0]?.sat, J(s))
  const sq = await until(Q, (x) => x.guests.length === 1, 10000)
  ok('the visitor sees their own bot there too', sq.guests.length === 1 && sq.guests[0].id === Bu.id, J(sq))
  await Q.getByRole('button', { name: 'Gang chat' }).click()
  await Q.getByPlaceholder('Say something to the room').fill('yo this room is fire')
  await Q.getByRole('button', { name: 'Send' }).click()
  ok('the guest’s bot says it out loud', await vis(P.locator('.botroom-bubble.guest', { hasText: 'yo this room is fire' }), 10000))
  await P.getByRole('button', { name: 'Gang chat' }).click()
  ok('the host sees it in room chat', await vis(P.locator('.botroom-msg', { hasText: 'yo this room is fire' }), 8000))
  await P.getByPlaceholder('Say something to the room').fill('thanks, pull up anytime')
  await P.getByRole('button', { name: 'Send' }).click()
  ok('the host’s bot talks on the guest’s screen', await vis(Q.locator('.botroom-bubble.on', { hasText: 'thanks, pull up anytime' }), 10000))
  await P.waitForTimeout(600)
  await P.screenshot({ path: SHOTS + '/11-host-view.png' })
  await Q.screenshot({ path: SHOTS + '/12-guest-view.png' })
  const lg = await rpc(Q, 'zt_botroom_say', { p_owner: '00000000-0000-0000-0000-000000000000', p_text: 'hi' })
  ok('you can’t chat in rooms you can’t visit', lg.data?.ok === false, J(lg))
  // invite from the door
  await P.getByRole('button', { name: 'Close room chat' }).click()
  await B_(P, 'door')
  await P.locator('.botroom-panel').getByRole('button', { name: 'Guest' }).click()
  ok('invite your gang over', await vis(P.getByText(/Invite sent to Guest/), 8000))
  const inv = await Q.evaluate(async () => { const { sb } = await import('/src/lib/supabase.ts'); const { data } = await sb.from('zt_inbox').select('kind,link').eq('kind', 'botroom'); return data })
  ok('the invite lands in their inbox', (inv || []).some((i) => /^botroom:/.test(i.link)), J(inv))
  // leaving: the guest's bot goes home
  await Q.getByRole('button', { name: 'Leave the Bot Room' }).click()
  s = await until(P, (x) => x.guests.length === 0, 20000)
  ok('when they leave, their bot leaves', s.guests.length === 0, J(s))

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
