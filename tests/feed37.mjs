// v0.37: the Feed. Public vibes (anyone sees them) vs gang vibes, up to 4 photos you swipe through,
// double-tap to heart, replies, reports (3 hide it), block, staff-only hide.
// No SQL handshake needed. Run: node tests/feed37.mjs
import { chromium } from 'playwright'
import { createServer } from 'vite'
import { mkdirSync } from 'node:fs'
import { passSignup } from './signup.mjs'

const PORT = 5238
const SHOTS = 'G:/ZeeT-work/feed37'
mkdirSync(SHOTS, { recursive: true })
const server = await createServer({ root: 'G:/ZeeT', server: { port: PORT, strictPort: true, host: '127.0.0.1' }, logLevel: 'error' })
await server.listen()
const BASE = `http://127.0.0.1:${PORT}`
const browser = await chromium.launch()
let fails = 0
const ok = (name, pass, extra = '') => { if (!pass) fails++; console.log((pass ? 'PASS ' : 'FAIL ') + name + (extra ? ' - ' + extra : '')) }
const vis = (l, t = 8000) => l.first().waitFor({ timeout: t }).then(() => true, () => false)

async function user(name, size = { width: 1280, height: 860 }) {
  const ctx = await browser.newContext({ viewport: size })
  await ctx.addInitScript(() => localStorage.setItem('zeet:tour-done', '1'))
  const page = await ctx.newPage()
  page.on('pageerror', (e) => console.log(`[${name} pageerror]`, e.message))
  page.on('dialog', (d) => d.accept(d.type() === 'prompt' ? 'test report, ignore' : undefined))
  await page.goto(BASE)
  await page.getByRole('button', { name: "Let's go" }).click({ timeout: 30000 })
  await page.locator('.legalbox').evaluate((el) => (el.scrollTop = el.scrollHeight))
  await page.locator('.legalcheck [role=checkbox]').check()
  await page.getByRole('button', { name: 'I agree' }).click()
  await page.getByPlaceholder('Your name').fill(name)
  await page.locator('input.in').nth(1).fill('t_fd' + Math.floor(Math.random() * 1e6))
  await passSignup(page)
  await page.getByRole('button', { name: 'Next' }).click()
  await page.getByRole('button', { name: 'Pull up', exact: true }).click()
  await page.getByText("Who's around").waitFor({ timeout: 15000 })
  return { page, id: await page.evaluate(async () => (await import('/src/lib/app.ts')).app.get().userId) }
}
const png = (P, hue) => P.evaluate((h) => { const c = document.createElement('canvas'); c.width = 900; c.height = 700; const g = c.getContext('2d'); const gr = g.createLinearGradient(0, 0, 900, 700); gr.addColorStop(0, `hsl(${h},90%,60%)`); gr.addColorStop(1, `hsl(${h + 80},90%,35%)`); g.fillStyle = gr; g.fillRect(0, 0, 900, 700); g.fillStyle = '#fff'; g.font = 'bold 120px sans-serif'; g.fillText('ZeeT ' + h, 90, 380); return c.toDataURL('image/png').split(',')[1] }, hue).then((b) => ({ name: `p${hue}.png`, mimeType: 'image/png', buffer: Buffer.from(b, 'base64') }))
const toFeed = async (P) => { await P.evaluate(() => window.dispatchEvent(new CustomEvent('zeet:go', { detail: 'feed' }))); await P.evaluate(async () => (await import('/src/lib/app.ts')).go('feed')); await P.getByRole('heading', { name: /The Feed/ }).waitFor({ timeout: 10000 }); await P.waitForTimeout(1200) }
const reload = (P) => P.evaluate(() => window.dispatchEvent(new Event('zeet:vibes'))).then(() => P.waitForTimeout(1800))

