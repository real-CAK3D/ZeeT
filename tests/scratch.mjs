// Scratch-offs, lotto and monthly pool, end to end in a browser.
// Run: node tests/scratch.mjs  It prints GRANT_ME=<uid>. Then, in SQL: give that t_ user points and the admin role,
// set zt_lotto odds = 1 and daily_limit = 6 for the run, then create G:/ZeeT-work/go.txt. Put the lotto back afterwards.
import { chromium } from 'playwright'
import { createServer } from 'vite'
import { existsSync, rmSync } from 'node:fs'
import { passSignup } from './signup.mjs'

const PORT = 5195
const OUT = 'G:/ZeeT-work/shots'
const GO = 'G:/ZeeT-work/go-scratch.txt'
if (existsSync(GO)) rmSync(GO)
const server = await createServer({ root: 'G:/ZeeT', server: { port: PORT, strictPort: true, host: '127.0.0.1' }, logLevel: 'error' })
await server.listen()
const browser = await chromium.launch()
const ctx = await browser.newContext({ viewport: { width: 420, height: 880 } })
await ctx.addInitScript(() => { localStorage.setItem('zeet:tour-done', '1'); localStorage.setItem('zeet:buddy-met', '1'); localStorage.setItem('zeet:buddy-tips', JSON.stringify(['home', 'rooms', 'chats', 'friends', 'progress', 'shop', 'settings', 'board', 'admin'])); sessionStorage.setItem('zeet:buddy-hi', '1') })
const page = await ctx.newPage()
let fails = 0
const ok = (name, pass, extra = '') => { if (!pass) fails++; console.log((pass ? 'PASS ' : 'FAIL ') + name + (extra ? ' - ' + extra : '')) }
const vis = (loc, t = 8000) => loc.waitFor({ timeout: t }).then(() => true, () => false)
page.on('pageerror', (e) => console.log('[pageerror]', e.message))
page.on('console', (m) => m.type() === 'error' && console.log('[console]', m.text().slice(0, 200)))
const points = () => page.evaluate(async () => (await import('/src/lib/app.ts')).app.get().me.points)
const goTab = (tab) => page.evaluate(async (t) => (await import('/src/lib/app.ts')).app.set({ tab: t }), tab)

/** rub the whole card back and forth like a finger would */
async function scratchCard(sel) {
  const box = await page.locator(sel).last().boundingBox()
  for (let y = box.y + 8; y < box.y + box.height - 4; y += box.height / 22) {
    await page.mouse.move(box.x + 4, y)
    await page.mouse.down()
    await page.mouse.move(box.x + box.width - 4, y, { steps: 6 })
    await page.mouse.up()
  }
}

