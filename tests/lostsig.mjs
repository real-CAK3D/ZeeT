// Lost-signal test: like a phone that drops off for a moment while a call connects. A throws away every
// call message (offer, answer, candidates) for the first 8 s after B joins; the watchdog must still connect them.
// Run: node tests/lostsig.mjs
import { chromium } from 'playwright'
import { createServer } from 'vite'
import { mkdirSync } from 'node:fs'
import { passSignup } from './signup.mjs'

const OUT = process.env.SHOTS || 'G:/ZeeT-work/lostsig'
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

  // A loses every call message for a while, starting now
  await A.evaluate(() => {
    const e = window.__ses.engine
    const real = e.handleSignal.bind(e)
    window.__dropped = 0
    window.__dropUntil = Infinity
    e.handleSignal = (from, sig) => (performance.now() < window.__dropUntil ? window.__dropped++ : real(from, sig))
  })
  // B joins via the QR/link URL
  await B.goto(`${BASE}/j/${code}`)
  await B.getByRole('button', { name: 'Join video' }).click({ timeout: 25000 })
  await B.getByRole('button', { name: /Pull up to the hangout|Start the hangout/ }).click({ timeout: 25000 })
  await B.locator('.call .tile').first().waitFor({ timeout: 20000 })
  if (process.env.FOREVER) { await A.evaluate(() => window.__ses.engine.map.forEach((p) => clearInterval(p.dog))); await B.evaluate(() => window.__ses.engine.map.forEach((p) => clearInterval(p.dog))); await A.waitForTimeout(32000); console.log('WAITED FOR REPORT'); console.log('DBG', JSON.stringify(await A.evaluate(async () => { const ses = window.__ses; const ids = ses.engine.peers(); const r = ids.length ? await ses.engine.report(ids[0]) : null; return { ids, seen: [...ses.linkSeen.entries()], rep: [...ses.linkReported], vis: document.visibilityState, r, len: JSON.stringify(r || {}).length } }))); throw new Error('stop here') }
  await A.evaluate(() => (window.__dropUntil = performance.now() + 8000))
  const t0 = Date.now()
  ok('B in call via link', true)

  // wait for P2P media both ways
  const connected = async (page) =>
    page.waitForFunction(() => {
      const vids = [...document.querySelectorAll('.call video')]
      return vids.some((v) => v.dataset.peer && v.srcObject && v.srcObject.getVideoTracks().length && v.videoWidth > 0)
    }, null, { timeout: 60000 }).then(() => true, () => false)
  ok('A receives B video', await connected(A), ((Date.now() - t0) / 1000).toFixed(1) + 's')
  ok('B receives A video', await connected(B))
  const audio = await A.waitForFunction(() => [...document.querySelectorAll('audio')].some((a) => a.srcObject && a.srcObject.getAudioTracks().length), null, { timeout: 10000 }).then(() => true, () => false)
  const diag = await A.evaluate(() => [...document.querySelectorAll('audio')].map((a) => a.srcObject ? a.srcObject.getTracks().map((t) => t.kind + ':' + t.readyState).join('|') : 'none').join(' ; '))
  ok('A has B audio', audio, diag)
  await A.screenshot({ path: `${OUT}/A-4-call.png` })
  await B.screenshot({ path: `${OUT}/B-4-call.png` })

  const linkUp = (page) => page.waitForFunction(async () => {
    for (const p of window.__ses.engine.map.values()) {
      if (p.pc.connectionState !== 'connected') continue
      const r = await p.pc.getStats(); let b = 0
      r.forEach((x) => { if (x.type === 'inbound-rtp' && x.kind === 'video') b += x.bytesReceived })
      if (b > 20000) return true
    }
    return false
  }, null, { timeout: 60000, polling: 500 }).then(() => true, () => false)
  ok('A link up with video bytes', await linkUp(A), ((Date.now() - t0) / 1000).toFixed(1) + 's')
  ok('B link up with video bytes', await linkUp(B), ((Date.now() - t0) / 1000).toFixed(1) + 's')
  ok('messages really were lost', (await A.evaluate(() => window.__dropped)) > 0)
  console.log('CONNECTED AFTER', ((Date.now() - t0) / 1000).toFixed(1) + 's', 'dropped', await A.evaluate(() => window.__dropped))
} catch (e) {
  console.log('CRASH', e.message)
}
console.log('TESTUSERS=' + ids.join(','))
const fails = results.filter((r) => !r.pass)
console.log(fails.length ? fails.length + ' FAILED' : 'ALL PASSED')
await browser.close()
await server.close()