try {
  const A = await user('Poster'), B = await user('Viewer', { width: 390, height: 844 }), C = await user('Viewer Two'), D = await user('Viewer Three')
  const P = A.page, Q = B.page
  const tag = 'feedtest' + Date.now().toString(36)

  // ---------- A posts publicly with 3 photos ----------
  await toFeed(P)
  ok('Feed tab in the nav', (await P.locator('.navbtn', { hasText: 'Feed' }).count()) > 0)
  await P.locator('.vibe-open').click()
  ok('composer defaults to Everyone', (await P.getByRole('radio', { name: /Everyone/ }).getAttribute('aria-checked')) === 'true')
  await P.getByLabel('Your vibe').fill('public ' + tag + ' hello ZeeT')
  await P.locator('.vibe-compose input[type=file]').setInputFiles([await png(P, 10), await png(P, 140), await png(P, 260)])
  ok('3 photo thumbs', await vis(P.locator('.vibe-thumb').nth(2)), String(await P.locator('.vibe-thumb').count()))
  await P.screenshot({ path: SHOTS + '/A-1-compose.png' })
  await P.getByRole('button', { name: 'Post', exact: true }).click()
  ok('public vibe posted', await vis(P.locator('.vibe', { hasText: 'public ' + tag }), 20000))
  // ---------- and one gang-only ----------
  await P.locator('.vibe-open').click()
  await P.getByRole('radio', { name: /My gang/ }).click()
  await P.getByLabel('Your vibe').fill('gangonly ' + tag)
  await P.getByRole('button', { name: 'Post', exact: true }).click()
  await P.waitForTimeout(2500)
  const rows = await P.evaluate(async (t) => (await (await import('/src/lib/supabase.ts')).sb.from('zt_vibes').select('text,audience,images').ilike('text', '%' + t + '%')).data, tag)
  ok('saved with audience + 3 images', rows.some((r) => r.audience === 'public' && r.images?.length === 3) && rows.some((r) => r.audience === 'gang'), JSON.stringify(rows.map((r) => [r.audience, r.images?.length])))
  await P.screenshot({ path: SHOTS + '/A-2-feed.png' })

  // ---------- B (stranger, phone size) sees only the public one ----------
  await toFeed(Q)
  const card = Q.locator('.vibe', { hasText: 'public ' + tag })
  ok('stranger sees the public vibe', await vis(card, 15000))
  ok('stranger does NOT see the gang vibe', (await Q.locator('.vibe', { hasText: 'gangonly ' + tag }).count()) === 0)
  ok('photo counter 1/3', (await card.locator('.vibe-pics-count').innerText()) === '1/3')
  await card.locator('.vibe-dots button').nth(2).click()
  await Q.waitForTimeout(900)
  ok('dot jumps to photo 3', (await card.locator('.vibe-pics-count').innerText()) === '3/3')
  await card.locator('.vibe-pics-track').dblclick()
  await Q.waitForTimeout(300)
  ok('double-tap heart pops', (await card.locator('.vibe-pop').count()) > 0)
  await Q.waitForTimeout(1200)
  ok('double-tap hearts it', (await card.getByRole('button', { name: 'Unheart' }).count()) > 0)
  await card.getByRole('button', { name: /replies|reply/ }).click()
  await card.getByLabel('Reply', { exact: true }).fill('fire pics ' + tag)
  await card.getByRole('button', { name: 'Send reply' }).click()
  ok('stranger can reply', await vis(card.locator('.vibe-reply', { hasText: 'fire pics' }), 8000))
  await Q.screenshot({ path: SHOTS + '/B-1-phone-feed.png' })
  const modErr = await Q.evaluate(async (t) => { const { sb } = await import('/src/lib/supabase.ts'); const { data } = await sb.from('zt_vibes').select('id').ilike('text', 'public ' + t + '%').single(); return (await sb.rpc('zt_vibe_mod', { p_vibe: data.id, p_hide: true })).error?.message || null }, tag)
  ok('non-staff cannot hide vibes', !!modErr, modErr)

  // ---------- A sees the heart and reply ----------
  await reload(P)
  const mineCard = P.locator('.vibe', { hasText: 'public ' + tag })
  ok('poster sees 1 heart', (await mineCard.locator('.vibe-acts .chip').first().innerText()).includes('1'))
  ok('poster sees 1 reply', (await mineCard.locator('.vibe-acts .chip').nth(1).innerText()).includes('1'))

  // ---------- 3 reports hide it ----------
  for (const [n, U] of [['B', B], ['C', C], ['D', D]]) {
    if (n !== 'B') await toFeed(U.page)
    const c = U.page.locator('.vibe', { hasText: 'public ' + tag })
    await c.getByRole('button', { name: 'Vibe options' }).click()
    await U.page.getByRole('menuitem', { name: 'Report' }).click()
    await U.page.waitForTimeout(1500)
    ok(n + ' reports: it leaves their feed', (await c.count()) === 0)
  }
  await reload(C.page)
  ok('hidden for everyone else after 3 reports', (await C.page.locator('.vibe', { hasText: 'public ' + tag }).count()) === 0)
  await P.getByRole('tab', { name: /Mine/ }).click()
  await P.waitForTimeout(1800)
  ok('poster still sees it, marked Hidden', await vis(P.locator('.vibe.hidden-vibe', { hasText: 'public ' + tag }), 8000))
  await P.screenshot({ path: SHOTS + '/A-3-hidden.png' })

  // ---------- block ----------
  await P.getByRole('tab', { name: /Everyone/ }).click()
  await P.locator('.vibe-open').click()
  await P.getByLabel('Your vibe').fill('second ' + tag)
  await P.getByRole('button', { name: 'Post', exact: true }).click()
  await P.waitForTimeout(2000)
  await reload(C.page)
  const c2 = C.page.locator('.vibe', { hasText: 'second ' + tag })
  ok('C sees the new vibe', await vis(c2, 8000))
  await c2.getByRole('button', { name: 'Vibe options' }).click()
  await C.page.getByRole('menuitem', { name: /Block/ }).click()
  await C.page.waitForTimeout(1500)
  await reload(C.page)
  ok('after blocking, their vibes are gone', (await C.page.locator('.vibe', { hasText: tag }).count()) === 0)

  // ---------- Home shows a gang preview + link ----------
  await P.evaluate(async () => (await import('/src/lib/app.ts')).go('home'))
  await P.waitForTimeout(1500)
  ok('Home links to the Feed', await vis(P.getByRole('button', { name: 'See the whole Feed' }), 8000))
} catch (e) {
  ok('no crash', false, e.message.slice(0, 400))
}
console.log(fails ? fails + ' FAILED' : 'ALL PASSED')
await browser.close()
await server.close()
