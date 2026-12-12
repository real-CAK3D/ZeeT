// What's on in the Bot Room: the TV channels, the weather channel, the game console and its games, and the
// live sky outside the window. Everything is drawn from code onto little canvases; the video channels play
// public-domain films from the Internet Archive.
import { skyOf, SKY_WORDS, deg, type Weather, type Sky } from '../../lib/weather'

// ---------------------------------------------------------------- TV channels
export type Channel = { name: string; tag: string; files?: [string, number][] }
const IA = 'https://archive.org/download/'
export const CHANNELS: Channel[] = [
  { name: 'ZeeT Weather', tag: 'Local time and weather' },
  { name: 'Toon Town', tag: 'Old-school cartoons', files: [
    ['superman_the_mechanical_monsters/superman_the_mechanical_monsters_512kb.mp4', 615],
    ['felix_the_cat_the_goos_that_laid_the_golden_egg/felix_the_cat_the_goos_that_laid_the_golden_egg_512kb.mp4', 429],
    ['superman_electric_earthquake/superman_electric_earthquake_512kb.mp4', 523],
    ['PopeyeTheSailorMeetsSindbadTheSailor/Popeye_meetsSinbadtheSailor_512kb.mp4', 966],
    ['superman_arctic_giant/arctic_giant.mp4', 513],
    ['superman_bulleteers/bulleteers.mp4', 477],
    ['Popeye_the_Sailor_Meets_Aladdin_and_His_Wonderful_Lamp/Popeye_-_Aladdin_and_His_Wonderful_Lamp_512kb.mp4', 1306],
    ['superman_billion_dollar_limited/billion_dollar_limited.mp4', 505],
    ['superman_the_mad_scientist/Superman-01-The_Mad_Scientist_512kb.mp4', 613],
  ] },
  { name: 'Space Zone', tag: 'NASA shows and moon missions', files: [
    ['NASA_360_program1_HD/NASA_360_program1_HD_512kb.mp4', 1469],
    ['Apollo1116mmOnboardFilm/apollo11_6_1_512kb.mp4', 5456],
    ['NASA_360_program2_HD/NASA_360_program2_HD_512kb.mp4', 1472],
    ['NASA_360_program3_HD/NASA_360_program3_HD_512kb.mp4', 1472],
    ['NASA_360_12_HD/NASA_360_12_HD_512kb.mp4', 1472],
  ] },
  { name: 'Wild Life', tag: 'Animals, birds and fish', files: [
    ['AquariumWonderland/AquariumWonderland.mp4', 602],
    ['BirdsofP1938/BirdsofP1938_512kb.mp4', 624],
    ['UnderwaterFishBroll1/Underwater-fish-broll-1.mp4', 74],
    ['waterbirds_201510/waterbirds/waterbirds.mp4', 1719],
    ['0943_Song_Birds_as_Neighbors_00_19_05_03/0943_Song_Birds_as_Neighbors_00_19_05_03.mp4', 802],
    ['food_getting_among_animals/food_getting_among_animals_512kb.mp4', 721],
  ] },
  { name: 'LOL Classics', tag: 'Silent comedy', files: [
    ['TheFloorwalkerCharlieChaplin/The Floorwalker (Charlie Chaplin).mp4', 1179],
    ['TwoTars/Two Tars.mp4', 1324],
    ['charlie-chaplin-.-the-tramp-1915-restored-silent-short-film-noir-comedy/Charlie Chaplin . The Tramp (1915 Restored Silent Short Film Noir Comedy).mp4', 1581],
    ['charlie-chaplin-.-the-champion-1915-classic-silent-film-noir-dramady/Charlie Chaplin . The Champion (1915 Classic, Silent, Film noir, Dramady).mp4', 1850],
  ] },
]
/** channels run "live": everyone tuned in sees the same spot, worked out from the clock */
export function onAir(ch: Channel, now = Date.now()) {
  const files = ch.files || []
  const total = files.reduce((a, f) => a + f[1], 0)
  let s = Math.floor(now / 1000) % Math.max(1, total)
  for (const [path, d] of files) {
    if (s < d) return { url: IA + path.split('/').map(encodeURIComponent).join('/'), at: s, left: d - s }
    s -= d
  }
  return null
}

