// v0.49: promo rewards card (switch + status mocked; the real switch stays off).
// Run: node tests/v49.mjs
import { chromium } from 'playwright'
import { createServer } from 'vite'
import { mkdirSync } from 'node:fs'
import { passSignup } from './signup.mjs'

const OUT = 'G:/ZeeT-work/v49'
mkdirSync(OUT, { recursive: true })
const PORT = 5251
const server = await createServer({ root: 'G:/ZeeT', server: { port: PORT, strictPort: true, host: '127.0.0.1' }, logLevel: 'error' })
await server.listen()
const BASE = `http://127.0.0.1:${PORT}`
const browser = await chromium.launch()
let fails = 0
const ok = (name, pass, extra = '') => { if (!pass) fails++; console.log((pass ? 'PASS ' : 'FAIL ') + name + (extra ? ' - ' + extra : '')) }
const vis = (l, t = 8000) => l.first().waitFor({ timeout: t }).then(() => true, () => false)
const ids = []
const errors = []
const _CODE = '[URL=https://www.exophase.com/user/CAK3D/][IMG]https://card.exophase.com/2/0/343682.png?1797252946[/IMG][/URL]'

async function user(name, viewport) {
  const ctx = await browser.newContext({ viewport, hasTouch: true })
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
  await page.locator('input.in').nth(1).fill('t_v49' + Math.floor(Math.random() * 1e6))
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
  await go(A, 'progress')
  ok('card hidden while the switch is off', !(await vis(A.getByText('Promo rewards'), 2500)))
  const real = await A.evaluate(async () => { const { sb } = await import('/src/lib/supabase.ts'); return [(await sb.rpc('zt_promo_status')).data, (await sb.rpc('zt_promo_claim', { p_tier: 3 })).data] })
  ok('server says off + refuses claims', real[0]?.on === false && real[1]?.why === 'off', JSON.stringify(real))
  let claimed = []
  await A.route('**/rpc/zt_promo_status', (r) => r.fulfill({ json: { on: true, count: 4, claimed, discord: 1 } }))
  await A.route('**/rpc/zt_promo_claim', (r) => { claimed = [3]; return r.fulfill({ json: { ok: true, aura: 1500, badge: 'zeet-hype' } }) })
  await A.evaluate(async () => { const { config } = await import('/src/lib/roles.ts'); const c = config.get(); config.set({ ...c, features: { ...c.features, promo: true } }) })
  ok('card shows when on', await vis(A.getByText('Promo rewards')))
  ok('only the reached tier can be claimed', (await A.locator('.promo-tier button:enabled').count()) === 1)
  await A.locator('.promo').scrollIntoViewIfNeeded()
  ok('badge art loads', await A.locator('.promo img').evaluateAll((l) => l.length === 3 && l.every((i) => i.naturalWidth > 0)))
  await A.locator('.promo').screenshot({ path: OUT + '/promo.png' })
  await A.locator('.promo-tier.ready button').click()
  ok('claim flips to Claimed', await vis(A.locator('.promo-tier.got').getByText('Claimed')))
  ok('no page errors', errors.length === 0, errors.join(' | ').slice(0, 300))
} catch (e) { fails++; console.log('FAIL crashed -', e.message) } finally {
  console.log(fails ? `${fails} FAILED` : 'ALL PASSED')
  await browser.close()
  await server.close()
}
