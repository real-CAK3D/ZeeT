// v0.21: ZeeTScript (ZTS) - docs, Studio, templates, creator review, scripts running in a room, buttons.
// Run: node tests/v21.mjs
//  - it prints GRANT_CREATOR=<uid>: add that t_ user to zt_role_members as 'creator' in SQL, then create G:/ZeeT-work/go-v21.txt
import { chromium } from 'playwright'
import { createServer } from 'vite'
import { mkdirSync, existsSync, rmSync } from 'node:fs'
import { passSignup } from './signup.mjs'
import { giveKeys } from './botkey.mjs'

const PORT = 5203
const SHOTS = 'G:/ZeeT-work/v21'
const GO = 'G:/ZeeT-work/go-v21.txt'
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
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 } })
  await ctx.addInitScript(() => localStorage.setItem('zeet:tour-done', '1'))
  const page = await ctx.newPage()
  page.on('pageerror', (e) => { errors.push(name + ': ' + e.message); console.log(`[${name} pageerror]`, e.message) })
  page.on('dialog', (d) => d.accept())
  await page.goto(BASE)
  await page.getByRole('button', { name: "Let's go" }).click({ timeout: 15000 })
  await page.locator('.legalbox').evaluate((el) => (el.scrollTop = el.scrollHeight))
  await page.locator('.legalcheck [role=checkbox]').check()
  await page.getByRole('button', { name: 'I agree' }).click()
  await page.getByPlaceholder('Your name').fill(name)
  const handle = 't_v21' + Math.floor(Math.random() * 1e6)
  await page.locator('input.in').nth(1).fill(handle)
  await passSignup(page)
  await page.getByRole('button', { name: 'Next' }).click()
  await page.getByRole('button', { name: 'Pull up', exact: true }).click()
  await page.getByText("Who's around").waitFor({ timeout: 15000 })
  const id = await page.evaluate(async () => (await import('/src/lib/app.ts')).app.get().userId)
  return { page, handle, id }
}
const go = (p, tab) => p.evaluate((t) => import('/src/lib/app.ts').then((m) => m.app.set({ tab: t, openDM: null })), tab)
const rpc = (p, fn, args) => p.evaluate(async ([f, a]) => { const { sb } = await import('/src/lib/supabase.ts'); const r = await sb.rpc(f, a); return { data: r.data, error: r.error?.message || null } }, [fn, args])
const studio = (p) => p.evaluate(() => window.dispatchEvent(new CustomEvent('zeet:zts-studio', { detail: {} })))
const docs = (p) => p.evaluate(() => window.dispatchEvent(new CustomEvent('zeet:zts-docs', { detail: {} })))

