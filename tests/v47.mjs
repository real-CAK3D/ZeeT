// v0.47: gang plans on the Gang map.
// Run: node tests/v47.mjs  · prints FRIENDS=a,b: make them friends in SQL, then create G:/ZeeT-work/go47.txt
import { chromium } from 'playwright'
import { createServer } from 'vite'
import { mkdirSync, existsSync, rmSync } from 'node:fs'
import { passSignup } from './signup.mjs'

const OUT = 'G:/ZeeT-work/v47'
mkdirSync(OUT, { recursive: true })
const PORT = 5249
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
  await page.locator('input.in').nth(1).fill('t_v47' + Math.floor(Math.random() * 1e6))
  await passSignup(page)
  await page.getByRole('button', { name: 'Next' }).click()
  await page.getByRole('button', { name: 'Pull up', exact: true }).click()
  await page.getByText("Who's around").waitFor({ timeout: 15000 })
  ids.push(await page.evaluate(async () => (await import('/src/lib/app.ts')).app.get().userId))
  return page
}
const go = (P, tab) => P.evaluate(async (t) => (await import('/src/lib/app.ts')).go(t), tab).then(() => P.waitForTimeout(1200))



const sheet = (P) => P.locator('.sheet, [role=dialog]').last()
try {
  rmSync('G:/ZeeT-work/go47.txt', { force: true })
  const A = await user('Alpha', { width: 390, height: 844 })
  const B = await user('Bravo', { width: 390, height: 844 })
  const C = await user('Charlie', { width: 390, height: 844 })
  console.log('FRIENDS=' + ids[0] + ',' + ids[1])
  for (let i = 0; i < 300 && !existsSync('G:/ZeeT-work/go47.txt'); i++) await A.waitForTimeout(1000)
  for (const P of [A, B, C]) { await P.reload(); await P.getByText("Who's around").waitFor({ timeout: 20000 }) }
  // fake GPS: A is at the stadium
  await A.context().grantPermissions(['geolocation'])
  await A.context().setGeolocation({ latitude: 40.8135, longitude: -74.0745 })

  const openMap = (P) => P.evaluate(async () => (await import('/src/lib/gangmap.ts')).openGangMap()).then(() => P.waitForTimeout(1500))
  await openMap(A)
  ok('Plans button on map', await vis(A.getByRole('button', { name: /^Plans/ })))
  await A.getByRole('button', { name: /^Plans/ }).click()
  ok('empty state', await vis(A.getByText(/No plans yet/)))
  await A.getByRole('button', { name: 'Make a plan' }).click()
  await A.getByPlaceholder(/What's the plan/).fill('Football game')
  await A.getByPlaceholder(/Place name/).fill('MetLife')
  // starts now so check-in works
  const now = await A.evaluate(() => { const d = new Date(); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16) })
  await A.locator('input[type=datetime-local]').fill(now)
  await A.getByRole('button', { name: /Where I am/ }).click()
  await A.getByRole('button', { name: /Drop the plan/ }).click()
  ok('plan saved', await vis(A.getByText('Plan dropped')))
  ok('creator is going', await vis(A.locator('.plan-card').getByText('You')))
  ok('LIVE tag', await vis(A.locator('.plan-live')))
  await A.locator('.plan-card').getByRole('button', { name: /I'm here/ }).click()
  ok('check-in at the spot works', await vis(A.getByText(/You're checked in/), 15000))
  ok('shows (here)', await vis(A.locator('.plan-card .here')))
  await A.screenshot({ path: OUT + '/a-plans.png' })
  await A.keyboard.press('Escape')
  ok('plan pin on map', await vis(A.locator('.gm-plan')))
  await A.screenshot({ path: OUT + '/a-map.png' })

  // B (friend) sees it, says going, check-in from far away fails, can't fake "here"
  await openMap(B)
  await B.getByRole('button', { name: /^Plans/ }).click()
  ok('friend sees the plan', await vis(B.getByText('Football game')))
  await B.locator('.plan-card').getByRole('button', { name: /I'm going/ }).click()
  ok('friend marked going', await vis(B.locator('.plan-card').getByRole('button', { name: /^Going/ })))
  await B.context().grantPermissions(['geolocation'])
  await B.context().setGeolocation({ latitude: 40.70, longitude: -74.00 })
  await B.locator('.plan-card').getByRole('button', { name: /I'm here/ }).click()
  ok('far away check-in refused', await vis(B.getByText(/not at the spot/), 15000))
  const fake = await B.evaluate(async () => {
    const { sb } = await import('/src/lib/supabase.ts')
    const { data } = await sb.from('zt_plans').select('id').limit(1)
    const r = await sb.from('zt_plan_people').update({ status: 'here' }).eq('plan_id', data[0].id).eq('user_id', (await sb.auth.getUser()).data.user.id).select()
    return { err: !!r.error, rows: r.data?.length || 0 }
  })
  ok("can't fake 'here' directly", fake.err || fake.rows === 0, JSON.stringify(fake))
  await B.screenshot({ path: OUT + '/b-plans.png' })

  // C (not in the gang) sees nothing
  const pid = await A.evaluate(async () => { const { sb } = await import('/src/lib/supabase.ts'); const { data } = await sb.from('zt_plans').select('id').limit(1); return data[0].id })
  const cSees = await C.evaluate(async () => { const { sb } = await import('/src/lib/supabase.ts'); const { data } = await sb.from('zt_plans').select('id'); return data?.length || 0 })
  ok('not-gang user sees no plans', cSees === 0)
  const cJoin = await C.evaluate(async (pid) => { const { sb } = await import('/src/lib/supabase.ts'); const r = await sb.from('zt_plan_people').insert({ plan_id: pid, status: 'going' }); return !!r.error }, pid)
  ok('not-gang user cannot join', cJoin)

  // A deletes it
  await A.getByRole('button', { name: /^Plans/ }).click()
  await A.getByRole('button', { name: 'Delete plan' }).click()
  ok('plan deleted', await vis(A.getByText(/No plans yet/)))
  ok('no page errors', errors.length === 0, errors.join(' | ').slice(0, 300))
} catch (e) {
  fails++
  console.log('FAIL crashed -', e.message)
} finally {
  console.log('TESTUSERS=' + ids.join(','))
  console.log(fails ? `${fails} FAILED` : 'ALL PASSED')
  await browser.close()
  await server.close()
}