// ---------------------------------------------------------------- little drawing helpers
const P = Math.PI
const sr = (i: number) => { const v = Math.sin(i * 12.9898) * 43758.5453; return v - Math.floor(v) }
type C = CanvasRenderingContext2D
function cloud(x: C, cx: number, cy: number, s: number, col: string) {
  x.fillStyle = col; x.beginPath()
  x.arc(cx, cy, 10 * s, 0, P * 2); x.arc(cx + 11 * s, cy - 6 * s, 12 * s, 0, P * 2); x.arc(cx + 24 * s, cy, 10 * s, 0, P * 2); x.rect(cx, cy - 2 * s, 24 * s, 10 * s)
  x.fill()
}
function skyIcon(x: C, sky: Sky, cx: number, cy: number, s: number, t: number) {
  if (sky === 'clear' || sky === 'partly') {
    x.fillStyle = '#ffd36e'; x.beginPath(); x.arc(cx, cy, 13 * s, 0, P * 2); x.fill()
    x.strokeStyle = '#ffd36e'; x.lineWidth = 2.5 * s
    for (let i = 0; i < 8; i++) { const a = i / 8 * P * 2 + t / 3000; x.beginPath(); x.moveTo(cx + Math.cos(a) * 17 * s, cy + Math.sin(a) * 17 * s); x.lineTo(cx + Math.cos(a) * 22 * s, cy + Math.sin(a) * 22 * s); x.stroke() }
  }
  if (sky !== 'clear') cloud(x, cx - 14 * s, cy + 6 * s, s, sky === 'storm' ? '#8a8fa8' : '#f1f4ff')
  if (sky === 'rain' || sky === 'storm') { x.strokeStyle = '#7fc8ff'; x.lineWidth = 2 * s; for (let i = 0; i < 4; i++) { const o = ((t / 8 + i * 9) % 14) * s; x.beginPath(); x.moveTo(cx - 10 * s + i * 8 * s, cy + 18 * s + o); x.lineTo(cx - 12 * s + i * 8 * s, cy + 23 * s + o); x.stroke() } }
  if (sky === 'snow') { x.fillStyle = '#fff'; for (let i = 0; i < 5; i++) { const o = ((t / 30 + i * 7) % 14) * s; x.beginPath(); x.arc(cx - 12 * s + i * 7 * s, cy + 19 * s + o, 1.8 * s, 0, P * 2); x.fill() } }
  if (sky === 'storm' && t % 2400 < 160) { x.fillStyle = '#ffe66e'; x.beginPath(); x.moveTo(cx, cy + 12 * s); x.lineTo(cx - 6 * s, cy + 24 * s); x.lineTo(cx, cy + 22 * s); x.lineTo(cx - 3 * s, cy + 32 * s); x.lineTo(cx + 6 * s, cy + 18 * s); x.lineTo(cx, cy + 20 * s); x.fill() }
  if (sky === 'fog') { x.strokeStyle = 'rgba(255,255,255,.8)'; x.lineWidth = 3 * s; for (let i = 0; i < 3; i++) { x.beginPath(); x.moveTo(cx - 16 * s, cy + 18 * s + i * 6 * s); x.lineTo(cx + 18 * s, cy + 18 * s + i * 6 * s); x.stroke() } }
}
const pad2 = (n: number) => String(n).padStart(2, '0')
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

