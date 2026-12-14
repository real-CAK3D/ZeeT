// Full-app crawl: signs up a fresh test user, then walks every main screen and every
// tab / section chip inside it, at phone and desktop size. For each view it records
// page errors, console errors, failed requests, sideways overflow, things sticking out
// of the screen, broken images, and takes a screenshot.
// Run: node tests/crawl.mjs   (writes G:/ZeeT-work/crawl/*.png and prints a report)
import { chromium, devices } from 'playwright'
import { createServer } from 'vite'
import { mkdirSync } from 'node:fs'
import { passSignup } from './signup.mjs'

const PORT = 5199
const OUT = 'G:/ZeeT-work/crawl'
mkdirSync(OUT, { recursive: true })
const server = await createServer({ root: 'G:/ZeeT', server: { port: PORT, strictPort: true, host: '127.0.0.1' }, logLevel: 'error' })
await server.listen()
const browser = await chromium.launch()
const issues = []
const note = (where, what) => { issues.push(`${where}: ${what}`); console.log(`ISSUE ${where}: ${what}`) }

const TABS = ['home', 'rooms', 'chats', 'board', 'friends', 'progress', 'shop', 'settings']
const IGNORE = /favicon|hot-update|\/@vite|livekit|stun:|turn:|i\.scdn|api\.spotify|steamcommunity|tile\.|basemaps|nominatim|dicebear/i

