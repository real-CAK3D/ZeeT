// v0.15 test: statuses + busy calls, linked accounts, grouped tabs, help box + ™, private beta,
// invite-only + welcome posts, room-mate DMs, keep screen on, gang map + avatars, swag drop.
// Run: node tests/v15.mjs
//  - it prints FRIENDS=<a>,<b>: make them friends in SQL, then create G:/ZeeT-work/go-v15.txt
//  - a third user (C) is NOT their friend; C joins A's room to test room-mate DMs
import { chromium } from 'playwright'
import { createServer } from 'vite'
import { mkdirSync, existsSync, rmSync } from 'node:fs'
import { passSignup, passHuman } from './signup.mjs'

const OUT = process.env.SHOTS || 'G:/ZeeT-work/shots'
mkdirSync(OUT, { recursive: true })
const GO = 'G:/ZeeT-work/go-v15.txt'
if (existsSync(GO)) rmSync(GO)
const PORT = 5198
const server = await createServer({ root: new URL('..', import.meta.url).pathname.replace(/^\/([A-Z]:)/, '$1'), server: { port: PORT, strictPort: true, host: '127.0.0.1' }, logLevel: 'error' })
await server.listen()
const BASE = `http://127.0.0.1:${PORT}`
const browser = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] })
const results = []
const ok = (name, pass, extra = '') => { results.push({ name, pass, extra }); console.log((pass ? 'PASS ' : 'FAIL ') + name + (extra ? ' - ' + extra : '')) }
const vis = (loc, timeout = 10000) => loc.first().waitFor({ timeout }).then(() => true, () => false)

