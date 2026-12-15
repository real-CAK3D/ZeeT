// v0.50: age check, search, crash reports, live-room switch.
// Run: node tests/v50.mjs
import { chromium } from 'playwright'
import { createServer } from 'vite'
import { mkdirSync } from 'node:fs'
import { passSignup, passAge } from './signup.mjs'

const OUT = 'G:/ZeeT-work/v50'
mkdirSync(OUT, { recursive: true })
const PORT = 5252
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
  await passAge(page)
  await page.locator('.legalbox').evaluate((el) => (el.scrollTop = el.scrollHeight))
  await page.locator('.legalcheck [role=checkbox]').check()
  await page.getByRole('button', { name: 'I agree' }).click()
  await page.getByPlaceholder('Your name').fill(name)
  await page.locator('input.in').nth(1).fill('t_v50' + Math.floor(Math.random() * 1e6))
  await passSignup(page)
  await page.getByRole('button', { name: 'Next' }).click()
  await page.getByRole('button', { name: 'Pull up', exact: true }).click()
  await page.getByText("Who's around").waitFor({ timeout: 15000 })
  ids.push(await page.evaluate(async () => (await import('/src/lib/app.ts')).app.get().userId))
  return page
}
const go = (P, tab) => P.evaluate(async (t) => (await import('/src/lib/app.ts')).go(t), tab).then(() => P.waitForTimeout(1200))



try {
  // too young: stopped, remembered on this device, nothing saved
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } })
  const K = await ctx.newPage()
  await K.goto(BASE)
  await K.getByRole('button', { name: "Let's go" }).click({ timeout: 30000 })
  await passAge(K, new Date().getFullYear() - 9)
  ok('under 13 is stopped', await vis(K.getByText("You can't use ZeeT right now")))
  ok('no hint of the cut-off age', !/\b13\b|thirteen/i.test(await K.locator('.card').first().innerText()))
  const direct = await K.evaluate(async () => { const { sb } = await import('/src/lib/supabase.ts'); const { app } = await import('/src/lib/app.ts'); const id = app.get().userId; return [(await sb.from('zt_profiles').insert({ id, handle: 't_v50sneak', display_name: 'x', avatar: 'x', color: '#fff' })).error?.message, (await sb.from('zt_ages').select('*')).data?.length, (await sb.from('zt_ages').insert({ user_id: id, band: '18+' })).error?.code] })
  ok('server refuses a profile without the check', /birthday/.test(direct[0] || '') && direct[1] === 0 && !!direct[2], JSON.stringify(direct))
  await K.reload()
  await K.getByRole('button', { name: "Let's go" }).click({ timeout: 30000 })
  ok("can't just try again", await vis(K.getByText("You can't use ZeeT right now")))
  await ctx.close()

  const A = await user('Alpha', { width: 390, height: 844 })
  ok('sign-up works with the age step', true)
  const age = await A.evaluate(async () => { const { sb } = await import('/src/lib/supabase.ts'); const { app } = await import('/src/lib/app.ts'); const own = (await sb.from('zt_ages').select('*')).data; await sb.from('zt_profiles').update({ birthday: '1995-04-09' }).eq('id', app.get().userId); const b = (await sb.from('zt_profiles').select('birthday').eq('id', app.get().userId).single()).data.birthday; return { own, b } })
  ok('only the age group is kept, birthday loses its year', age.own.length === 1 && age.own[0].band === '18+' && !('born' in age.own[0]) && age.b === '2000-04-09', JSON.stringify(age))
  ok('no age prompt after sign-up', !(await vis(A.locator('.age-gate'), 1500)))

  // room + live switch + search
  const code = await A.evaluate(async () => {
    const { sb } = await import('/src/lib/supabase.ts'); const { app, loadRooms } = await import('/src/lib/app.ts'); const { saveMsg } = await import('/src/lib/db.ts')
    const r = await sb.rpc('zt_create_room', { p_name: 'Pickle Palace', p_emoji: '🥒', p_mode: 'chill', p_dropin: true })
    await loadRooms()
    await saveMsg({ id: 'm1', thread: 'dm:' + app.get().userId, from: 'x', name: 'Zed', text: 'the pineapple meeting is at noon', kind: 'text', ts: Date.now() })
    await saveMsg({ id: 'm2', thread: 'dm:' + app.get().userId, from: 'x', name: 'Zed', text: 'old pineapple secret', kind: 'text', ts: Date.now() - 1e6, expiresAt: Date.now() - 1000 })
    return r.error?.message || app.get().rooms.find((x) => x.name === 'Pickle Palace')?.id
  })
  await go(A, 'home')
  await A.getByRole('button', { name: 'Search' }).click()
  const box = A.getByLabel('Search ZeeT')
  await box.fill('pickle')
  ok('finds a room', await vis(A.locator('.search-row', { hasText: 'Pickle Palace' })))
  await box.fill('Pineapple')
  ok('finds a message, skips expired ones', (await vis(A.locator('.search-row', { hasText: 'pineapple meeting' }))) && (await A.locator('.search-row', { hasText: 'old pineapple' }).count()) === 0)
  await A.screenshot({ path: OUT + '/search.png' })
  await box.fill('cak3')
  await A.waitForTimeout(1500)
  ok('strangers not found by part of a name', (await A.locator('.search-row').count()) === 0)
  await box.fill('@cak3d')
  ok('found by exact username', await vis(A.locator('.search-row', { hasText: '@cak3d' })))
  await A.keyboard.press('Escape')
  await A.evaluate((id) => { sessionStorage.setItem('zeet:room-tab', 'settings'); window.dispatchEvent(new CustomEvent('zeet:room-detail', { detail: id })) }, code)
  const sw = A.getByRole('switch', { name: 'Show in ZeeT Chat when live' })
  ok('live switch is there and off', (await vis(sw)) && (await sw.getAttribute('aria-checked')) === 'false')
  await sw.click()
  await A.waitForTimeout(1500)
  ok('switch saves', (await sw.getAttribute('aria-checked')) === 'true')
  await A.screenshot({ path: OUT + '/room.png' })
  ok('call ping accepted', !(await A.evaluate(async (id) => (await (await import('/src/lib/supabase.ts')).sb.rpc('zt_call_ping', { p_room: id })).error, code)))
  ok('normal users cannot read crashes', !!(await A.evaluate(async () => (await (await import('/src/lib/supabase.ts')).sb.rpc('zt_crash_list')).error)))
  // crash report
  await A.evaluate(() => setTimeout(() => { throw new Error('t_v50 boom me@mail.com https://x.co/a?token=abc') }, 0))
  await A.waitForTimeout(2500)
  ok('crash left the queue', (await A.evaluate(() => localStorage.getItem('zeet:crash-queue'))) === '[]')
  ok('no other page errors', errors.filter((e) => !/t_v50 boom/.test(e)).length === 0, errors.join(' | ').slice(0, 300))
} catch (e) { fails++; console.log('FAIL crashed -', e.message.slice(0, 600)) } finally {
  console.log(fails ? `${fails} FAILED` : 'ALL PASSED')
  await browser.close()
  await server.close()
}
