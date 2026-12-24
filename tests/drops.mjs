// v0.58 Drops: draw on a gang member's widget. Run: node tests/drops.mjs
import { chromium } from 'playwright'
import { createServer } from 'vite'
import { mkdirSync } from 'node:fs'
import { passSignup, passAge } from './signup.mjs'

const OUT = 'G:/ZeeT-work/drops'
mkdirSync(OUT, { recursive: true })
const PORT = 5258
const server = await createServer({ root: 'G:/ZeeT', server: { port: PORT, strictPort: true, host: '127.0.0.1' }, logLevel: 'error' })
await server.listen()
const BASE = `http://127.0.0.1:${PORT}`
const FN = 'https://rmshsswlodfvdffnlqdy.supabase.co/functions/v1/zt-drop'
const RPC = 'https://rmshsswlodfvdffnlqdy.supabase.co/rest/v1/rpc/'
const KEY = 'sb_publishable__aWybeZVozOcTHsjHq9jGg_HrQXqSpU'
const rpc = async (fn, body) => { const r = await fetch(RPC + fn, { method: 'POST', headers: { apikey: KEY, Authorization: 'Bearer ' + KEY, 'Content-Type': 'application/json' }, body: JSON.stringify(body) }); const t = await r.text(); if (!r.ok) throw new Error(t); return JSON.parse(t) }
const browser = await chromium.launch()
let fails = 0
const ok = (name, pass, extra = '') => { if (!pass) fails++; console.log((pass ? 'PASS ' : 'FAIL ') + name + (extra ? ' - ' + extra : '')) }
const vis = (l, t = 8000) => l.first().waitFor({ timeout: t }).then(() => true, () => false)
const errors = []

async function user(name) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true })
  await ctx.addInitScript(() => { localStorage.setItem('zeet:tour-done', '1'); localStorage.setItem('zeet:buddy-met', '1'); localStorage.setItem('zeet:buddy-tips', JSON.stringify(['home', 'rooms', 'chats', 'friends', 'progress', 'shop', 'settings', 'board', 'admin', 'feed'])); sessionStorage.setItem('zeet:buddy-hi', '1'); localStorage.setItem('zeet:drop-app', '1') })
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
  await page.locator('input.in').nth(1).fill('t_drop' + Math.floor(Math.random() * 1e6))
  await passSignup(page)
  await page.getByRole('button', { name: 'Next' }).click()
  await page.getByRole('button', { name: 'Pull up', exact: true }).click()
  await page.getByText("Who's around").waitFor({ timeout: 15000 })
  return page
}
const ev = (P, f, a) => P.evaluate(f, a)

