// v0.22: bot review rooms. The maker and a creator meet in a private sandbox room, run the waiting version's
// commands there, read and copy the code, and the creator approves from the room.
// Run: node tests/v22.mjs
//  - it prints GRANT_CREATOR=<uid>: add that t_ user to zt_role_members as 'creator' in SQL, then create G:/ZeeT-work/go-v22.txt
import { chromium } from 'playwright'
import { createServer } from 'vite'
import { mkdirSync, existsSync, rmSync } from 'node:fs'
import { passSignup } from './signup.mjs'
import { giveKeys } from './botkey.mjs'

const PORT = 5204
const SHOTS = 'G:/ZeeT-work/v22'
const GO = 'G:/ZeeT-work/go-v22.txt'
if (existsSync(GO)) rmSync(GO)
mkdirSync(SHOTS, { recursive: true })
const server = await createServer({ root: 'G:/ZeeT', server: { port: PORT, strictPort: true, host: '127.0.0.1' }, logLevel: 'error' })
await server.listen()
const BASE = `http://127.0.0.1:${PORT}`
const browser = await chromium.launch()
let fails = 0
const ok = (name, pass, extra = '') => { if (!pass) fails++; console.log((pass ? 'PASS ' : 'FAIL ') + name + (extra ? ' - ' + extra : '')) }
const vis = (loc, t = 10000) => loc.first().waitFor({ timeout: t }).then(() => true, () => false)
const errors = []

async function user(name) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 }, permissions: ['clipboard-read', 'clipboard-write'] })
  await ctx.addInitScript(() => localStorage.setItem('zeet:tour-done', '1'))
  const page = await ctx.newPage()
  page.on('pageerror', (e) => { errors.push(name + ': ' + e.message); console.log(`[${name} pageerror]`, e.message) })
  page.on('dialog', (d) => d.accept())
  await page.goto(BASE)
  await page.getByRole('button', { name: "Let's go" }).click({ timeout: 30000 })
  await page.locator('.legalbox').evaluate((el) => (el.scrollTop = el.scrollHeight))
  await page.locator('.legalcheck [role=checkbox]').check()
  await page.getByRole('button', { name: 'I agree' }).click()
  await page.getByPlaceholder('Your name').fill(name)
  const handle = 't_v22' + Math.floor(Math.random() * 1e6)
  await page.locator('input.in').nth(1).fill(handle)
  await passSignup(page)
  await page.getByRole('button', { name: 'Next' }).click()
  await page.getByRole('button', { name: 'Pull up', exact: true }).click()
  await page.getByText("Who's around").waitFor({ timeout: 15000 })
  const id = await page.evaluate(async () => (await import('/src/lib/app.ts')).app.get().userId)
  return { page, handle, id }
}
const rpc = (p, fn, args) => p.evaluate(async ([f, a]) => { const { sb } = await import('/src/lib/supabase.ts'); const r = await sb.rpc(f, a); return { data: r.data, error: r.error?.message || null } }, [fn, args])
const studio = (p) => p.evaluate(() => window.dispatchEvent(new CustomEvent('zeet:zts-studio', { detail: {} })))
const pullUp = async (P) => {
  await P.getByRole('button', { name: /Start the hangout|Pull up to the hangout/ }).first().click({ timeout: 25000 })
  await P.locator('.call').waitFor({ timeout: 20000 })
}
const say = async (P, t) => { const box = P.getByPlaceholder('Message the room (type /)'); await box.fill(t); await box.press('Enter'); await P.waitForTimeout(1500) }