async function run(label, ctxOpts) {
  const ctx = await browser.newContext(ctxOpts)
  await ctx.addInitScript(() => localStorage.setItem('zeet:tour-done', '1'))
  const page = await ctx.newPage()
  let where = `${label}/signup`
  page.on('pageerror', (e) => note(where, 'page error: ' + e.message.slice(0, 200)))
  page.on('console', (m) => { if (m.type() === 'error' && !IGNORE.test(m.text())) note(where, 'console: ' + m.text().slice(0, 200)) })
  page.on('response', (r) => { if (r.status() >= 400 && !IGNORE.test(r.url())) note(where, `HTTP ${r.status()} ${r.request().method()} ${r.url().replace(/\?.*/, '').slice(-90)}`) })
  page.on('dialog', (d) => d.dismiss())
  const tap = ctxOpts.hasTouch
  const press = (loc) => (tap ? loc.tap({ timeout: 8000 }) : loc.click({ timeout: 8000 }))

  const check = async (name) => {
    where = `${label}/${name}`
    await page.waitForTimeout(700)
    const r = await page.evaluate(() => {
      const W = innerWidth
      const out = []
      const sw = document.scrollingElement.scrollWidth
      if (sw > W + 1) out.push(`page scrolls sideways (${sw}px wide in ${W}px)`)
      for (const el of document.querySelectorAll('body *')) {
        const s = getComputedStyle(el)
        if (s.position === 'fixed' || s.visibility === 'hidden' || s.display === 'none') continue
        const b = el.getBoundingClientRect()
        if (b.width < 4 || b.height < 4) continue
        if (b.right > W + 2 && !el.closest('[style*="overflow"], .hscroll, .tabs, .sectabs-top, .sectabs-sub, .leaflet-container, .marquee, .ticker, .dock')) {
          let p = el.parentElement, clipped = false
          while (p) { const ps = getComputedStyle(p); if (/(auto|scroll|hidden|clip)/.test(ps.overflowX)) { clipped = true; break } p = p.parentElement }
          if (!clipped) out.push(`sticks out right: <${el.tagName.toLowerCase()} class="${String(el.className).slice(0, 50)}"> ${Math.round(b.right)}px`)
        }
      }
      // anything you can tap that sits below the screen with nothing to scroll it into view
      // (the body never scrolls, so a page taller than the screen must scroll itself)
      const H = innerHeight
      for (const el of document.querySelectorAll('button, input, textarea, select, a[href], [role=button]')) {
        if (el.closest('.helper, [aria-hidden="true"], .dock, .nav')) continue
        const b = el.getBoundingClientRect()
        if (b.width < 4 || b.height < 4 || b.bottom <= H + 2) continue
        const cs = getComputedStyle(el); if (cs.visibility === 'hidden' || cs.display === 'none') continue
        let p = el.parentElement, ok = false
        while (p && p !== document.body) {
          const ps = getComputedStyle(p)
          if (/(auto|scroll)/.test(ps.overflowY) && p.scrollHeight > p.clientHeight + 1 && p.getBoundingClientRect().bottom <= H + 2) { ok = true; break }
          if (ps.position === 'fixed') break
          p = p.parentElement
        }
        if (!ok) out.push(`can't scroll to: <${el.tagName.toLowerCase()}> "${(el.innerText || el.placeholder || el.getAttribute('aria-label') || '').trim().slice(0, 30)}" at ${Math.round(b.top)}px of ${H}px`)
      }
      for (const img of document.querySelectorAll('img')) if (img.complete && img.naturalWidth === 0 && img.src && !img.src.startsWith('data:')) out.push('broken image ' + img.src.slice(-70))
      const txt = document.body.innerText
      for (const bad of ['undefined', 'NaN', '[object Object]', 'null aura', 'Invalid Date']) if (new RegExp(`(^|\\W)${bad.replace(/[[\]]/g, '\\$&')}(\\W|$)`).test(txt)) out.push(`shows "${bad}" text`)
      return [...new Set(out)].slice(0, 6)
    })
    for (const x of r) note(where, x)
    await page.screenshot({ path: `${OUT}/${label}-${name.replace(/[^\w-]+/g, '_')}.png` })
  }
  await page.goto(`http://127.0.0.1:${PORT}`)
  await check('welcome')
  await press(page.getByRole('button', { name: "Let's go" }))
  await check('rules')
  await page.locator('.legalbox').evaluate((el) => (el.scrollTop = el.scrollHeight))
  await page.locator('.legalcheck [role=checkbox]').check()
  await press(page.getByRole('button', { name: 'I agree' }))
  await check('signup-name')
  await page.getByPlaceholder('Your name').fill('Crawl ' + label)
  await page.locator('input.in').nth(1).fill('t_crawl' + Math.floor(Math.random() * 1e5))
  await passSignup(page, { tap })
  await press(page.getByRole('button', { name: 'Next' }))
  await check('signup-drip')
  await press(page.getByRole('button', { name: 'Pull up', exact: true }))
  await page.getByText("Who's around").waitFor({ timeout: 20000 })
  await page.waitForTimeout(1500)

  const goTab = (t) => page.evaluate(async (t) => (await import('/src/lib/app.ts')).go(t), t)
  const closeSheets = async () => { for (let i = 0; i < 3; i++) { if (!(await page.locator('.backdrop').count())) break; await page.keyboard.press('Escape'); await page.waitForTimeout(300) } }

  for (const t of TABS) {
    await closeSheets()
    await page.waitForTimeout(600) // Escape acts as Back on phones; let that land before switching
    await goTab(t)
    await page.waitForTimeout(300)
    const now = await page.evaluate(async () => (await import('/src/lib/app.ts')).app.get().tab)
    if (now !== t) note(`${label}/${t}`, `asked for ${t}, app is on ${now}`)
    await check(t)
    // walk every chip group in the screen (top-level tabs, section tabs, sub tabs)
    for (const sel of ['.sectabs-top button', '.tabs > button', '.seg:not(.pc-tabs) > button']) {
      const n = Math.min(await page.locator(`main.main ${sel}:visible`).count(), 12)
      for (let i = 0; i < n; i++) {
        const b = page.locator(`main.main ${sel}:visible`).nth(i)
        const name = ((await b.innerText().catch(() => '')) || 'chip' + i).trim().split('\n')[0].slice(0, 24)
        try { await press(b) } catch { continue }
        await check(`${t}-${name}`)
        if (sel === '.sectabs-top button') {
          const m = Math.min(await page.locator('.sectabs-sub button:visible').count(), 8)
          for (let j = 1; j < m; j++) {
            const sb = page.locator('.sectabs-sub button:visible').nth(j)
            const sn = ((await sb.innerText().catch(() => '')) || 'sub' + j).trim().slice(0, 24)
            try { await press(sb) } catch { continue }
            await check(`${t}-${name}-${sn}`)
          }
        }
      }
    }
  }
  // sheets and overlays reachable from Home (wait for the screen change to finish animating)
  await closeSheets()
  await page.waitForTimeout(600)
  await goTab('home')
  await page.locator('[data-help="np"]').first().waitFor({ timeout: 8000 }).catch(() => {})
  for (const [name, sel] of [['now-playing', '[data-help="np"]'], ['status', '.herostatus'], ['map', 'main button:has-text("Map")']]) {
    await closeSheets()
    const b = page.locator(sel).first()
    if (!(await b.isVisible().catch(() => false))) { note(`${label}/home`, `no button for ${name} (tab ${await page.evaluate(async () => (await import('/src/lib/app.ts')).app.get().tab)})`); await page.screenshot({ path: `${OUT}/${label}-missing-${name}.png` }).catch(() => {}); continue }
    try { await press(b); await check('sheet-' + name) } catch (e) { note(`${label}/sheet-${name}`, 'could not open: ' + e.message.split('\n')[0]) }
    if (name === 'map') { await page.keyboard.press('Escape'); const x = page.locator('.gmap button[aria-label="Close"], .gmap .gm-close').first(); if (await x.isVisible().catch(() => false)) await press(x) }
  }
  // own profile card, both faces
  await closeSheets()
  await page.evaluate(async () => { const { app } = await import('/src/lib/app.ts'); window.dispatchEvent(new CustomEvent('zeet:profile', { detail: app.get().userId })) })
  await check('profile-front')
  const flip = page.getByRole('button', { name: /Flip for stats/ })
  if (await flip.isVisible().catch(() => false)) { await flip.click({ force: true }); await check('profile-back') }
  await ctx.close()
}

try {
  if (!process.env.ONLY || process.env.ONLY === 'desk') await run('desk', { viewport: { width: 1280, height: 860 } })
  if (!process.env.ONLY || process.env.ONLY === 'phone') await run('phone', { ...devices['Pixel 7'] })
  if (!process.env.ONLY || process.env.ONLY === 'iphone') await run('iphone', { viewport: { width: 375, height: 667 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, userAgent: devices['iPhone 13'].userAgent })
} catch (e) {
  note('crawl', 'crashed - ' + e.message.split('\n').slice(0, 3).join(' | '))
}
await browser.close()
await server.close()
console.log(`\n${issues.length} issues`)
process.exit(0)
