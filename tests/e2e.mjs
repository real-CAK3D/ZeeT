// End-to-end smoke test: two fake users join the same room and see/hear each other.
// Run: node tests/e2e.mjs   (screenshots go to G:/ZeeT-work/shots)
import { chromium } from 'playwright'
import { createServer } from 'vite'
import { mkdirSync } from 'node:fs'
import { passSignup } from './signup.mjs'

const OUT = process.env.SHOTS || 'G:/ZeeT-work/shots'
mkdirSync(OUT, { recursive: true })
const PORT = 5191
const server = await createServer({ root: new URL('..', import.meta.url).pathname.replace(/^\/([A-Z]:)/, '$1'), server: { port: PORT, strictPort: true, host: '127.0.0.1' }, logLevel: 'error' })
await server.listen()
const BASE = `http://127.0.0.1:${PORT}`
const browser = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required'] })
const results = []
const ok = (name, pass, extra = '') => { results.push({ name, pass, extra }); console.log((pass ? 'PASS ' : 'FAIL ') + name + (extra ? ' - ' + extra : '')) }
const ids = []

async function user(name, viewport) {
  const ctx = await browser.newContext({ viewport, permissions: ['camera', 'microphone', 'clipboard-read', 'clipboard-write'] })
  await ctx.addInitScript(() => { localStorage.setItem('zeet:tour-done', '1'); localStorage.setItem('zeet:buddy-met', '1'); localStorage.setItem('zeet:buddy-tips', JSON.stringify(['home', 'rooms', 'chats', 'friends', 'progress', 'shop', 'settings', 'board', 'admin'])); sessionStorage.setItem('zeet:buddy-hi', '1') })
  const page = await ctx.newPage()
  page.on('pageerror', (e) => console.log(`[${name} pageerror]`, e.message))
  page.on('console', (m) => m.type() === 'error' && console.log(`[${name} console]`, m.text().slice(0, 200)))
  return page
}

async function onboard(page, name, shotPrefix) {
  await page.goto(BASE)
  await page.waitForTimeout(900)
  await page.screenshot({ path: `${OUT}/${shotPrefix}-0-splash.png` })
  await page.getByRole('button', { name: "Let's go" }).click({ timeout: 15000 })
  await page.locator('.legalbox').evaluate((el) => (el.scrollTop = el.scrollHeight))
  await page.locator('.legalcheck [role=checkbox]').check()
  await page.getByRole('button', { name: 'I agree' }).click()
  await page.getByPlaceholder('Your name').fill(name)
  await page.locator('input.in').nth(1).fill('t_' + name.toLowerCase().replace(/\W/g, '') + Math.floor(Math.random() * 1e5))
  await passSignup(page)
  await page.getByRole('button', { name: 'Next' }).click()
  await page.screenshot({ path: `${OUT}/${shotPrefix}-1-look.png` })
  await page.getByRole('button', { name: 'Pull up', exact: true }).click()
  await page.getByText("Who's around").waitFor({ timeout: 15000 })
  const uid = await page.evaluate(() => JSON.parse(localStorage.getItem('zeet-auth')).user.id)
  ids.push(uid)
  return uid
}