try {
  const A = await user('Check Creator') // becomes a creator
  const B = await user('Bot Maker')     // makes the bot
  const C = await user('Nosy Kid')      // not allowed in
  await giveKeys([A, B], 'v22') // own bots need their Bot Room key (v0.24)
  const errs0 = errors.length

  // ---------- B makes a bot and sends it for a check ----------
  await rpc(B.page, 'zt_bot_set', { p_name: 'Maker Bot', p_face: 'cat', p_vibe: null })
  await studio(B.page)
  await B.page.getByRole('tab', { name: /Templates/ }).click()
  await B.page.locator('.zts-tpl', { hasText: 'Cookie clicker' }).getByRole('button', { name: 'Add to my bot' }).click()
  await B.page.waitForTimeout(1200)
  await B.page.getByRole('tab', { name: /Files/ }).click()
  await B.page.getByRole('button', { name: /Submit for a check/ }).click()
  ok('sent for a check', await vis(B.page.getByText(/Waiting for a check/)))
  const rel = await rpc(B.page, 'zt_bot_code_mine', {})
  const relId = rel.data?.latest?.id
  ok('nobody else can open its review room', (await rpc(C.page, 'zt_bot_review_room', { p_release: relId })).data?.ok === false)

  // ---------- B opens the review room from the Studio ----------
  await B.page.getByRole('button', { name: 'Review room' }).click()
  await pullUp(B.page)
  ok('maker is in the review room call', await vis(B.page.locator('.call-top', { hasText: 'Maker Bot check' })))
  ok('call shows the Bot check chip', await vis(B.page.locator('.review-chip')))
  const code = await B.page.evaluate(async (rid) => (await (await import('/src/lib/supabase.ts')).sb.from('zt_rooms').select('code').eq('review_of', rid).single()).data?.code, relId)
  ok('room made for that version', !!code, String(code))

  // ---------- an outsider can't get in ----------
  const nosy = await rpc(C.page, 'zt_join_room', { p_code: code })
  ok('outsiders are kept out', nosy.data?.status === 'denied' && /private room for a bot check/.test(nosy.data?.reason || ''), JSON.stringify(nosy.data))

  // ---------- A becomes a creator and joins from Review ----------
  console.log('GRANT_CREATOR=' + A.id)
  for (let i = 0; i < 150 && !existsSync(GO); i++) await A.page.waitForTimeout(2000)
  await A.page.reload()
  await A.page.getByText("Who's around").waitFor({ timeout: 20000 })
  await studio(A.page)
  await A.page.getByRole('tab', { name: /Review/ }).click()
  const card = A.page.locator('.zts-rev', { hasText: '@' + B.handle })
  ok('Review shows the room is open', await vis(card.getByRole('button', { name: /Join sandbox room/ })))
  await card.getByRole('button', { name: /Read/ }).click()
  ok('Review files have Copy buttons', await vis(card.getByRole('button', { name: 'Copy commands/cookie.zts' })))
  await card.getByRole('button', { name: /Join sandbox room/ }).click()
  await pullUp(A.page)
  ok('creator joins the review room', await vis(A.page.locator('.call-top', { hasText: 'Maker Bot check' })))
  ok('maker hears a creator is checking', await vis(B.page.locator('.inbox-bell .inbox-count'), 15000))

  // ---------- the waiting version runs here ----------
  await A.page.waitForTimeout(2500)
  for (const P of [A.page, B.page]) await P.getByRole('button', { name: 'Chat', exact: true }).click()
  await A.page.getByPlaceholder('Message the room (type /)').fill('/cook')
  ok('waiting commands are in the / menu', await vis(A.page.locator('.slash-item', { hasText: '/cookie' })))
  await say(A.page, '/cookie')
  const jar = B.page.locator('.gcard', { hasText: 'Cookie jar' }).last()
  ok('creator runs a command, maker sees it', await vis(jar, 15000))
  await A.page.locator('.gcard', { hasText: 'Cookie jar' }).last().locator('.zts-btn', { hasText: 'Bake!' }).click()
  ok('buttons work in the sandbox', await vis(A.page.locator('.gcard', { hasText: /baked (a cookie|10)/ }), 15000))
  await say(B.page, 'This one bakes cookies for the whole room')
  ok('maker explains in chat', await vis(A.page.getByText('This one bakes cookies for the whole room')))
  await A.page.screenshot({ path: SHOTS + '/sandbox-call.png' })
  const memo = await rpc(B.page, 'zt_bot_memory_mine', {})
  ok('sandbox runs leave the real memory alone', Array.isArray(memo.data) && !memo.data.some((m) => /cookies/.test(m.k)), JSON.stringify(memo.data))

  // ---------- the Code tab ----------
  await A.page.locator('.review-chip').click()
  ok('Code tab opens from the call', await vis(A.page.locator('.review-room')))
  ok('it shows every file', await vis(A.page.locator('.zts-codefile', { hasText: 'buttons/bake.zts' })))
  await A.page.getByRole('button', { name: 'Copy all' }).click()
  ok('Copy all copies the code', await vis(A.page.getByText('Copied every file')))
  const clip = await A.page.evaluate(() => navigator.clipboard.readText().catch(() => ''))
  ok('clipboard has the files', clip.includes('commands/cookie.zts') && clip.includes('{button(Bake!|green):bake}'), clip.slice(0, 80))
  await A.page.screenshot({ path: SHOTS + '/code-tab.png' })

  // ---------- the creator approves right from the room ----------
  await A.page.locator('.review-room').getByRole('button', { name: 'Approve' }).click()
  ok('approved from the room', await vis(A.page.locator('.review-room', { hasText: "Approved, it's live" })))
  const after = await rpc(B.page, 'zt_bot_code_mine', {})
  ok('the version is live', after.data?.live?.id === relId)
  const left = await rpc(A.page, 'zt_room_zts', { p_room: await A.page.evaluate(async (c) => (await (await import('/src/lib/supabase.ts')).sb.from('zt_rooms').select('id').eq('code', c).single()).data?.id, code) })
  ok('the sandbox stops once checked', Array.isArray(left.data) && left.data.length === 0, JSON.stringify(left.data))

  ok('no page errors', errors.length === errs0, errors.slice(errs0).join(' | '))
} catch (e) {
  ok('test crashed', false, e.message.split('\n').slice(0, 3).join(' | '))
  for (const [i, p] of browser.contexts().flatMap((c) => c.pages()).entries()) await p.screenshot({ path: `${SHOTS}/crash-${i}.png` }).catch(() => {})
}
await browser.close()
await server.close()
console.log(fails ? `\n${fails} FAILED` : '\nALL PASSED')
process.exit(0)