try {
  const A = await user('Script Judge')   // becomes a creator and reviews
  const B = await user('Script Kid')     // writes the bot, owns the room
  await giveKeys([A, B], 'v21') // own bots need their Bot Room key (v0.24)
  const errs0 = errors.length

  // ---------- docs ----------
  await docs(B.page)
  ok('ZTS docs open', await vis(B.page.locator('.zts-docmain')))
  await B.page.getByPlaceholder('Search the docs').fill('random')
  ok('docs search finds pages', await vis(B.page.locator('.zts-hit')))
  await B.page.locator('.zts-hit').first().click()
  const tryBtn = B.page.locator('.zts-example').getByRole('button', { name: 'Try it' }).first()
  ok('examples have Try it', await vis(tryBtn))
  await tryBtn.click()
  ok('Try it shows a preview card', await vis(B.page.locator('.zts-example .gcard, .zts-example .zts-check')))
  await B.page.screenshot({ path: SHOTS + '/docs.png' })
  await B.page.keyboard.press('Escape')
  ok('Esc closes the docs', await B.page.locator('.zts-docmain').waitFor({ state: 'detached', timeout: 5000 }).then(() => true, () => false))

  // ---------- Studio: templates, test run, edit, submit ----------
  await rpc(B.page, 'zt_bot_set', { p_name: 'Kid Bot', p_face: 'cat', p_vibe: null })
  await rpc(B.page, 'zt_bot_rooms', { p_on: true })
  await studio(B.page)
  ok('Studio opens', await vis(B.page.locator('.zts-tabs')))
  await B.page.getByRole('tab', { name: /Templates/ }).click()
  for (const name of ['Starter pack', 'Cookie clicker']) {
    await B.page.getByRole('tab', { name: /Templates/ }).click()
    await B.page.locator('.zts-tpl', { hasText: name }).getByRole('button', { name: 'Add to my bot' }).click()
    await B.page.waitForTimeout(1200)
  }
  await B.page.getByRole('tab', { name: /Files/ }).click()
  ok('templates land in the file tree', await vis(B.page.locator('.zts-file', { hasText: 'hello.zts' })) && await vis(B.page.locator('.zts-file', { hasText: 'bake.zts' })))
  await B.page.locator('.zts-file', { hasText: 'hello.zts' }).click()
  await B.page.locator('.zts-test').getByRole('button', { name: 'Run' }).click()
  ok('test run shows a card', await vis(B.page.locator('.zts-preview .gcard')), await B.page.locator('.zts-preview').first().innerText().catch(() => ''))
  const code = B.page.locator('textarea.zts-code')
  await code.fill('---\nabout: Say hi to your bot\nicon: hand\n---\nYo {me}, Kid Bot test says hi\n{use:sign}')
  await B.page.getByRole('button', { name: 'Save', exact: true }).click()
  await B.page.waitForTimeout(1000)
  await B.page.locator('.zts-test').getByRole('button', { name: 'Run' }).click()
  ok('edits show up in the test run', await vis(B.page.locator('.zts-preview .gcard', { hasText: 'Kid Bot test says hi' })))
  await B.page.screenshot({ path: SHOTS + '/studio.png' })
  await B.page.getByRole('button', { name: /Submit for a check/ }).click()
  ok('submit for a check', await vis(B.page.getByText(/A creator will check it|Waiting|pending/i)))
  const nope = await rpc(B.page, 'zt_bot_release_review', { p_id: 0, p_ok: true, p_note: null })
  ok('normal users can\'t approve', !!nope.error || nope.data?.ok === false, JSON.stringify(nope))
  await B.page.getByRole('button', { name: 'Close Studio' }).click()

  // ---------- A becomes a creator and approves it ----------
  console.log('GRANT_CREATOR=' + A.id)
  for (let i = 0; i < 150 && !existsSync(GO); i++) await A.page.waitForTimeout(2000)
  await A.page.reload()
  await A.page.getByText("Who's around").waitFor({ timeout: 20000 })
  await studio(A.page)
  await A.page.getByRole('tab', { name: /Review/ }).click()
  const rev = A.page.locator('.zts-rev', { hasText: '@' + B.handle })
  ok('creator sees it in Review', await vis(rev))
  await rev.getByRole('button', { name: /Read/ }).click()
  ok('creator can read every file', await vis(rev.locator('.zts-pre', { hasText: 'Kid Bot test says hi' })))
  await A.page.screenshot({ path: SHOTS + '/review.png' })
  await rev.getByRole('button', { name: 'Approve' }).click()
  ok('approved', await rev.waitFor({ state: 'detached', timeout: 8000 }).then(() => true, () => false))
  await A.page.getByRole('button', { name: 'Close Studio' }).click()

  // ---------- B's room: scripts run for everyone ----------
  await go(B.page, 'home')
  await B.page.getByRole('button', { name: /New room/ }).first().click()
  await B.page.getByPlaceholder(/Room name/).fill('Script Room')
  await B.page.locator('.sheet .card', { hasText: 'Study' }).click()
  await B.page.getByRole('button', { name: 'Create room' }).click()
  await B.page.locator('.sheet .code').waitFor({ timeout: 15000 })
  const roomCode = (await B.page.locator('.sheet .code').innerText()).trim()
  await B.page.keyboard.press('Escape')
  for (const P of [B.page, A.page]) {
    await P.goto(`${BASE}/j/${roomCode}`)
    await P.getByRole('button', { name: /Start the hangout|Pull up to the hangout/ }).first().click({ timeout: 25000 })
    await P.locator('.call').waitFor({ timeout: 20000 })
  }
  await A.page.waitForTimeout(3000)
  for (const P of [A.page, B.page]) await P.getByRole('button', { name: 'Chat', exact: true }).click()
  const say = async (P, t) => { const box = P.getByPlaceholder('Message the room (type /)'); await box.fill(t); await box.press('Enter'); await P.waitForTimeout(1500) }
  await B.page.getByPlaceholder('Message the room (type /)').fill('/cook')
  ok('script commands are in the / menu', await vis(B.page.locator('.slash-item', { hasText: '/cookie' })))
  await say(B.page, '/hello')
  const hi = A.page.locator('.gcard', { hasText: 'Kid Bot test says hi' }).last()
  ok('A sees the live script card', await vis(hi, 15000))
  ok('signed by Kid Bot', await vis(hi.locator('.gcard-head', { hasText: 'Kid Bot' })))
  ok('it checks out as real', await vis(hi.locator('.gcard-tag.ok'), 12000))
  await say(B.page, '/cookie')
  const jar = A.page.locator('.gcard', { hasText: 'Cookie jar' }).last()
  ok('cookie card shows up', await vis(jar, 15000))
  await A.page.screenshot({ path: SHOTS + '/room-card.png' })
  await jar.locator('.zts-btn', { hasText: 'Bake!' }).click()
  ok('pressing a button posts a new card', await vis(A.page.locator('.gcard', { hasText: /baked (a cookie|10)/ }), 15000), await A.page.locator('.gcard').last().innerText().catch(() => ''))

  // ---------- /zts in chat ----------
  await say(B.page, '/zts run {random:yesyes|yesyes}')
  ok('/zts run shows the result', await vis(B.page.locator('.gcard', { hasText: 'yesyes' })))
  await say(B.page, '/zts import look:neon')
  ok('/zts import adds a look pack', await vis(B.page.locator('.gcard', { hasText: 'Neon look added' })))
  ok('and opens the Studio on it', await vis(B.page.locator('.zts-file', { hasText: 'look.zts' })))
  await B.page.screenshot({ path: SHOTS + '/import.png' })

  ok('no page errors', errors.length === errs0, errors.slice(errs0).join(' | '))
} catch (e) {
  ok('test crashed', false, e.message.split('\n').slice(0, 3).join(' | '))
  for (const [i, p] of browser.contexts().flatMap((c) => c.pages()).entries()) await p.screenshot({ path: `${SHOTS}/crash-${i}.png` }).catch(() => {})
}
await browser.close()
await server.close()
console.log(fails ? `\n${fails} FAILED` : '\nALL PASSED')
process.exit(0)
