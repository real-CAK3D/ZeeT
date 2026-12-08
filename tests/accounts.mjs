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
  // rules: the box stays locked until you scroll to the bottom
  await page.locator('.legalbox').waitFor({ timeout: 8000 })
  ok('rules shown before sign-up', /harass/i.test(await page.locator('.legalbox').innerText()))
  ok('checkbox locked until scrolled', await page.locator('.legalcheck input').isDisabled())
  ok('"I agree" disabled at first', await page.getByRole('button', { name: 'I agree' }).isDisabled())
  await page.locator('.legalbox').evaluate((el) => (el.scrollTop = el.scrollHeight))
  await page.waitForTimeout(200)
  await page.screenshot({ path: `${OUT}/acct-0-rules.png` })
  await page.locator('.legalcheck input').check()
  await page.getByRole('button', { name: 'I agree' }).click()
  ok('can agree after scrolling', true)
  await page.getByPlaceholder('Your name').fill('Acct Tester')
  await page.locator('input.in').nth(1).fill(handle)
  await page.getByRole('button', { name: 'Next' }).click()
  await page.getByRole('button', { name: 'Start hanging out' }).click()
  await page.getByText("Who's around").waitFor({ timeout: 15000 })
  const uid = await page.evaluate(() => JSON.parse(localStorage.getItem('zeet-auth')).user.id)
  console.log('GRANT_ROLE=' + uid)

  // the first-time tour starts by itself
  await page.getByText('Hey Acct Tester').waitFor({ timeout: 8000 })
  ok('tour starts for a new account', true)
  let steps = 1
  await page.getByRole('button', { name: 'Next' }).click()
  await page.waitForTimeout(500)
  await page.screenshot({ path: `${OUT}/acct-0-tour.png` })
  const titles = []
  while (await page.locator('.tourcard').getByRole('button', { name: 'Next', exact: true }).isVisible()) {
    titles.push(await page.locator('.tourcard b').first().innerText())
    try {
      await page.locator('.tourcard').getByRole('button', { name: 'Next', exact: true }).click({ timeout: 5000 })
    } catch (e) {
      await page.screenshot({ path: `${OUT}/acct-0-tour-stuck.png` })
      throw new Error('tour stuck at "' + titles.at(-1) + '": ' + e.message.split('\n')[0])
    }
    await page.waitForTimeout(350)
    if (++steps > 20) break
  }
  console.log('tour steps: ' + titles.join(' > '))
  await page.getByRole('button', { name: "Let's go!" }).click()
  ok('tour walks through to the end', steps >= 8, steps + ' steps')
  await page.waitForTimeout(400)
  ok('tour closes', (await page.locator('.tour').count()) === 0)

  // help mode explains things instead of doing them
  await page.locator('.helpfab').click()
  await page.locator('[data-help="new-room"]').click()
  await page.locator('.helpbubble').waitFor({ timeout: 5000 })
  const bubble = await page.locator('.helpbubble').innerText()
  ok('help explains a tapped button', /New room/.test(bubble) && /mode/.test(bubble))
  ok('help mode does not press the button', (await page.locator('.sheet').count()) === 0)
  await page.screenshot({ path: `${OUT}/acct-0-help.png` })
  await page.locator('[aria-label="Toggle mic"], [data-help="around"]').first().click()
  ok('help works on sections too', /around/i.test(await page.locator('.helpbubble').innerText()))
  await page.keyboard.press('Escape')
  await page.waitForTimeout(900)
  ok('Esc leaves help mode', (await page.locator('.helpbubble, .helphint').count()) === 0)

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
    await page.getByRole('button', { name: /👥 Users/ }).click()
    await page.waitForTimeout(1500)
    await page.screenshot({ path: `${OUT}/acct-3-users.png` })
    const svc = await page.getByRole('button', { name: /Services & keys/ }).count()
    ok('services tab hidden from admins (creators only)', svc === 0)
    await page.getByRole('button', { name: /Reports/ }).click()
    await page.waitForTimeout(1500)
    ok('reports tab opens', (await page.locator('.card').count()) > 0)

    // roles: Creator + Admin are locked for an admin, lower ones editable
    await page.getByRole('button', { name: /🎖️ Roles/ }).click()
    await page.getByText('Roles work like Discord').waitFor({ timeout: 8000 })
    const locked = await page.locator('.rolerow').filter({ hasText: 'Creator' }).getByText('🔒').count()
    ok('creator role locked for admins', locked === 1)
    await page.screenshot({ path: `${OUT}/acct-4-roles.png`, fullPage: true })
    await page.getByRole('button', { name: '＋ New role' }).click()
    await page.locator('label', { hasText: 'Name' }).locator('input').fill('Zz Test Role')
    await page.getByRole('button', { name: 'tester.png' }).click()
    await page.locator('label', { hasText: 'View stats' }).locator('input').check()
    const mgApp = await page.locator('label', { hasText: 'Services & keys' }).locator('input').isDisabled()
    ok("can't hand out permissions you don't have", mgApp)
    await page.getByRole('button', { name: 'Save role' }).click()
    await page.locator('.rolerow', { hasText: 'Zz Test Role' }).waitFor({ timeout: 8000 })
    ok('new role created', true)

    // give it to myself from Users
    await page.getByRole('button', { name: /👥 Users/ }).click()
    await page.getByPlaceholder('Search by name or @username').fill(handle)
    await page.getByRole('button', { name: 'Roles', exact: true }).first().click()
    await page.getByRole('button', { name: /Zz Test Role/ }).click()
    await page.getByText(/is now Zz Test Role/).waitFor({ timeout: 8000 })
    ok('gave a role', true)
    const adminChip = await page.locator('.rolechip', { hasText: /Admin$/ }).count()
    ok("can't give a role at your own level", adminChip === 0)

    // delete the test role again
    await page.getByRole('button', { name: /🎖️ Roles/ }).click()
    await page.locator('.rolerow', { hasText: 'Zz Test Role' }).getByRole('button', { name: 'Edit' }).click()
    page.once('dialog', (d) => d.accept())
    await page.getByRole('button', { name: 'Delete' }).click()
    await page.getByText(/Deleted Zz Test Role/).waitFor({ timeout: 8000 })
    const gone = await page.locator('.rolerow', { hasText: 'Zz Test Role' }).waitFor({ state: 'detached', timeout: 8000 }).then(() => true, () => false)
    ok('deleted the role', gone)

    // app settings: open + read only (saving would change the live app for everyone)
    await page.getByRole('button', { name: /App settings/ }).click()
    await page.getByText('Announcement banner').waitFor({ timeout: 8000 })
    ok('app settings open', true)
    await page.screenshot({ path: `${OUT}/acct-5-appsettings.png`, fullPage: true })
  }

  // public rules pages work without signing in
  const pub = await browser.newPage()
  await pub.goto(BASE + '/privacy')
  await pub.getByRole('heading', { name: 'Privacy Policy' }).waitFor({ timeout: 10000 })
  ok('/privacy page loads', true)
  await pub.close()

  // delete the account (also cleans up this test user)
  await page.locator('aside').getByRole('button', { name: /Settings/ }).click()
  await page.getByRole('button', { name: /Danger zone/ }).first().click()
  await page.locator('.dangerzone').waitFor({ timeout: 8000 })
  await page.screenshot({ path: `${OUT}/acct-6-danger.png` })
  ok('danger zone opens', (await page.getByRole('button', { name: 'Delete my account forever' }).isDisabled()))
  await page.getByPlaceholder(`Type ${handle} to confirm`).fill(handle)
  await page.getByRole('button', { name: 'Delete my account forever' }).click()
  await page.getByRole('button', { name: "Let's go" }).waitFor({ timeout: 15000 })
  ok('account deleted, back to welcome', true)
  console.log('DELETED=' + uid)
} catch (e) {
  ok('test crashed', false, e.message.split('\n')[0])
} finally {
  await browser.close()
  await server.close()
  console.log(fails ? `${fails} FAILED` : 'ALL PASSED')
  process.exit(fails ? 1 : 0)
}