// ---------------------------------------------------------------- channel 1: the weather
export function drawWeather(x: C, w: number, h: number, t: number, wx: Weather | null) {
  const g = x.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#1b3a8a'); g.addColorStop(1, '#0b1640'); x.fillStyle = g; x.fillRect(0, 0, w, h)
  x.fillStyle = '#ff7a1a'; x.fillRect(0, 0, w, 22)
  x.fillStyle = '#fff'; x.font = 'bold 13px sans-serif'; x.textAlign = 'left'; x.fillText('ZeeT WEATHER', 8, 15)
  const d = new Date(), hr = d.getHours() % 12 || 12
  x.textAlign = 'right'; x.font = 'bold 12px sans-serif'; x.fillText(`${DAYS[d.getDay()]} ${d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}`, w - 8, 15)
  // the local time, big
  x.textAlign = 'left'; x.font = 'bold 34px sans-serif'; x.fillText(`${hr}:${pad2(d.getMinutes())}`, 12, 62)
  x.font = 'bold 13px sans-serif'; x.fillStyle = '#9ff7ff'; x.fillText(`${d.getHours() < 12 ? 'AM' : 'PM'} · ${pad2(d.getSeconds())}s`, 14, 78)
  if (!wx) {
    skyIcon(x, d.getHours() >= 7 && d.getHours() < 19 ? 'partly' : 'cloudy', w - 60, 52, 1.1, t)
    x.fillStyle = '#fff'; x.font = '12px sans-serif'; x.fillText('Want your real weather?', 12, 112)
    x.fillStyle = '#ffd36e'; x.fillText('Open the TV remote, tap "Use my location".', 12, 130)
  } else {
    const sky = skyOf(wx.code)
    skyIcon(x, sky, w - 120, 50, 1.2, t)
    x.textAlign = 'right'; x.fillStyle = '#fff'; x.font = 'bold 30px sans-serif'; x.fillText(deg(wx.temp), w - 10, 58)
    x.font = '12px sans-serif'; x.fillStyle = '#cfe2ff'; x.fillText(`${SKY_WORDS[sky]} · H ${deg(wx.hi)} L ${deg(wx.lo)}`, w - 10, 76)
    x.fillText(`Wind ${Math.round(wx.wind)} km/h`, w - 10, 90)
    // the next few days
    const n = Math.min(5, wx.days.length), cw = (w - 16) / n
    x.textAlign = 'center'
    wx.days.slice(0, n).forEach((dd, i) => {
      const cx = 8 + cw * i + cw / 2
      x.fillStyle = 'rgba(255,255,255,.1)'; x.fillRect(8 + cw * i + 2, 98, cw - 4, 58)
      x.fillStyle = '#fff'; x.font = 'bold 11px sans-serif'; x.fillText(i === 0 ? 'Today' : DAYS[new Date(dd.date + 'T12:00').getDay()], cx, 111)
      skyIcon(x, skyOf(dd.code), cx, 126, 0.45, t)
      x.font = '10px sans-serif'; x.fillText(`${deg(dd.hi).replace(/[CF]$/, '')}/${deg(dd.lo).replace(/[CF]$/, '')}`, cx, 151)
    })
  }
  // the ticker
  x.fillStyle = '#ff4fa3'; x.fillRect(0, h - 18, w, 18)
  x.fillStyle = '#fff'; x.font = 'bold 11px sans-serif'; x.textAlign = 'left'
  const msg = wx ? `Your local forecast · ${SKY_WORDS[skyOf(wx.code)]} right now · Stay hydrated · ZeeT Weather, all day every day ·  ` : 'ZeeT Weather · Local time, all day every day · Share your location for the real forecast ·  '
  const mw = x.measureText(msg).width, off = (t / 25) % mw
  x.fillText(msg + msg + msg, -off, h - 5)
}

