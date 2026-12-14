// Screenshots of the holo flip profile card, header animations and the help-button switch.
// Run: node tests/shots-holo.mjs  It prints GRANT_ME=<uid>; give that user points in SQL, then create G:/ZeeT-work/go.txt
import { chromium } from 'playwright'
import { createServer } from 'vite'
import { existsSync, rmSync } from 'node:fs'
import { passSignup } from './signup.mjs'

const PORT = 5193
const OUT = 'G:/ZeeT-work/shots'
const server = await createServer({ root: 'G:/ZeeT', server: { port: PORT, strictPort: true, host: '127.0.0.1' }, logLevel: 'error' })
await server.listen()
const browser = await chromium.launch({ args: ['--enable-unsafe-webgpu', '--use-angle=swiftshader'] })
const ctx = await browser.newContext({ viewport: { width: 420, height: 880 } })
await ctx.addInitScript(() => { localStorage.setItem('zeet:tour-done', '1'); localStorage.setItem('zeet:buddy-met', '1'); localStorage.setItem('zeet:buddy-tips', JSON.stringify(['home', 'rooms', 'chats', 'friends', 'progress', 'shop', 'settings', 'board', 'admin'])); sessionStorage.setItem('zeet:buddy-hi', '1') })
const page = await ctx.newPage()
let fails = 0
const ok = (name, pass, extra = '') => { if (!pass) fails++; console.log((pass ? 'PASS ' : 'FAIL ') + name + (extra ? ' - ' + extra : '')) }
page.on('pageerror', (e) => console.log('[pageerror]', e.message))
page.on('console', (m) => m.type() === 'error' && console.log('[console]', m.text().slice(0, 200)))
try {
  await page.goto(`http://127.0.0.1:${PORT}`)
  await page.getByRole('button', { name: "Let's go" }).click({ timeout: 15000 })
  await page.locator('.legalbox').evaluate((el) => (el.scrollTop = el.scrollHeight))
  await page.locator('.legalcheck [role=checkbox]').check()
  await page.getByRole('button', { name: 'I agree' }).click()
  await page.getByPlaceholder('Your name').fill('Holo Tester')
  await page.locator('input.in').nth(1).fill('t_holo' + Math.floor(Math.random() * 1e5))
  await passSignup(page)
  await page.getByRole('button', { name: 'Next' }).click()
  await page.getByRole('button', { name: 'Pull up', exact: true }).click()
  await page.getByText("Who's around").waitFor({ timeout: 15000 })
  const me = await page.evaluate(() => JSON.parse(localStorage.getItem('zeet-auth')).user.id)
  await page.waitForTimeout(1500)
  ok('dock tab bar shown', (await page.locator('.dockbar .dock').count()) === 1)
  ok('particle network over the background', (await page.locator('.pnet-layer canvas.pnet').count()) === 1 && (await page.locator('.bgfx').count()) === 1)
  ok('daily reward card', await page.getByText('Daily W', { exact: true }).isVisible())
  ok('help button in the dock', await page.locator('.dock-help').isVisible())
  await page.screenshot({ path: `${OUT}/H-0-home-dock.png` })
  await page.locator('.dock-more').click()
  await page.waitForTimeout(500)
  await page.screenshot({ path: `${OUT}/H-0b-more.png` })
  await page.keyboard.press('Escape')
  await page.waitForTimeout(300)
  // daily reward
  await page.getByRole('button', { name: /^Claim .* aura$/ }).click()
  ok('daily reward claimed', await page.getByText(/Daily W: \+2,000 aura/).first().waitFor({ timeout: 8000 }).then(() => true, () => false))
  await page.waitForTimeout(800)
  ok('reward card hides on Home after claiming', (await page.getByText('Daily W', { exact: true }).count()) === 0)
  // bug report
  // bug report now lives inside help: tap the dock's ? then "Report a bug"
  await page.locator('.dock-help').click()
  await page.locator('.helphint').getByRole('button', { name: /Report a bug/ }).click()
  ok('bug sheet attaches version + screen', await page.getByText(/Attached automatically: ZeeT \d+\.\d+\.\d+.*screen home/).first().waitFor({ timeout: 5000 }).then(() => true, () => false))
  await page.getByPlaceholder('What happened? What did you expect?').fill('Test bug from the screenshot script')
  await page.screenshot({ path: `${OUT}/H-6-bug.png` })
  await page.getByRole('button', { name: 'Send bug report' }).click()
  ok('bug sent', await page.getByText(/Bug sent to the team/).waitFor({ timeout: 8000 }).then(() => true, () => false))
  // plain profile card (default holo, nothing bought)
  await page.evaluate((id) => window.dispatchEvent(new CustomEvent('zeet:profile', { detail: id })), me)
  await page.locator('.holo-flip[data-ready]').waitFor({ timeout: 8000 })
  ok('holo art layer drawn under the card', (await page.locator('.holo-flip__art').count()) === 1)
  await page.waitForTimeout(1500)
  await page.screenshot({ path: `${OUT}/H-1a-card-plain-still.png` })
  {
    const b = await page.locator('.holo-flip').boundingBox()
    await page.mouse.move(b.x + b.width * 0.85, b.y + b.height * 0.2)
    await page.waitForTimeout(900)
    await page.screenshot({ path: `${OUT}/H-1b-card-plain-tilted.png` })
    await page.mouse.move(5, 5)
  }
  await page.locator('.pc-shine').click({ force: true })
  await page.waitForTimeout(900)
  ok('shine switch turns the foil off', (await page.evaluate(async () => (await import('/src/lib/settings.ts')).settings.get().holoShine)) === false)
  await page.screenshot({ path: `${OUT}/H-1c-card-shine-off.png` })
  await page.locator('.pc-shine').click({ force: true })
  await page.keyboard.press('Escape')
  await page.waitForTimeout(500)

  console.log('GRANT_ME=' + me)
  for (let i = 0; i < 90 && !existsSync('G:/ZeeT-work/go.txt'); i++) await page.waitForTimeout(2000)

  const bought = await page.evaluate(async () => {
    const s = await import('/src/lib/supabase.ts')
    const r = await s.sb.rpc('zt_buy_item', { p_item: 'hd_plasma' })
    await s.sb.rpc('zt_buy_item', { p_item: 'ho_cosmos' })
    const m = await import('/src/lib/app.ts')
    await m.refreshMe()
    return r.data?.ok ? 'ok' : r.data?.reason || r.error?.message
  })
  ok('bought Plasma wave header', bought === 'ok', bought)

  await page.evaluate((id) => window.dispatchEvent(new CustomEvent('zeet:profile', { detail: id })), me)
  await page.locator('.holo-flip').waitFor({ timeout: 8000 })
  await page.waitForTimeout(3500)
  ok('header animation drawn', (await page.locator('.pc-hdbg .hdfx canvas').count()) > 0)
  ok('holo art canvas present', (await page.locator('.holo-flip__art').count()) === 1)
  const box = await page.locator('.holo-flip').boundingBox()
  await page.mouse.move(box.x + box.width * 0.8, box.y + box.height * 0.25)
  await page.waitForTimeout(700)
  await page.screenshot({ path: `${OUT}/H-1-card-front.png` })
  await page.getByRole('button', { name: /Flip for stats/ }).click()
  await page.waitForTimeout(1400)
  ok('back shows tabs', await page.locator('.pc-back .pc-tabs').isVisible())
  await page.screenshot({ path: `${OUT}/H-2-card-back.png` })
  await page.locator('.pc-back').getByRole('button', { name: /Badges/ }).click()
  await page.waitForTimeout(600)
  await page.screenshot({ path: `${OUT}/H-3-card-back-badges.png` })
  await page.locator('.pc-back').getByRole('button', { name: /Front/ }).click()
  await page.waitForTimeout(1200)
  ok('flips back to front', await page.locator('.pc-fliprow').isVisible())
  await page.keyboard.press('Escape')
  await page.waitForTimeout(500)

  // shop: headers tab with a live preview
  await page.evaluate(async () => (await import('/src/lib/app.ts')).app.set({ tab: 'shop' }))
  await page.getByRole('button', { name: /Headers/ }).click({ timeout: 8000 })
  await page.locator('.shopcell', { hasText: 'Molten metal' }).click()
  await page.waitForTimeout(3000)
  ok('shop live header preview', (await page.locator('.shop-hdfx canvas').count()) > 0)
  await page.screenshot({ path: `${OUT}/H-4-shop-headers.png` })
  await page.getByRole('button', { name: /Holo cards/ }).click()
  await page.locator('.shopcell', { hasText: 'Holo gold' }).click()
  await page.waitForTimeout(1500)
  ok('shop holo preview', (await page.locator('.shop-holo canvas').count()) === 1)
  await page.screenshot({ path: `${OUT}/H-5-shop-holo.png` })

  // settings: help button on/off
  ok('help button shown by default', await page.locator('.dock-help').isVisible())
  await page.evaluate(async () => (await import('/src/lib/settings.ts')).settings.set({ showHelp: false }))
  await page.waitForTimeout(300)
  ok('help button hidden when switched off', (await page.locator('.dock-help').count()) === 0)
} catch (e) {
  fails++
  console.log('CRASH', e.message)
  await page.screenshot({ path: `${OUT}/H-crash.png` }).catch(() => {})
} finally {
  if (existsSync('G:/ZeeT-work/go.txt')) rmSync('G:/ZeeT-work/go.txt')
  console.log(fails ? `${fails} FAILED` : 'ALL PASSED')
  await browser.close()
  await server.close()
}
