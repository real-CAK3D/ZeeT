// v0.36: spring check on the rules box, rules-update note, room tree (branched menu), crystal ball, lattice loader.
// Run: node tests/fx36.mjs
import { chromium } from 'playwright'
import { createServer } from 'vite'
import { mkdirSync } from 'node:fs'
import { passSignup } from './signup.mjs'

const OUT = process.env.SHOTS || 'G:/ZeeT-work/fx36'
mkdirSync(OUT, { recursive: true })
const PORT = 5227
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

const say = async (page, sel, text) => { await page.locator(sel + ' input.in').fill(text); await page.locator(sel + ' input.in').press('Enter') }
const sees = (page, sel, text, t = 15000) => page.locator(sel).getByText(text).first().waitFor({ timeout: t }).then(() => true, () => false)
const mkRoom = async (page, name) => {
  await page.getByRole('button', { name: /New room/ }).first().click()
  await page.getByPlaceholder(/Room name/).fill(name)
  await page.locator('.sheet .card', { hasText: 'Study' }).click()
  await page.getByRole('button', { name: 'Create room' }).click()
  await page.locator('.sheet .code').waitFor({ timeout: 15000 })
  const code = (await page.locator('.sheet .code').innerText()).trim()
  await page.getByRole('button', { name: 'Go in →' }).click()
  await page.locator('.roomhome').waitFor({ timeout: 15000 })
  return code
}
try {
  const A = await user('A', { width: 1280, height: 800 })
  const B = await user('B', { width: 390, height: 844 })
  await onboard(A, 'Alpha Tester', 'A')
  ok('onboarding with the spring check box', true)
  await onboard(B, 'Bravo Tester', 'B')

  // rules update: someone who agreed to an older version is NOT blocked, just sees a note
  await A.evaluate(async () => { const m = await import('/src/lib/app.ts'); const me = m.app.get().me; m.app.set({ me: { ...me, terms_version: '2020-01-01.1' } }) })
  const noteShown = await A.locator('.rulesnote').waitFor({ timeout: 8000 }).then(() => true, () => false)
  const notBlocked = (await A.locator('.rulesgate').count()) === 0 && (await A.getByText("Who's around").count()) > 0
  ok('older rules: app still usable, note shown', noteShown && notBlocked)
  await A.locator('.rulesnote').getByRole('button', { name: 'What changed' }).click()
  ok('note shows what changed', await sees(A, '.sheet', 'Room chat'))
  await A.waitForTimeout(600); await A.screenshot({ path: `${OUT}/A-1-rules-changes.png` })
  await A.locator('.sheet').getByRole('button', { name: 'Got it' }).click()
  ok('Got it clears the note', await A.locator('.rulesnote').waitFor({ state: 'detached', timeout: 8000 }).then(() => true, () => false))

  // two rooms; the tree on the side lists both and switches between them
  await mkRoom(A, 'Tree Room One')
  await A.locator('.roomhome').getByRole('button', { name: 'Back' }).click()
  const code2 = await mkRoom(A, 'Tree Room Two')
  const tree = A.locator('.roomhome-side .branched-menu')
  ok('room tree shows on desktop', await tree.getByText('Tree Room One').waitFor({ timeout: 8000 }).then(() => true, () => false))
  await A.waitForTimeout(700); await A.screenshot({ path: `${OUT}/A-2-tree.png` })
  await tree.getByText('Tree Room One').click()
  ok('tree switches rooms', await A.locator('.roomhome-title', { hasText: 'Tree Room One' }).waitFor({ timeout: 8000 }).then(() => true, () => false))
  await A.waitForTimeout(900)
  await tree.getByText('Tree Room Two').click()
  await A.locator('.roomhome-title', { hasText: 'Tree Room Two' }).waitFor({ timeout: 8000 })

  // phone: the # button opens the same list in a drawer
  await B.goto(`${BASE}/j/${code2}`)
  await B.locator('.roomhome').waitFor({ timeout: 25000 })
  await B.getByRole('button', { name: 'All rooms' }).click()
  ok('phone drawer lists rooms', await B.locator('.roomhome-drawer .branched-menu').getByText('Tree Room Two').waitFor({ timeout: 8000 }).then(() => true, () => false))
  await B.waitForTimeout(700); await B.screenshot({ path: `${OUT}/B-1-drawer.png` })
  await B.locator('.roomhome-drawer').getByRole('button', { name: 'Close' }).click()

  // crystal ball
  await A.getByRole('button', { name: 'Crystal ball' }).click()
  await A.getByPlaceholder('Will we win tonight?').fill('will the test pass')
  await A.getByRole('button', { name: 'Ask the crystal ball' }).click()
  const loader = await A.locator('.sheet .lattice-loader').waitFor({ timeout: 3000 }).then(() => true, () => false)
  ok('lattice loader while the ball thinks', loader)
  await A.waitForTimeout(500); await A.screenshot({ path: `${OUT}/A-3-ball-thinking.png` })
  ok('ball answers', await A.locator('.crystal-answer').waitFor({ timeout: 6000 }).then(() => true, () => false))
  const canvas = await A.locator('.crystal-stage canvas').count()
  ok('ball draws (WebGL)', canvas === 1, String(canvas))
  await A.waitForTimeout(800); await A.screenshot({ path: `${OUT}/A-4-ball-answer.png` })
  await A.getByRole('button', { name: /Drop it in the room chat/ }).click()
  ok('answer lands in the room chat for others', await sees(B, '.roomhome-chat', 'will the test pass'))
  await B.waitForTimeout(600); await B.screenshot({ path: `${OUT}/B-2-ball-card.png` })
} catch (e) {
  ok('no crash', false, e.message.slice(0, 200))
}
console.log('TESTUSERS=' + ids.join(','))
const fails = results.filter((r) => !r.pass)
console.log(fails.length ? fails.length + ' FAILED' : 'ALL PASSED')
await browser.close()
await server.close()