// ---------------------------------------------------------------- the game console
export const GAMES = [
  { name: 'Laser Squad', color: '#ff4fa3', blurb: 'Arena laser tag' },
  { name: 'Block Island', color: '#2bb85a', blurb: 'Build anything' },
  { name: 'Kart Dash', color: '#ffd36e', blurb: 'Drift to win' },
] as const
/** game = which one it picked, since = when it turned the console on (ms) */
export function drawConsole(x: C, w: number, h: number, t: number, game: number, since: number) {
  const el = t - since
  if (el < 1800) return boot(x, w, h, el)
  if (el < 6500) return home(x, w, h, t, game, el - 1800)
  if (el < 8000) return splash(x, w, h, game, el - 6500)
  const gt = el - 8000
  if (game === 0) laser(x, w, h, gt)
  else if (game === 1) blocks(x, w, h, gt)
  else kart(x, w, h, gt)
}
function boot(x: C, w: number, h: number, el: number) {
  x.fillStyle = '#05040a'; x.fillRect(0, 0, w, h)
  const a = Math.min(1, el / 700)
  x.globalAlpha = a; x.strokeStyle = '#b026ff'; x.lineWidth = 4
  x.beginPath(); x.arc(w / 2, h / 2 - 8, 22, -P / 2, -P / 2 + P * 2 * Math.min(1, el / 1400)); x.stroke()
  x.fillStyle = '#fff'; x.font = 'bold 14px sans-serif'; x.textAlign = 'center'; x.fillText('ZeeT Station', w / 2, h / 2 + 36)
  x.globalAlpha = 1
}
function home(x: C, w: number, h: number, t: number, game: number, el: number) {
  const g = x.createLinearGradient(0, 0, w, h); g.addColorStop(0, '#1a0f3a'); g.addColorStop(1, '#0a2a4a'); x.fillStyle = g; x.fillRect(0, 0, w, h)
  // soft waves in the background
  x.strokeStyle = 'rgba(159,247,255,.15)'; x.lineWidth = 2
  for (let k = 0; k < 3; k++) { x.beginPath(); for (let i = 0; i <= w; i += 8) x.lineTo(i, h * 0.72 + Math.sin(i / 40 + t / 900 + k) * 8 + k * 9); x.stroke() }
  x.fillStyle = '#fff'; x.font = 'bold 11px sans-serif'; x.textAlign = 'left'; x.fillText('ZeeT Station', 10, 16)
  const d = new Date(); x.textAlign = 'right'; x.fillText(`${d.getHours() % 12 || 12}:${pad2(d.getMinutes())}`, w - 10, 16)
  // the cursor walks over to the game it wants
  const sel = Math.min(game, Math.floor(el / 1100))
  const tw = 72, th = 72, gap = 12, x0 = 14
  GAMES.forEach((gm, i) => {
    const on = i === sel, bx = x0 + i * (tw + gap), by = on ? 32 : 38, s = on ? 1.08 : 1
    x.save(); x.translate(bx + tw / 2, by + th / 2); x.scale(s, s)
    x.fillStyle = gm.color; x.fillRect(-tw / 2, -th / 2, tw, th)
    x.fillStyle = 'rgba(0,0,0,.25)'; x.fillRect(-tw / 2, th / 2 - 18, tw, 18)
    x.fillStyle = '#fff'; x.font = 'bold 9px sans-serif'; x.textAlign = 'center'; x.fillText(gm.name, 0, th / 2 - 6)
    gameArt(x, i, 0, -8)
    if (on) { x.strokeStyle = '#fff'; x.lineWidth = 3; x.strokeRect(-tw / 2 - 3, -th / 2 - 3, tw + 6, th + 6) }
    x.restore()
  })
  // a fourth tile: the store
  x.fillStyle = 'rgba(255,255,255,.12)'; x.fillRect(x0 + 3 * (tw + gap), 38, 40, th)
  x.fillStyle = '#fff'; x.font = 'bold 9px sans-serif'; x.textAlign = 'left'
  x.fillText(GAMES[sel].name, 14, 130); x.font = '9px sans-serif'; x.fillStyle = '#cfe2ff'; x.fillText(GAMES[sel].blurb + ' · Press X to play', 14, 144)
  if (el > 3600) { x.fillStyle = '#fff'; x.beginPath(); x.arc(w - 26, h - 22, 9, 0, P * 2); x.fill(); x.fillStyle = '#1a0f3a'; x.font = 'bold 11px sans-serif'; x.textAlign = 'center'; x.fillText('X', w - 26, h - 18) }
}
function gameArt(x: C, i: number, cx: number, cy: number) {
  if (i === 0) { x.strokeStyle = '#fff'; x.lineWidth = 2; x.beginPath(); x.arc(cx, cy, 12, 0, P * 2); x.moveTo(cx - 18, cy); x.lineTo(cx + 18, cy); x.moveTo(cx, cy - 18); x.lineTo(cx, cy + 18); x.stroke() }
  else if (i === 1) { const c = ['#7a5538', '#2bb85a', '#8a8f99']; for (let r = 0; r < 3; r++) for (let k = 0; k < 3; k++) { x.fillStyle = c[(r + k) % 3]; x.fillRect(cx - 15 + k * 10, cy - 15 + r * 10, 9, 9) } }
  else { x.fillStyle = '#ff4fa3'; x.fillRect(cx - 14, cy - 4, 28, 10); x.fillStyle = '#18141f'; x.beginPath(); x.arc(cx - 8, cy + 8, 5, 0, P * 2); x.arc(cx + 8, cy + 8, 5, 0, P * 2); x.fill() }
}
function splash(x: C, w: number, h: number, game: number, el: number) {
  const gm = GAMES[game]
  x.fillStyle = gm.color; x.fillRect(0, 0, w, h)
  x.save(); x.translate(w / 2, h / 2 - 14); const s = 1.6 + Math.min(1, el / 600) * 0.6; x.scale(s, s); gameArt(x, game, 0, 0); x.restore()
  x.fillStyle = '#fff'; x.font = 'bold 22px sans-serif'; x.textAlign = 'center'; x.fillText(gm.name.toUpperCase(), w / 2, h / 2 + 40)
  x.fillStyle = 'rgba(255,255,255,.8)'; x.fillRect(w / 2 - 50, h - 22, 100 * Math.min(1, el / 1400), 4)
}
// --- Laser Squad: tag the drones in the arena before they tag you
function laser(x: C, w: number, h: number, t: number) {
  const hz = h * 0.45
  x.fillStyle = '#0d0820'; x.fillRect(0, 0, w, hz)
  x.fillStyle = '#1a1040'; for (let i = 0; i < 8; i++) { const bx = sr(i) * w, bh = 20 + sr(i + 9) * 40; x.fillRect(bx, hz - bh, 26, bh) }
  x.fillStyle = '#140a2a'; x.fillRect(0, hz, w, h - hz)
  x.strokeStyle = 'rgba(255,79,163,.45)'; x.lineWidth = 1
  for (let i = -8; i <= 8; i++) { x.beginPath(); x.moveTo(w / 2 + i * 12, hz); x.lineTo(w / 2 + i * 90, h); x.stroke() }
  const sway = Math.sin(t / 900) * 30
  for (let j = 0; j < 8; j++) { const z = ((j / 8 + t / 4000) % 1); const y = hz + (h - hz) * z * z; x.beginPath(); x.moveTo(0, y); x.lineTo(w, y); x.stroke() }
  // drones bob around; the crosshair slides onto one, zap, it pops, the next one shows up
  const k = Math.floor(t / 1600), u = (t % 1600) / 1600
  const tx = w * (0.2 + sr(k) * 0.6) + sway, ty = hz - 20 + sr(k + 3) * 40
  for (let i = 0; i < 3; i++) {
    const dx = w * (0.15 + sr(k * 3 + i + 7) * 0.7) + sway + Math.sin(t / 400 + i) * 6, dy = hz - 10 + sr(k * 5 + i) * 30 + Math.sin(t / 300 + i) * 4
    drone(x, dx, dy, 0.8, '#9ff7ff')
  }
  if (u < 0.75) drone(x, tx, ty, 1.1, '#ffd36e')
  const cx = w / 2 + (tx - w / 2) * Math.min(1, u / 0.5), cy = h * 0.5 + (ty - h * 0.5) * Math.min(1, u / 0.5)
  if (u > 0.5 && u < 0.62) { x.strokeStyle = '#ff4fa3'; x.lineWidth = 3; x.beginPath(); x.moveTo(w * 0.72, h); x.lineTo(cx, cy); x.stroke() }
  if (u > 0.6 && u < 0.85) { x.fillStyle = '#fff'; for (let i = 0; i < 10; i++) { const a = i / 10 * P * 2, r = (u - 0.6) * 120; x.fillRect(tx + Math.cos(a) * r, ty + Math.sin(a) * r, 3, 3) } }
  x.strokeStyle = '#fff'; x.lineWidth = 2; x.beginPath(); x.arc(cx, cy, 9, 0, P * 2); x.moveTo(cx - 14, cy); x.lineTo(cx - 5, cy); x.moveTo(cx + 5, cy); x.lineTo(cx + 14, cy); x.moveTo(cx, cy - 14); x.lineTo(cx, cy - 5); x.moveTo(cx, cy + 5); x.lineTo(cx, cy + 14); x.stroke()
  // the tag blaster
  x.fillStyle = '#b026ff'; x.beginPath(); x.moveTo(w * 0.62, h); x.lineTo(w * 0.7, h - 34); x.lineTo(w * 0.8, h - 30); x.lineTo(w * 0.84, h); x.fill()
  x.fillStyle = '#9ff7ff'; x.fillRect(w * 0.7, h - 34, 8, 4)
  hud(x, w, `TAGS ${k}`, `ROUND ${1 + Math.floor(k / 8)}`, '#ff4fa3')
}
function drone(x: C, cx: number, cy: number, s: number, col: string) {
  x.fillStyle = '#2a2234'; x.fillRect(cx - 12 * s, cy - 3 * s, 24 * s, 6 * s)
  x.fillStyle = col; x.beginPath(); x.arc(cx, cy, 6 * s, 0, P * 2); x.fill()
  x.fillStyle = 'rgba(255,255,255,.5)'; x.fillRect(cx - 15 * s, cy - 6 * s, 8 * s, 2 * s); x.fillRect(cx + 7 * s, cy - 6 * s, 8 * s, 2 * s)
}
function hud(x: C, w: number, a: string, b: string, col: string) {
  x.fillStyle = 'rgba(0,0,0,.45)'; x.fillRect(0, 0, w, 16)
  x.fillStyle = col; x.font = 'bold 10px monospace'; x.textAlign = 'left'; x.fillText(a, 6, 12); x.textAlign = 'right'; x.fillText(b, w - 6, 12)
}
// --- Block Island: a little builder stacks a house, block by block
function blocks(x: C, w: number, h: number, t: number) {
  const sky = x.createLinearGradient(0, 0, 0, h); sky.addColorStop(0, '#6fb8ff'); sky.addColorStop(1, '#cfeaff'); x.fillStyle = sky; x.fillRect(0, 0, w, h)
  x.fillStyle = '#fff6c9'; x.fillRect(w - 50, 20, 20, 20)
  for (let i = 0; i < 3; i++) { x.fillStyle = 'rgba(255,255,255,.9)'; const cx = ((i * 120 + t / 60) % (w + 60)) - 40; x.fillRect(cx, 30 + i * 12, 40, 10); x.fillRect(cx + 8, 24 + i * 12, 22, 8) }
  const B = 12, cols = Math.ceil(w / B), base = h - 30
  const groundH = (i: number) => Math.floor(2 + Math.sin(i / 4) * 1.5 + sr(i) * 1.2)
  for (let i = 0; i < cols; i++) {
    const gh = groundH(i)
    for (let r = 0; r < gh + 2; r++) {
      const y = base - (r - 2) * B
      x.fillStyle = r === gh + 1 ? '#2bb85a' : r > gh - 1 ? '#7a5538' : '#8a8f99'
      x.fillRect(i * B, y, B - 1, B - 1)
    }
  }
  // the house goes up one block every 0.7 s, then starts over
  const plan: [number, number, string][] = []
  const hx = 11, top = (i: number) => base - (groundH(i) + 1 - 2) * B - B
  for (let r = 0; r < 4; r++) for (let c = 0; c < 6; c++) if (!(r < 2 && c === 2)) plan.push([hx + c, r, r === 2 && (c === 1 || c === 4) ? '#9ff7ff' : '#c98a4a'])
  for (let c = -1; c < 7; c++) plan.push([hx + c, 4, '#d9542b'])
  for (let c = 1; c < 5; c++) plan.push([hx + c, 5, '#d9542b'])
  const n = Math.floor(t / 700) % (plan.length + 6)
  const groundTop = Math.min(...[hx - 1, hx, hx + 6].map(top))
  plan.slice(0, n).forEach(([c, r, col]) => { x.fillStyle = col; x.fillRect(c * B, groundTop - r * B, B - 1, B - 1) })
  // the builder walks to the next block
  const next = plan[Math.min(n, plan.length - 1)], px = (next[0] - 1.5) * B + Math.sin(t / 120) * 1.5
  const py = groundTop - 2 * B + (n % 2 ? -3 : 0)
  x.fillStyle = '#ffd36e'; x.fillRect(px, py, 8, 8)
  x.fillStyle = '#3a6ee8'; x.fillRect(px, py + 8, 8, 10)
  x.fillStyle = '#5b3f9e'; x.fillRect(px, py + 18, 3, 6); x.fillRect(px + 5, py + 18, 3, 6)
  x.fillStyle = '#18141f'; x.fillRect(px + 5, py + 2, 2, 2)
  hud(x, w, `BLOCKS ${Math.min(n, plan.length)}`, 'CREATIVE', '#18141f')
}
// --- Kart Dash: twisty road, rival karts, laps
function kart(x: C, w: number, h: number, t: number) {
  const hz = h * 0.42
  const sky = x.createLinearGradient(0, 0, 0, hz); sky.addColorStop(0, '#ff8a5c'); sky.addColorStop(1, '#ffd36e'); x.fillStyle = sky; x.fillRect(0, 0, w, hz)
  const curve = (z: number) => Math.sin(t / 2200 + z * 2.2) * 0.9 + Math.sin(t / 900) * 0.15
  x.fillStyle = '#5b3f9e'; for (let i = 0; i < 6; i++) { const mx = ((i * 70 - curve(0) * 30) % (w + 80) + w + 80) % (w + 80) - 40; x.beginPath(); x.moveTo(mx - 40, hz); x.lineTo(mx, hz - 28 - (i % 3) * 8); x.lineTo(mx + 40, hz); x.fill() }
  const lines = 60
  for (let i = lines; i > 0; i--) {
    const z = i / lines, y = hz + (h - hz) * (1 - z) ** 1.6, y2 = hz + (h - hz) * (1 - (i - 1) / lines) ** 1.6
    const half = (1 - z) * w * 0.55 + 6, cx = w / 2 + curve(z) * (z * z) * w * 0.6
    const stripe = Math.floor(z * 30 - t / 60) % 2 === 0
    x.fillStyle = stripe ? '#2bb85a' : '#249c4c'; x.fillRect(0, y, w, y2 - y + 1)
    x.fillStyle = stripe ? '#ffffff' : '#ff4fa3'; x.fillRect(cx - half - 6, y, half * 2 + 12, y2 - y + 1)
    x.fillStyle = '#4a4458'; x.fillRect(cx - half, y, half * 2, y2 - y + 1)
    if (stripe) { x.fillStyle = '#ffd36e'; x.fillRect(cx - 1.5, y, 3, y2 - y + 1) }
  }
  // a rival ahead
  const rz = 0.55 + Math.sin(t / 1700) * 0.2, ry = hz + (h - hz) * (1 - rz) ** 1.6, rx = w / 2 + curve(rz) * rz * rz * w * 0.6 + Math.sin(t / 800) * 10, rs = (1 - rz) * 1.4 + 0.3
  kartSprite(x, rx, ry, rs, '#3a6ee8')
  kartSprite(x, w / 2 - curve(0.05) * 12, h - 16, 1.6, '#ff4fa3')
  hud(x, w, `LAP ${1 + Math.floor(t / 20000) % 3}/3`, `${120 + Math.floor(Math.sin(t / 700) * 12)} KM/H  P${t % 9000 < 4500 ? 2 : 1}`, '#fff')
}
function kartSprite(x: C, cx: number, cy: number, s: number, col: string) {
  x.fillStyle = '#18141f'; x.fillRect(cx - 12 * s, cy - 3 * s, 6 * s, 6 * s); x.fillRect(cx + 6 * s, cy - 3 * s, 6 * s, 6 * s)
  x.fillStyle = col; x.fillRect(cx - 9 * s, cy - 8 * s, 18 * s, 9 * s)
  x.fillStyle = '#ffd36e'; x.beginPath(); x.arc(cx, cy - 11 * s, 4 * s, 0, P * 2); x.fill()
}

