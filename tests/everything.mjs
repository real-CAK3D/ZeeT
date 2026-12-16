// Press-every-button walkthrough. Two test users who are friends and share a room, then user A presses every button
// on every screen, and every button inside each sheet that opens (two levels deep), and records what breaks:
// page errors, console errors, failed server calls (with the server's reason), and error toasts/messages.
// Destructive things (log out, delete, leave, block, report, ban…) are skipped. Buying is allowed (test aura).
// Run: node tests/everything.mjs   (ONLY=home,settings to limit; LABEL=phone for phone size)
//   it prints GRANT=<uid>: give that t_ user aura in SQL, then create G:/ZeeT-work/go-all.txt
import { chromium, devices } from 'playwright'
import { createServer } from 'vite'
import { mkdirSync, existsSync, rmSync, writeFileSync } from 'node:fs'
import { passAge, passSignup } from './signup.mjs'
import { scanLayout } from './layout-scan.mjs'
import { fakeStaff } from './fake-staff.mjs'

const PORT = +(process.env.PORT || 5202)
const OUT = process.env.OUT || 'G:/ZeeT-work/everything'
const GO = 'G:/ZeeT-work/go-all.txt'
if (existsSync(GO)) rmSync(GO)
mkdirSync(OUT, { recursive: true })
const PHONE = process.env.LABEL === 'phone'
const ONLY = (process.env.ONLY || '').split(',').filter(Boolean)
const server = await createServer({ root: 'G:/ZeeT', server: { port: PORT, strictPort: true, host: '127.0.0.1' }, logLevel: 'error' })
await server.listen()
const BASE = `http://127.0.0.1:${PORT}`
const browser = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required'] })
const IGNORE = /favicon|hot-update|\/@vite|livekit|stun:|turn:|i\.scdn|api\.spotify|steamcommunity|tile\.|basemaps|nominatim|dicebear|klipy|lanyard|youtube|ytimg|googlevideo/i
const BAD_TOAST = /couldn|can't|cannot|failed|error|wrong|hiccup|went wrong|not allowed|denied|oops|try again/i
// never press these: they end the session, delete things, or report people
const SKIP = /log ?out|sign out|delete|remove|leave|kick|\bban\b|block|report|unfriend|forget|wipe|clear all|reset|lock now|panic|decline|hang ?up|end stage|danger|install|connect spotify|open bitmoji|record|share screen|share game|pop out|scan|pick from phone|import \.vcf|allow notifications|phone notifications|take the tour|help mode|tap anything|ghost mode|turn off|pull|close this ticket|mute everyone|^end$|dev|admin page|open the admin|try again|check for updates|install update|show me on the map|delete chat|log in/i

const issues = []
const seen = new Set()
let where = 'setup'
const note = (what) => { const k = where.split(' > ')[0] + '|' + what; if (seen.has(k)) return; seen.add(k); issues.push(`${where}: ${what}`); console.log(`ISSUE ${where}: ${what}`) }

async function user(name, opts) {
  const ctx = await browser.newContext(opts)
  await ctx.addInitScript(() => { localStorage.setItem('zeet:tour-done', '1') })
  // ideas and tickets get copied to the real Discord: the tests must never send one
  await ctx.route(/rpc\/zt_(idea_submit|open_ticket|ocmd_propose)/, (r) => (r.request().method() === 'OPTIONS' ? r.continue() : r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: 'null' })))
  const page = await ctx.newPage()
  ctx.on('page', (p) => { if (p !== page) p.close().catch(() => {}) }) // window.open → close it
  await page.goto(BASE)
  await page.getByRole('button', { name: "Let's go" }).click({ timeout: 20000 })
  await passAge(page)
  await page.locator('.legalbox').evaluate((el) => (el.scrollTop = el.scrollHeight))
  await page.locator('.legalcheck [role=checkbox]').check()
  await page.getByRole('button', { name: 'I agree' }).click()
  await page.getByPlaceholder('Your name').fill(name)
  const handle = 't_all' + Math.floor(Math.random() * 1e6)
  await page.locator('input.in').nth(1).fill(handle)
  await passSignup(page)
  await page.getByRole('button', { name: 'Next' }).click()
  await page.getByRole('button', { name: 'Pull up', exact: true }).click()
  await page.getByText("Who's around").waitFor({ timeout: 20000 })
  const id = await page.evaluate(async () => (await import('/src/lib/app.ts')).app.get().userId)
  return { ctx, page, handle, id }
}
const rpc = (p, fn, args) => p.evaluate(async ([f, a]) => { const { sb } = await import('/src/lib/supabase.ts'); const r = await sb.rpc(f, a); return { data: r.data, error: r.error?.message || null } }, [fn, args])

