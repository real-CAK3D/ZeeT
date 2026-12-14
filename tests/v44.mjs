// v0.44: ZeeT gamer card is the main one, opens with a swipe up, and shows live now playing.
// Run: node tests/v42.mjs   (prints TESTUSERS=... for cleanup)
import { chromium } from 'playwright'
import { createServer } from 'vite'
import { mkdirSync } from 'node:fs'
import { passSignup } from './signup.mjs'

const OUT = 'G:/ZeeT-work/v44'
mkdirSync(OUT, { recursive: true })
const PORT = 5246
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
  await page.locator('input.in').nth(1).fill('t_v44' + Math.floor(Math.random() * 1e6))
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
  // give Alpha some gamertags + socials so the card has icons
  await A.evaluate(async () => { const m = await import('/src/lib/app.ts'); await m.updateProfile({ gamertags: { psn: 'CAK3D', xbox: 'CAK3D', steam: 'cak3d' }, socials: [{ id: 'tiktok', handle: 'uwggirlz' }, { id: 'youtube', handle: 'MrBeast' }], game: { title: 'GTA V', platform: 'PS5', at: Date.now() - 23 * 60000, source: 'discord', detail: 'Free Mode · Los Santos' }, last_seen: new Date().toISOString() }); await m.refreshMe() })
  await go(A, 'settings')
  ok('ZeeT card in Settings', await vis(A.locator('.zcard')))
  ok('card shows level + title', await vis(A.locator('.zcard').getByText('Fresh spawn')))
  ok('card shows platform icons', (await A.locator('.zcard .zcard-ic').count()) === 5, String(await A.locator('.zcard .zcard-ic').count()))
  ok('card shows what you play', await vis(A.locator('.zcard').getByText(/Playing GTA V/)))
  ok('live dot + rich presence + time', (await vis(A.locator('.zcard .zcard-dot'))) && (await vis(A.locator('.zcard').getByText(/Free Mode · Los Santos · for 23m · PS5/))), await A.locator('.zcard-now').first().innerText().catch(() => ''))
  await A.locator('.zcard').first().scrollIntoViewIfNeeded()
  await A.waitForTimeout(800)
  await A.locator('.zcard-wrap').first().screenshot({ path: OUT + '/zcard-dom.png' })
  // picture version
  const png = await A.evaluate(async () => { const z = await import('/src/ui/ZeetCard.tsx'); const m = await import('/src/lib/app.ts'); const cv = await z.drawZeetCard(m.app.get().me); return cv.toDataURL('image/png') })
  ok('picture renders and is not blocked by CORS', png.startsWith('data:image/png') && png.length > 20000, String(png.length))
  const fs = await import('node:fs')
  fs.writeFileSync(OUT + '/zcard.png', Buffer.from(png.split(',')[1], 'base64'))
  const [dl] = await Promise.all([A.waitForEvent('download', { timeout: 10000 }).catch(() => null), A.getByRole('button', { name: /Save as picture/ }).first().click()])
  ok('Save as picture downloads a PNG', !!dl && /zeet-card-.*\.png/.test(dl.suggestedFilename()), dl ? dl.suggestedFilename() : '')
  // three exophase cards
  const box = A.getByRole('textbox', { name: 'Paste your Exophase gamercard code' })
  for (const [lab, id] of [['PSN', '343682'], ['Xbox', '343683'], ['Google Play', '343684']]) {
    await box.fill(`[URL=https://www.exophase.com/user/CAK3D/][IMG]https://card.exophase.com/2/0/${id}.png?1[/IMG][/URL]`)
    await A.getByRole('combobox', { name: 'Which platform is this card' }).selectOption(lab)
    await A.getByRole('button', { name: 'Add to my profile' }).click()
    await A.waitForTimeout(1200)
  }
  const cards = await A.evaluate(async () => (await import('/src/lib/app.ts')).app.get().me.gamercards)
  ok('3 cards saved with labels', cards && cards.length === 3 && cards.map((c) => c.label).join() === 'PSN,Xbox,Google Play', JSON.stringify(cards))
  ok('box hides at 3 cards', (await box.count()) === 0)
  const bad = await A.evaluate(async () => { const { sb } = await import('/src/lib/supabase.ts'); const m = await import('/src/lib/app.ts'); const me = m.app.get().userId; const c = { src: 'exophase', id: '1', user: 'x', label: 'PSN' }; const r1 = await sb.from('zt_profiles').update({ gamercards: [c, c, c, c] }).eq('id', me); const r2 = await sb.from('zt_profiles').update({ gamercards: [{ ...c, label: '<b>hi' }] }).eq('id', me); const r3 = await sb.from('zt_profiles').update({ gamercards: [{ ...c, url: 'https://evil.example' }] }).eq('id', me); return [!!r1.error, !!r2.error, !!r3.error] })
  ok('database refuses 4 cards, odd labels and extra fields', bad.every(Boolean), JSON.stringify(bad))
  await A.getByRole('button', { name: 'Remove card 2' }).click()
  await A.waitForTimeout(1200)
  ok('remove one', (await A.evaluate(async () => (await import('/src/lib/app.ts')).app.get().me.gamercards.map((c) => c.label).join())) === 'PSN,Google Play')
  // profile card: gamer cards are NOT on the back any more; swipe up on the front opens them
  await A.evaluate(async () => window.dispatchEvent(new CustomEvent('zeet:profile', { detail: (await import('/src/lib/app.ts')).app.get().userId })))
  await A.locator('.pc-flip').first().waitFor({ timeout: 10000 })
  await A.waitForTimeout(800)
  ok('swipe-up hint on the front', await vis(A.getByRole('button', { name: 'Open gamer card' })))
  await A.locator('.pc-flip').first().click()
  await A.waitForTimeout(900)
  ok('back face no longer crams the gamer card', (await A.locator('.pcard .zcard').count()) === 0)
  await A.locator('.pc-flip').last().click()
  await A.waitForTimeout(900)
  await A.evaluate(() => {
    const el = document.querySelector('.pcard-outer')
    const r = el.getBoundingClientRect()
    const x = r.left + r.width / 2, y0 = r.top + r.height * 0.7
    const mk = (y) => new Touch({ identifier: 1, target: el, clientX: x, clientY: y })
    el.dispatchEvent(new TouchEvent('touchstart', { bubbles: true, touches: [mk(y0)], changedTouches: [mk(y0)] }))
    el.dispatchEvent(new TouchEvent('touchend', { bubbles: true, touches: [], changedTouches: [mk(y0 - 160)] }))
  })
  await A.waitForTimeout(900)
  ok('swipe up opens the gamer card panel', await vis(A.locator('.sheet .zcard, [role=dialog] .zcard')))
  ok('ZeeT card first, then the Exophase cards', await A.evaluate(() => { const z = document.querySelector('.sheet .zcard, [role=dialog] .zcard'); const g = document.querySelector('.sheet .gamercard-link, [role=dialog] .gamercard-link'); return !!z && !!g && !!(z.compareDocumentPosition(g) & Node.DOCUMENT_POSITION_FOLLOWING) }))
  ok('both Exophase cards with labels', (await A.locator('.gamercard-link:visible').count()) === 2 && (await vis(A.locator('.gamercard-tag').getByText('Google Play'))))
  await A.screenshot({ path: OUT + '/A-panel.png' })
  const [pop] = await Promise.all([A.context().waitForEvent('page', { timeout: 8000 }).catch(() => null), A.locator('.gamercard-link:visible').first().click()])
  ok('Exophase card opens the profile', !!pop && /exophase\.com\/user\/CAK3D/.test(pop.url()))
  if (pop) await pop.close().catch(() => {})
  await A.keyboard.press('Escape')
  await A.waitForTimeout(500)
  await A.keyboard.press('Escape')
  await A.waitForTimeout(600)
  await go(A, 'settings')
  await A.getByText('Show my ZeeT gamer card').click()
  await A.waitForTimeout(1200)
  ok('ZeeT card can be hidden', (await A.evaluate(async () => (await import('/src/lib/app.ts')).app.get().me.zcard)) === false)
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
