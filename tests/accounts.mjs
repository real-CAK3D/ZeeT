// Accounts + admin test: set a password, log out, log back in with username + password,
// bad codes are refused, and (after a role grant) the admin page loads its stats.
// Run: node tests/accounts.mjs   It prints GRANT_ROLE=<uid>; grant that test user 'admin' in SQL within 2 min.
import { chromium } from 'playwright'
import { createServer } from 'vite'
import { mkdirSync } from 'node:fs'
import { passSignup } from './signup.mjs'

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

let page
try {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 } })
  page = await ctx.newPage()
  page.on('pageerror', (e) => console.log('[pageerror]', e.message))
  await page.goto(BASE)
  await page.getByRole('button', { name: /I already have an account/ }).waitFor({ timeout: 15000 })
  ok('log in button on welcome', true)
  await page.getByRole('button', { name: "Let's go" }).click()
  // rules: the box stays locked until you scroll to the bottom
  await page.locator('.legalbox').waitFor({ timeout: 8000 })
  ok('rules shown before sign-up', /harass/i.test(await page.locator('.legalbox').innerText()))
  ok('checkbox locked until scrolled', await page.locator('.legalcheck [role=checkbox]').isDisabled())
  ok('"I agree" disabled at first', await page.getByRole('button', { name: 'I agree' }).isDisabled())
  await page.locator('.legalbox').evaluate((el) => (el.scrollTop = el.scrollHeight))
  await page.waitForTimeout(200)
  await page.screenshot({ path: `${OUT}/acct-0-rules.png` })
  await page.locator('.legalcheck [role=checkbox]').check()
  await page.getByRole('button', { name: 'I agree' }).click()
  ok('can agree after scrolling', true)
  await page.getByPlaceholder('Your name').fill('Acct Tester')
  await page.locator('input.in').nth(1).fill(handle)
  await passSignup(page, { pw })
  await page.getByRole('button', { name: 'Next' }).click()
  await page.getByRole('button', { name: 'Pull up', exact: true }).click()
  await page.getByText("Who's around").waitFor({ timeout: 15000 })
  const uid = await page.evaluate(() => JSON.parse(localStorage.getItem('zeet-auth')).user.id)
  console.log('GRANT_ROLE=' + uid)

  // the first-time tour starts by itself
  await page.getByText('Wsg Acct Tester').waitFor({ timeout: 8000 })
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

  // the password was set at sign-up, so Account offers "Change password"
  await page.locator('aside').getByRole('button', { name: /Settings/ }).click()
  await page.getByRole('button', { name: /Account/ }).click()
  await page.getByRole('heading', { name: 'Change password' }).waitFor({ timeout: 8000 })
  ok('password saved at sign-up', true)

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
    await page.locator('.sectabs-top button', { hasText: 'People' }).first().click(); await page.locator('.sectabs-sub button, button.chip').filter({ hasText: 'Users' }).first().click()
    await page.getByPlaceholder('Search by name or @username').waitFor({ timeout: 8000 })
    await page.waitForTimeout(1500)
    await page.screenshot({ path: `${OUT}/acct-3-users.png` })
    const svc = await page.getByRole('button', { name: /Services & keys/ }).count()
    ok('services tab hidden from admins (creators only)', svc === 0)
    await page.locator('.sectabs-top button', { hasText: 'People' }).first().click()
    await page.locator('.sectabs-sub button, button.chip').filter({ hasText: /Tickets/ }).first().click()
    await page.getByText(/Tickets work like Discord/).waitFor({ timeout: 8000 })
    ok('tickets tab opens', true)

    // roles: Creator + Admin are locked for an admin, lower ones editable
    await page.getByRole('button', { name: /^Roles/ }).click()
    await page.getByText('Roles work like Discord').waitFor({ timeout: 8000 })
    const locked = await page.locator('.rolerow').filter({ hasText: 'Creator' }).locator('svg.lucide-lock').count()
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
    await page.locator('.sectabs-top button', { hasText: 'People' }).first().click(); await page.locator('.sectabs-sub button, button.chip').filter({ hasText: 'Users' }).first().click()
    await page.getByPlaceholder('Search by name or @username').waitFor({ timeout: 8000 })
    await page.getByPlaceholder('Search by name or @username').fill(handle)
    await page.locator('button:not(.chip)').filter({ hasText: /^\s*Roles\s*$/ }).first().click()
    await page.getByRole('button', { name: /Zz Test Role/ }).click()
    await page.getByText(/is now Zz Test Role/).waitFor({ timeout: 8000 })
    ok('gave a role', true)
    const adminChip = await page.locator('.rolechip', { hasText: /Admin$/ }).count()
    ok("can't give a role at your own level", adminChip === 0)

    // delete the test role again
    await page.getByRole('button', { name: /^Roles/ }).click()
    await page.locator('.rolerow', { hasText: 'Zz Test Role' }).getByRole('button', { name: 'Edit' }).click()
    page.once('dialog', (d) => d.accept())
    await page.getByRole('button', { name: 'Delete' }).click()
    await page.getByText(/Deleted Zz Test Role/).waitFor({ timeout: 8000 })
    const gone = await page.locator('.rolerow', { hasText: 'Zz Test Role' }).waitFor({ state: 'detached', timeout: 8000 }).then(() => true, () => false)
    ok('deleted the role', gone)

    // app settings: open + read only (saving would change the live app for everyone)
    await page.locator('.sectabs-top button', { hasText: /App$/ }).first().click()
    await page.getByRole('button', { name: /App settings/ }).click()
    await page.getByText('Announcement banner').waitFor({ timeout: 8000 })
    ok('app settings open', true)
    await page.screenshot({ path: `${OUT}/acct-5-appsettings.png`, fullPage: true })

    // support: open a ticket as a user, then handle it as staff
    await page.evaluate(() => sessionStorage.setItem('zeet:settings-sec', 'support'))
    await page.locator('aside').getByRole('button', { name: /Settings/ }).click()
    await page.waitForTimeout(800)
    await page.evaluate(() => window.dispatchEvent(new CustomEvent('zeet:settings-sec', { detail: 'support' })))
    await page.getByPlaceholder('Short title').fill('Test ticket ' + handle)
    await page.getByPlaceholder("Tell us what's going on").fill('Automated test, please ignore')
    await page.getByRole('button', { name: 'Send to staff' }).click()
    await page.locator('.ticketrow', { hasText: 'Test ticket ' + handle }).waitFor({ timeout: 10000 })
    ok('user opened a support ticket', true)
    await page.locator('aside').getByRole('button', { name: /Admin/ }).click()
    await page.locator('.sectabs-top button', { hasText: 'People' }).first().click()
    await page.locator('.sectabs-sub button, button.chip').filter({ hasText: /Tickets/ }).first().click()
    await page.locator('.ticketrow', { hasText: 'Test ticket ' + handle }).click()
    await page.getByPlaceholder('Reply to them…').fill('Staff reply from the test')
    await page.getByRole('button', { name: 'Send', exact: true }).click()
    await page.getByText('Staff reply from the test').waitFor({ timeout: 8000 })
    await page.getByRole('button', { name: /Escalate to Creators/ }).waitFor({ timeout: 8000 }).catch(() => {})
    ok('staff can reply (and it auto-claims)', (await page.getByText(/Being handled/).count()) > 0)
    await page.getByRole('button', { name: 'Resolve', exact: true }).click()
    await page.getByText(/Resolved by/).waitFor({ timeout: 8000 })
    ok('staff can resolve a ticket', true)
    await page.screenshot({ path: `${OUT}/acct-7-ticket.png` })
    await page.keyboard.press('Escape')

    // badges: give myself a limited badge, sell it, unlist it, take it back
    await page.locator('.sectabs-top button', { hasText: 'Economy' }).first().click()
    await page.locator('.sectabs-sub button, button.chip').filter({ hasText: /Badges/ }).first().click()
    await page.getByText('Community').first().waitFor({ timeout: 8000 })
    await page.screenshot({ path: `${OUT}/acct-8-badges.png` })
    await page.getByRole('button', { name: /Give \/ take a badge/ }).click()
    await page.getByPlaceholder('Search by name or @username').last().fill(handle)
    await page.locator('.sheet .card', { hasText: '@' + handle }).click()
    await page.locator('.sheet .votecell', { hasText: 'Giveaway Winner' }).click()
    await page.getByText('Gave Giveaway Winner').waitFor({ timeout: 8000 })
    ok('staff gave a limited badge', true)
    await page.keyboard.press('Escape')
    await page.locator('aside').getByRole('button', { name: /Swag shop/ }).click()
    await page.getByRole('button', { name: /Drip market/ }).click()
    await page.getByRole('button', { name: 'My badges' }).click()
    const row = page.locator('.card', { hasText: 'Giveaway Winner' }).last()
    await row.getByPlaceholder('Price').fill('250000')
    await row.getByRole('button', { name: 'Sell' }).click()
    await page.getByText('Listed on the market').waitFor({ timeout: 8000 })
    await page.getByRole('button', { name: 'For sale' }).click()
    await page.locator('.mcell', { hasText: 'Giveaway Winner' }).waitFor({ timeout: 8000 })
    ok('listed a badge on the market', true)
    await page.screenshot({ path: `${OUT}/acct-9-market.png` })
    await page.getByRole('button', { name: 'My badges' }).click()
    await page.locator('.card', { hasText: 'Giveaway Winner' }).last().getByRole('button', { name: 'Unlist' }).click()
    await page.getByText('Taken off the market').waitFor({ timeout: 8000 })
    ok('unlisted it', true)
    await page.getByRole('button', { name: 'All badges' }).click()
    ok('all badges shown', (await page.locator('.mcell').count()) >= 50, String(await page.locator('.mcell').count()))

    // transcripts: search works, audit log is creators-only
    await page.locator('aside').getByRole('button', { name: /Admin/ }).click()
    await page.locator('.sectabs-top button', { hasText: 'Stats' }).first().click()
    await page.locator('.sectabs-sub button, button.chip').filter({ hasText: /Transcripts/ }).first().click()
    await page.getByRole('button', { name: 'Search', exact: true }).click()
    await page.getByText(/\d+ messages?/).first().waitFor({ timeout: 10000 })
    ok('transcript search runs', true)
    ok('audit log hidden from admins', (await page.getByRole('button', { name: /Audit log/ }).count()) === 0)
    await page.screenshot({ path: `${OUT}/acct-10-transcripts.png`, fullPage: true })
  }

  // public rules pages work without signing in
  const pub = await browser.newPage()
  await pub.goto(BASE + '/privacy')
  await pub.getByRole('heading', { name: 'Privacy Policy' }).waitFor({ timeout: 10000 })
  ok('/privacy page loads', true)
  await pub.close()

  // delete the account (also cleans up this test user)
  // Settings now opens on Profile; the Danger zone link lives under Me › Account
  await page.evaluate(() => sessionStorage.setItem('zeet:settings-sec', 'account'))
  await page.locator('aside').getByRole('button', { name: /Settings/ }).click()
  await page.waitForTimeout(800)
  await page.evaluate(() => window.dispatchEvent(new CustomEvent('zeet:settings-sec', { detail: 'account' })))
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
  ok('test crashed', false, e.message.split('\n').slice(0, 10).join(' | '))
  await page?.screenshot({ path: `${OUT}/acct-crash.png` }).catch(() => {})
} finally {
  await browser.close()
  await server.close()
  console.log(fails ? `${fails} FAILED` : 'ALL PASSED')
  process.exit(fails ? 1 : 0)
}