try {
  await page.goto(`http://127.0.0.1:${PORT}`)
  await page.getByRole('button', { name: "Let's go" }).click({ timeout: 15000 })
  await page.locator('.legalbox').evaluate((el) => (el.scrollTop = el.scrollHeight))
  await page.locator('.legalcheck [role=checkbox]').check()
  await page.getByRole('button', { name: 'I agree' }).click()
  await page.getByPlaceholder('Your name').fill('Scratch Tester')
  await page.locator('input.in').nth(1).fill('t_scr' + Math.floor(Math.random() * 1e5))
  await passSignup(page)
  await page.getByRole('button', { name: 'Next' }).click()
  await page.getByRole('button', { name: 'Pull up', exact: true }).click()
  await page.getByText("Who's around").waitFor({ timeout: 15000 })
  const me = await page.evaluate(() => JSON.parse(localStorage.getItem('zeet-auth')).user.id)
  console.log('GRANT_ME=' + me)
  for (let i = 0; i < 90 && !existsSync(GO); i++) await page.waitForTimeout(2000)
  await page.reload()
  await page.getByText("Who's around").waitFor({ timeout: 15000 })
  const start = await points()
  ok('points granted', start >= 1000000, String(start))

  // the shop tab
  await goTab('shop')
  await page.locator('.seg').getByRole('button', { name: 'Scratch-offs' }).click()
  ok('six cards on sale', await vis(page.locator('.sc-pick').nth(5)) && (await page.locator('.sc-pick').count()) === 6)
  ok('price printed on the card art', (await page.locator('.sc-pick').first().locator('.sc-price').textContent()) === '2.5K')
  ok('top prize printed on the card art', (await page.locator('.sc-pick').first().locator('.sc-win').textContent()) === '50,000')
  ok('legend amounts on Match 3X', (await page.locator('.sc-pick').nth(2).locator('.sc-legend').count()) === 5)
  ok('jackpot shown', /[\d,]+/.test(await page.locator('.sc-jackpot-n').textContent()))
  await page.waitForTimeout(800)
  await page.screenshot({ path: `${OUT}/S-0-cards.png`, fullPage: true })

  // first ticket: scratch it for real
  let spent = 0
  let won = 0
  const cards = ['Quick Points', 'Spin & Win', 'Match 3X', 'Treasure Hunt', 'Royal Numbers', 'Points Blowout']
  for (let i = 0; i < cards.length; i++) {
    await page.locator('.sc-pick').nth(i).click()
    const buyBtn = page.getByRole('button', { name: /^Buy for/ })
    await buyBtn.click()
    await page.locator('.sc-play .sc-card').waitFor({ timeout: 8000 })
    const tk = await page.evaluate(async () => {
      const { sb } = await import('/src/lib/supabase.ts')
      const { data } = await sb.from('zt_scratch_tickets').select('price,prize,lotto,card_id').order('created_at', { ascending: false }).limit(1)
      return data[0]
    })
    spent += tk.price
    won += tk.prize + tk.lotto
    await page.waitForTimeout(700)
    if (i === 0) {
      await page.screenshot({ path: `${OUT}/S-1-before-scratch.png` })
      await scratchCard('.sc-play .sc-card .scratch-coat')
      await page.waitForTimeout(400)
      await page.screenshot({ path: `${OUT}/S-2-scratched.png` })
      await scratchCard('.sc-lotto .scratch-coat')
    } else {
      await page.getByRole('button', { name: 'Reveal everything' }).click()
    }
    const res = page.locator('.sc-result')
    const shown = await vis(res, 8000)
    const text = shown ? await res.textContent() : ''
    const expect = tk.prize + tk.lotto > 0 ? /You won/ : /L this time/
    ok(`${cards[i]}: result matches the server (${tk.prize}+${tk.lotto})`, shown && expect.test(text), text.slice(0, 60))
    if (tk.lotto > 0) ok(`${cards[i]}: lotto hit shown`, /ZeeT Lotto/.test(text) || tk.card_id === 'blowout')
    await page.waitForTimeout(900)
    await page.screenshot({ path: `${OUT}/S-3-${tk.card_id}.png` })
    await page.getByRole('button', { name: 'Done' }).click()
    await page.waitForTimeout(500)
  }
  await page.waitForTimeout(1500)
  const after = await points()
  ok('balance = start - spent + won', after === start - spent + won, `${start} - ${spent} + ${won} = ${after}`)

  // daily limit reached
  await page.locator('.sc-pick').first().click()
  ok('daily limit stops a 7th ticket', await vis(page.getByRole('button', { name: 'No tickets left today' })))
  await page.keyboard.press('Escape')
  await page.waitForTimeout(400)

  // monthly pool
  await page.getByPlaceholder('Aura to throw in the pot').fill('1000')
  await page.getByRole('button', { name: 'Throw in' }).click()
  ok('pool: first put-in this week earns a ticket', await vis(page.getByText(/got this week's pot ticket/)))
  await page.waitForTimeout(800)
  await page.getByPlaceholder('Aura to throw in the pot').fill('500')
  await page.getByRole('button', { name: 'Throw in' }).click()
  ok('pool: second put-in this week gives no extra ticket', await vis(page.getByText(/already have this week's ticket/)))
  ok('pool: 1 ticket counted', await vis(page.getByText('Your tickets: 1')))
  await page.locator('.sc-pool').screenshot({ path: `${OUT}/S-4-pool.png` })

  // admin: change a price and see it on the card
  await goTab('admin')
  await page.getByRole('button', { name: 'Scratch & Lotto' }).click()
  const quick = page.locator('.card', { hasText: 'Save Quick Points' })
  await quick.getByRole('spinbutton').first().fill('3000')
  await quick.getByRole('button', { name: 'Save Quick Points' }).click()
  ok('admin saved a new price', await vis(page.getByText('Quick Points saved')))
  await page.screenshot({ path: `${OUT}/S-5-admin.png`, fullPage: true })
  await goTab('shop')
  await page.locator('.seg').getByRole('button', { name: 'Scratch-offs' }).click()
  await page.locator('.sc-pick').first().waitFor()
  ok('new price shows on the card', (await page.locator('.sc-pick').first().locator('.sc-price').textContent()) === '3K')
  // put it back
  await goTab('admin')
  await page.getByRole('button', { name: 'Scratch & Lotto' }).click()
  await quick.getByRole('spinbutton').first().fill('2500')
  await quick.getByRole('button', { name: 'Save Quick Points' }).click()
  ok('price put back', await vis(page.getByText('Quick Points saved')))
} catch (e) {
  fails++
  console.log('CRASH', e.message)
  await page.screenshot({ path: `${OUT}/S-crash.png` }).catch(() => {})
} finally {
  if (existsSync(GO)) rmSync(GO)
  console.log(fails ? `${fails} FAILED` : 'ALL PASSED')
  await browser.close()
  await server.close()
}
