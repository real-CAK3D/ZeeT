// Sign up on the LIVE site the way a real person does: phone size, no beta pass (so the beta welcome runs).
// Run: node tests/signup-live.mjs [url]   (prints the new t_ user id so it can be cleaned up)
import { chromium } from 'playwright'
import { passHuman } from './signup.mjs'

const BASE = process.argv[2] || 'https://zeetchat.vercel.app'
const browser = await chromium.launch()
const ctx = await browser.newContext({ viewport: { width: 375, height: 760 }, isMobile: true, hasTouch: true })
const page = await ctx.newPage()
const errors = []
page.on('pageerror', (e) => errors.push(e.message))
let fail = 0
const ok = (n, c) => { if (!c) fail++; console.log((c ? 'PASS ' : 'FAIL ') + n) }
try {
  await page.goto(BASE)
  await page.getByRole('button', { name: "Let's go" }).tap({ timeout: 20000 })
  await page.locator('.legalbox').evaluate((el) => (el.scrollTop = el.scrollHeight))
  await page.locator('.legalcheck [role=checkbox]').check()
  await page.getByRole('button', { name: 'I agree' }).tap()
  await page.getByPlaceholder('Your name').fill('Live Test')
  const handle = 't_live' + Math.floor(Math.random() * 1e6)
  await page.locator('input.in').nth(1).fill(handle)
  const pw = 'tpw-' + Math.random().toString(36).slice(2, 12)
  await page.getByPlaceholder('At least 8 characters').fill(pw)
  await page.getByPlaceholder('Type it again').fill(pw)
  await passHuman(page, { tap: true })
  await page.getByRole('button', { name: 'Next' }).tap()
  const pull = page.getByRole('button', { name: 'Pull up', exact: true })
  await pull.waitFor({ timeout: 15000 })
  ok('reached the Pull up step', true)
  await pull.tap()
  const landed = await page.getByText("Who's around").waitFor({ timeout: 20000 }).then(() => true, () => false)
  const err = await page.locator('.err, .error, [role=alert]').allTextContents().catch(() => [])
  ok('signed in and on Home' + (landed ? '' : ' (errors on screen: ' + err.join(' | ') + ')'), landed)
  await page.screenshot({ path: 'G:/ZeeT-work/signup-live.png' })
  const id = await page.evaluate(() => {
    for (const k of Object.keys(localStorage)) if (k.includes('auth-token')) { try { return JSON.parse(localStorage.getItem(k)).user.id } catch {} }
    return null
  })
  console.log('USER=' + id + ' HANDLE=' + handle)
} catch (e) {
  fail++
  console.log('FAIL crashed: ' + e.message)
  await page.screenshot({ path: 'G:/ZeeT-work/signup-live.png' }).catch(() => {})
}
ok('no page errors' + (errors.length ? ': ' + errors.join(' | ') : ''), !errors.length)
console.log(fail ? fail + ' FAILED' : 'ALL PASSED')
await browser.close()
