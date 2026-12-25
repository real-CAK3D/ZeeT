// Every screen at many phone sizes: nothing may stick out past the screen edge, no page may scroll sideways,
// and no words may be cut off. Screenshots of every screen land in G:/ZeeT-work/sizes/<size>/.
// Run: node tests/sizes.mjs            (all sizes)   node tests/sizes.mjs 320x568   (one size)
import { chromium } from 'playwright'
import { createServer } from 'vite'
import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { passSignup, passAge } from './signup.mjs'

const SIZES = [
  ['320x568', 'small old phone (iPhone SE 1, Galaxy J)'],
  ['300x740', 'narrow cover screen (Fold cover)'],
  ['360x640', 'older Android (Galaxy S8 era)'],
  ['360x780', 'Galaxy S24 / S23'],
  ['375x667', 'iPhone 8 / SE'],
  ['384x832', 'Galaxy S21 Ultra'],
  ['412x915', 'Pixel / big Android'],
  ['430x932', 'iPhone Pro Max'],
  ['673x841', 'Fold inner screen'],
  ['820x1180', 'tablet'],
  ['780x360', 'phone sideways']
].filter(([s]) => !process.argv[2] || process.argv[2].split(',').includes(s))

// second argument: text size in percent (phones let people turn the font up), e.g. node tests/sizes.mjs 360x780 130
const FONT = Number(process.argv[3] || 100)
const OUT = 'G:/ZeeT-work/sizes' + (FONT === 100 ? '' : '-font' + FONT)
const PORT = 5270 // one fixed address, so the shared sign-in works; side-by-side runs use BASE_URL
const server = process.env.BASE_URL ? null : await createServer({ root: 'G:/ZeeT', server: { port: PORT, strictPort: true, host: '127.0.0.1' }, logLevel: 'error' })
await server?.listen()
const BASE = process.env.BASE_URL || `http://127.0.0.1:${PORT}`
const browser = await chromium.launch()
const report = []
const errors = []
let owned = 0

const SETTINGS = ['profile', 'account', 'look', 'av', 'alerts', 'privacy', 'data', 'access', 'keys', 'news', 'zts', 'ideas', 'support', 'about', 'danger']
const VIEWS = [
  ['home', (p) => go(p, 'home')],
  ['feed', (p) => go(p, 'feed')],
  ['rooms', (p) => go(p, 'rooms')],
  ['chats', (p) => go(p, 'chats')],
  ['board', (p) => go(p, 'board')],
  ['gang', (p) => go(p, 'friends')],
  ['progress', (p) => go(p, 'progress')],
  ...[['drip', 'Drip'], ['scratch', 'Scratch-offs'], ['stonks', 'Stonks'], ['market', 'Drip market']].map(([k, l]) => ['shop-' + k, async (p) => { await go(p, 'shop'); await p.getByRole('button', { name: l, exact: true }).first().click({ timeout: 8000 }) }]),
  ...['My badges', 'Recent sales', 'All badges'].map((l) => ['market-' + l.replace(' ', '-').toLowerCase(), (p) => p.getByRole('button', { name: l, exact: true }).first().click({ timeout: 8000 })]),
  ...SETTINGS.map((s) => ['settings-' + s, async (p) => { await go(p, 'settings'); await p.evaluate((s) => window.dispatchEvent(new CustomEvent('zeet:settings-sec', { detail: s })), s) }]),
  ['profile-card', async (p) => { await go(p, 'home'); await p.evaluate(async () => { const { app } = await import('/src/lib/app.ts'); window.dispatchEvent(new CustomEvent('zeet:profile', { detail: app.get().userId })) }) }],
  ['profile-back', async (p) => { const f = p.getByText('Flip or swipe'); if (await f.count()) await f.first().click() }],
  ...['Badges', 'Gifts'].map((l) => ['profile-' + l.toLowerCase(), (p) => p.locator('.pc-back button', { hasText: new RegExp('^' + l) }).first().click({ timeout: 8000 })]),
  ['drops-inbox', async (p) => { await p.keyboard.press('Escape'); await go(p, 'friends'); await p.evaluate(() => window.dispatchEvent(new Event('zeet:drops'))) }],
  ['drop-compose', async (p) => { await p.keyboard.press('Escape'); await p.evaluate(() => window.dispatchEvent(new CustomEvent('zeet:drop', { detail: {} }))) }],
  ['form-coach', async (p) => { await p.keyboard.press('Escape'); await p.evaluate(() => window.dispatchEvent(new Event('zeet:coach'))) }],
  ['search', async (p) => { await p.keyboard.press('Escape'); await go(p, 'home'); const b = p.getByRole('button', { name: /Search/i }); if (await b.count()) await b.first().click() }]
]

