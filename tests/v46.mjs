// v0.46: Connect Discord is a real Discord sign-in; typed IDs are gone.
// Run: node tests/v46.mjs   (prints TESTUSERS=... for cleanup)
import { chromium } from 'playwright'
import { createServer } from 'vite'
import { mkdirSync } from 'node:fs'
import { passSignup } from './signup.mjs'

const OUT = 'G:/ZeeT-work/v46'
mkdirSync(OUT, { recursive: true })
const PORT = 5248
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
  await page.locator('input.in').nth(1).fill('t_v46' + Math.floor(Math.random() * 1e6))
  await passSignup(page)
  await page.getByRole('button', { name: 'Next' }).click()
  await page.getByRole('button', { name: 'Pull up', exact: true }).click()
  await page.getByText("Who's around").waitFor({ timeout: 15000 })
  ids.push(await page.evaluate(async () => (await import('/src/lib/app.ts')).app.get().userId))
  return page
}
const go = (P, tab) => P.evaluate(async (t) => (await import('/src/lib/app.ts')).go(t), tab).then(() => P.waitForTimeout(1200))


const toastSeen = (P, re) => vis(P.getByText(re), 15000)
try {
  const A = await user('Alpha', { width: 390, height: 844 })
  let authUrl = ''
  await A.context().route('https://discord.com/**', (r) => { authUrl = r.request().url(); r.fulfill({ status: 200, contentType: 'text/html', body: '<p>discord stub</p>' }) })

  await go(A, 'settings')
  ok('Level up your card box', await vis(A.locator('.gc-boost')))
  ok('copy: Discord shows what you play', await vis(A.locator('.gc-boost').getByText(/Connect Discord.*what you're playing/)))
  ok('copy: Exophase shows stats', await vis(A.locator('.gc-boost').getByText(/Exophase card.*trophies, achievements and game stats/)))
  await A.locator('.gc-boost').getByRole('button', { name: 'Connect Discord' }).click()
  await A.waitForTimeout(1500)
  const u = authUrl ? new URL(authUrl) : null
  ok('goes to Discord sign-in', !!u && u.pathname === '/oauth2/authorize', authUrl.slice(0, 120))
  ok('asks only for identify', u?.searchParams.get('scope') === 'identify')
  ok('right app + redirect', u?.searchParams.get('client_id') === '1582169819631849506' && u?.searchParams.get('redirect_uri') === BASE + '/discord')
  const state = u?.searchParams.get('state') || ''
  ok('state saved on device', state.length > 10)

  // a fake token with the right state: the server must refuse it
  await A.goto(`${BASE}/discord#token_type=Bearer&access_token=fakefakefakefakefakefake12345&expires_in=600&scope=identify&state=${state}`)
  ok('fake token refused', await toastSeen(A, /Discord didn't accept that sign-in/))
  ok('address bar cleaned', !(await A.evaluate(() => location.href)).includes('access_token'))

  // wrong state (sign-in started somewhere else)
  await A.evaluate(() => localStorage.setItem('zeet:discord-state', 'aaaaaaaaaaaaaaaa'))
  await A.goto(`${BASE}/discord#access_token=fakefakefakefakefakefake12345&state=bbbbbbbbbbbbbbbb`)
  ok('wrong state refused', await toastSeen(A, /didn't come from this device/))

  // cancelled on Discord
  await A.evaluate(() => localStorage.setItem('zeet:discord-state', 'cccccccccccccccc'))
  await A.goto(`${BASE}/discord?error=access_denied&state=cccccccccccccccc`)
  ok('cancel says so', await toastSeen(A, /Discord connect cancelled/))

  // typing an ID straight into the database is blocked now
  const direct = await A.evaluate(async () => {
    const { sb } = await import('/src/lib/supabase.ts'); const { app } = await import('/src/lib/app.ts')
    const { error } = await sb.from('zt_profiles').update({ discord_id: '123456789012345678' }).eq('id', app.get().userId)
    const { data } = await sb.from('zt_profiles').select('discord_id').eq('id', app.get().userId).single()
    return { err: !!error, id: data?.discord_id ?? null }
  })
  ok('cannot type a Discord ID', direct.err && direct.id === null, JSON.stringify(direct))
  const unlink = await A.evaluate(async () => { const { sb } = await import('/src/lib/supabase.ts'); return (await sb.rpc('zt_discord_unlink')).error?.message || '' })
  ok('Disconnect works', unlink === '', unlink)

  // live status guide shows the button, no ID box
  await A.evaluate(async () => { const m = await import('/src/lib/app.ts'); m.go('settings') })
  ok('no typed-ID box anywhere', (await A.getByPlaceholder('Discord user ID (numbers)').count()) === 0)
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
