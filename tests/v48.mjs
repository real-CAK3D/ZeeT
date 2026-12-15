// v0.48: ZeeT events on Home, idea + bug go to the Discord sync outbox.
// Run: node tests/v48.mjs
import { chromium } from 'playwright'
import { createServer } from 'vite'
import { mkdirSync } from 'node:fs'
import { passSignup } from './signup.mjs'

const OUT = 'G:/ZeeT-work/v48'
mkdirSync(OUT, { recursive: true })
const PORT = 5250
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
  await page.locator('input.in').nth(1).fill('t_v48' + Math.floor(Math.random() * 1e6))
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
  await go(A, 'home')
  ok('ZeeT events card on Home', await vis(A.getByText('ZeeT events')))
  ok('Game Night listed', await vis(A.locator('.zev').getByText(/Game Night/)))
  await A.locator('.zev').first().scrollIntoViewIfNeeded()
  await A.screenshot({ path: OUT + '/home-events.png' })
  const r = await A.evaluate(async () => {
    const { sb } = await import('/src/lib/supabase.ts')
    const { openTicket } = await import('/src/ui/Support.tsx')
    const idea = await sb.rpc('zt_idea_submit', { p_title: 'Test idea from v48', p_body: 'Sync test, will be deleted.' })
    const bug = await openTicket('bug', 'Bug on home: sync test v48', 'Sync test bug, will be deleted.', null, { bug: { device: 'SECRET-DEVICE-INFO' } })
    return { idea: idea.error?.message || 'ok', bug }
  })
  ok('idea + bug sent', r.idea === 'ok' && r.bug > 0, JSON.stringify(r))
  // bug sheet says what goes to Discord
  await A.evaluate(async () => (await import('/src/ui/BugReport.tsx')).openBugReport())
  ok('bug sheet explains Discord sync', await vis(A.getByText(/bug-reports board on the ZeeT Chat Discord/)))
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