try {
  const A = await user('Artsy')
  const B = await user('Bee')
  const bId = await ev(B, async () => (await import('/src/lib/app.ts')).app.get().userId)
  const aId = await ev(A, async () => (await import('/src/lib/app.ts')).app.get().userId)
  // gang up: A adds B by code, B accepts
  const bCode = await ev(B, async () => (await import('/src/lib/app.ts')).app.get().me.friend_code)
  await ev(A, async (c) => { const { sb } = await import('/src/lib/supabase.ts'); await sb.rpc('zt_add_friend', { p_code: c }); await (await import('/src/lib/app.ts')).loadFriends() }, bCode)
  await ev(B, async (a) => { const { sb } = await import('/src/lib/supabase.ts'); const { app, loadFriends } = await import('/src/lib/app.ts'); await sb.from('zt_friends').update({ status: 'accepted' }).eq('from_id', a).eq('to_id', app.get().userId); await loadFriends() }, aId)
  await ev(A, async () => (await import('/src/lib/app.ts')).loadFriends())
  // C is in BOTH A's and B's gang: the closest anyone can be without being sent the drop
  const C = await user('Cee')
  const cId = await ev(C, async () => (await import('/src/lib/app.ts')).app.get().userId)
  const cCode = await ev(C, async () => (await import('/src/lib/app.ts')).app.get().me.friend_code)
  for (const [P, pid] of [[A, aId], [B, bId]]) {
    await ev(P, async (c) => { const { sb } = await import('/src/lib/supabase.ts'); await sb.rpc('zt_add_friend', { p_code: c }) }, cCode)
    await ev(C, async (x) => { const { sb } = await import('/src/lib/supabase.ts'); const { app } = await import('/src/lib/app.ts'); await sb.from('zt_friends').update({ status: 'accepted' }).eq('from_id', x).eq('to_id', app.get().userId) }, pid)
  }
  for (const P of [A, B, C]) await ev(P, async () => (await import('/src/lib/app.ts')).loadFriends())
  ok('C is in both gangs', (await ev(C, async () => (await import('/src/lib/app.ts')).app.get().friends.filter((f) => f.status === 'accepted').length)) === 2)

  // B links a "phone" (this script) for the widget
  const code = await ev(B, async () => (await (await import('/src/lib/supabase.ts')).sb.rpc('zt_drop_handoff')).data)
  const wkey = await rpc('zt_drop_redeem', { p_code: code, p_fcm: '' })
  ok('widget links with a one-time code', typeof wkey === 'string' && wkey.length === 64)
  let w = await (await fetch(FN, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ key: wkey }) })).json()
  ok('empty widget before any drop', w.drop === null, JSON.stringify(w))
  let reuse = await rpc('zt_drop_redeem', { p_code: code, p_fcm: '' }).then(() => 'worked', (e) => e.message)
  ok('setup code works once', /expired/.test(reuse), reuse)

  // Gang tab card, then A draws on the composer from B's profile flow (openDrop)
  await ev(A, async () => (await import('/src/lib/app.ts')).go('friends'))
  ok('Drops card on the Gang tab', await vis(A.getByText('Leave a drawing, note or photo')))
  await ev(A, async (b) => (await import('/src/ui/Drops.tsx')).openDrop(b), bId)
  const cv = A.locator('canvas.drop-canvas')
  ok('composer opens', await vis(cv))
  ok('B is picked already', await vis(A.locator('.drop-person.on')))
  const send = A.getByRole('button', { name: 'Drop it' })
  ok('send is off until you draw', await send.isDisabled())
  const bb = await cv.boundingBox()
  await A.mouse.move(bb.x + 40, bb.y + 60); await A.mouse.down()
  for (let i = 0; i < 20; i++) await A.mouse.move(bb.x + 40 + i * 12, bb.y + 60 + Math.sin(i / 2) * 50)
  await A.mouse.up()
  await A.locator('.drop-swatches').last().locator('.swatch').nth(2).click()
  await A.mouse.move(bb.x + 60, bb.y + 250); await A.mouse.down(); await A.mouse.move(bb.x + 300, bb.y + 280); await A.mouse.up()
  await A.screenshot({ path: OUT + '/composer.png' })
  ok('send turns on after drawing', !(await send.isDisabled()))
  await send.click()
  ok('sent toast', await vis(A.getByText('Dropped!'), 20000)) // the upload can take a while
  const rows = await ev(B, async () => (await (await import('/src/lib/supabase.ts')).sb.from('zt_drops').select('kind, img')).data)
  ok('B has the drop', rows?.length === 1 && rows[0].kind === 'draw', JSON.stringify(rows))

  // the widget now gets it, picture loads
  w = await (await fetch(FN, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ key: wkey }) })).json()
  ok('widget gets the newest drop with sender', w.drop?.from === 'Artsy' && !!w.drop.img, JSON.stringify({ ...w.drop, img: !!w.drop?.img }))
  const img = w.drop?.img ? await fetch(w.drop.img) : null
  ok('widget picture downloads', img?.status === 200 && /webp/.test(img.headers.get('content-type') || ''), String(img?.status))

  // C (gang with both, not picked) tries every way to see A's drop to B
  const peekC = await ev(C, async (path) => {
    const { sb } = await import('/src/lib/supabase.ts')
    const all = (await sb.from('zt_drops').select('*')).data
    const byPath = (await sb.from('zt_drops').select('*').eq('img', path)).data
    const signed = await sb.storage.from('zt-drops').createSignedUrl(path, 60)
    const dl = await sb.storage.from('zt-drops').download(path)
    const list = (await sb.storage.from('zt-drops').list(path.split('/')[0])).data
    return { all: all?.length, byPath: byPath?.length, signed: !!signed.data?.signedUrl, dl: !!dl.data, list: list?.length ?? 0 }
  }, rows[0].img)
  ok("C can't see the drop record", peekC.all === 0 && peekC.byPath === 0, JSON.stringify(peekC))
  ok("C can't get a link to the picture", !peekC.signed, JSON.stringify(peekC))
  ok("C can't download the picture", !peekC.dl, JSON.stringify(peekC))
  ok("C can't list A's pictures", peekC.list === 0, JSON.stringify(peekC))
  const pub = await fetch(`https://rmshsswlodfvdffnlqdy.supabase.co/storage/v1/object/public/zt-drops/${rows[0].img}`)
  ok('no public link to the picture', pub.status >= 400, String(pub.status))
  const bad = await fetch(FN, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ key: 'f'.repeat(64) }) })
  ok('wrong widget key refused', bad.status === 401)

  // a note
  await ev(A, async (b) => (await import('/src/ui/Drops.tsx')).openDrop(b), bId)
  await A.getByRole('button', { name: 'Note' }).click()
  await A.getByPlaceholder('Say it with your chest…').fill('pull up to the function at 9 no cap')
  await A.locator('.drop-swatches .swatch').nth(3).click()
  await A.screenshot({ path: OUT + '/note.png' })
  await A.getByRole('button', { name: 'Drop it' }).click()
  ok('note sent', await A.locator('canvas.drop-canvas').waitFor({ state: 'detached', timeout: 10000 }).then(() => true, () => false))

  // B's inbox
  await ev(B, async () => (await import('/src/ui/Drops.tsx')).openDrops())
  await vis(B.locator('.drop-tile img'))
  await B.waitForTimeout(800)
  ok('inbox shows both drops', (await B.locator('.drop-tile').count()) === 2, String(await B.locator('.drop-tile').count()))
  await B.waitForTimeout(1500)
  const loaded = await B.locator('.drop-tile img').evaluateAll((els) => els.every((e) => e.complete && e.naturalWidth === 720))
  ok('inbox pictures load', loaded)
  await B.screenshot({ path: OUT + '/inbox.png' })
  await B.locator('.drop-tile').first().click()
  ok('opens big with Drop one back', await vis(B.getByRole('button', { name: 'Drop one back' })))
  await B.screenshot({ path: OUT + '/view.png' })
  await B.getByRole('button', { name: 'Back', exact: true }).click()

  // a drop to B and C together: each sees their own copy, neither sees who else got it
  const firstImg = rows[0].img
  const groupN = await ev(A, async ([b, c, path]) => (await (await import('/src/lib/supabase.ts')).sb.rpc('zt_drop_send', { p_to: [b, c], p_kind: 'draw', p_img: path })).data, [bId, cId, firstImg])
  ok('group drop reaches both', groupN === 2, String(groupN))
  const cSees = await ev(C, async (path) => { const { sb } = await import('/src/lib/supabase.ts'); const r = (await sb.from('zt_drops').select('to_id')).data; const dl = await sb.storage.from('zt-drops').download(path); return { rows: r, dl: !!dl.data } }, firstImg)
  ok('C now sees only their own copy', cSees.rows?.length === 1 && cSees.rows[0].to_id === cId, JSON.stringify(cSees.rows))
  ok('C can open the picture they were sent', cSees.dl)
  const bSees = await ev(B, async (c) => (await (await import('/src/lib/supabase.ts')).sb.from('zt_drops').select('to_id').eq('to_id', c)).data?.length, cId)
  ok("B can't see that C got it too", bSees === 0, String(bSees))

  // B turns drops off -> A's next drop reaches nobody
  await B.getByRole('switch', { name: 'Let my gang drop on me' }).click()
  await B.waitForTimeout(1200)
  const offSaved = await ev(B, async () => { const { sb } = await import('/src/lib/supabase.ts'); const { app } = await import('/src/lib/app.ts'); return (await sb.from('zt_profiles').select('drops_off').eq('id', app.get().userId).single()).data?.drops_off })
  ok('turning drops off saves', offSaved === true)
  const n = await ev(A, async (b) => { const { sb } = await import('/src/lib/supabase.ts'); const { app } = await import('/src/lib/app.ts'); const p = app.get().userId + '/x.webp'; return (await sb.rpc('zt_drop_send', { p_to: [b], p_kind: 'draw', p_img: p })).data }, bId)
  ok('drops off: nothing delivered', n === 0, String(n))
  // a stranger (not in gang) can't drop; someone can't claim another person's picture
  const fake = await ev(A, async (b) => { const { sb } = await import('/src/lib/supabase.ts'); return (await sb.rpc('zt_drop_send', { p_to: [b], p_kind: 'draw', p_img: b + '/x.webp' })).error?.message }, bId)
  ok("can't send someone else's picture", /bad picture/.test(fake || ''), fake)
  const peek = await ev(A, async () => (await (await import('/src/lib/supabase.ts')).sb.from('zt_drop_devices').select('*')).data?.length ?? 'err')
  ok('linked phones are private', peek === 0 || peek === 'err', String(peek))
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
