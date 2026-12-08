// End-to-end smoke test: two fake users join the same room and see/hear each other.
// Run: node tests/e2e.mjs   (screenshots go to G:/ZeeT-work/shots)
import { chromium } from 'playwright'
import { createServer } from 'vite'
import { mkdirSync } from 'node:fs'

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
  await page.getByPlaceholder('Your name').fill(name)
  await page.locator('input.in').nth(1).fill('t_' + name.toLowerCase().replace(/\W/g, '') + Math.floor(Math.random() * 1e5))
  await page.getByRole('button', { name: 'Next' }).click()
  await page.screenshot({ path: `${OUT}/${shotPrefix}-1-look.png` })
  await page.getByRole('button', { name: 'Start hanging out' }).click()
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
  await A.getByRole('button', { name: /Start the hangout|Join the hangout/ }).click({ timeout: 15000 })
  await A.locator('.call .tile').first().waitFor({ timeout: 20000 })
  ok('A in call', true)

  // B joins via the QR/link URL
  await B.goto(`${BASE}/j/${code}`)
  await B.getByRole('button', { name: /Join the hangout|Start the hangout/ }).click({ timeout: 25000 })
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
  ok('timer synced', await B.getByText('Focus').first().waitFor({ timeout: 8000 }).then(() => true, () => false))
  await B.screenshot({ path: `${OUT}/B-5-timer.png` })

  // reactions + hand
  await B.getByRole('button', { name: 'Raise hand' }).click()
  ok('hand raised seen', await A.locator('.tile .hand').first().waitFor({ timeout: 8000 }).then(() => true, () => false))

  // mute toggles presence
  await B.getByRole('button', { name: 'Toggle mic' }).click()
  await A.waitForTimeout(1500)
  await A.screenshot({ path: `${OUT}/A-6-hand-muted.png` })

  // leave
  await B.getByRole('button', { name: 'Leave' }).click()
  ok('B left', await B.getByText("Who's around").waitFor({ timeout: 8000 }).then(() => true, () => false))
} catch (e) {
  ok('unexpected error', false, e.message.split('\n')[0])
  for (const [i, p] of browser.contexts().flatMap((c) => c.pages()).entries()) await p.screenshot({ path: `${OUT}/fail-${i}.png` }).catch(() => {})
} finally {
  console.log('TEST_USER_IDS=' + ids.join(','))
  await browser.close()
  await server.close()
  const failed = results.filter((r) => !r.pass).length
  console.log(`\n${results.length - failed}/${results.length} passed`)
  process.exit(failed ? 1 : 0)
}