async function go(p, tab) {
  await p.evaluate(async (t) => (await import('/src/lib/app.ts')).go(t), tab)
}

// what's broken on the screen right now
const CHECK = () => {
  const W = innerWidth
  const out = { pageScroll: Math.max(0, document.scrollingElement.scrollWidth - W), stickOut: [], cut: [] }
  const name = (e) => (e.tagName.toLowerCase() + (e.className && typeof e.className === 'string' ? '.' + e.className.trim().split(/\s+/).slice(0, 2).join('.') : '')) + ' "' + (e.textContent || e.getAttribute('aria-label') || '').trim().replace(/\s+/g, ' ').slice(0, 28) + '"'
  const clips = (e) => { for (let a = e.parentElement; a && a !== document.body; a = a.parentElement) { const s = getComputedStyle(a); if (/(auto|scroll|hidden|clip)/.test(s.overflowX)) return a } return null }
  for (const e of document.querySelectorAll('body *')) {
    const s = getComputedStyle(e)
    if (s.display === 'none' || s.visibility === 'hidden' || +s.opacity === 0) continue
    const r = e.getBoundingClientRect()
    if (r.width < 2 || r.height < 2 || r.bottom < 0 || r.top > innerHeight * 3) continue
    if (e.closest('canvas, svg, .leaflet-container, .toast, [aria-hidden=true], .pose-stage, .fx, .particles')) continue
    // sticks out past the screen edge, and nothing scrolls or clips it on purpose
    if ((r.right > W + 1 || r.left < -1) && !clips(e) && s.position !== 'fixed') {
      if (![...e.children].some((c) => { const q = c.getBoundingClientRect(); return q.right > W + 1 || q.left < -1 })) out.stickOut.push(name(e) + ` [${Math.round(r.left)}..${Math.round(r.right)}]`)
    }
    // words cut off: text that doesn't fit its box, without a "…" on purpose
    const leafText = [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())
    // squashed: several lines of words in a very narrow column
    if (leafText && e.textContent.trim().split(/\s+/).length >= 4 && r.width < 75 && r.height > 3.6 * parseFloat(s.fontSize)) out.cut.push(name(e) + ` [squashed ${Math.round(r.width)} wide]`)
    if (leafText && s.textOverflow !== 'ellipsis') {
      // measure the words themselves, then see if they spill out of a box that hides overflow (theirs or a parent's)
      const rg = document.createRange(); rg.selectNodeContents(e)
      const t = rg.getBoundingClientRect()
      const by = /(hidden|clip)/.test(s.overflowX) ? e : clips(e)
      // a parent that shortens with "…" is on purpose
      const box = by && getComputedStyle(by).textOverflow !== 'ellipsis' ? by.getBoundingClientRect() : null
      if (box && t.width > 0 && (t.right > box.right + 2 || t.left < box.left - 2)) out.cut.push(name(e) + ` [words ${Math.round(t.left)}..${Math.round(t.right)} box ${Math.round(box.left)}..${Math.round(box.right)}]`)
    }
    if (leafText && s.whiteSpace === 'nowrap' && r.right > W + 1 && !clips(e)) out.cut.push(name(e) + ' [nowrap off screen]')
  }
  out.stickOut = [...new Set(out.stickOut)].slice(0, 8)
  out.cut = [...new Set(out.cut)].slice(0, 8)
  return out
}