// ---------------------------------------------------------------- the sky outside the window
type Key = [number, string, string]
const SKY_KEYS: Key[] = [[0, '#070516', '#1e1440'], [5, '#141036', '#4a2f6e'], [6.5, '#5b78c9', '#ffb88a'], [9, '#4f9eff', '#c9e6ff'], [16, '#4aa3ff', '#bfe3ff'], [18.5, '#3b2a6e', '#ff8a5c'], [20, '#170f3a', '#5a2a8a'], [24, '#070516', '#1e1440']]
const hexMix = (a: string, b: string, u: number) => {
  const A = parseInt(a.slice(1), 16), Bn = parseInt(b.slice(1), 16)
  const ch = (s: number) => Math.round(((A >> s) & 255) * (1 - u) + ((Bn >> s) & 255) * u)
  return `rgb(${ch(16)},${ch(8)},${ch(0)})`
}
const grey = (c: string, u: number) => { const m = c.match(/\d+/g)!.map(Number); const g = (m[0] + m[1] + m[2]) / 3; return `rgb(${m.map((v) => Math.round(v * (1 - u) + g * u)).join(',')})` }
/** hour = 0..24 with minutes, t = ms (for drifting) */
export function drawSky(x: C, w: number, h: number, hour: number, t: number, wx: Weather | null) {
  const sky: Sky = wx ? skyOf(wx.code) : 'partly'
  const cover = wx ? wx.cloud / 100 : 0.35
  let i = 0; while (i < SKY_KEYS.length - 2 && hour >= SKY_KEYS[i + 1][0]) i++
  const [h0, t0, b0] = SKY_KEYS[i], [h1, t1, b1] = SKY_KEYS[i + 1], u = (hour - h0) / (h1 - h0)
  const dull = sky === 'cloudy' || sky === 'rain' || sky === 'storm' || sky === 'fog' ? 0.55 : sky === 'snow' ? 0.4 : 0
  const g = x.createLinearGradient(0, 0, 0, h); g.addColorStop(0, grey(hexMix(t0, t1, u), dull)); g.addColorStop(1, grey(hexMix(b0, b1, u), dull)); x.fillStyle = g; x.fillRect(0, 0, w, h)
  const dark = hour < 5.5 || hour > 20 ? 1 : hour < 6.5 ? (6.5 - hour) : hour > 19 ? (hour - 19) : 0
  // stars
  if (dark > 0) { x.fillStyle = '#fff'; for (let k = 0; k < 60; k++) { x.globalAlpha = dark * (1 - cover) * (0.4 + 0.6 * Math.abs(Math.sin(t / 900 + k))); x.fillRect(sr(k) * w, sr(k + 99) * h * 0.7, 1.5, 1.5) } x.globalAlpha = 1 }
  // the sun by day, the moon by night, moving along an arc
  const arc = (p: number) => ({ x: w * (0.08 + 0.84 * p), y: h * (0.82 - 0.66 * Math.sin(P * p)) })
  if (hour >= 6 && hour <= 19.5) {
    const s = arc((hour - 6) / 13.5), low = Math.abs(hour - 12.75) / 6.75
    x.globalAlpha = 1 - cover * 0.7
    const sg = x.createRadialGradient(s.x, s.y, 2, s.x, s.y, 34); sg.addColorStop(0, 'rgba(255,240,180,.9)'); sg.addColorStop(1, 'rgba(255,200,120,0)'); x.fillStyle = sg; x.fillRect(s.x - 34, s.y - 34, 68, 68)
    x.fillStyle = low > 0.8 ? '#ffb070' : '#fff6c9'; x.beginPath(); x.arc(s.x, s.y, 13, 0, P * 2); x.fill(); x.globalAlpha = 1
  } else {
    const m = arc(((hour + 4.5) % 24) / 10.5)
    x.globalAlpha = 1 - cover * 0.6; x.fillStyle = '#fff3c4'; x.beginPath(); x.arc(m.x, m.y, 11, 0, P * 2); x.fill()
    x.fillStyle = grey(hexMix(t0, t1, u), dull); x.beginPath(); x.arc(m.x + 5, m.y - 3, 10, 0, P * 2); x.fill(); x.globalAlpha = 1
  }
  // clouds drift with the wind
  const nC = Math.round(1 + cover * 7), speed = 0.004 + (wx ? wx.wind : 8) * 0.0006
  const cc = dark > 0.5 ? 'rgba(80,80,110,.85)' : sky === 'storm' ? 'rgba(90,94,115,.95)' : sky === 'rain' || sky === 'cloudy' ? 'rgba(200,205,220,.92)' : 'rgba(255,255,255,.92)'
  for (let k = 0; k < nC; k++) { const cx = ((sr(k + 3) * w + t * speed * (0.6 + sr(k) * 0.8)) % (w + 90)) - 70, cy = 12 + sr(k + 50) * h * 0.4; cloud(x, cx, cy, 0.9 + sr(k + 7) * 0.9, cc) }
  if (sky === 'fog') { x.fillStyle = 'rgba(220,225,235,.45)'; x.fillRect(0, h * 0.35, w, h * 0.65) }
  // birds when it's nice out
  if (dark < 0.3 && (sky === 'clear' || sky === 'partly' || sky === 'cloudy')) {
    x.strokeStyle = 'rgba(30,25,45,.8)'; x.lineWidth = 1.5
    for (let k = 0; k < 3; k++) {
      const bx = ((t / 40 + k * 70 + sr(Math.floor(t / 60000)) * 300) % (w + 60)) - 30, by = 30 + k * 9 + Math.sin(t / 700 + k) * 4, f = Math.sin(t / 110 + k) * 3
      x.beginPath(); x.moveTo(bx - 6, by - f); x.lineTo(bx, by); x.lineTo(bx + 6, by - f); x.stroke()
    }
  }
  // the town
  for (let k = 0; k < 10; k++) {
    const bw = 18 + sr(k + 20) * 18, bh = 24 + sr(k + 40) * 56, bx = k * (w / 9.5)
    x.fillStyle = dark > 0.5 ? '#140c26' : grey('rgb(74,92,128)', dull * 0.5); x.fillRect(bx, h - bh, bw, bh)
    if (dark > 0.2) { x.fillStyle = '#ffd36e'; for (let j = 0; j < 6; j++) if (sr(k * 10 + j) > 0.45) x.fillRect(bx + 3 + (j % 2) * 8, h - bh + 6 + Math.floor(j / 2) * 10, 3, 4) }
  }
  // rain, snow, lightning
  if (sky === 'rain' || sky === 'storm') { x.strokeStyle = 'rgba(180,210,255,.7)'; x.lineWidth = 1; for (let k = 0; k < 50; k++) { const rx = (sr(k) * w + t / 30) % w, ry = (sr(k + 1) * h + t / 3) % h; x.beginPath(); x.moveTo(rx, ry); x.lineTo(rx - 2, ry + 7); x.stroke() } }
  if (sky === 'snow') { x.fillStyle = '#fff'; for (let k = 0; k < 45; k++) { const sx = (sr(k) * w + Math.sin(t / 900 + k) * 8) % w, sy = (sr(k + 1) * h + t / 25) % h; x.beginPath(); x.arc(sx, sy, 1.6, 0, P * 2); x.fill() } }
  if (sky === 'storm' && t % 5200 < 120) { x.fillStyle = 'rgba(255,255,240,.6)'; x.fillRect(0, 0, w, h) }
}
