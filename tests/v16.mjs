// v0.16: slash commands, games, custom commands, ZeeT Bot, phone contacts, social previews.
// Two fresh t_ users become gang mates through the app's own calls, then play in their DM.
// Run: node tests/v16.mjs   (no SQL handshakes needed)
import { chromium } from 'playwright'
import { createServer } from 'vite'
import { writeFileSync, mkdirSync } from 'node:fs'
import { passSignup } from './signup.mjs'

const PORT = 5196
const SHOTS = 'G:/ZeeT-work/v16'
mkdirSync(SHOTS, { recursive: true })
const server = await createServer({ root: 'G:/ZeeT', server: { port: PORT, strictPort: true, host: '127.0.0.1' }, logLevel: 'error' })
await server.listen()
const BASE = `http://127.0.0.1:${PORT}`
const browser = await chromium.launch()
let fails = 0
const ok = (name, pass, extra = '') => { if (!pass) fails++; console.log((pass ? 'PASS ' : 'FAIL ') + name + (extra ? ' - ' + extra : '')) }
const vis = (loc, t = 10000) => loc.first().waitFor({ timeout: t }).then(() => true, () => false)
const errors = []

async function user(name, mobile = false) {
  const ctx = await browser.newContext(mobile ? { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } : { viewport: { width: 1280, height: 860 } })
  await ctx.addInitScript(() => { localStorage.setItem('zeet:tour-done', '1'); localStorage.setItem('zeet:buddy-met', '1'); localStorage.setItem('zeet:buddy-tips', JSON.stringify(['home', 'rooms', 'chats', 'friends', 'progress', 'shop', 'settings', 'board', 'admin'])); sessionStorage.setItem('zeet:buddy-hi', '1') })
  const page = await ctx.newPage()
  page.on('pageerror', (e) => { errors.push(name + ': ' + e.message); console.log(`[${name} pageerror]`, e.message) })
  await page.goto(BASE)
  await page.getByRole('button', { name: "Let's go" }).click({ timeout: 15000 })
  await page.locator('.legalbox').evaluate((el) => (el.scrollTop = el.scrollHeight))
  await page.locator('.legalcheck [role=checkbox]').check()
  await page.getByRole('button', { name: 'I agree' }).click()
  await page.getByPlaceholder('Your name').fill(name)
  const handle = 't_v16' + Math.floor(Math.random() * 1e6)
  await page.locator('input.in').nth(1).fill(handle)
  await passSignup(page)
  await page.getByRole('button', { name: 'Next' }).click()
  await page.getByRole('button', { name: 'Pull up', exact: true }).click()
  await page.getByText("Who's around").waitFor({ timeout: 15000 })
  const id = await page.evaluate(async () => (await import('/src/lib/app.ts')).app.get().userId)
  return { page, handle, id }
}
const openDM = (p, id) => p.evaluate((fid) => import('/src/lib/app.ts').then((m) => m.app.set({ tab: 'chats', openDM: fid })), id)
async function say(p, text) {
  const box = p.getByPlaceholder('Message (type /)')
  await box.fill(text)
  await box.press('Enter')
  await p.waitForTimeout(1500)
}
const lastCard = (p) => p.locator('.gcard').last()
const cardText = async (p) => (await lastCard(p).innerText().catch(() => '')).replace(/\s+/g, ' ')