const A = await user('Alpha All', PHONE ? { ...devices['Pixel 7'], viewport: { width: 384, height: 830 } } : { viewport: { width: 1280, height: 860 } })
const B = await user('Bravo All', { viewport: { width: 900, height: 800 } })
console.log('USERS=' + A.id + ',' + B.id)

// ---------- state: friends, a shared room, a DM, an idea, a vibe, a board post ----------
await rpc(A.page, 'zt_add_friend', { p_code: B.handle })
await B.page.evaluate(async (aid) => { const m = await import('/src/lib/app.ts'); await m.loadFriends(); await m.acceptFriend(aid) }, A.id)
const room = await rpc(A.page, 'zt_create_room', { p_name: 'All Test Room', p_emoji: '🧪', p_mode: 'study', p_dropin: true })
const roomId = room.data?.id
if (room.data?.code) await rpc(B.page, 'zt_join_room', { p_code: room.data.code })
await rpc(A.page, 'zt_create_room', { p_name: 'Second Room', p_emoji: '🎮', p_mode: 'gaming', p_dropin: true })
await B.page.evaluate((aid) => import('/src/lib/app.ts').then((m) => m.sendDM(aid, { text: 'yo whats good' })), A.id)
console.log('GRANT=' + A.id)
for (let i = 0; i < (process.env.NOGRANT ? 0 : 300) && !existsSync(GO); i++) await A.page.waitForTimeout(1000)
console.log(existsSync(GO) ? 'granted' : 'no grant, going on without aura')
for (const p of [A.page, B.page]) await p.evaluate(async () => { const m = await import('/src/lib/app.ts'); await Promise.all([m.loadFriends?.(), m.loadRooms?.()]) })
await A.page.reload()
await A.page.getByText("Who's around").waitFor({ timeout: 20000 })

// ---------- the walker ----------
const page = A.page
let errsSince = []
page.on('pageerror', (e) => errsSince.push('page error: ' + e.message.slice(0, 160)))
page.on('console', (m) => { if (m.type() === 'error' && !IGNORE.test(m.text())) errsSince.push('console: ' + m.text().slice(0, 160)) })
page.on('response', async (r) => {
  if (r.status() < 400 || IGNORE.test(r.url())) return
  let body = ''
  try { body = (await r.text()).slice(0, 160) } catch {}
  errsSince.push(`HTTP ${r.status()} ${r.url().replace(/\?.*/, '').split('/').slice(-2).join('/')} ${body}`)
})
page.on('dialog', (d) => (d.type() === 'prompt' ? d.accept('test from the walkthrough') : d.accept()))

