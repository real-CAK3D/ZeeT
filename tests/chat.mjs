// v0.10 chat / moderation / stats smoke test with two fake users.
// Run: node tests/chat.mjs
//  - it prints FRIENDS=<a>,<b>: make them friends in SQL, then create G:/ZeeT-work/go1.txt
//  - later it prints MUTE_ME=<b>: set muted_until on that user, then create G:/ZeeT-work/go2.txt
import { chromium } from 'playwright'
import { createServer } from 'vite'
import { mkdirSync, existsSync, rmSync } from 'node:fs'
import { passSignup } from './signup.mjs'

const OUT = process.env.SHOTS || 'G:/ZeeT-work/shots'
mkdirSync(OUT, { recursive: true })
for (const f of ['go1', 'go2']) if (existsSync(`G:/ZeeT-work/${f}.txt`)) rmSync(`G:/ZeeT-work/${f}.txt`)
const PORT = 5194
const server = await createServer({ root: new URL('..', import.meta.url).pathname.replace(/^\/([A-Z]:)/, '$1'), server: { port: PORT, strictPort: true, host: '127.0.0.1' }, logLevel: 'error' })
await server.listen()
const BASE = `http://127.0.0.1:${PORT}`
const browser = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] })
const results = []
const ok = (name, pass, extra = '') => { results.push({ name, pass, extra }); console.log((pass ? 'PASS ' : 'FAIL ') + name + (extra ? ' - ' + extra : '')) }
const vis = (loc, timeout = 10000) => loc.first().waitFor({ timeout }).then(() => true, () => false)
const waitFile = async (page, f) => {
  for (let i = 0; i < 150 && !existsSync(`G:/ZeeT-work/${f}.txt`); i++) await page.waitForTimeout(2000)
  if (existsSync(`G:/ZeeT-work/${f}.txt`)) rmSync(`G:/ZeeT-work/${f}.txt`)
}

async function user(name, viewport) {
  const ctx = await browser.newContext({ viewport, acceptDownloads: true, permissions: ['camera', 'microphone', 'clipboard-read', 'clipboard-write'] })
  await ctx.addInitScript(() => { localStorage.setItem('zeet:tour-done', '1'); localStorage.setItem('zeet:buddy-met', '1'); localStorage.setItem('zeet:buddy-tips', JSON.stringify(['home', 'rooms', 'chats', 'friends', 'progress', 'shop', 'settings', 'board', 'admin'])); sessionStorage.setItem('zeet:buddy-hi', '1') })
  const page = await ctx.newPage()
  page.on('pageerror', (e) => console.log(`[${name} pageerror]`, e.message))
  page.on('console', (m) => m.type() === 'error' && console.log(`[${name} console]`, m.text().slice(0, 200)))
  return page
}
async function onboard(page, name) {
  await page.goto(BASE)
  await page.getByRole('button', { name: "Let's go" }).click({ timeout: 15000 })
  await page.locator('.legalbox').evaluate((el) => (el.scrollTop = el.scrollHeight))
  await page.locator('.legalcheck [role=checkbox]').check()
  await page.getByRole('button', { name: 'I agree' }).click()
  await page.getByPlaceholder('Your name').fill(name)
  await page.locator('input.in').nth(1).fill('t_' + name.toLowerCase().replace(/\W/g, '') + Math.floor(Math.random() * 1e5))
  await passSignup(page)
  await page.getByRole('button', { name: 'Next' }).click()
  await page.getByRole('button', { name: 'Pull up', exact: true }).click()
  await page.getByText("Who's around").waitFor({ timeout: 15000 })
  return page.evaluate(() => JSON.parse(localStorage.getItem('zeet-auth')).user.id)
}

