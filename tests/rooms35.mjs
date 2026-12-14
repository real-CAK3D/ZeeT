// v0.35 rooms: a room opens to its text chat (Discord-style), with Voice / Video joins on top.
// Run: node tests/rooms35.mjs
import { chromium } from 'playwright'
import { createServer } from 'vite'
import { mkdirSync } from 'node:fs'
import { passSignup } from './signup.mjs'

const OUT = process.env.SHOTS || 'G:/ZeeT-work/rooms35'
mkdirSync(OUT, { recursive: true })
const PORT = 5226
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
try {
  const A = await user('A', { width: 1280, height: 800 })
  const B = await user('B', { width: 390, height: 844 })
  await onboard(A, 'Alpha Tester', 'A')
  await onboard(B, 'Bravo Tester', 'B')
  await A.getByRole('button', { name: /New room/ }).first().click()
  await A.getByPlaceholder(/Room name/).fill('Text First Room')
  await A.locator('.sheet .card', { hasText: 'Study' }).click()
  await A.getByRole('button', { name: 'Create room' }).click()
  await A.locator('.sheet .code').waitFor({ timeout: 15000 })
  const code = (await A.locator('.sheet .code').innerText()).trim()
  await A.getByRole('button', { name: 'Go in →' }).click()
  const opened = await A.locator('.roomhome').waitFor({ timeout: 15000 }).then(() => true, () => false)
  ok('room opens to its chat, not a call', opened && (await A.locator('.call').count()) === 0)
  await A.waitForTimeout(2500); await A.screenshot({ path: `${OUT}/A-1-roomhome.png` })
  await say(A, '.roomhome', 'first msg no call needed')
  ok('A sends a text message', await sees(A, '.roomhome-chat', 'first msg no call needed'))

  await B.goto(`${BASE}/j/${code}`)
  const bOpened = await B.locator('.roomhome').waitFor({ timeout: 25000 }).then(() => true, () => false)
  ok('join link opens the room chat', bOpened)
  ok('B sees the earlier message (saved in the room)', await sees(B, '.roomhome-chat', 'first msg no call needed'))
  await say(B, '.roomhome', 'bravo here typing')
  ok('A gets B message live', await sees(A, '.roomhome-chat', 'bravo here typing'))
  await B.waitForTimeout(2500); await B.screenshot({ path: `${OUT}/B-1-roomhome.png` })

  // A joins video through the pre-join, B stays in text
  await A.getByRole('button', { name: 'Join video' }).click()
  await A.getByRole('button', { name: /Start the hangout|Pull up to the hangout/ }).click({ timeout: 15000 })
  await A.locator('.call .tile').first().waitFor({ timeout: 20000 })
  ok('A in the video call', true)
  await A.getByRole('button', { name: 'Chat', exact: true }).click()
  ok('call chat shows the room history', await sees(A, '.panel', 'bravo here typing'))
  await say(B, '.roomhome', 'from outside the call')
  ok('call gets messages from people not in the call', await sees(A, '.panel', 'from outside the call'))
  await A.locator('.panel input.in').fill('from inside the call')
  await A.locator('.panel input.in').press('Enter')
  ok('room chat gets messages from the call', await sees(B, '.roomhome-chat', 'from inside the call'))
  const dupes = await B.locator('.roomhome-chat').getByText('from inside the call').count()
  ok('no doubled messages', dupes === 1, String(dupes))
  await A.waitForTimeout(2500); await A.screenshot({ path: `${OUT}/A-2-call-chat.png` })

  // B joins voice only: straight in, camera off
  await B.getByRole('button', { name: 'Join voice' }).click()
  await B.locator('.call .tile').first().waitFor({ timeout: 20000 })
  const camOff = await B.evaluate(() => !!window.__ses && !window.__ses.rawCam)
  ok('B joined voice with the camera off', camOff)
  await B.waitForTimeout(2500); await B.screenshot({ path: `${OUT}/B-2-voice.png` })
  const bAudio = await A.waitForFunction(() => [...document.querySelectorAll('audio')].some((a) => a.srcObject && a.srcObject.getAudioTracks().length), null, { timeout: 20000 }).then(() => true, () => false)
  ok('A hears B on voice', bAudio)

  // leaving the call goes back to the room's chat
  await B.getByRole('button', { name: 'Leave', exact: true }).click()
  const back = await B.locator('.roomhome').waitFor({ timeout: 15000 }).then(() => true, () => false)
  ok('leaving the call lands back in the room chat', back)
  await B.waitForTimeout(2500); await B.screenshot({ path: `${OUT}/B-3-back.png` })
} catch (e) {
  console.log('CRASH', e.message)
}
console.log('TESTUSERS=' + ids.join(','))
const fails = results.filter((r) => !r.pass)
console.log(fails.length ? fails.length + ' FAILED' : 'ALL PASSED')
await browser.close()
await server.close()
