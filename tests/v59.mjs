// v0.59: Form coach button in workout calls, centered update card, bug button fits, bot verify steps.
// Run: node tests/v59.mjs
import { chromium } from 'playwright'
import { createServer } from 'vite'
import { mkdirSync } from 'node:fs'
import { passSignup, passAge } from './signup.mjs'

const OUT = 'G:/ZeeT-work/v59'
mkdirSync(OUT, { recursive: true })
const PORT = 5259
const server = await createServer({ root: 'G:/ZeeT', server: { port: PORT, strictPort: true, host: '127.0.0.1' }, logLevel: 'error' })
await server.listen()
const BASE = `http://127.0.0.1:${PORT}`
const browser = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required'] })
let fails = 0
const ok = (name, pass, extra = '') => { if (!pass) fails++; console.log((pass ? 'PASS ' : 'FAIL ') + name + (extra ? ' - ' + extra : '')) }
const vis = (l, t = 8000) => l.first().waitFor({ timeout: t }).then(() => true, () => false)
const errors = []

async function user(name, standalone = false) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true })
  await ctx.addInitScript((sa) => {
    localStorage.setItem('zeet:tour-done', '1'); localStorage.setItem('zeet:buddy-met', '1'); localStorage.setItem('zeet:buddy-tips', JSON.stringify(['home', 'rooms', 'chats', 'friends', 'progress', 'shop', 'settings', 'board', 'admin', 'feed'])); sessionStorage.setItem('zeet:buddy-hi', '1')
    if (sa) Object.defineProperty(navigator, 'standalone', { get: () => true })
  }, standalone)
  const page = await ctx.newPage()
  page.on('pageerror', (e) => { errors.push(e.message); console.log(`[${name} pageerror]`, e.message) })
  page.on('dialog', (d) => d.accept())
  await page.goto(BASE)
  await page.getByRole('button', { name: "Let's go" }).click({ timeout: 30000 })
  await passAge(page)
  await page.locator('.legalbox').evaluate((el) => (el.scrollTop = el.scrollHeight))
  await page.locator('.legalcheck [role=checkbox]').check()
  await page.getByRole('button', { name: 'I agree' }).click()
  await page.getByPlaceholder('Your name').fill(name)
  await page.locator('input.in').nth(1).fill('t_v59' + Math.floor(Math.random() * 1e6))
  await passSignup(page)
  await page.getByRole('button', { name: 'Next' }).click()
  await page.getByRole('button', { name: 'Pull up', exact: true }).click()
  await page.getByText("Who's around").waitFor({ timeout: 15000 })
  return page
}

try {
  const A = await user('Gym Rat', true)

  // 1) update ready -> centered card with one big button
  await A.evaluate(async () => (await import('/src/lib/updates.ts')).updates.set({ ready: true, snoozedUntil: 0, next: { version: '9.9.9', build: 'test' } }))
  const card = A.locator('.updcard')
  ok('update card shows', await vis(card))
  const bb = await card.boundingBox()
  const mid = bb ? bb.y + bb.height / 2 : 0
  ok('update card is in the middle of the screen', bb && Math.abs(mid - 422) < 120 && Math.abs(bb.x + bb.width / 2 - 195) < 10, JSON.stringify(bb))
  const go = await A.getByRole('button', { name: 'Update now' }).boundingBox()
  ok('Update now button is big', go && go.height >= 44 && go.width >= 250, JSON.stringify(go))
  await A.waitForTimeout(900) // let the fade-in finish
  await A.screenshot({ path: OUT + '/update.png' })
  await A.getByRole('button', { name: 'Later', exact: true }).click()
  ok('Later hides it', await card.waitFor({ state: 'detached', timeout: 4000 }).then(() => true, () => false))

  // 2) Support: the bug button fits on a phone
  await A.evaluate(() => sessionStorage.setItem('zeet:settings-sec', 'support'))
  await A.evaluate(async () => (await import('/src/lib/app.ts')).go('settings'))
  const bug = A.getByRole('button', { name: /Report a bug/ })
  ok('bug button shows', await vis(bug))
  const fit = await bug.evaluate((el) => { const r = el.getBoundingClientRect(); const p = el.parentElement.getBoundingClientRect(); return { over: el.scrollWidth - el.clientWidth, right: Math.round(r.right - p.right), w: Math.round(r.width) } })
  ok('bug button words stay inside', fit.over <= 1 && fit.right <= 1, JSON.stringify(fit))
  await bug.scrollIntoViewIfNeeded()
  await A.screenshot({ path: OUT + '/support.png' })

  // 3) bot steps: a brand-new bot has 6 steps, most not done, and asking a creator is refused
  const steps = await A.evaluate(async () => (await (await import('/src/lib/supabase.ts')).sb.rpc('zt_bot_verify_steps')).data)
  ok('new bot: 6 steps, only good standing done', Array.isArray(steps) && steps.length === 6 && steps.filter((x) => x.done).map((x) => x.k).join() === 'standing', JSON.stringify(steps?.map((x) => x.k + ':' + x.done)))
  const ask = await A.evaluate(async () => (await (await import('/src/lib/supabase.ts')).sb.rpc('zt_bot_verify_ask')).error?.message)
  ok("can't ask a creator yet", !!ask, ask)

  // 4) workout room: Form coach has its own call button
  const code = await A.evaluate(async () => {
    const { sb } = await import('/src/lib/supabase.ts'); const { app, loadRooms } = await import('/src/lib/app.ts')
    const r = await sb.rpc('zt_create_room', { p_name: 'Leg Day Lab', p_emoji: '🏋️', p_mode: 'workout', p_dropin: true })
    if (r.error) return 'ERR ' + r.error.message
    await loadRooms()
    return app.get().rooms.find((x) => x.name === 'Leg Day Lab')?.code
  })
  ok('workout room made', !!code && !String(code).startsWith('ERR'), String(code))
  await A.goto(`${BASE}/j/${code}`)
  await A.locator('.roomhome').waitFor({ timeout: 25000 })
  await A.getByRole('button', { name: 'Join video' }).click()
  await A.getByRole('button', { name: /Start the hangout|Pull up to the hangout/ }).click({ timeout: 15000 })
  await A.locator('.call .tile').first().waitFor({ timeout: 20000 })
  const coachBtn = A.getByRole('button', { name: 'Form coach' })
  ok('Form coach button in the call bar', await vis(coachBtn))
  const inView = await coachBtn.evaluate((el) => { const r = el.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && r.bottom <= innerHeight })
  ok('Form coach button fits on screen', inView)
  await A.screenshot({ path: OUT + '/callbar.png' })
  await coachBtn.click()
  ok('Form coach opens from the call', await vis(A.locator('.pose')))
  await A.screenshot({ path: OUT + '/coach.png' })
  await A.locator('.pose .pose-top button').last().click()
  await A.getByRole('button', { name: 'Activities' }).click()
  ok('Activities opens on Workout with the coach on top', await vis(A.locator('.panel').getByText('Track my form')))
  await A.screenshot({ path: OUT + '/activities.png' })
  ok('no page errors', errors.length === 0, errors.join(' | '))
} catch (e) {
  fails++
  console.log('FAIL crashed', e.message)
} finally {
  await browser.close()
  await server.close()
  console.log(fails ? `${fails} FAILED` : 'ALL PASS')
  process.exit(fails ? 1 : 0)
}
