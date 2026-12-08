// Accounts + admin test: set a password, log out, log back in with username + password,
// bad codes are refused, and (after a role grant) the admin page loads its stats.
// Run: node tests/accounts.mjs   It prints GRANT_ROLE=<uid>; grant that test user 'admin' in SQL within 2 min.
import { chromium } from 'playwright'
import { createServer } from 'vite'
import { mkdirSync } from 'node:fs'

const OUT = process.env.SHOTS || 'G:/ZeeT-work/shots'
mkdirSync(OUT, { recursive: true })
const PORT = 5192
const server = await createServer({ root: new URL('..', import.meta.url).pathname.replace(/^\/([A-Z]:)/, '$1'), server: { port: PORT, strictPort: true, host: '127.0.0.1' }, logLevel: 'error' })
await server.listen()
const BASE = `http://127.0.0.1:${PORT}`
const browser = await chromium.launch()
let fails = 0
const ok = (name, pass, extra = '') => { if (!pass) fails++; console.log((pass ? 'PASS ' : 'FAIL ') + name + (extra ? ' - ' + extra : '')) }

const handle = 't_acct' + Math.floor(Math.random() * 1e6)
const pw = 'tp-' + Math.random().toString(36).slice(2, 12) // throwaway test password

try {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 } })
  const page = await ctx.newPage()
  page.on('pageerror', (e) => console.log('[pageerror]', e.message))
  await page.goto(BASE)
  await page.getByRole('button', { name: /I already have an account/ }).waitFor({ timeout: 15000 })
  ok('log in button on welcome', true)
  await page.getByRole('button', { name: "Let's go" }).click()
  await page.getByPlaceholder('Your name').fill('Acct Tester')
  await page.locator('input.in').nth(1).fill(handle)
  await page.getByRole('button', { name: 'Next' }).click()
  await page.getByRole('button', { name: 'Start hanging out' }).click()
  await page.getByText("Who's around").waitFor({ timeout: 15000 })
  const uid = await page.evaluate(() => JSON.parse(localStorage.getItem('zeet-auth')).user.id)
  console.log('GRANT_ROLE=' + uid)

  // set a password
  await page.locator('aside').getByRole('button', { name: /Settings/ }).click()
  await page.getByRole('button', { name: /Account/ }).click()
  await page.getByText(/only lives on this device/).waitFor({ timeout: 8000 })
  await page.getByPlaceholder(/New password/).fill(pw)
  await page.getByPlaceholder('Type it again').fill(pw)
  await page.getByRole('button', { name: 'Set password' }).click()
  await page.getByText(/Password set/).waitFor({ timeout: 10000 })
  ok('password set', true)
  await page.getByRole('heading', { name: 'Change password' }).waitFor({ timeout: 5000 })
  ok('shows change-password form', true)

  // wrong code refused
  await page.getByPlaceholder('ZEET-XXXX-XXXX-XXXX').fill('ZEET-AAAA-BBBB-CCCC')
  await page.getByRole('button', { name: 'Redeem' }).click()
  await page.getByText(/not valid or was already used/).waitFor({ timeout: 8000 })
  ok('bad code refused', true)
  await page.screenshot({ path: `${OUT}/acct-1-account.png` })

  // log out, then log in fresh
  await page.getByRole('button', { name: 'Log out' }).click()
  await page.getByRole('button', { name: /I already have an account/ }).waitFor({ timeout: 15000 })
  ok('logged out to welcome', true)
  await page.getByRole('button', { name: /I already have an account/ }).click()
  await page.getByPlaceholder('Username').fill(handle.toUpperCase())
  await page.getByPlaceholder('Password').fill(pw + 'x')
  await page.getByRole('button', { name: 'Log in' }).click()
  await page.getByText('Wrong username or password').waitFor({ timeout: 10000 })
  ok('wrong password refused', true)
  await page.getByPlaceholder('Password').fill(pw)
  await page.getByRole('button', { name: 'Log in' }).click()
  await page.getByText("Who's around").waitFor({ timeout: 20000 })
  const uid2 = await page.evaluate(() => JSON.parse(localStorage.getItem('zeet-auth')).user.id)
  ok('logged back in to the same account', uid2 === uid)

  // wait for the role grant
  let staff = false
  for (let i = 0; i < 40 && !staff; i++) {
    await page.waitForTimeout(3000)
    await page.reload()
    await page.getByText("Who's around").waitFor({ timeout: 15000 }).catch(() => {})
    staff = await page.locator('aside').getByRole('button', { name: /Admin/ }).isVisible()
  }
  ok('admin tab appears after role grant', staff)
  if (staff) {
    await page.locator('aside').getByRole('button', { name: /Admin/ }).click()
    await page.getByText(/users/).first().waitFor({ timeout: 10000 })
    await page.getByText('Service usage (free tiers)').waitFor({ timeout: 10000 })
    ok('admin stats load', true)
    await page.screenshot({ path: `${OUT}/acct-2-admin.png`, fullPage: true })
    await page.getByRole('button', { name: /Users & badges/ }).click()
    await page.waitForTimeout(1500)
    await page.screenshot({ path: `${OUT}/acct-3-users.png` })
    const svc = await page.getByRole('button', { name: /Services & keys/ }).count()
    ok('services tab hidden from admins (creators only)', svc === 0)
    await page.getByRole('button', { name: /Reports/ }).click()
    await page.waitForTimeout(1500)
    ok('reports tab opens', (await page.locator('.card').count()) > 0)
  }
} catch (e) {
  ok('test crashed', false, e.message.split('\n')[0])
} finally {
  await browser.close()
  await server.close()
  console.log(fails ? `${fails} FAILED` : 'ALL PASSED')
  process.exit(fails ? 1 : 0)
}
