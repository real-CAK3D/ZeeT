// Squashed text / overflow check: opens every screen at phone width and lists text crushed into a skinny column,
// fields drawn over text, and things wider than the screen. Throwaway t_ account; "staff" is faked in the browser only.
// Run: node tests/layout.mjs   (W=360 for another width)
import { createServer } from 'vite'
import { chromium } from 'playwright'
import fs from 'node:fs'
import { passAge, passSignup } from './signup.mjs'
const OUT = 'G:/MyPetID-work/zeet-layout'; fs.mkdirSync(OUT, { recursive: true })
const PORT = 5254, W = +(process.env.W || 384)
const server = await createServer({ root: 'G:/ZeeT', server: { port: PORT, strictPort: true, host: 'localhost' }, logLevel: 'error' })
await server.listen()
const browser = await chromium.launch()
const ctx = await browser.newContext({ viewport: { width: W, height: 860 }, hasTouch: true, isMobile: true, deviceScaleFactor: 1.5 })
await ctx.addInitScript(() => { localStorage.setItem('zeet:tour-done', '1'); localStorage.setItem('zeet:buddy-met', '1'); sessionStorage.setItem('zeet:buddy-hi', '1'); localStorage.setItem('zeet:buddy-tips', JSON.stringify(['home', 'rooms', 'chats', 'friends', 'progress', 'shop', 'settings', 'board', 'admin', 'feed'])) })
const P = await ctx.newPage()
let bad = 0
const errs = []
P.on('pageerror', (e) => errs.push(e.message))
P.on('dialog', (d) => d.dismiss())
const scan = async (name) => {
  await P.waitForTimeout(900)
  const r = await P.evaluate((W) => {
    const out = [], vis = (e) => { const b = e.getBoundingClientRect(), c = getComputedStyle(e); return b.width > 1 && b.height > 1 && c.visibility !== 'hidden' && +c.opacity > 0.1 }
    const label = (e) => (e.innerText || e.placeholder || e.className || '').toString().trim().replace(/\s+/g, ' ').slice(0, 70)
    const root = document.querySelector('.sheet') || document.querySelector('main.main') || document.body
    for (const e of root.querySelectorAll('*')) {
      if (!vis(e) || e.closest('svg, canvas, iframe, .human')) continue
      const own = [...e.childNodes].filter((n) => n.nodeType === 3 && n.textContent.trim())
      if (own.length) {
        const g = document.createRange(); g.selectNodeContents(e); const b = g.getBoundingClientRect()
        const lh = parseFloat(getComputedStyle(e).lineHeight) || parseFloat(getComputedStyle(e).fontSize) * 1.4
        const lines = b.height / lh, n = e.innerText?.trim().length || 0
        if (n > 14 && lines > 3.5 && n / lines < 13) out.push(`SQUASHED (${Math.round(b.width)}px, ${Math.round(lines)} lines) ${label(e)}`)
        const c = getComputedStyle(e)
        let sc = e.parentElement, scroll = false; while (sc && sc !== root) { if (/auto|scroll|hidden/.test(getComputedStyle(sc).overflowX)) scroll = true; sc = sc.parentElement }
        if (!scroll && c.overflowX === 'visible' && b.right > W + 2 && b.left < W) out.push(`OFF SCREEN ${label(e)}`)
        // a field sitting on top of this text
        for (const f of e.closest('.setrow, .row')?.querySelectorAll('input.in, select.in') || []) { const q = f.getBoundingClientRect(); if (!e.contains(f) && Math.min(q.right, b.right) - Math.max(q.left, b.left) > 4 && Math.min(q.bottom, b.bottom) - Math.max(q.top, b.top) > 4) out.push(`FIELD OVER TEXT ${label(e)}`) }
      }
      if (e.matches('input.in, select.in, textarea.in')) { const b = e.getBoundingClientRect(); if (b.width < 44) out.push(`TINY FIELD ${Math.round(b.width)}px ${label(e)}`); if (b.right > W + 2) out.push(`FIELD OFF SCREEN ${label(e)}`) }
    }
    return [...new Set(out)]
  }, W)
  if (r.length) { bad += r.length; console.log('## ' + name); r.slice(0, 12).forEach((x) => console.log('   ' + x)) }
  await P.screenshot({ path: `${OUT}/${name.replace(/\W+/g, '_')}.png`, fullPage: true }).catch(() => {})
}
try {
  await P.goto(`http://localhost:${PORT}`)
  await P.getByRole('button', { name: "Let's go" }).click({ timeout: 60000 })
  await passAge(P)
  await P.locator('.legalbox').evaluate((el) => (el.scrollTop = el.scrollHeight))
  await P.locator('.legalcheck [role=checkbox]').check()
  await P.getByRole('button', { name: 'I agree' }).click()
  await P.getByPlaceholder('Your name').fill('Lay Out')
  await P.locator('input.in').nth(1).fill('t_lay' + Math.floor(Math.random() * 1e6))
  await passSignup(P)
  await P.getByRole('button', { name: 'Next' }).click()
  await P.getByRole('button', { name: 'Pull up', exact: true }).click()
  await P.getByText("Who's around").waitFor({ timeout: 20000 })
  const go = (t) => P.evaluate(async (t) => (await import('/src/lib/app.ts')).app.set({ tab: t, openDM: null }), t)
  if (!process.env.ONE) for (const t of ['home', 'feed', 'rooms', 'chats', 'board', 'friends', 'progress', 'shop']) { await go(t); await scan(t)
    // every sub-tab on the screen
    const tabs = P.locator('main.main .tabs button:visible, main.main [role=tab]:visible'); const n = Math.min(await tabs.count(), 14)
    for (let i = 0; i < n; i++) { const nm = (await tabs.nth(i).innerText().catch(() => '')).trim(); if (!nm) continue; await tabs.nth(i).click({ timeout: 2000 }).catch(() => {}); await scan(`${t}-${nm}`) } }
  if (!process.env.ONE) for (const s of ['profile', 'account', 'look', 'av', 'access', 'alerts', 'privacy', 'data', 'keys', 'news', 'ideas', 'support', 'about', 'zts']) {
    await P.evaluate(async (s) => { sessionStorage.setItem('zeet:settings-sec', s); (await import('/src/lib/app.ts')).app.set({ tab: 'settings', openDM: null }); window.dispatchEvent(new CustomEvent('zeet:settings-sec', { detail: s })) }, s)
    await P.waitForTimeout(400)
    for (const b of await P.locator('main.main .guide > button[aria-expanded=false]').all()) await b.click().catch(() => {})
    await scan('settings-' + s)
  }
  // sheets: now playing, plans
  await go('home')
  // staff screens: pretend in this browser only (the server still says no, the layout still draws)
  await P.evaluate(async () => { const { app } = await import('/src/lib/app.ts'); const keep = () => { const me = app.get().me; if (!me.roles?.includes('creator')) app.set({ me: { ...me, roles: ['creator'] } }) }; keep(); setInterval(keep, 200) })
  if (process.env.ONE) { await go('admin'); await P.waitForTimeout(1200); await P.locator('main.main button', { hasText: /^\W*App$/ }).first().click(); await P.waitForTimeout(800); const l = P.getByText('Launch day', { exact: true }); await l.scrollIntoViewIfNeeded(); await P.mouse.wheel(0, 250); await P.waitForTimeout(500); await P.screenshot({ path: OUT + '/launch.png' })
    const b = await l.locator('xpath=..').boundingBox(); console.log('launch day label width', b.width)
    await P.evaluate(() => sessionStorage.setItem('zeet:settings-sec', 'look')); await go('settings'); await P.evaluate(() => window.dispatchEvent(new CustomEvent('zeet:settings-sec', { detail: 'look' }))); const d = P.getByText('Dock highlight', { exact: true }); await d.waitFor({ timeout: 8000 }); await d.scrollIntoViewIfNeeded(); await P.mouse.wheel(0, 250); await P.waitForTimeout(500); await P.screenshot({ path: OUT + '/dock.png' }); throw new Error('done') }
  await go('admin'); await P.waitForTimeout(1500)
  const groups = ['People', 'Stats & records', 'Economy', 'App']
  for (const g of groups) {
    const gb = P.locator('main.main button', { hasText: g }).first(); if (!(await gb.count())) { console.log('no group ' + g); continue }
    await gb.click().catch(() => {}); await P.waitForTimeout(500)
    const names = await P.locator('main.main button:visible').allInnerTexts()
    for (const s of ['Stats', 'Crashes', 'Verify', 'Users', 'Roles', 'Tickets', 'Badges', 'Transcripts', 'Audit log', 'Swag shop items', 'Scratch & Lotto', 'App settings', 'Bot commands', 'Private beta', 'Services & keys']) {
      if (!names.some((x) => x.trim().endsWith(s))) continue
      await P.locator('main.main button:visible', { hasText: s }).first().click({ timeout: 2500 }).catch(() => {}); await scan('admin-' + s)
      if (s === 'Badges') { const e = P.locator('main.main button:visible', { hasText: /New badge|Make a badge|New/ }).first(); if (await e.count()) { await e.click().catch(() => {}); await scan('admin-badge-editor'); const r = P.locator('main.main select.in').first(); for (const v of await r.locator('option').evaluateAll((o) => o.map((x) => x.value)).catch(() => [])) { await r.selectOption(v).catch(() => {}); await scan('admin-badge-rule-' + v) } } }
      if (s === 'Roles') { const e = P.locator('main.main button:visible', { hasText: /New role/ }).first(); if (await e.count()) { await e.click().catch(() => {}); await scan('admin-role-editor') } }
    }
  }
} catch (e) { console.log('STOPPED', e.message.split('\n')[0]); await P.screenshot({ path: OUT + '/stopped.png' }) }
console.log(bad, 'layout problems;', errs.length, 'page errors', [...new Set(errs)].slice(0, 5))
await browser.close(); await server.close(); process.exit(0)
