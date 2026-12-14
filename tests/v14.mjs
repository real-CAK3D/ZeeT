// v0.14 test: landing page, colours, crop + position, vibes, Messenger-style calls.
// Run: node tests/v14.mjs
//  - it prints FRIENDS=<a>,<b>: make them friends in SQL, then create G:/ZeeT-work/go-v14.txt
import { chromium } from 'playwright'
import { createServer } from 'vite'
import { mkdirSync, existsSync, rmSync } from 'node:fs'
import { passSignup } from './signup.mjs'

const OUT = process.env.SHOTS || 'G:/ZeeT-work/shots'
mkdirSync(OUT, { recursive: true })
const GO = 'G:/ZeeT-work/go-v14.txt'
if (existsSync(GO)) rmSync(GO)
const PORT = 5197
const server = await createServer({ root: new URL('..', import.meta.url).pathname.replace(/^\/([A-Z]:)/, '$1'), server: { port: PORT, strictPort: true, host: '127.0.0.1' }, logLevel: 'error' })
await server.listen()
const BASE = `http://127.0.0.1:${PORT}`
const browser = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] })
const results = []
const ok = (name, pass, extra = '') => { results.push({ name, pass, extra }); console.log((pass ? 'PASS ' : 'FAIL ') + name + (extra ? ' - ' + extra : '')) }
const vis = (loc, timeout = 10000) => loc.first().waitFor({ timeout }).then(() => true, () => false)

