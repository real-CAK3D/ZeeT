// Odd One Out: the ZeeT mini-game inside Discord (an Activity). Everyone in the voice channel gets the same
// boards at the same time; spot the odd one, fastest eyes win. No sign-in, no typing, nothing saved:
// names are made up by the game, and scores only live while people are playing.
import { DiscordSDK } from '@discord/embedded-app-sdk'

const CLIENT = '1582169819631849506'
const SB = 'rmshsswlodfvdffnlqdy.supabase.co'
const KEY = '__SB_KEY__'
const ROUND = 45000
const q = new URLSearchParams(location.search)
const inDiscord = q.has('frame_id')
const $ = (s) => document.querySelector(s)
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e }

const A = ['Spicy', 'Sleepy', 'Cosmic', 'Turbo', 'Sneaky', 'Crispy', 'Fancy', 'Wobbly', 'Golden', 'Frosty', 'Mellow', 'Zesty', 'Lucky', 'Pixel', 'Electric', 'Salty']
const B = ['Pickle', 'Gecko', 'Waffle', 'Otter', 'Taco', 'Comet', 'Noodle', 'Goose', 'Muffin', 'Panda', 'Nugget', 'Yeti', 'Mango', 'Ferret', 'Donut', 'Koala']
const PAIRS = ['🐶🐺', '🍎🍅', '😀😃', '🌕🌝', '🍪🥠', '🐸🐲', '⭐🌟', '🍇🫐', '🐻🧸', '🟣🔮', '🍊🍑', '🚗🚕', '🐱🦁', '🌸🌺', '🎧🎮', '🥐🥨', '🐵🙈', '😺😸', '🕐🕑', '🧁🍰']
const id = [...crypto.getRandomValues(new Uint8Array(6))].map((b) => b.toString(16).padStart(2, '0')).join('')
const nameOf = (x) => A[parseInt(x.slice(0, 2), 16) % 16] + ' ' + B[parseInt(x.slice(2, 4), 16) % 16]
const me = { id, score: 0, wins: 0, seen: Infinity }
const players = new Map([[id, me]])
let round = null // { seed, end, level, odd, locked }
let sdk = null

// same seed = same boards for everyone
const rng = (a) => () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
function board(seed, level) {
  const r = rng(seed + level * 7919), side = Math.min(8, 3 + Math.floor(level / 3))
  const pair = [...PAIRS[Math.floor(r() * PAIRS.length)]], flip = r() < 0.5
  return { side, odd: Math.floor(r() * side * side), many: pair[flip ? 1 : 0], one: pair[flip ? 0 : 1] }
}

// ---------- shared scores: a live channel that stores nothing ----------
let ws, ref = 0, topic, retry = 1000
const up = () => ws?.readyState === 1
const push = (event, payload, t = topic) => up() && ws.send(JSON.stringify({ topic: t, event, payload, ref: String(++ref) }))
const say = (event, payload) => push('broadcast', { type: 'broadcast', event, payload })
const hello = () => say('p', { id, s: me.score, w: me.wins, r: round ? { seed: round.seed, left: Math.max(0, round.end - Date.now()) } : null })
const num = (v, max) => (Number.isFinite(v) ? Math.max(0, Math.min(max, Math.floor(v))) : 0)
function connect(room) {
  topic = 'realtime:zt-odd-' + room
  const host = inDiscord ? location.host + '/sb' : SB
  ws = new WebSocket(`wss://${host}/realtime/v1/websocket?apikey=${KEY}&vsn=1.0.0`)
  ws.onopen = () => { retry = 1000; push('phx_join', { config: { broadcast: { self: false, ack: false }, presence: { key: '' }, private: false } }) }
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data)
    if (m.topic !== topic) return
    if (m.event === 'phx_reply' && m.payload?.status === 'ok') { document.body.dataset.live = '1'; hello() }
    if (m.event !== 'broadcast') return
    const p = m.payload?.payload || {}
    if (typeof p.id !== 'string' || !/^[0-9a-f]{12}$/.test(p.id) || p.id === id) return
    if (m.payload.event === 'bye') { players.delete(p.id); return drawScores() }
    const isNew = !players.has(p.id)
    if (isNew && players.size >= 40) return
    players.set(p.id, { id: p.id, score: num(p.s, 999), wins: num(p.w, 999), seen: Date.now() })
    const left = num(p.r?.left, ROUND)
    if (!round && Number.isInteger(p.r?.seed) && left > 3000) begin(p.r.seed, left)
    if (isNew) hello()
    drawScores()
  }
  ws.onclose = () => { delete document.body.dataset.live; setTimeout(() => connect(room), retry); retry = Math.min(20000, retry * 2) }
}
setInterval(() => push('heartbeat', {}, 'phoenix'), 25000)
setInterval(() => { hello(); for (const [k, p] of players) if (Date.now() - p.seen > 15000) players.delete(k); drawScores() }, 4000)
addEventListener('pagehide', () => say('bye', { id }))

