// v0.42: Exophase gamer card. Paste a code in Settings, it shows on your profile card and opens Exophase.
// Run: node tests/v42.mjs   (prints TESTUSERS=... for cleanup)
import { chromium } from 'playwright'
import { createServer } from 'vite'
import { mkdirSync } from 'node:fs'
import { passSignup } from './signup.mjs'

const OUT = 'G:/ZeeT-work/v42'
mkdirSync(OUT, { recursive: true })
const PORT = 5244
const server = await createServer({ root: 'G:/ZeeT', server: { port: PORT, strictPort: true, host: '127.0.0.1' }, logLevel: 'error' })
await server.listen()
const BASE = `http://127.0.0.1:${PORT}`
const browser = await chromium.launch()
let fails = 0
const ok = (name, pass, extra = '') => { if (!pass) fails++; console.log((pass ? 'PASS ' : 'FAIL ') + name + (extra ? ' - ' + extra : '')) }
const vis = (l, t = 8000) => l.first().waitFor({ timeout: t }).then(() => true, () => false)
const ids = []
const errors = []
const CODE = '[URL=https://www.exophase.com/user/CAK3D/][IMG]https://card.exophase.com/2/0/343682.png?1797252946[/IMG][/URL]'

async function user(name, viewport) {
  const ctx = await browser.newContext({ viewport })
  await ctx.addInitScript(() => { localStorage.setItem('zeet:tour-done', '1'); localStorage.setItem('zeet:buddy-met', '1'); localStorage.setItem('zeet:buddy-tips', JSON.stringify(['home', 'rooms', 'chats', 'friends', 'progress', 'shop', 'settings', 'board', 'admin', 'feed'])); sessionStorage.setItem('zeet:buddy-hi', '1'); sessionStorage.setItem('zeet:settings-sec', 'profile') })
  const page = await ctx.newPage()
  page.on('pageerror', (e) => { errors.push(e.message); console.log(`[${name} pageerror]`, e.message) })
  page.on('dialog', (d) => d.accept())
  await page.goto(BASE)
  await page.getByRole('button', { name: "Let's go" }).click({ timeout: 30000 })
  await page.locator('.legalbox').evaluate((el) => (el.scrollTop = el.scrollHeight))
  await page.locator('.legalcheck [role=checkbox]').check()
  await page.getByRole('button', { name: 'I agree' }).click()
  await page.getByPlaceholder('Your name').fill(name)
  await page.locator('input.in').nth(1).fill('t_v42' + Math.floor(Math.random() * 1e6))
  await passSignup(page)
  await page.getByRole('button', { name: 'Next' }).click()
  await page.getByRole('button', { name: 'Pull up', exact: true }).click()
  await page.getByText("Who's around").waitFor({ timeout: 15000 })
  ids.push(await page.evaluate(async () => (await import('/src/lib/app.ts')).app.get().userId))
  return page
}
const go = (P, tab) => P.evaluate(async (t) => (await import('/src/lib/app.ts')).go(t), tab).then(() => P.waitForTimeout(1200))

try {
  const A = await user('Alpha', { width: 390, height: 844 })
  await go(A, 'settings')
  const box = A.getByRole('textbox', { name: 'Paste your Exophase gamercard code' })
  if (!(await vis(box, 4000))) { await A.getByText(/Profile/).first().click().catch(() => {}); await A.waitForTimeout(800) }
  ok('gamer card box in Settings', await vis(box))
  await box.fill('https://example.com/not-a-card.png')
  ok('rejects other links', await vis(A.getByText(/doesn't look like an Exophase/)))
  await box.fill(CODE)
  ok('preview shows', await vis(A.getByRole('img', { name: 'Preview of the gamer card' })))
  await A.getByRole('button', { name: 'Add to my profile' }).click()
  await A.waitForTimeout(1500)
  const saved = await A.evaluate(async () => (await import('/src/lib/app.ts')).app.get().me.gamercard)
  ok('saved only id + user', saved && saved.id === '343682' && saved.user === 'CAK3D' && Object.keys(saved).length === 3, JSON.stringify(saved))
  const loaded = await A.locator('img.gamercard-img').first().evaluate((i) => i.complete && i.naturalWidth > 100).catch(() => false)
  ok('card image loads from Exophase', loaded)
  // a sneaky URL straight to the database is refused
  const bad = await A.evaluate(async () => { const { sb } = await import('/src/lib/supabase.ts'); const m = await import('/src/lib/app.ts'); const r = await sb.from('zt_profiles').update({ gamercard: { src: 'exophase', id: '1', user: 'x', url: 'https://evil.example' } }).eq('id', m.app.get().userId); const r2 = await sb.from('zt_profiles').update({ gamercard: { src: 'exophase', id: 'javascript:1', user: 'x' } }).eq('id', m.app.get().userId); return [!!r.error, !!r2.error] })
  ok('database refuses extra fields and a bad card id', bad[0] && bad[1], JSON.stringify(bad))
  await A.evaluate(async () => window.dispatchEvent(new CustomEvent('zeet:profile', { detail: (await import('/src/lib/app.ts')).app.get().userId })))
  await A.locator('.pc-flip').first().click({ timeout: 10000 })
  await A.waitForTimeout(1000)
  ok('gamer card on the profile card', await vis(A.locator('.gamercard-link img')))
  await A.screenshot({ path: OUT + '/A-card.png' })
  const [pop] = await Promise.all([A.context().waitForEvent('page', { timeout: 8000 }).catch(() => null), A.locator('.gamercard-link').click()])
  ok('tapping it opens the Exophase profile', !!pop && /exophase\.com\/user\/CAK3D/.test(pop.url()), pop ? pop.url() : '')
  if (pop) await pop.close().catch(() => {})
  await A.keyboard.press('Escape')
  await A.waitForTimeout(600)
  await go(A, 'settings')
  await A.getByRole('button', { name: 'Remove gamer card' }).click()
  await A.waitForTimeout(1200)
  ok('remove clears it', (await A.evaluate(async () => (await import('/src/lib/app.ts')).app.get().me.gamercard)) == null)
  ok('no page errors', errors.length === 0, errors.join(' | '))
} catch (e) {
  fails++
  console.log('FAIL crashed -', e.message)
} finally {
  console.log('TESTUSERS=' + ids.join(','))
  console.log(fails ? `${fails} FAILED` : 'ALL PASSED')
  await browser.close()
  await server.close()
  process.exit(fails ? 1 : 0)
}
