// Draws ZeeT Bot's profile banner and sets it (plus the About me text).
//   npm i --no-save @resvg/resvg-js && node --env-file=.env banner.mjs
import { Resvg } from '@resvg/resvg-js'
import { writeFileSync } from 'node:fs'

const W = 1200, H = 480
const dots = Array.from({ length: 70 }, (_, i) => {
  const x = (i * 263) % W, y = (i * 151) % H, r = 1 + (i % 3)
  return `<circle cx="${x}" cy="${y}" r="${r}" fill="#fff" opacity="${0.15 + (i % 5) / 12}"/>`
}).join('')
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
<defs>
  <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#1a0b2e"/><stop offset=".55" stop-color="#3b1675"/><stop offset="1" stop-color="#a970ff"/></linearGradient>
  <radialGradient id="glow" cx=".78" cy=".35" r=".5"><stop offset="0" stop-color="#ff73fa" stop-opacity=".55"/><stop offset="1" stop-color="#ff73fa" stop-opacity="0"/></radialGradient>
  <linearGradient id="txt" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#ffffff"/><stop offset="1" stop-color="#e6d4ff"/></linearGradient>
</defs>
<rect width="${W}" height="${H}" fill="url(#bg)"/>
<rect width="${W}" height="${H}" fill="url(#glow)"/>
${dots}
<g stroke="#ffffff" stroke-opacity=".08" stroke-width="2">${Array.from({ length: 13 }, (_, i) => `<line x1="${i * 100}" y1="${H}" x2="${600 + (i - 6) * 260}" y2="${H * 0.62}"/>`).join('')}</g>
<g transform="translate(860 120)">
  <rect x="0" y="40" width="220" height="170" rx="46" fill="#120720" stroke="#ff73fa" stroke-width="6"/>
  <rect x="96" y="0" width="28" height="44" rx="10" fill="#ff73fa"/><circle cx="110" cy="0" r="18" fill="#ffe38a"/>
  <rect x="34" y="84" width="152" height="80" rx="30" fill="#2a1450"/>
  <circle cx="80" cy="124" r="18" fill="#7ef9ff"/><circle cx="140" cy="124" r="18" fill="#7ef9ff"/>
  <path d="M86 176 q24 18 48 0" stroke="#7ef9ff" stroke-width="7" fill="none" stroke-linecap="round"/>
</g>
<text x="90" y="230" font-family="DejaVu Sans, sans-serif" font-weight="bold" font-size="120" fill="url(#txt)">ZeeT Bot</text>
<text x="96" y="300" font-family="DejaVu Sans, sans-serif" font-size="34" fill="#ffffff" fill-opacity=".85">games · trivia · events · AI</text>
<text x="96" y="380" font-family="DejaVu Sans, sans-serif" font-weight="bold" font-size="34" fill="#ff73fa">zeetchat.vercel.app</text>
</svg>`

const png = new Resvg(svg, { font: { loadSystemFonts: true } }).render().asPng()
writeFileSync('banner.png', png)
const T = process.env.DISCORD_TOKEN
const api = (path, body) => fetch('https://discord.com/api/v10' + path, { method: 'PATCH', headers: { Authorization: 'Bot ' + T, 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
  .then(async (r) => console.log(path, r.status, r.ok ? '' : (await r.text()).slice(0, 300)))
await api('/users/@me', { banner: 'data:image/png;base64,' + png.toString('base64') })
await api('/applications/@me', { description: 'The official bot of ZeeT 💜 Play /trivia, /scramble and /rps, claim /daily, climb the leaderboard, ask me anything in ask-zeet-bot, and link ZeeT to show your game live on your gamer card. zeetchat.vercel.app' })