async function user(name, viewport, geo) {
  const ctx = await browser.newContext({ viewport, permissions: ['camera', 'microphone', ...(geo ? ['geolocation'] : [])], geolocation: geo })
  await ctx.addInitScript(() => { localStorage.setItem('zeet:tour-done', '1'); localStorage.setItem('zeet:buddy-met', '1'); localStorage.setItem('zeet:buddy-tips', JSON.stringify(['home', 'rooms', 'chats', 'friends', 'progress', 'shop', 'settings', 'board', 'admin'])); sessionStorage.setItem('zeet:buddy-hi', '1') })
  const page = await ctx.newPage()
  page.on('pageerror', (e) => console.log(`[${name} pageerror]`, e.message))
  page.on('console', (m) => m.type() === 'error' && !/Failed to load resource|WebSocket/.test(m.text()) && console.log(`[${name} console]`, m.text().slice(0, 200)))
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
const nav = (page, label) => page.locator('.side .navbtn:visible, .nav button:visible').filter({ hasText: label }).first().click()

try {
  // ---------- landing: ™ + help box (no account) ----------
  const L = await user('L', { width: 1280, height: 800 })
  await L.goto(BASE + '/home')
  ok('landing: ZeeT Chat™ brand', await vis(L.locator('.lp-word', { hasText: 'ZeeT Chat' })))
  ok('landing: tab title has ™', (await L.title()).includes('™'))
  await L.getByRole('button', { name: /Can't get into your account/ }).click()
  ok('help form opens', await vis(L.locator('.lp-helpform')))
  ok('help form warns about passwords', await vis(L.getByText('Never send us your password')))
  await L.getByPlaceholder(/Your ZeeT username/).fill('t_helpme')
  await L.getByPlaceholder(/How can we reach you/).fill('test-only contact')
  await L.locator('.lp-helpform textarea').fill('v15 test: forgot my password on a new phone')
  await passHuman(L)
  await L.getByRole('button', { name: 'Send to the ZeeT team' }).click()
  ok('help request sent', await vis(L.getByText('Sent! We got it.'), 10000))
  await L.locator('#help').screenshot({ path: `${OUT}/v15-help.png` })

  // ---------- private beta screen (status faked so we don't need 5 real people) ----------
  await L.goto(BASE)
  ok('beta: spots left shown', await vis(L.locator('.betapill', { hasText: /tester spots left/ }), 15000))
  await L.route('**/rpc/zt_beta_status', (r) => r.fulfill({ json: { beta: true, open: false, testers: 5, cap: 5, ends: new Date(Date.now() + 3 * 864e5).toISOString() } }))
  await L.reload()
  ok('beta: full screen when spots are gone', await vis(L.locator('.betafull', { hasText: 'private beta' }), 15000))
  ok('beta: no sign-up button while full', !(await L.getByRole('button', { name: "Let's go" }).count()))
  ok('welcome screen: Get help link', await vis(L.getByRole('link', { name: /Can't get in/ })))
  await L.screenshot({ path: `${OUT}/v15-beta-full.png` })
  await L.context().close()

  // ---------- three users: A + B friends, C only shares a room with A ----------
  const A = await user('A', { width: 1280, height: 800 }, { latitude: 40.7128, longitude: -74.006 })
  const B = await user('B', { width: 1280, height: 800 },{ latitude: 40.7306, longitude: -73.9866 })
  const C = await user('C', { width: 1280, height: 800 })
  const a = await onboard(A, 'Alpha Tester')
  const b = await onboard(B, 'Bravo Tester')
  const c = await onboard(C, 'Charlie Tester')
  ok('three onboarded', !!a && !!b && !!c)
  console.log(`FRIENDS=${a},${b}`)
  console.log(`USERS=${a},${b},${c}`)
  for (let i = 0; i < 150 && !existsSync(GO); i++) await A.waitForTimeout(2000)
  if (existsSync(GO)) rmSync(GO)

  // ---------- invite-only: C sees nothing of A ----------
  await nav(C, 'Rooms')
  ok('stranger sees no rooms', !(await C.locator('.card', { hasText: 'v15 Room' }).count()))

  // ---------- A makes a room, C joins: welcome post ----------
  await nav(A, 'Home')
  await A.getByRole('button', { name: /New room/ }).first().click()
  await A.getByPlaceholder(/Room name/).fill('v15 Room')
  await A.locator('.sheet .card', { hasText: 'Study' }).click()
  await A.getByRole('button', { name: 'Create room' }).click()
  await A.locator('.sheet .code').waitFor({ timeout: 15000 })
  const code = (await A.locator('.sheet .code').innerText()).trim()
  ok('room created', /^[A-Z0-9]{6}$/.test(code), code)
  await C.goto(`${BASE}/j/${code}`)
  await C.getByRole('button', { name: /Pull up to the hangout|Start the hangout/ }).waitFor({ timeout: 25000 })
  ok('C joined by code', true)
  console.log(`ROOMCODE=${code}`)

  // ---------- room-mate DM ----------
  await C.goto(`${BASE}/?dm=${a}`)
  ok('room-mate thread opens', await vis(C.getByPlaceholder(/^Message( \(type \/\))?$|Disappears/), 15000))
  ok('no call buttons for non-gang', !(await C.getByRole('button', { name: 'Video call' }).count()))
  await C.getByPlaceholder(/^Message( \(type \/\))?$|Disappears/).first().fill('yo from your room')
  await C.getByPlaceholder(/^Message( \(type \/\))?$|Disappears/).first().press('Enter')
  await A.goto(BASE)
  await nav(A, 'Chats')
  ok('A lists room-mate DM', await vis(A.locator('h3', { hasText: 'From your rooms' }), 20000))
  await A.locator('.card', { hasText: 'Charlie Tester' }).first().click()
  ok('A got the room-mate DM', await vis(A.locator('.bubble', { hasText: 'yo from your room' }), 10000))
  await A.screenshot({ path: `${OUT}/v15-roommate-dm.png` })
  // A switches room DMs off: C can't send any more
  await nav(A, 'Settings')
  await A.locator('.sectabs-top button', { hasText: /privacy/i }).click()
  await A.locator('.sectabs-sub button', { hasText: 'Privacy' }).click()
  const sw = A.locator('.setrow', { hasText: 'DMs from people in my rooms' }).getByRole('switch')
  await sw.click()
  ok('room DM switch off', await A.locator('.setrow', { hasText: 'DMs from people in my rooms' }).locator('[role=switch][aria-checked=false]').waitFor({ timeout: 8000 }).then(() => true, () => false))
  await A.waitForTimeout(1000)
  await C.getByPlaceholder(/^Message( \(type \/\))?$|Disappears/).first().fill('second try')
  await C.getByPlaceholder(/^Message( \(type \/\))?$|Disappears/).first().press('Enter')
  ok('blocked after switch off', await vis(C.getByText(/only take DMs from their gang/), 10000))

  // ---------- grouped settings tabs + keep screen on ----------
  ok('settings: section groups', (await A.locator('.sectabs-top button').count()) >= 4)
  await A.locator('.sectabs-sub button', { hasText: /Data/ }).click()
  await A.screenshot({ path: `${OUT}/v15-settings-groups.png` })
  ok('keep screen on switch', await vis(A.locator('.setrow', { hasText: 'Keep screen on' })))

  // ---------- status: busy blocks calls ----------
  await B.goto(BASE)
  await nav(B, 'Settings')
  await B.locator('.statusbtn').click()
  await B.getByRole('button', { name: /Custom/ }).click()
  await B.getByLabel('Status text').fill('at work')
  await B.locator('.statusform .row', { hasText: 'Busy' }).getByRole('switch').click()
  await B.getByRole('button', { name: 'Post now' }).click()
  ok('busy status posted', await vis(B.getByText(/Calls won.t ring you/), 8000))
  await B.keyboard.press('Escape')
  await A.goto(`${BASE}/?dm=${b}`)
  await A.getByRole('button', { name: 'Voice call' }).click()
  ok('busy: caller told straight away', await vis(A.getByText(/busy rn/), 10000))
  await B.waitForTimeout(2000)
  ok('busy: friend not rung', !(await B.getByRole('dialog', { name: 'Incoming call' }).count()))

  // ---------- countdown status ----------
  await B.locator('.statusbtn').click()
  await B.locator('.statuspreview').getByRole('button', { name: /Clear/ }).click()
  await B.getByRole('button', { name: /Custom/ }).click()
  await B.getByLabel('Status text').fill('my birthday')
  await B.getByRole('button', { name: 'Countdown', exact: true }).click()
  const at = new Date(Date.now() + 3 * 864e5 + 2 * 3600e3)
  const p2 = (n) => String(n).padStart(2, '0')
  await B.getByLabel('Countdown time').fill(`${at.getFullYear()}-${p2(at.getMonth() + 1)}-${p2(at.getDate())}T${p2(at.getHours())}:${p2(at.getMinutes())}`)
  await B.getByRole('button', { name: 'Post now' }).click()
  await B.keyboard.press('Escape')
  await A.goto(BASE)
  const cd = A.getByText(/in 3d \d+h/).first()
  ok('friend sees a live countdown', await vis(cd, 15000))
  const t1 = await cd.innerText().catch(() => '')
  await A.waitForTimeout(2200)
  const t2 = await cd.innerText().catch(() => '')
  ok('countdown ticks', !!t1 && t1 !== t2, `${t1} -> ${t2}`)
  await A.locator('section[data-help="around"]').screenshot({ path: `${OUT}/v15-countdown.png` }).catch(() => {})

  // ---------- linked accounts card ----------
  await nav(A, 'Settings')
  await A.locator('.sectabs-top button', { hasText: /Me/ }).click()
  await A.getByRole('button', { name: /Now playing/ }).click()
  await A.getByRole('button', { name: /^Steam PC games/ }).click()
  ok('Steam link box', await vis(A.getByPlaceholder('steamcommunity.com/id/yourname')))
  await A.keyboard.press('Escape')

  // ---------- gang map ----------
  for (const P of [A, B]) {
    await P.goto(BASE)
    await P.getByRole('button', { name: /^Map$|Map/ }).first().click()
    await P.locator('.gmap').waitFor({ timeout: 20000 })
    await P.getByRole('button', { name: 'Show me on the map' }).click()
    ok('map: needs agreement first', await P.getByRole('button', { name: 'Next' }).isDisabled())
    await P.locator('.sheet input[type=checkbox]').check()
    await P.getByRole('button', { name: 'Next' }).click()
    ok('map: asks to confirm', await vis(P.getByRole('button', { name: 'Yes, put me on' })))
    await P.getByRole('button', { name: 'Yes, put me on' }).click()
    ok('map: sharing on', await vis(P.getByText(/Your gang sees you/), 15000))
  }
  await A.getByRole('button', { name: /My avatar/ }).click()
  await A.getByRole('button', { name: 'Next Hair' }).click()
  await A.getByRole('button', { name: 'Save' }).click()
  ok('avatar saved', await vis(A.getByText(/Avatar saved/), 8000))
  await A.reload()
  await A.getByRole('button', { name: /Map/ }).first().click()
  ok('map: friend shows up', await vis(A.locator('.gm-pin', { hasText: 'Bravo' }), 25000))
  await A.locator('.gm-pin', { hasText: 'Bravo' }).click()
  ok('zoomed in: avatar waves + says hi', await vis(A.locator('.gm-pin.wave .gm-bubble'), 10000))
  await A.waitForTimeout(1200)
  await A.screenshot({ path: `${OUT}/v15-map.png` })
  ok('no strangers on the map', !(await A.locator('.gm-pin', { hasText: 'Charlie' }).count()))
  await A.getByRole('button', { name: /Ghost mode/ }).click()
  ok('ghost mode takes you off', await vis(A.getByText(/off the map/), 8000))
  await A.getByRole('button', { name: 'Close map' }).click()

  // ---------- swag drop ----------
  console.log('GRANT_ME=' + a)
  for (let i = 0; i < 150 && !existsSync(GO); i++) await A.waitForTimeout(2000)
  if (existsSync(GO)) rmSync(GO)
  await A.reload()
  A.on('dialog', (d) => d.accept())
  await nav(A, 'Shop')
  await A.locator('.sectabs-top button', { hasText: /Profile card/ }).click()
  await A.locator('.sectabs-sub button', { hasText: /Profile effects/ }).click()
  ok('8 profile effects in the shop', (await A.locator('.shopcell').count()) === 8)
  await A.locator('.shopcell', { hasText: 'Portal' }).click()
  await A.waitForTimeout(1500)
  await A.screenshot({ path: `${OUT}/v15-shop-pfx.png` })
  await A.getByRole('button', { name: /^Buy/ }).click()
  ok('profile effect bought + equipped', await vis(A.getByRole('button', { name: 'Take off', exact: true }), 10000))
  await A.locator('.sectabs-top button', { hasText: /Name/ }).click()
  await A.locator('.sectabs-sub button', { hasText: /Titles/ }).click()
  await A.locator('.shopcell', { hasText: 'Final Boss' }).click()
  await A.getByRole('button', { name: /^Buy/ }).click()
  ok('title bought + equipped', await vis(A.getByRole('button', { name: 'Take off', exact: true }), 10000))
  await A.locator('.sectabs-top button', { hasText: /Avatar/ }).click()
  await A.locator('.sectabs-sub button', { hasText: /Frames/ }).click()
  await A.waitForTimeout(1200)
  await A.locator('.shop-grid').screenshot({ path: `${OUT}/v15-frames.png` })
  await A.evaluate((id) => window.dispatchEvent(new CustomEvent('zeet:profile', { detail: id })), a)
  ok('profile effect plays on card', await vis(A.locator('.pcard .pfx-pf_portal'), 10000))
  ok('title has burst animation', (await A.locator('.pcard .titletag.tt-burst .tt-sparks i').count()) === 8)
  await A.waitForTimeout(500)
  await A.locator('.pcard').first().screenshot({ path: `${OUT}/v15-profile-fx.png` })
} catch (e) {
  ok('crashed', false, e.message.split('\n').slice(0, 6).join(' | '))
} finally {
  const f = results.filter((r) => !r.pass)
  console.log(f.length ? `${f.length} FAILED` : 'ALL PASSED')
  await browser.close()
  await server.close()
}