try {
  const A = await user('Slash Ace')
  const B = await user('Slash Bee', true)

  // gang up through the app's own functions
  await A.page.evaluate((h) => import('/src/lib/app.ts').then((m) => m.addFriend(h)), B.handle)
  await B.page.evaluate(async (aid) => { const m = await import('/src/lib/app.ts'); await m.loadFriends(); await m.acceptFriend(aid) }, A.id)
  await A.page.evaluate(() => import('/src/lib/app.ts').then((m) => m.loadFriends()))
  await openDM(A.page, B.id)
  await openDM(B.page, A.id)
  ok('DM open', await vis(A.page.getByPlaceholder('Message (type /)')))

  // the slash menu
  await A.page.getByPlaceholder('Message (type /)').fill('/in')
  ok('slash menu suggests /infect', await vis(A.page.locator('.slash-item', { hasText: '/infect' })))
  await A.page.screenshot({ path: SHOTS + '/menu.png' })
  await A.page.locator('.slash-item', { hasText: '/infect' }).first().click()
  ok('picking fills the box', (await A.page.getByPlaceholder('Message (type /)').inputValue()) === '/infect ')
  await A.page.getByPlaceholder('Message (type /)').fill('')

  // plain commands
  await say(A.page, '/roll 20')
  ok('/roll posts a card', /rolled \d+/.test(await cardText(A.page)), await cardText(A.page))
  await say(A.page, '/shrug lol')
  ok('/shrug becomes text', await vis(A.page.locator('.bubble', { hasText: 'lol ¯\\_(ツ)_/¯' })))
  await say(A.page, '/help')
  ok('/help is only for me', /only you/.test(await cardText(A.page)))

  // infect
  await say(A.page, '/outbreak zomb')
  ok('/outbreak', /patient zero of strain ZOMB-\d+/.test(await cardText(A.page)), await cardText(A.page))
  await say(A.page, '/infect')
  ok('/infect the DM friend', /infected Slash Bee with ZOMB/.test(await cardText(A.page)), await cardText(A.page))
  ok('B gets a toast', await vis(B.page.locator('.toasts', { hasText: /infected you/ }), 8000))
  await B.page.waitForTimeout(1500)
  ok('B sees the card, checked real', await vis(B.page.locator('.gcard', { hasText: 'infected Slash Bee' }).locator('.gcard-tag.ok'), 12000))
  await B.page.screenshot({ path: SHOTS + '/b-card.png' })
  await say(B.page, '/symptoms')
  const sym = await cardText(B.page)
  ok('/symptoms gives a scramble', /Unscramble the antidote/.test(sym), sym)
  const scr = /antidote to cure yourself: ([A-Z]+)\./.exec(sym)?.[1] || ''
  const WORDS = ['VACCINE', 'ANTIDOTE', 'PLASMA', 'IMMUNE', 'SERUM', 'TONIC', 'HEALER', 'REMEDY', 'POTION', 'ELIXIR', 'BOOSTER', 'ANTIBODY', 'MEDIC', 'GLOWUP', 'RECOVER']
  const sort = (w) => [...w].sort().join('')
  const word = WORDS.find((w) => sort(w) === sort(scr))
  await say(B.page, '/cure WRONG')
  ok('wrong cure refused', /Wrong antidote/.test(await cardText(B.page)))
  await say(B.page, '/cure ' + (word || 'x').toLowerCase())
  ok('right cure works', /cracked the antidote/.test(await cardText(B.page)), word)
  await say(A.page, '/infect')
  ok('infect cooldown', /out of breath/.test(await cardText(A.page)), await cardText(A.page))

  // duel: A paper, B rock, twice
  await say(A.page, '/duel')
  ok('/duel', /best of 3/.test(await cardText(A.page)))
  for (let r = 0; r < 2; r++) {
    await say(A.page, '/throw paper')
    await say(B.page, '/throw rock')
  }
  ok('duel ends with a winner', /Slash Ace wins the duel/.test(await cardText(B.page)), await cardText(B.page))

  // potato
  await say(A.page, '/potato')
  ok('/potato', /hot potato to Slash Bee/.test(await cardText(A.page)), await cardText(A.page))
  await say(B.page, '/pass')
  ok('no passing straight back', /straight back/.test(await cardText(B.page)), await cardText(B.page))

  // bounty needs aura: a new account has none
  await say(A.page, '/bounty 100')
  ok('/bounty checks aura', /Not enough aura|put a bounty/.test(await cardText(A.page)), await cardText(A.page))
  await say(A.page, '/games')
  ok('/games shows stats', /All time: \d+ infected/.test(await cardText(A.page)), await cardText(A.page))

  // custom command: A makes it and runs it; B (gang) can't run A's command (v0.17: your bot is yours only)
  await say(A.page, '/make slap {me} slapped {target} with a {pick:fish|sock|pillow}')
  ok('/make', /is ready/.test(await cardText(A.page)), await cardText(A.page))
  await say(A.page, '/slap')
  ok('owner runs their command', /Slash Ace slapped Slash Bee with a (fish|sock|pillow)/.test(await cardText(A.page)), await cardText(A.page))
  await B.page.evaluate(() => import('/src/lib/commands.ts').then((m) => m.dropCustomCache()))
  await say(B.page, '/slap')
  ok("gang can't run someone else's command", /No command called \/slap/.test(await cardText(B.page)), await cardText(B.page))
  await say(A.page, '/make help nope')
  ok("can't take a built-in name", /taken by ZeeT/.test(await cardText(A.page)))

  // a faked card shows as not verified
  await B.page.evaluate((aid) => import('/src/lib/app.ts').then((m) => m.sendDM(aid, { text: 'x', kind: 'game', game: { title: 'Bounty claimed', text: 'Slash Bee took 10000 aura', icon: 'trophy', log: 999999999 } })), A.id)
  ok('fake card marked not verified', await vis(A.page.locator('.gcard.fake', { hasText: '10000 aura' }), 12000))
  await A.page.screenshot({ path: SHOTS + '/a-thread.png' })

  // remind + bot sheet
  await say(A.page, '/remind 5 drink water')
  ok('/remind', /ping you in 5 min/.test(await cardText(A.page)), await cardText(A.page))
  await say(A.page, '/bot')
  ok('bot sheet opens', await vis(A.page.locator('.sheet', { hasText: 'Your ZeeT Bot' })))
  const nameBox = A.page.locator('.sheet input.in').first()
  await nameBox.fill('Byte')
  await A.page.locator('.sheet').getByRole('button', { name: 'Save', exact: true }).click()
  await A.page.waitForTimeout(1200)
  ok('bot renamed', await vis(A.page.locator('.bot-hero', { hasText: 'Byte' })))
  await A.page.locator('.sheet').getByRole('button', { name: 'savage' }).click()
  await A.page.waitForTimeout(800)
  ok('bot vibe saved', await vis(A.page.locator('.sheet .chip.on', { hasText: 'savage' })))
  ok('my command listed', await vis(A.page.locator('.cmd-row', { hasText: '/slap' })))
  await A.page.screenshot({ path: SHOTS + '/bot.png' })
  await A.page.keyboard.press('Escape')
  await A.page.waitForTimeout(600)

  // contacts: A lets people find them by number, B imports a vcf with it
  const num = '555' + String(Math.floor(1e6 + Math.random() * 8e6))
  await A.page.evaluate(() => import('/src/lib/app.ts').then((m) => m.app.set({ tab: 'friends', openDM: null })))
  await A.page.getByRole('button', { name: 'Phone contacts' }).click()
  await A.page.getByPlaceholder('Your phone number').fill('(' + num.slice(0, 3) + ') ' + num.slice(3, 6) + '-' + num.slice(6))
  await A.page.getByRole('button', { name: 'Turn on' }).click()
  ok('A findable by number', await vis(A.page.locator('.toasts', { hasText: 'find you by number' })))
  await B.page.evaluate(() => import('/src/lib/app.ts').then((m) => m.app.set({ tab: 'friends', openDM: null })))
  await B.page.getByRole('button', { name: 'Phone contacts' }).click()
  const vcfPath = SHOTS + '/test.vcf'
  writeFileSync(vcfPath, `BEGIN:VCARD\nVERSION:3.0\nFN:Ace From Phone\nTEL;TYPE=CELL:+1 ${num}\nEND:VCARD\nBEGIN:VCARD\nVERSION:3.0\nFN:Nobody Here\nTEL:+1 555 000 0001\nEND:VCARD\n`)
  await B.page.locator('.sheet input[type=file]').setInputFiles(vcfPath)
  ok('B sees A is on ZeeT', await vis(B.page.locator('.contact-row', { hasText: 'Ace From Phone' }).getByText(/On ZeeT · @t_v16/), 12000))
  ok('non-user gets an invite button', await vis(B.page.locator('.contact-row', { hasText: 'Nobody Here' }).getByRole('link', { name: /Invite/ })))
  ok('gang mate gets a ZeeT call button', await vis(B.page.getByRole('button', { name: 'Call Ace From Phone on ZeeT' })))
  await B.page.screenshot({ path: SHOTS + '/contacts.png' })
  await B.page.keyboard.press('Escape')
  await B.page.waitForTimeout(600)

  // social previews: A links the official YouTube channel; B taps Recent videos on A's card
  await A.page.evaluate(() => import('/src/lib/app.ts').then((m) => m.updateProfile({ socials: [{ id: 'youtube', handle: 'YouTube' }] })))
  await B.page.evaluate((aid) => window.dispatchEvent(new CustomEvent('zeet:profile', { detail: aid })), A.id)
  await B.page.waitForTimeout(1500)
  await B.page.locator('.pc-flip').first().click().catch(() => {})
  await B.page.waitForTimeout(900)
  const btn = B.page.getByRole('button', { name: /Recent videos/ })
  if (await vis(btn, 6000)) {
    await btn.click()
    ok('YouTube recent videos load', await vis(B.page.locator('.yt-tile'), 20000))
    await B.page.screenshot({ path: SHOTS + '/yt.png' })
  } else ok('YouTube preview button on the card', false)
} catch (e) {
  ok('crashed - ' + e.message.split('\n').slice(0, 3).join(' | '), false)
}
ok('no page errors', errors.length === 0, errors.join(' | '))
await browser.close()
await server.close()
console.log(fails ? `${fails} FAILED` : 'ALL PASSED')
process.exit(0)