const app = (fn, arg) => page.evaluate(async ([f, a]) => { const m = await import('/src/lib/app.ts'); return new Function('m', 'a', f)(m, a) }, [fn, arg])
const closeAll = async () => {
  // a 1:1 call ring screen: hang up, or close the "no answer" box
  if (await page.locator('.ringer').count()) {
    await page.locator('.ringer button[aria-label="Hang up"], .ringer button:has-text("Close")').first().click({ timeout: 2000 }).catch(() => {})
    await page.waitForTimeout(600)
  }
  await page.evaluate(() => document.fullscreenElement && document.exitFullscreen()).catch(() => {})
  // leave a call first, by its Leave button (Esc Esc in a call is the panic key, so never Escape there)
  for (let i = 0; i < 3 && (await page.locator('.call').count()); i++) {
    const leave = page.locator('.call button').filter({ hasText: /^Leave$/ }).or(page.locator('.call button[aria-label="Leave"]'))
    await leave.first().click({ timeout: 2000 }).catch(() => {})
    await page.waitForTimeout(800)
    const back = page.locator('.call button', { hasText: 'Back to call' })
    if (await back.count()) await back.first().click().catch(() => {})
  }
  for (let i = 0; i < 5; i++) {
    const open = await page.locator('.backdrop:visible, .gmap, .zts-screen, .lock, .ringer').count()
    if (!open) break
    await page.keyboard.press('Escape')
    await page.waitForTimeout(250)
  }
  // a call can't be closed with Escape
  const leave = page.locator('.call button[aria-label="Leave"]')
  if (await leave.count()) { await leave.first().click({ timeout: 2000 }).catch(() => {}); await page.waitForTimeout(500) }
}
const scopeSel = async () => {
  if (await page.locator('.ringer').count()) return '.ringer'
  if (await page.locator('.call').count()) return '.call'
  const zts = await page.locator('.zts-screen').count()
  if (zts) return `.zts-screen >> nth=${zts - 1}`
  const sheets = await page.locator('.sheet:visible').count()
  if (sheets) return `.sheet:visible >> nth=${sheets - 1}`
  const bd = await page.locator('.backdrop:visible').count()
  if (bd) return `.backdrop:visible >> nth=${bd - 1}`
  if (await page.locator('.gmap:visible').count()) return '.gmap'
  return 'main.main'
}
// a button's name: what you'd read on it
const sigOf = (el) => el.evaluate((e) => {
  const t = (e.getAttribute('aria-label') || e.innerText || e.getAttribute('title') || e.getAttribute('placeholder') || '').trim().replace(/\s+/g, ' ')
  return t.replace(/\d+/g, '#').slice(0, 60) // "Inbox, 1 new" and "Inbox" counts change as you go
})
const CLICKABLE = 'button:visible, [role=button]:visible, [role=tab]:visible, .toggle:visible, .chip:visible, .card.tap:visible'
async function listSigs(scope) {
  const els = page.locator(scope).locator(CLICKABLE)
  const n = Math.min(await els.count(), 80)
  const out = []
  for (let i = 0; i < n; i++) {
    const el = els.nth(i)
    if (await el.isDisabled().catch(() => true)) continue
    const s = await sigOf(el).catch(() => '')
    if (s && !out.includes(s)) out.push(s)
  }
  return out
}
async function pressSig(scope, sig) {
  const els = page.locator(scope).locator(CLICKABLE)
  const n = Math.min(await els.count(), 80)
  for (let i = 0; i < n; i++) {
    const el = els.nth(i)
    if ((await sigOf(el).catch(() => '')) === sig) { await el.click({ timeout: 4000 }); return true }
  }
  return false
}
// type something into empty fields so Save/Send/Add buttons do something
async function fillEmpty(scope) {
  const fields = page.locator(scope).locator('input:visible, textarea:visible')
  const n = Math.min(await fields.count(), 12)
  for (let i = 0; i < n; i++) {
    const f = fields.nth(i)
    const info = await f.evaluate((e) => ({ type: e.type, ph: e.placeholder || '', val: e.value, aria: e.getAttribute('aria-label') || '' })).catch(() => null)
    if (!info || info.val) continue
    if (/password|file|checkbox|radio|range|color|hidden|date|time/.test(info.type)) continue
    const ph = (info.ph + ' ' + info.aria).toLowerCase()
    if (/digit|passcode|password|confirm|type .* to|phone number|key|client id|steam|discord|code|zeet-/.test(ph)) continue
    const v = /http|link|url/.test(ph) ? 'https://example.com' : info.type === 'number' ? '5' : /song/.test(ph) ? 'Test song' : /artist/.test(ph) ? 'Test artist' : 'Walkthrough test'
    await f.fill(v, { timeout: 2000 }).catch(() => {})
  }
}
async function settle(label) {
  await page.waitForTimeout(900)
  const toasts = await page.locator('.toast').allInnerTexts().catch(() => [])
  for (const t of toasts) if (BAD_TOAST.test(t)) errsSince.push('toast: ' + t.replace(/\s+/g, ' ').slice(0, 120))
  const errText = await page.locator('.err:visible, .error:visible, .small.bad:visible, [role=alert]:visible').allInnerTexts().catch(() => [])
  for (const t of errText) if (t.trim()) errsSince.push('on screen: ' + t.replace(/\s+/g, ' ').slice(0, 120))
  for (const x of PHONE ? await page.evaluate(scanLayout, 384).catch(() => []) : []) if (!layoutSeen.has(x)) { layoutSeen.add(x); console.log(`LAYOUT ${where}: ${x}`); page.screenshot({ path: `${OUT}/LAYOUT-${layoutSeen.size}.png` }).catch(() => {}) }
  for (const e of errsSince) note(e)
  errsSince = []
  if (/[A-Za-z]/.test(label)) await page.screenshot({ path: `${OUT}/${label.replace(/[^\w-]+/g, '_').slice(0, 90)}.png` }).catch(() => {})
}