// ---------- the game ----------
function begin(seed, left) {
  round = { seed, end: Date.now() + left, level: 0, locked: false }
  me.score = 0
  for (const p of players.values()) p.score = 0
  $('#result').textContent = ''
  $('#start').hidden = true
  drawBoard(); drawScores(); hello()
}
function drawBoard() {
  const b = board(round.seed, round.level), g = $('#grid')
  g.style.setProperty('--n', b.side)
  g.replaceChildren(...Array.from({ length: b.side * b.side }, (_, i) => {
    const c = el('button', 'cell', i === b.odd ? b.one : b.many)
    c.type = 'button'
    c.setAttribute('aria-label', `Row ${Math.floor(i / b.side) + 1}, column ${(i % b.side) + 1}: ${c.textContent}`)
    c.onclick = () => tap(c, i === b.odd)
    return c
  }))
}
function tap(c, right) {
  if (!round || round.locked) return
  if (right) { me.score++; round.level++; drawBoard(); drawScores(); hello() }
  else { round.locked = true; c.classList.add('no'); $('#grid').classList.add('frozen'); setTimeout(() => { if (round) round.locked = false; $('#grid').classList.remove('frozen'); c.classList.remove('no') }, 1200) }
}
function finish() {
  round = null
  hello()
  $('#grid').replaceChildren()
  // give late scores a moment, then call it
  setTimeout(() => {
    if (round) return
    const all = [...players.values()].sort((a, b) => b.score - a.score), top = all[0].score
    const won = top > 0 && me.score === top
    if (won && all.length > 1) { me.wins++; hello() }
    const names = all.filter((p) => p.score === top).map((p) => (p.id === id ? 'You' : nameOf(p.id)))
    $('#result').textContent = !top ? 'Nobody scored. Run it back?' : all.length === 1 ? `You found ${top}. Can you beat it?` : `${names.slice(0, 3).join(' + ')} won with ${top}! ${won ? 'W 🏆' : 'GG'}`
    $('#start').textContent = 'Run it back'
    $('#start').hidden = false
    drawScores()
  }, 900)
}
function drawScores() {
  const all = [...players.values()].sort((a, b) => b.score - a.score || b.wins - a.wins || (a.id < b.id ? -1 : 1))
  $('#scores').replaceChildren(...all.slice(0, 12).map((p) => {
    const li = el('li', p.id === id ? 'me' : '')
    li.append(el('span', 'who', nameOf(p.id) + (p.id === id ? ' (you)' : '')), el('span', 'wins', p.wins ? '🏆' + p.wins : ''), el('b', '', p.score))
    return li
  }))
  $('#count').textContent = all.length === 1 ? 'Just you rn. Get the call in here!' : `${all.length} playing`
}
setInterval(() => {
  const left = round ? round.end - Date.now() : 0
  if (round && left <= 0) finish()
  $('#bar').style.transform = `scaleX(${round ? Math.max(0, left / ROUND) : 0})`
  $('#time').textContent = round ? Math.ceil(Math.max(0, left) / 1000) + 's' : ''
}, 100)

$('#start').onclick = () => begin(crypto.getRandomValues(new Uint32Array(1))[0] >>> 1, ROUND)
$('#zeet').onclick = (e) => { if (sdk) { e.preventDefault(); sdk.commands.openExternalLink({ url: 'https://zeetchat.vercel.app' }).catch(() => {}) } }
drawScores()

let room = (q.get('room') || 'solo-' + id).replace(/[^\w-]/g, '').slice(0, 60)
if (inDiscord) {
  try { sdk = new DiscordSDK(CLIENT); room = sdk.instanceId.replace(/[^\w-]/g, '').slice(0, 80); await Promise.race([sdk.ready(), new Promise((r) => setTimeout(r, 5000))]) } catch (e) { console.warn(e) }
}
connect(room)