try {
  const A = await user('A', { width: 1280, height: 800 })
  const B = await user('B', { width: 390, height: 844 })
  await onboard(A, 'Alpha Tester', 'A')
  ok('A onboarded', true)
  await A.screenshot({ path: `${OUT}/A-2-home.png` })
  await onboard(B, 'Bravo Tester', 'B')
  ok('B onboarded', true)
  await B.screenshot({ path: `${OUT}/B-2-home.png` })

  // A creates a study room
  await A.getByRole('button', { name: /New room/ }).first().click()
  await A.getByPlaceholder(/Room name/).fill('E2E Study Room')
  await A.locator('.sheet .card', { hasText: 'Study' }).click()
  await A.getByRole('button', { name: 'Create room' }).click()
  await A.locator('.sheet .code').waitFor({ timeout: 15000 })
  const code = (await A.locator('.sheet .code').innerText()).trim()
  ok('room created', /^[A-Z0-9]{6}$/.test(code), code)
  await A.screenshot({ path: `${OUT}/A-3-invite.png` })
  await A.getByRole('button', { name: 'Go in →' }).click()
  await A.getByRole('button', { name: 'Join video' }).click({ timeout: 15000 })
  await A.getByRole('button', { name: /Start the hangout|Pull up to the hangout/ }).click({ timeout: 15000 })
  await A.locator('.call .tile').first().waitFor({ timeout: 20000 })
  ok('A in call', true)

  // B joins via the QR/link URL
  await B.goto(`${BASE}/j/${code}`)
  await B.getByRole('button', { name: 'Join video' }).click({ timeout: 25000 })
  await B.getByRole('button', { name: /Pull up to the hangout|Start the hangout/ }).click({ timeout: 25000 })
  await B.locator('.call .tile').first().waitFor({ timeout: 20000 })
  ok('B in call via link', true)

  // wait for P2P media both ways
  const connected = async (page) =>
    page.waitForFunction(() => {
      const vids = [...document.querySelectorAll('.call video')]
      return vids.some((v) => v.dataset.peer && v.srcObject && v.srcObject.getVideoTracks().length && v.videoWidth > 0)
    }, null, { timeout: 30000 }).then(() => true, () => false)
  ok('A receives B video', await connected(A))
  ok('B receives A video', await connected(B))
  const audio = await A.waitForFunction(() => [...document.querySelectorAll('audio')].some((a) => a.srcObject && a.srcObject.getAudioTracks().length), null, { timeout: 10000 }).then(() => true, () => false)
  const diag = await A.evaluate(() => [...document.querySelectorAll('audio')].map((a) => a.srcObject ? a.srcObject.getTracks().map((t) => t.kind + ':' + t.readyState).join('|') : 'none').join(' ; '))
  ok('A has B audio', audio, diag)
  await A.screenshot({ path: `${OUT}/A-4-call.png` })
  await B.screenshot({ path: `${OUT}/B-4-call.png` })

  // chat
  await B.getByRole('button', { name: 'Chat', exact: true }).click()
  await B.getByPlaceholder('Message the room').fill('hello from bravo')
  await B.getByPlaceholder('Message the room').press('Enter')
  await A.getByRole('button', { name: 'Chat', exact: true }).click()
  ok('chat delivered', await A.getByText('hello from bravo').waitFor({ timeout: 10000 }).then(() => true, () => false))

  // poll (animated)
  await A.getByRole('button', { name: /Polls/ }).click()
  await A.getByPlaceholder(/Question/).fill('Pizza or tacos?')
  await A.getByPlaceholder('Option 1').fill('Pizza')
  await A.getByPlaceholder('Option 2').fill('Tacos')
  await A.getByRole('button', { name: 'Launch poll' }).click()
  await B.getByRole('button', { name: /Polls/ }).click()
  await B.locator('.pollopt', { hasText: 'Tacos' }).click({ timeout: 10000 })
  await A.waitForTimeout(1500)
  ok('poll vote synced', (await A.locator('.pollopt', { hasText: 'Tacos' }).innerText()).includes('100%'))
  await A.screenshot({ path: `${OUT}/A-5-poll.png` })

  // shared timer
  await A.getByRole('button', { name: /Do stuff/ }).click()
  await A.getByText('Pomodoro 25/5').click()
  await B.getByRole('button', { name: /Do stuff/ }).click()
  ok('timer synced', await B.getByText('Locked in').first().waitFor({ timeout: 8000 }).then(() => true, () => false))
  await B.screenshot({ path: `${OUT}/B-5-timer.png` })

  // reactions + hand
  await B.getByRole('button', { name: 'Raise hand' }).click()
  ok('hand raised seen', await A.locator('.tile .hand').first().waitFor({ timeout: 8000 }).then(() => true, () => false))

  // mute toggles presence
  await B.getByRole('button', { name: 'Toggle mic' }).click()
  await A.waitForTimeout(1500)
  await A.screenshot({ path: `${OUT}/A-6-hand-muted.png` })

  // leave
  // leaving a call goes back to the room's text chat; Back from there returns home
  await B.getByRole('button', { name: 'Leave' }).click()
  await B.locator('.roomhome').getByRole('button', { name: 'Back' }).click({ timeout: 8000 })
  ok('B left', await B.getByText("Who's around").waitFor({ timeout: 8000 }).then(() => true, () => false))
  await A.getByRole('button', { name: 'Leave' }).click()
  await A.locator('.roomhome').getByRole('button', { name: 'Back' }).click({ timeout: 8000 })
  await A.getByText("Who's around").waitFor({ timeout: 8000 })

  // ---------- wave 2 ----------
  const nav = (page, label) => page.locator('.side .navbtn:visible, .nav button:visible').filter({ hasText: label }).first().click()
  const vis = (loc, t = 10000) => loc.waitFor({ timeout: t }).then(() => true, () => false)

  // daily check-in paid points
  await B.waitForTimeout(1500)
  const pts = await B.evaluate(() => Number(document.querySelector('.hero .points .pcount')?.getAttribute('data-value') || 0))
  ok('check-in points shown', pts > 0, String(pts))

  // A edits profile: about + gamertag
  await nav(A, 'Settings')
  await A.getByPlaceholder(/What are you into/).fill('Gym, chem, and Rocket League')
  await A.getByPlaceholder('Pronouns (optional)').fill('they/them')
  await A.getByRole('button', { name: 'Save' }).nth(1).click()
  await A.waitForTimeout(800)
  await A.getByRole('button', { name: /Add a platform/ }).click()
  await A.getByRole('button', { name: 'Xbox', exact: false }).last().click()
  await A.getByRole('textbox', { name: 'Xbox' }).fill('AlphaGT')
  await A.getByRole('textbox', { name: 'Xbox' }).blur()
  await A.waitForTimeout(800)
  await A.getByRole('button', { name: /Preview my profile card/ }).click()
  await A.waitForTimeout(800)
  await A.screenshot({ path: `${OUT}/A-7a-card-front.png` })
  await A.getByRole('button', { name: /Flip for stats/ }).click({ force: true })
  ok('own profile card shows about', await vis(A.locator('.pc-back').getByText('Gym, chem, and Rocket League')))
  ok('own card shows gamertag', await vis(A.locator('.pc-back').getByText('AlphaGT')))
  await A.waitForTimeout(1300)
  await A.screenshot({ path: `${OUT}/A-7-profilecard.png` })
  await A.locator('.pc-back').getByRole('button', { name: 'Close' }).click()

  // B opens A's card from the room's people list and sends a gift
  await nav(B, 'Rooms')
  await B.locator('.card', { hasText: 'E2E Study Room' }).first().click()
  await B.getByRole('button', { name: /People/ }).click()
  await B.locator('.sheet .card', { hasText: 'Alpha Tester' }).locator('.avatar').click()
  ok('B opens A profile card', await vis(B.locator('.holo-flip__face--front .pcard').getByText('Alpha Tester')))
  await B.getByRole('button', { name: /Flip for stats/ }).click({ force: true })
  ok('gamertag hidden from non-friend', await vis(B.locator('.pc-back').getByText(/visible to the gang/), 4000))
  // community badges: B votes one onto A
  await B.locator('.pc-back .pc-tabs').getByRole('button', { name: /^Badges/ }).click()
  await B.locator('.pc-back').getByRole('button', { name: /Vote badges/ }).click()
  await B.locator('.backdrop.top .votecell', { hasText: 'Goated' }).click()
  ok('voted a badge onto a friend', await vis(B.locator('.backdrop.top .votecell', { hasText: 'Goated' }).getByText(/1\/\d+ · your vote/), 8000))
  await B.screenshot({ path: `${OUT}/B-vote-badges.png` })
  await B.locator('.backdrop.top .sheet').getByRole('button', { name: 'Close' }).click()
  await B.locator('.pc-back .pc-tabs').getByRole('button', { name: /^Lore/ }).click()
  await B.locator('.pc-back').getByRole('button', { name: /Front/ }).click()
  // the flip back can be missed while the vote sheet is still closing; make sure the front is showing
  for (let i = 0; i < 3 && (await B.locator('.holo-flip__face--front[aria-hidden]').count()); i++) {
    await B.waitForTimeout(500)
    if (await B.locator('.holo-flip__face--front[aria-hidden]').count()) await B.locator('.pc-back').getByRole('button', { name: /Front/ }).click({ force: true })
  }
  await B.locator('.holo-flip__face--front .pcard').getByRole('button', { name: 'Gift', exact: true }).click({ force: true })
  await B.locator('.giftcell', { hasText: 'Rose' }).click()
  await B.getByRole('button', { name: /Send 🌹/ }).click()
  ok('gift sent', await vis(B.getByText(/Sent 🌹 to Alpha Tester/), 8000))
  ok('A notified of gift', await vis(A.getByText(/sent you 🌹/), 8000))
  await B.screenshot({ path: `${OUT}/B-7-gift.png` })
  await B.keyboard.press('Escape')
  await B.waitForTimeout(400)
  await B.keyboard.press('Escape')

  // progress page
  await nav(A, 'Grind')
  ok('progress quests', await vis(A.getByText('Daily side quests')))
  await A.waitForTimeout(1200)
  await A.screenshot({ path: `${OUT}/A-8-progress.png`, fullPage: true })

  // groups: A creates, attaches the room, B joins by link, A limits B's rooms
  await nav(A, 'Rooms')
  await A.getByRole('button', { name: /Groups/ }).click()
  await A.getByRole('button', { name: /New group/ }).click()
  await A.getByPlaceholder(/Group name/).fill('E2E Squad')
  await A.getByRole('button', { name: 'Create group' }).click()
  await A.getByRole('button', { name: /^Invite$/ }).click()
  const gcode = (await A.locator('.sheet .code').innerText({ timeout: 10000 })).trim()
  ok('group created', /^[A-Z0-9]{7}$/.test(gcode), gcode)
  await A.locator('.sheet').getByRole('button', { name: /^Rooms/ }).click()
  await A.locator('.sheet .chip', { hasText: 'E2E Study Room' }).click()
  ok('room attached to group', await vis(A.locator('.sheet .card', { hasText: 'E2E Study Room' }).getByRole('button', { name: /Default/ })))
  await B.goto(`${BASE}/g/${gcode}`)
  ok('B joined group by link', await vis(B.getByText("You're in E2E Squad!"), 20000))
  await A.locator('.sheet').getByRole('button', { name: /^Members/ }).click()
  await A.waitForTimeout(800)
  await A.keyboard.press('Escape')
  await A.waitForTimeout(400)
  await A.locator('.card', { hasText: 'E2E Squad' }).click()
  await A.locator('.sheet .card', { hasText: 'Bravo Tester' }).getByRole('button', { name: /Rooms/ }).click()
  await A.screenshot({ path: `${OUT}/A-9-group-access.png` })
  await A.locator('.sheet .card', { hasText: 'Bravo Tester' }).locator('.setrow', { hasText: 'E2E Study Room' }).locator('.toggle').click()
  await A.waitForTimeout(1500)
  const gone = await B.waitForFunction(() => ![...document.querySelectorAll('.card')].some((c) => c.textContent.includes('E2E Study Room')), null, { timeout: 10000 }).then(() => true, () => false)
  ok('admin removed B room access (live)', gone)

  // ---------- flair shop ----------
  A.on('dialog', (d) => d.accept())
  await A.keyboard.press('Escape')
  await A.waitForTimeout(500)
  await nav(A, 'Swag shop')
  ok('shop opens', await vis(A.getByRole('heading', { name: 'Swag shop' })))
  await A.locator('.shopcell', { hasText: 'Sky ring' }).click()
  ok('too poor shows need-more', await vis(A.getByRole('button', { name: /^Need .* more$/ })))
  // the runner credits points to this user through SQL, then the test continues
  console.log('GRANT_ME=' + ids[0])
  // the balance updates live (realtime on my own profile row), no reload needed
  const rich = await A.waitForFunction(() => Number(document.querySelector('h1 + .points .pcount')?.getAttribute('data-value') || 0) >= 2000000, null, { timeout: 120000 }).then(() => true, () => false)
  ok('points credited live', rich)
  const GROUP = { Frames: 'Avatar', 'Avatar FX': 'Avatar', 'Name color': 'Name', 'Name FX': 'Name', Titles: 'Name', 'Card FX': 'Profile card', Entrances: 'In rooms' }
  const buy = async (tab, name) => {
    await A.locator('.sectabs-top button', { hasText: GROUP[tab] }).click()
    await A.locator('.sectabs-sub button', { hasText: tab }).first().click()
    await A.locator('.shopcell', { hasText: name }).first().click()
    await A.getByRole('button', { name: /^Buy · / }).click()
    return vis(A.getByText(`${name} unlocked and equipped`), 8000)
  }
  ok('buy frame', await buy('Frames', 'Rainbow spin'))
  ok('buy avatar fx', await buy('Avatar FX', 'Royal crown'))
  ok('buy name color', await buy('Name color', 'Sunset'))
  ok('buy name fx', await buy('Name FX', 'Rainbow'))
  ok('buy title', await buy('Titles', 'The GOAT'))
  ok('buy card fx', await buy('Card FX', 'Sakura'))
  ok('buy entrance', await buy('Entrances', 'Confetti pop'))
  ok('frame renders', (await A.locator('.shop-hero .avatar.fr-spin').count()) === 1)
  ok('name fx renders', (await A.locator('.shop-hero .uname.nf-rainbow').count()) === 1)
  await A.waitForTimeout(800)
  await A.screenshot({ path: `${OUT}/A-10-shop.png`, fullPage: true })
  // B sees A's flair on the profile card (they share a group)
  await B.reload()
  await B.getByText("Who's around").waitFor({ timeout: 15000 })
  await B.evaluate((id) => window.dispatchEvent(new CustomEvent('zeet:profile', { detail: id })), ids[0])
  ok('others see title', await vis(B.locator('.holo-flip__face--front .pcard .titletag', { hasText: 'The GOAT' })))
  ok('others see frame + card fx', (await B.locator('.holo-flip__face--front .pcard .avatar.fr-spin').count()) === 1 && (await B.locator('.holo-flip__face--front .pcard .cardfx-cf_sakura').count()) === 1)
  await B.waitForTimeout(1500)
  await B.screenshot({ path: `${OUT}/B-10-flair-card.png` })
  await B.screenshot({ path: `${OUT}/B-9-rooms.png` })
} catch (e) {
  ok('unexpected error', false, e.message.split('\n').slice(0, 14).join(' | '))
  for (const [i, p] of browser.contexts().flatMap((c) => c.pages()).entries()) await p.screenshot({ path: `${OUT}/fail-${i}.png` }).catch(() => {})
} finally {
  console.log('TEST_USER_IDS=' + ids.join(','))
  await browser.close()
  await server.close()
  const failed = results.filter((r) => !r.pass).length
  console.log(`\n${results.length - failed}/${results.length} passed`)
  process.exit(failed ? 1 : 0)
}