async function user(name, viewport) {
  const ctx = await browser.newContext({ viewport, permissions: ['camera', 'microphone'] })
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
/** a 1600x900 test picture with a big circle in it */
const picture = async (page) => {
  const b64 = await page.evaluate(() => {
    const c = document.createElement('canvas')
    c.width = 1600
    c.height = 900
    const g = c.getContext('2d')
    const gr = g.createLinearGradient(0, 0, 1600, 900)
    gr.addColorStop(0, '#22d3ee')
    gr.addColorStop(1, '#a855f7')
    g.fillStyle = gr
    g.fillRect(0, 0, 1600, 900)
    g.fillStyle = '#fff'
    g.beginPath()
    g.arc(800, 450, 220, 0, Math.PI * 2)
    g.fill()
    return c.toDataURL('image/png').split(',')[1]
  })
  return { name: 'pic.png', mimeType: 'image/png', buffer: Buffer.from(b64, 'base64') }
}

try {
  // ---------- landing page ----------
  const L = await user('L', { width: 1280, height: 800 })
  await L.goto(BASE + '/home')
  ok('landing: headline', await vis(L.getByRole('heading', { name: /hangout app/i })))
  ok('landing: View app goes to /', (await L.getByRole('link', { name: /View app/ }).first().getAttribute('href')) === '/')
  ok('landing: no sign-up on /home', !(await L.getByRole('button', { name: "Let's go" }).count()))
  await L.waitForTimeout(900)
  await L.screenshot({ path: `${OUT}/v14-landing.png` })
  await L.setViewportSize({ width: 390, height: 844 })
  await L.waitForTimeout(500)
  await L.screenshot({ path: `${OUT}/v14-landing-phone.png`, fullPage: true })
  await L.getByRole('link', { name: /View app/ }).first().click()
  ok('landing: View app opens the app', await vis(L.getByRole('button', { name: "Let's go" }), 15000))
  await L.context().close()

  // ---------- two users ----------
  const A = await user('A', { width: 1280, height: 800 })
  const B = await user('B', { width: 390, height: 844 })
  const a = await onboard(A, 'Alpha Tester')
  const b = await onboard(B, 'Bravo Tester')
  ok('both onboarded', !!a && !!b)
  console.log(`FRIENDS=${a},${b}`)
  for (let i = 0; i < 150 && !existsSync(GO); i++) await A.waitForTimeout(2000)
  if (existsSync(GO)) rmSync(GO)

  // ---------- colours ----------
  await nav(A, 'Settings')
  await A.getByRole('button', { name: /Look & feel/ }).first().click()
  await A.locator('.heropick button', { hasText: 'Sunset' }).click()
  const hero = await A.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--hero'))
  ok('home card colour changes', /ff7a2f/i.test(hero), hero.slice(0, 50))
  await A.getByRole('button', { name: 'Particles: rainbow' }).click()
  ok('particle colour set', (await A.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--particle').trim())) === 'rainbow')
  await A.locator('input[aria-label="First accent colour"]').fill('#22c55e')
  ok('custom app colour', (await A.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--accent').trim())) === '#22c55e')
  await nav(A, 'Home')
  await A.waitForTimeout(800)
  await A.locator('.hero').screenshot({ path: `${OUT}/v14-hero-sunset.png` })

  // ---------- crop + position ----------
  await nav(A, 'Settings')
  await A.getByRole('button', { name: /Profile/ }).first().click()
  await A.locator('.imged-header input[type=file]').setInputFiles(await picture(A))
  ok('header cropper opens', await vis(A.locator('.cropper')))
  const box = await A.locator('.cropper').boundingBox()
  await A.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await A.mouse.down()
  await A.mouse.move(box.x + box.width / 2 + 120, box.y + box.height / 2, { steps: 8 })
  await A.mouse.up()
  await A.locator('.holoed-knob input[type=range]').fill('1.8')
  await A.screenshot({ path: `${OUT}/v14-crop-header.png` })
  await A.getByRole('button', { name: 'Use this' }).click()
  ok('cropped header uploaded', await vis(A.getByText('New header!'), 20000))
  const hdr = await A.locator('.imged-header').evaluate((el) => getComputedStyle(el).backgroundImage)
  ok('header saved as webp', /\.webp/.test(hdr), hdr.slice(-40))
  await A.locator('label:has(.imged-cam) input[type=file]').setInputFiles(await picture(A))
  ok('round avatar cropper', await vis(A.locator('.cropper.round')))
  await A.getByRole('button', { name: 'Use this' }).click()
  ok('cropped avatar uploaded', await vis(A.getByText('New profile picture!'), 20000))
  ok('Adjust picture button', await vis(A.getByRole('button', { name: /Adjust picture/ })))

  // ---------- vibes ----------
  await nav(A, 'Home')
  await A.locator('.vibe-open').click()
  await A.getByLabel('Your vibe').fill('testing vibes rn')
  await A.getByRole('button', { name: 'Feeling 🔥' }).click()
  await A.getByRole('button', { name: 'Background aurora' }).click()
  await A.getByRole('button', { name: 'Post', exact: true }).click()
  ok('vibe posted', await vis(A.locator('.vibe', { hasText: 'testing vibes rn' }), 10000))
  await B.reload()
  const bv = B.locator('.vibe', { hasText: 'testing vibes rn' })
  ok('friend sees the vibe', await vis(bv, 15000))
  await bv.getByRole('button', { name: 'Heart' }).click()
  ok('A told about the heart', await vis(A.getByText(/hearted your vibe/), 12000))
  await bv.getByRole('button', { name: /repl/ }).click()
  await bv.getByRole('textbox', { name: 'Reply' }).fill('goated')
  await bv.getByRole('button', { name: 'Send reply' }).click()
  ok('reply shows', await vis(bv.locator('.vibe-reply', { hasText: 'goated' }), 10000))
  ok('A told about the reply', await vis(A.getByText(/replied: goated/), 12000))
  await A.waitForTimeout(800)
  await A.locator('.vibe', { hasText: 'testing vibes rn' }).screenshot({ path: `${OUT}/v14-vibe.png` })

  // ---------- calls: answer ----------
  await A.goto(`${BASE}/?dm=${b}`)
  await B.goto(`${BASE}/?dm=${a}`)
  await A.getByRole('button', { name: 'Video call' }).click()
  ok('caller sees Calling', await vis(A.locator('.ringer', { hasText: 'Calling' }), 8000))
  ok('friend gets the ring', await vis(B.getByRole('dialog', { name: 'Incoming call' }), 12000))
  await B.screenshot({ path: `${OUT}/v14-ring-in.png` })
  await B.getByRole('button', { name: 'Answer' }).click()
  ok('both in the call', (await vis(A.getByRole('button', { name: 'Leave' }), 15000)) && (await vis(B.getByRole('button', { name: 'Leave' }), 15000)))
  ok('call not listed as a room', !(await A.locator('text=📞 Call').count()))
  await A.waitForTimeout(3000)
  await A.getByRole('button', { name: 'Leave' }).first().click()
  await B.getByRole('button', { name: 'Leave' }).first().click()
  await A.waitForTimeout(1500)

  // ---------- calls: decline + quick message ----------
  await A.goto(`${BASE}/?dm=${b}`)
  await B.goto(`${BASE}/?dm=${a}`)
  await A.getByRole('button', { name: 'Voice call' }).click()
  ok('ring again', await vis(B.getByRole('dialog', { name: 'Incoming call' }), 12000))
  await B.getByRole('button', { name: 'Decline' }).click()
  ok('caller sees could not pick up', await vis(A.getByText("Couldn't pick up rn"), 10000))
  await A.screenshot({ path: `${OUT}/v14-ring-note.png` })
  await A.getByRole('button', { name: 'Wya?' }).click()
  ok('quick message arrives', await vis(B.locator('.bubble', { hasText: 'Wya?' }), 15000))
  ok('call log line in DM', await vis(A.locator('.msg.sys'), 5000))

  // ---------- calls: missed ----------
  await A.getByRole('button', { name: 'Video call' }).click()
  ok('ring third time', await vis(B.getByRole('dialog', { name: 'Incoming call' }), 12000))
  ok('caller: No answer after 30s', await vis(A.getByText('No answer'), 40000))
  ok('friend: missed call toast', await vis(B.getByText(/Missed video call from Alpha/), 10000))
  ok('friend ring closed', await B.getByRole('dialog', { name: 'Incoming call' }).waitFor({ state: 'detached', timeout: 4000 }).then(() => true, () => false))
  await A.getByRole('button', { name: 'Close' }).click()
} catch (e) {
  ok('crashed', false, e.message.split('\n').slice(0, 6).join(' | '))
} finally {
  const f = results.filter((r) => !r.pass)
  console.log(f.length ? `${f.length} FAILED` : 'ALL PASSED')
  await browser.close()
  await server.close()
}