try {
  const A = await user('A', { width: 1280, height: 800 })
  const B = await user('B', { width: 390, height: 844 })
  const a = await onboard(A, 'Alpha Tester')
  const b = await onboard(B, 'Bravo Tester')
  ok('both onboarded', !!a && !!b)
  console.log(`FRIENDS=${a},${b}`)
  await waitFile(A, 'go1')

  // push-notification style deep links open the DM thread straight away
  await A.goto(`${BASE}/?dm=${b}`)
  await B.goto(`${BASE}/?dm=${a}`)
  ok('deep link opens DM', await vis(A.getByPlaceholder('Message')) && (await vis(B.getByPlaceholder('Message'))))

  // typing indicator
  await A.getByPlaceholder('Message').pressSequentially('hi bra', { delay: 60 })
  ok('typing indicator', await vis(B.getByText(/Alpha Tester is typing/), 8000))
  await A.getByPlaceholder('Message').fill('hi bravo')
  await A.getByPlaceholder('Message').press('Enter')
  ok('B gets the message', await vis(B.locator('.bubble', { hasText: 'hi bravo' }), 12000))
  ok('A sees Seen', await vis(A.getByText(/· Seen/), 12000))

  // reaction (double-tap = ❤️)
  await B.locator('.bubble', { hasText: 'hi bravo' }).dblclick()
  ok('A sees the reaction', await vis(A.locator('.bubble', { hasText: 'hi bravo' }).locator('.react', { hasText: '❤️' }), 12000))
  // long-press menu reaction
  await A.locator('.bubble', { hasText: 'hi bravo' }).click({ button: 'right' })
  await A.locator('.sheet').getByRole('button', { name: '🔥' }).click()
  ok('B sees A’s 🔥 reaction', await vis(B.locator('.bubble', { hasText: 'hi bravo' }).locator('.react', { hasText: '🔥' }), 12000))

  // poll
  await A.getByRole('button', { name: 'Make a poll' }).click()
  await A.getByPlaceholder('Ask something…').fill('Pizza or tacos?')
  await A.getByPlaceholder('Option 1').fill('Pizza')
  await A.getByPlaceholder('Option 2').fill('Tacos')
  await A.getByRole('button', { name: 'Send poll' }).click()
  ok('B gets the poll', await vis(B.getByText('Pizza or tacos?'), 12000))
  await B.locator('.pollopt', { hasText: 'Tacos' }).first().click()
  const pollSynced = await A.locator('.pollopt', { hasText: 'Tacos' }).first().filter({ hasText: '100%' }).waitFor({ timeout: 12000 }).then(() => true, () => false)
  ok('poll vote reaches A', pollSynced)

  // sticker tray opens
  await A.getByRole('button', { name: 'Stickers' }).click()
  // the tray opens on the ZeeT Bot pack; your own stickers (and "Add a sticker") are under Mine
  await A.getByRole('button', { name: 'Mine', exact: true }).first().click()
  ok('sticker tray', await vis(A.getByRole('button', { name: 'Add a sticker' })))
  await A.screenshot({ path: `${OUT}/C-1-chat-A.png` })
  await B.screenshot({ path: `${OUT}/C-2-chat-B.png` })

  // moderation: B gets muted
  console.log(`MUTE_ME=${b}`)
  await waitFile(B, 'go2')
  ok('muted banner shows live', await vis(B.getByText("You're muted"), 15000))
  await B.getByPlaceholder('Message').fill('can I talk')
  await B.getByPlaceholder('Message').press('Enter')
  ok('muted send blocked', await vis(B.getByText("You can't send messages right now"), 8000))
  ok('blocked message not kept', await B.locator('.bubble', { hasText: 'can I talk' }).first().waitFor({ state: 'detached', timeout: 6000 }).then(() => true, () => false))
  await B.screenshot({ path: `${OUT}/C-3-muted.png` })

  // stats + export + push setting (A, desktop)
  await A.goto(BASE)
  await A.getByText("Who's around").waitFor({ timeout: 15000 })
  await A.locator('.side').getByRole('button', { name: /Grind/ }).click()
  await A.locator('.seg').getByRole('button', { name: 'My stats' }).click()
  ok('stats page charts', await vis(A.locator('.stats svg.chart.heat')) && (await A.locator('.stat-tile').count()) >= 6)
  await A.waitForTimeout(1200)
  await A.screenshot({ path: `${OUT}/C-4-stats.png`, fullPage: true })
  await A.locator('.seg').getByRole('button', { name: 'Grind' }).click()
  await A.getByRole('button', { name: 'Everyone' }).click()
  ok('global leaderboard', await vis(A.locator('.lbrow').first(), 8000))
  ok('invite card', await vis(A.getByText(/Pull up with the gang, earn aura/)))
  await A.locator('.side').getByRole('button', { name: /Settings/ }).click()
  const dl = A.waitForEvent('download', { timeout: 20000 }).catch(() => null)
  const exportBtn = A.getByRole('button', { name: /Download my data/ })
  if (!(await vis(exportBtn, 3000))) {
    // the button lives in the Account section
    await A.getByRole('button', { name: 'Account' }).click()
  }
  await exportBtn.first().click()
  const file = await dl
  ok('data export downloads', !!file && /zeet-my-data/.test(file.suggestedFilename()), file?.suggestedFilename())
} catch (e) {
  ok('unexpected error', false, e.message.split('\n').slice(0, 14).join(' | '))
} finally {
  const fails = results.filter((r) => !r.pass)
  console.log(fails.length ? `\n${fails.length} FAILED` : '\nALL PASSED')
  await browser.close()
  await server.close()
  process.exit(fails.length ? 1 : 0)
}