// STATE=<file>: share one signed-in test account between sizes (and between runs side by side)
const STATE = process.env.STATE || `${OUT}/state-${PORT}.json`
let signedIn = !!process.env.STATE && existsSync(STATE)
async function newUser(w, h) {
  const ctx = await browser.newContext({ ...(signedIn ? { storageState: STATE } : {}), viewport: { width: w, height: h }, hasTouch: true, isMobile: w < 700, deviceScaleFactor: 2 })
  await ctx.addInitScript(() => {
    localStorage.setItem('zeet:tour-done', '1'); localStorage.setItem('zeet:buddy-met', '1')
    localStorage.setItem('zeet:buddy-tips', JSON.stringify(['home', 'rooms', 'chats', 'friends', 'progress', 'shop', 'settings', 'board', 'admin', 'feed']))
    sessionStorage.setItem('zeet:buddy-hi', '1')
  })
  const page = await ctx.newPage()
  // pretend this account owns badges (real ones from the catalog), so the badge screens aren't empty
  await page.route('**/rest/v1/zt_user_badges*', async (route) => {
    const res = await route.fetch()
    if (route.request().method() !== 'GET') return route.fulfill({ response: res })
    const cat = await page.evaluate(async () => (await import('/src/lib/badges.ts')).badgeCat.get().list).catch(() => [])
    const uid = (route.request().url().match(/user_id=eq\.([0-9a-f-]+)/) || [])[1]
    if (!uid || !cat.length) return route.fulfill({ response: res })
    const own = [...cat.filter((b) => b.tradable).slice(0, 4), ...cat.filter((b) => !b.tradable).slice(0, 3)]
    owned += own.length
    return route.fulfill({ json: own.map((b, i) => ({ user_id: uid, badge_key: b.key, serial: i + 1, via: i ? 'vote' : 'trade', awarded_at: '2026-12-01T00:00:00Z' })) })
  })
  page.on('response', async (r) => { if (r.url().includes('/auth/v1/') && r.status() >= 400) console.log('AUTH', r.status(), (await r.text().catch(() => '')).slice(0, 160)) })
  page.on('pageerror', (e) => errors.push(`${w}x${h}: ${e.message}`))
  page.on('dialog', (d) => d.dismiss())
  await page.goto(BASE)
  if (signedIn) { await page.getByText("Who's around").waitFor({ timeout: 40000 }); return { ctx, page } }
  await page.getByRole('button', { name: "Let's go" }).click({ timeout: 30000 })
  await passAge(page)
  await page.locator('.legalbox').evaluate((el) => (el.scrollTop = el.scrollHeight))
  await page.locator('.legalcheck [role=checkbox]').check()
  await page.getByRole('button', { name: 'I agree' }).click()
  await page.getByPlaceholder('Your name').fill('Sizey McSize')
  await page.locator('input.in').nth(1).fill('t_sz' + Math.floor(Math.random() * 1e6))
  await passSignup(page)
  await page.getByRole('button', { name: 'Next' }).click()
  await page.getByRole('button', { name: 'Pull up', exact: true }).click()
  await page.getByText("Who's around").waitFor({ timeout: 20000 })
  await ctx.storageState({ path: STATE }); signedIn = true
  return { ctx, page }
}

for (const [size, label] of SIZES) {
  const [w, h] = size.split('x').map(Number)
  mkdirSync(`${OUT}/${size}`, { recursive: true })
  let u
  try { u = await newUser(w, h) } catch (e) { await browser.contexts().at(-1)?.pages()[0]?.screenshot({ path: `${OUT}/${size}/signup-stuck.png` }).catch(() => {}); report.push({ size, view: 'signup', err: e.message.split('\n')[0] }); console.log(size, 'signup failed', e.message.split('\n')[0]); continue }
  const { page } = u
  if (FONT !== 100) await page.addStyleTag({ content: `:root, html, body { --scale: ${FONT / 100} !important }` })
  for (const [view, open] of VIEWS) {
    try {
      await open(page)
      await page.waitForTimeout(/^(shop|market)/.test(view) || view === 'feed' ? 1500 : 800)
      const r = await page.evaluate(CHECK)
      await page.screenshot({ path: `${OUT}/${size}/${view}.png`, fullPage: false })
      const bad = r.pageScroll > 1 || r.stickOut.length || r.cut.length
      report.push({ size, label, view, ...r })
      if (bad) console.log(`BAD ${size} ${view}` + (r.pageScroll > 1 ? ` pageScroll=${r.pageScroll}` : '') + (r.stickOut.length ? ` stickOut=${JSON.stringify(r.stickOut)}` : '') + (r.cut.length ? ` cut=${JSON.stringify(r.cut)}` : ''))
    } catch (e) {
      report.push({ size, view, err: e.message.split('\n')[0] })
      console.log(`ERR ${size} ${view}`, e.message.split('\n')[0])
    }
  }
  await u.ctx.close()
  console.log(`done ${size}`)
}
writeFileSync(`${OUT}/report-${SIZES.map(([z]) => z).join('_').slice(0, 60)}.json`, JSON.stringify({ report, errors }, null, 1))
await browser.close()
await server?.close()
const bad = report.filter((r) => r.err || r.pageScroll > 1 || r.stickOut?.length || r.cut?.length)
console.log('pretend badges shown:', owned)
console.log(errors.length ? 'PAGE ERRORS: ' + errors.slice(0, 5).join(' | ') : 'no page errors')
console.log(bad.length ? `${bad.length} screen(s) with problems` : 'ALL PASS')
process.exit(bad.length || errors.length ? 1 : 0)
