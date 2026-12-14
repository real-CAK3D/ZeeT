// v0.30.1 layout fixes on a phone screen: holo shine button in the card's lower left, ZeeT Bot's bubble tail
// points at him wherever he is, the profile header buttons don't overlap, the map card text isn't squeezed.
// No SQL handshake. Run: node tests/v30_1.mjs
import { chromium } from 'playwright'
import { createServer } from 'vite'
import { mkdirSync } from 'node:fs'
import { passSignup } from './signup.mjs'

const PORT = 5214
const SHOTS = 'G:/ZeeT-work/v30_1'
mkdirSync(SHOTS, { recursive: true })
const server = await createServer({ root: 'G:/ZeeT', server: { port: PORT, strictPort: true, host: '127.0.0.1' }, logLevel: 'error' })
await server.listen()
const BASE = `http://127.0.0.1:${PORT}`
const browser = await chromium.launch()
let fails = 0
const ok = (name, pass, extra = '') => { if (!pass) fails++; console.log((pass ? 'PASS ' : 'FAIL ') + name + (extra ? ' - ' + extra : '')) }
const errors = []
const box = (l) => l.first().boundingBox()
const overlap = (a, b) => !!a && !!b && a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height

const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true })
await ctx.addInitScript(() => localStorage.setItem('zeet:tour-done', '1'))
const P = await ctx.newPage()
P.on('pageerror', (e) => { errors.push(e.message); console.log('[pageerror]', e.message) })
try {
  await P.goto(BASE)
  await P.getByRole('button', { name: "Let's go" }).click({ timeout: 30000 })
  await P.locator('.legalbox').evaluate((el) => (el.scrollTop = el.scrollHeight))
  await P.locator('.legalcheck [role=checkbox]').check()
  await P.getByRole('button', { name: 'I agree' }).click()
  await P.getByPlaceholder('Your name').fill('Layout')
  await P.locator('input.in').nth(1).fill('t_v301' + Math.floor(Math.random() * 1e6))
  await passSignup(P)
  await P.getByRole('button', { name: 'Next' }).click()
  await P.getByRole('button', { name: 'Pull up', exact: true }).click()
  await P.getByText("Who's around").waitFor({ timeout: 15000 })
  const id = await P.evaluate(async () => (await import('/src/lib/app.ts')).app.get().userId)
  console.log('ME=' + id)

  // ---------- profile header buttons ----------
  await P.evaluate(async (u) => { const { app } = await import('/src/lib/app.ts'); app.set({ me: { ...app.get().me, header_url: u + '/logo.jpg' }, tab: 'settings' }) }, BASE)
  const change = P.getByText('Change header'), adjust = P.getByRole('button', { name: /Adjust header/ })
  await change.first().waitFor({ timeout: 15000 })
  await P.waitForTimeout(1500)
  await P.evaluate(async (u) => { const { app } = await import('/src/lib/app.ts'); app.set({ me: { ...app.get().me, header_url: u + '/logo.jpg' } }) }, BASE)
  await P.waitForTimeout(800)
  await P.screenshot({ path: SHOTS + '/0-settings.png' })
  console.log('me.header_url=', await P.evaluate(async () => (await import('/src/lib/app.ts')).app.get().me?.header_url))
  await adjust.first().scrollIntoViewIfNeeded({ timeout: 8000 })
  await P.waitForTimeout(600)
  ok('Change header and Adjust header don’t overlap', !overlap(await box(change), await box(adjust)), J([await box(change), await box(adjust)]))
  ok('…and the buttons sit below the header picture', !overlap(await box(P.locator('.imged-header')), await box(adjust)))
  await P.locator('.imged').first().screenshot({ path: SHOTS + '/1-header-buttons.png' })

  // ---------- holo shine button: lower left of the card ----------
  await P.evaluate(async (u) => { const { openProfile } = await import('/src/ui/kit.tsx'); openProfile(u) }, id)
  const shine = P.getByRole('button', { name: /holo shine/ })
  await shine.first().waitFor({ timeout: 15000 })
  await shine.first().scrollIntoViewIfNeeded(); await P.waitForTimeout(800)
  const sb = await box(shine), card = await box(P.locator('.pcard-outer'))
  ok('holo shine sits at the lower left of the card', !!sb && !!card && sb.x - card.x < 40 && card.y + card.height - (sb.y + sb.height) < 40, J({ sb, card }))
  const flip = await box(P.locator('.pc-flip').first())
  ok('…without covering the flip button', !overlap(sb, flip), J({ sb, flip }))
  await P.screenshot({ path: SHOTS + '/2-card-holo-button.png' })
  await P.keyboard.press('Escape'); await P.waitForTimeout(600)

  // ---------- ZeeT Bot's bubble tail ----------
  const tail = async (pos, name) => {
    await P.evaluate((p) => { localStorage.setItem('zeet:helper-pos', JSON.stringify(p)) }, pos)
    await P.reload(); await P.getByText("Who's around").waitFor({ timeout: 20000 }).catch(() => {})
    await P.waitForTimeout(2500)
    await P.evaluate(async () => { const { helperSay } = await import('/src/ui/Helper.tsx'); helperSay({ text: 'Where does my bubble point? Right at me.', ms: 20000 }) })
    await P.waitForTimeout(1500)
    const r = await P.evaluate(() => {
      const b = document.querySelector('.helper-bubble'), me = document.querySelector('.helper-me')
      if (!b || !me) return null
      const bb = b.getBoundingClientRect(), mb = me.getBoundingClientRect(), a = getComputedStyle(b, '::after')
      const tx = a.left !== 'auto' ? bb.left + parseFloat(a.left) + 8 : bb.right - parseFloat(a.right) - 8
      return { bw: bb.width, tailX: tx, headX: mb.left + mb.width / 2, tailTop: a.transform.startsWith('matrix(-'), bubbleAbove: bb.bottom <= mb.top + 4 }
    })
    await P.screenshot({ path: `${SHOTS}/3-bubble-${name}.png` })
    return r
  }
  let r = await tail({ x: 290, y: 150 }, 'low-right')
  ok('bubble on the right: tail points at his head', !!r && Math.abs(r.tailX - r.headX) < 14 && !r.tailTop && r.bubbleAbove, J(r))
  ok('…and the bubble isn’t squeezed thin', !!r && r.bw > 200, J(r))
  r = await tail({ x: 20, y: 620 }, 'high-left')
  ok('bubble under him when he’s up high: tail on top, at his head', !!r && Math.abs(r.tailX - r.headX) < 14 && r.tailTop && !r.bubbleAbove, J(r))
  r = await tail({ x: 290, y: 620 }, 'high-right')
  ok('up high on the right too', !!r && Math.abs(r.tailX - r.headX) < 14 && r.tailTop, J(r))
  await P.evaluate(() => localStorage.removeItem('zeet:helper-pos'))

  // ---------- the map card ----------
  await P.reload(); await P.getByText("Who's around").waitFor({ timeout: 20000 }).catch(() => {})
  await P.evaluate(async () => { const { openGangMap } = await import('/src/lib/gangmap.ts'); openGangMap() })
  const txt = P.locator('.gmap-bottom .grow')
  if (await txt.first().waitFor({ timeout: 15000 }).then(() => true, () => false)) {
    const tb = await box(txt), cb = await box(P.locator('.gmap-bottom'))
    ok('the map card sentence gets the full width', !!tb && !!cb && tb.width > cb.width * 0.7, J({ tb, cb }))
  } else ok('the map card shows up', false)
  await P.waitForTimeout(800)
  await P.screenshot({ path: SHOTS + '/4-map-card.png' })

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
function J(s) { return JSON.stringify(s) }