let presses = 0
const layoutSeen = new Set()
const onceDone = new Set()
async function walk(name, open, path = [], depth = 0) {
  const reach = async () => {
    await closeAll()
    await open()
    await page.waitForTimeout(700)
    for (const s of path) { const sc = await scopeSel(); if (!(await pressSig(sc, s).catch(() => false))) return false; await page.waitForTimeout(700) }
    return true
  }
  if (!(await reach())) { where = name + ' > ' + path.join(' > '); note('could not get back here'); return }
  const scope = await scopeSel()
  const sigs = await listSigs(scope)
  for (const sig of sigs) {
    if (SKIP.test(sig)) continue
    if (/^(Inbox(, # new)?|Settings|Back|Close|Report a bug|Help.*)$/.test(sig)) { if (onceDone.has(sig)) continue; onceDone.add(sig) }
    where = [name, ...path, sig].join(' > ')
    if (!(await reach())) { note('could not get back to press it'); continue }
    const sc = await scopeSel()
    const layers = () => page.locator('.sheet:visible, .backdrop:visible, .zts-screen, .ringer').count()
    const before = await layers()
    await fillEmpty(sc)
    try {
      if (!(await pressSig(sc, sig))) continue
      presses++
    } catch (e) { note('press failed: ' + e.message.split('\n')[0].slice(0, 100)); continue }
    await settle(where)
    const after = await layers()
    const opened = after > before || (sc !== '.call' && (await page.locator('.call').count()) > 0)
    // inside a sheet: also press what's in it (and Save-type buttons after filling the fields)
    if (opened && depth < 2) await walk(name, open, [...path, sig], depth + 1)
  }
}

const tab = (t) => async () => { await app('m.app.set({ tab: a, openDM: null })', t); await page.waitForTimeout(400) }
const settingsSec = (s) => async () => { await app("sessionStorage.setItem('zeet:settings-sec', a); m.app.set({ tab: 'settings', openDM: null }); window.dispatchEvent(new CustomEvent('zeet:settings-sec', { detail: a }))", s); await page.waitForTimeout(500) }
const PLACES = [
  ['home', tab('home')],
  ['rooms', tab('rooms')],
  ['room-detail', async () => { await tab('rooms')(); await page.evaluate((id) => window.dispatchEvent(new CustomEvent('zeet:room-detail', { detail: id })), roomId) }],
  ['prejoin', async () => { await tab('rooms')(); await page.evaluate(async (id) => { const { sb } = await import('/src/lib/supabase.ts'); const { data } = await sb.from('zt_rooms').select('*').eq('id', id).single(); window.dispatchEvent(new CustomEvent('zeet:open-room', { detail: data })) }, roomId) }],
  ['chats', tab('chats')],
  ['dm', async () => { await app('m.app.set({ tab: "chats", openDM: a })', B.id) }],
  ['board', tab('board')],
  ['friends', tab('friends')],
  ['progress', tab('progress')],
  ['shop', tab('shop')],
  ['shop-market', async () => { await app("sessionStorage.setItem('zeet:shop-mode','badges'); m.app.set({ tab: 'home' })"); await tab('shop')() }],
  ['shop-scratch', async () => { await app("sessionStorage.setItem('zeet:shop-mode','scratch'); m.app.set({ tab: 'home' })"); await tab('shop')() }],
  ['profile-me', async () => { await tab('home')(); await page.evaluate((id) => window.dispatchEvent(new CustomEvent('zeet:profile', { detail: id })), A.id) }],
  ['profile-friend', async () => { await tab('home')(); await page.evaluate((id) => window.dispatchEvent(new CustomEvent('zeet:profile', { detail: id })), B.id) }],
  ['inbox', async () => { await tab('home')(); await page.locator('.inbox-bell').first().click() }],
  ...['profile', 'account', 'look', 'av', 'access', 'alerts', 'privacy', 'data', 'keys', 'news', 'ideas', 'support', 'about', 'zts'].map((s) => ['settings-' + s, settingsSec(s)])
]
// STAFF=1: the staff screens, faked in this browser only (the server refuses everything, the layouts still draw)
if (process.env.STAFF) {
  PLACES.length = 0
  await fakeStaff(page, await page.evaluate(async () => (await import('/src/lib/app.ts')).app.get().me))
  const SECS = { People: ['Users', 'Verify', 'Roles', 'Tickets'], 'Stats & records': ['Stats', 'Crashes', 'Transcripts', 'Audit log'], Economy: ['Swag shop items', 'Scratch & Lotto', 'Badges'], App: ['App settings', 'Bot commands', 'Private beta', 'Services & keys'] }
  for (const [g, subs] of Object.entries(SECS)) for (const sub of subs) PLACES.push(['staff-' + sub, async () => {
    await page.evaluate(async () => { const { app } = await import('/src/lib/app.ts'); const keep = () => { const me = app.get().me; if (me && !me.roles?.includes('creator')) app.set({ me: { ...me, roles: ['creator'] } }) }; keep(); window.__k ??= setInterval(keep, 100) })
    await tab('home')(); await tab('admin')()
    await page.locator('.sectabs-top button', { hasText: g }).last().click({ timeout: 4000 }); await page.waitForTimeout(250)
    await page.locator('.sectabs-sub button', { hasText: sub }).last().click({ timeout: 4000 }); await page.waitForTimeout(500)
  }])
}
for (const [name, open] of PLACES) {
  if (ONLY.length && !ONLY.some((o) => name.startsWith(o))) continue
  console.log('--- ' + name)
  try { where = name; await closeAll(); await open(); await settle(name); await walk(name, open) } catch (e) { where = name; note('walker crashed: ' + e.message.split('\n')[0].slice(0, 140)) }
}
// a real call with both people in it: every panel, every tab in "Do stuff", the menus, and the buttons inside each
if (!ONLY.length || ONLY.includes('call')) {
  const join = async (p) => {
    await p.evaluate(async (id) => { const { app } = await import('/src/lib/app.ts'); app.set({ tab: 'rooms', openDM: null }); const { sb } = await import('/src/lib/supabase.ts'); const { data } = await sb.from('zt_rooms').select('*').eq('id', id).single(); window.dispatchEvent(new CustomEvent('zeet:open-room', { detail: data })) }, roomId)
    await p.locator('button[aria-label="Join video"]').first().click({ timeout: 8000 })
    await p.getByRole('button', { name: /Start the hangout|Pull up to the hangout/ }).click({ timeout: 8000 })
    await p.locator('.call').waitFor({ timeout: 15000 })
    await p.waitForTimeout(1500)
  }
  await join(B.page).catch((e) => console.log('B could not join: ' + e.message.split('\n')[0]))
  const into = (...taps) => async () => { await join(page); for (const t of taps) { await page.locator(t).first().click({ timeout: 5000 }); await page.waitForTimeout(600) } }
  const tabBtn = (t) => `.panel .tabs button:has-text("${t}")`
  const CALLS = [['call', into()], ['call-react', into('[aria-label="React"]')], ['call-more', into('.call .cbtn[aria-label="More"]')], ...['Chat', 'People', 'Polls', 'Doors', 'Invite'].map((t) => ['call-' + t, into('.call .cbtn[aria-label="Chat"]', tabBtn(t))]), ...['Timer', 'Goals', 'Watch', 'Draw', 'Polls', 'Breakouts', 'Games', 'Sounds'].map((t) => ['call-do-' + t, into('.call .cbtn[aria-label="Chat"]', tabBtn('Do stuff'), tabBtn(t) + ' >> nth=-1')]),
    ['call-look-timer', into('.call .cbtn[aria-label="Chat"]', tabBtn('Do stuff'), tabBtn('Timer'), '.panel button:has-text("Start countdown")', '[aria-label="Close panel"]')],
    ['call-look-empty', into('.call .cbtn[aria-label="Chat"]', tabBtn('Do stuff'), tabBtn('Watch'), '[aria-label="Close panel"]')],
    ['call-look-video', into('.call .cbtn[aria-label="Chat"]', tabBtn('Do stuff'), tabBtn('Watch'), '[aria-label="Close panel"]', '.stage .chip:has-text("Lofi")')]]
  for (const [name, open] of CALLS) {
    if (process.env.CALLS && !process.env.CALLS.split(',').includes(name)) continue
    console.log('--- ' + name)
    try { where = name; await closeAll(); await open(); await settle(name); if (name.startsWith('call-look')) { await page.waitForTimeout(6000); await settle(name); console.log('player: ' + (await page.locator('.stage iframe').count())); continue } await walk(name, open, [], 1) } catch (e) { where = name; note('walker crashed: ' + e.message.split('\n')[0].slice(0, 140)) }
  }
}
await closeAll()

console.log(`\n${presses} presses, ${issues.length} issues`)
writeFileSync(OUT + '/issues.txt', issues.join('\n'))
console.log('TEST_USER_IDS=' + A.id + ',' + B.id)
await browser.close()
await server.close()
process.exit(0)
