// v0.61 chat backup: two phones on one account, merge, restore, wrong password, deleted chats, strangers locked out.
// Run: node tests/backup.mjs
import { chromium } from 'playwright'
import { createServer } from 'vite'
import { mkdirSync } from 'node:fs'
import { passSignup, passAge } from './signup.mjs'
const OUT = 'G:/ZeeT-work/backup'
mkdirSync(OUT, { recursive: true })
const server = await createServer({ root: 'G:/ZeeT', server: { port: 5261, strictPort: true, host: '127.0.0.1' }, logLevel: 'error' })
await server.listen()
const BASE = 'http://127.0.0.1:5261'
const browser = await chromium.launch()
let fails = 0
const ok = (n, p, x = '') => { if (!p) fails++; console.log((p ? 'PASS ' : 'FAIL ') + n + (x !== '' ? ' - ' + x : '')) }
const errors = []
async function phone(name, state) {
  const ctx = await browser.newContext({ viewport: { width: 360, height: 780 }, hasTouch: true, ...(state ? { storageState: state } : {}) })
  await ctx.addInitScript(() => { localStorage.setItem('zeet:tour-done', '1'); localStorage.setItem('zeet:buddy-met', '1'); localStorage.setItem('zeet:buddy-tips', JSON.stringify(['home', 'rooms', 'chats', 'friends', 'progress', 'shop', 'settings', 'board', 'admin', 'feed'])); sessionStorage.setItem('zeet:buddy-hi', '1') })
  const p = await ctx.newPage()
  p.on('pageerror', (e) => { errors.push(e.message); console.log(`[${name}]`, e.message) })
  p.on('response', async (r) => { if (/auth\/v1|zt-backup|zt_backups/.test(r.url()) && r.status() >= 400) console.log(`[${name} ${r.status()}]`, r.url().slice(-70), (await r.text().catch(() => '')).slice(0, 140)) })
  p.on('dialog', (d) => d.accept())
  await p.goto(BASE)
  return p
}
async function signUp(name) {
  const p = await phone(name)
  await p.getByRole('button', { name: "Let's go" }).click({ timeout: 40000 })
  await passAge(p)
  await p.locator('.legalbox').evaluate((el) => (el.scrollTop = el.scrollHeight))
  await p.locator('.legalcheck [role=checkbox]').check()
  await p.getByRole('button', { name: 'I agree' }).click()
  await p.getByPlaceholder('Your name').fill(name)
  await p.locator('input.in').nth(1).fill('t_bk' + Math.floor(Math.random() * 1e6))
  await passSignup(p)
  await p.getByRole('button', { name: 'Next' }).click()
  await p.getByRole('button', { name: 'Pull up', exact: true }).click()
  await p.getByText("Who's around").waitFor({ timeout: 20000 })
  return p
}
const FRIEND = '11111111-2222-4333-8444-555555555555'
const GONE = '99999999-2222-4333-8444-555555555555'
// put messages straight on a phone, like they'd been sent/received there
const add = (p, list) => p.evaluate(async (list) => { const { db } = await import('/src/lib/db.ts'); for (const m of list) await db.msgs.add(m) ; window.dispatchEvent(new CustomEvent('zeet:msgs')) }, list)
const ids = (p) => p.evaluate(async () => (await (await import('/src/lib/db.ts')).db.msgs.toArray()).map((m) => m.id).sort())
const msg = (p, id) => p.evaluate(async (id) => (await import('/src/lib/db.ts')).db.msgs.get(id), id)
const run = (p) => p.evaluate(async () => (await import('/src/lib/backup.ts')).runBackup())
const st = (p) => p.evaluate(async () => { const b = (await import('/src/lib/backup.ts')).backup.get(); return { on: b.on, row: !!b.row, busy: b.busy, error: b.error, sheet: b.sheet } })
const files = (p, uid) => p.evaluate(async (uid) => {
  const { sb } = await import('/src/lib/supabase.ts'); const s = sb.storage.from('zt-backup'); const out = []
  for (const d of (await s.list(uid + '/d')).data || []) for (const f of (await s.list(`${uid}/d/${d.name}`)).data || []) out.push(`d/${d.name}/${f.name}`)
  for (const f of (await s.list(uid + '/m')).data || []) out.push('m/' + f.name)
  return out }, uid)
const until = async (f, t = 25000) => { const end = Date.now() + t; while (Date.now() < end) { if (await f()) return true; await new Promise((r) => setTimeout(r, 400)) } return false }
const day = 864e5, now = Date.now()
const PIC = 'data:image/png;base64,' + Buffer.from(Array.from({ length: 9000 }, (_, i) => (i * 7919) % 251)).toString('base64')
const SECRET = 'meet at the purple couch'
try {
  const A = await signUp('Backy')
  const me = await A.evaluate(async () => (await import('/src/lib/app.ts')).app.get().userId)
  const signedIn = await A.context().storageState()
  const m = (id, o = {}) => ({ id, thread: 'dm:' + FRIEND, from: me, mine: true, text: id, kind: 'text', ts: now - day, ...o })
  await add(A, [m('a1', { text: SECRET }), m('a-old', { ts: now - 70 * day }), m('both', { text: 'on both phones' }),
    m('pic', { kind: 'image', text: '', data: PIC, ts: now - 1000 }), m('vanish', { ttl: 3600, expiresAt: now + 36e5 }),
    m('gone1', { thread: 'dm:' + GONE }), m('gonepic', { thread: 'dm:' + GONE, kind: 'image', text: '', data: PIC + 'AAAA' }),
    { ...m('room1'), thread: 'room:x' }, m('other', { own: 'someone-else', from: 'someone-else' })])

  // turn on, through the real screens
  await A.evaluate(async () => { sessionStorage.setItem('zeet:settings-sec', 'data'); (await import('/src/lib/app.ts')).go('settings') })
  await A.getByRole('button', { name: 'Turn on backup' }).click({ timeout: 15000 })
  const btn = A.locator('.sheet').getByRole('button', { name: 'Turn on backup' })
  await A.getByRole('textbox', { name: 'Backup password' }).fill('12345678')
  ok('weak password refused', await A.getByText('numbers only is too easy').isVisible() && await btn.isDisabled())
  await A.getByRole('button', { name: 'Make one for me' }).click()
  const PW = await A.getByRole('textbox', { name: 'Backup password' }).inputValue()
  ok('makes a strong password', /^([a-z2-9]{4}-){3}[a-z2-9]{4}$/.test(PW))
  ok("can't turn on before ticking I saved it", await btn.isDisabled())
  await A.getByText('I saved my backup password').click()
  await A.screenshot({ path: OUT + '/setup.png' })
  await btn.click()
  ok('backup turned on and ran', await until(async () => { const s = await st(A); return s.on && !s.busy && !s.sheet }), JSON.stringify(await st(A)))
  await A.waitForTimeout(500)
  await A.screenshot({ path: OUT + '/on.png' })
  let f = await files(A, me)
  ok('files: 2+ months, meta, 2 photos', f.filter((x) => /\d{4}-\d\d\.bin$/.test(x)).length >= 2 && f.some((x) => x.endsWith('meta.bin')) && f.filter((x) => x.startsWith('m/')).length === 2, f.length)
  const leak = await A.evaluate(async ({ me, f, SECRET }) => { const { sb } = await import('/src/lib/supabase.ts'); let all = ''; for (const n of f) all += new TextDecoder('latin1').decode(await (await sb.storage.from('zt-backup').download(me + '/' + n)).data.arrayBuffer()); return all.includes(SECRET) || all.includes('"thread"') || all.includes('PNG') }, { me, f, SECRET })
  ok('stored files are unreadable', !leak)
  const n1 = f.length
  await run(A)
  ok('running again uploads nothing new', (await files(A, me)).length === n1)

  // phone 2: same account, empty phone
  const B = await phone('Phone2', signedIn)
  await B.getByText('Get your chats back').waitFor({ timeout: 40000 })
  ok('new phone is offered its chats', true)
  await B.getByRole('textbox', { name: 'Backup password' }).fill('wrong-password-1')
  await B.locator('.sheet').getByRole('button', { name: 'Get my chats back' }).click()
  ok('wrong password refused', await B.getByText("That's not the backup password").waitFor({ timeout: 15000 }).then(() => true, () => false) && !(await ids(B)).length)
  await B.screenshot({ path: OUT + '/restore.png' })
  await add(B, [m('b1', { text: 'only on phone 2' }), m('both', { text: 'on both phones', readAt: now })])
  await B.getByRole('textbox', { name: 'Backup password' }).fill(PW)
  await B.locator('.sheet').getByRole('button', { name: 'Get my chats back' }).click()
  ok('phone 2 gets every message, keeps its own', await until(async () => (await ids(B)).join() === ['a-old', 'a1', 'b1', 'both', 'gone1', 'gonepic', 'pic'].join()), (await ids(B)).join())
  ok('disappearing, room and other-account messages stay out', !(await ids(B)).some((x) => ['vanish', 'room1', 'other'].includes(x)))
  ok('the photo came back exactly', await until(async () => (await msg(B, 'pic'))?.data === PIC))
  ok('text is right', (await msg(B, 'a1')).text === SECRET && (await msg(B, 'both')).readAt === now)
  await until(async () => !(await st(B)).busy)
  await run(B)
  ok('each phone has its own folder', new Set((await files(A, me)).filter((x) => x.startsWith('d/')).map((x) => x.split('/')[1])).size === 2)

  // delete a chat on phone 2, after phone 1 last backed up: it must stay deleted
  await B.evaluate(async (t) => (await import('/src/lib/app.ts')).clearThread(t), 'dm:' + GONE)
  await run(B)
  ok("deleted chat's photo leaves the backup", (await files(A, me)).filter((x) => x.startsWith('m/')).length === 1)

  // phone 3: gets both phones' messages merged, not the deleted chat
  const C = await phone('Phone3', signedIn)
  await C.getByText('Get your chats back').waitFor({ timeout: 40000 })
  await C.getByRole('textbox', { name: 'Backup password' }).fill('  ' + PW + ' ')
  await C.locator('.sheet').getByRole('button', { name: 'Get my chats back' }).click()
  ok('phone 3 gets both phones merged, deleted chat stays gone', await until(async () => (await ids(C)).join() === ['a-old', 'a1', 'b1', 'both', 'pic'].join()), (await ids(C)).join())

  // clearing a phone must not empty the backup
  await until(async () => !(await st(C)).busy)
  await C.evaluate(async () => { await (await import('/src/lib/db.ts')).db.msgs.clear(); await (await import('/src/lib/backup.ts')).deviceCleared() })
  await run(C)
  ok('clearing a phone keeps the backup', (await files(A, me)).filter((x) => /\d{4}-\d\d\.bin$/.test(x)).length >= 6)

  // change the password
  const change = await C.evaluate(async (PW) => { const b = await import('/src/lib/backup.ts'); const bad = await b.changePassword('nope-nope-1', 'brand-new-pass-9').then(() => 'changed', () => 'refused'); await b.changePassword(PW, 'brand-new-pass-9'); return bad }, PW)
  const old = await C.evaluate(async (PW) => (await import('/src/lib/backup.ts')).restoreBackup(PW).then(() => 'opened', () => 'refused'), PW)
  const got = await C.evaluate(async () => (await import('/src/lib/backup.ts')).restoreBackup('brand-new-pass-9'))
  ok('password change: needs the old one, old stops working, new opens', change === 'refused' && old === 'refused' && got === 5, [change, old, got].join())
  await run(A)
  ok('other phones keep backing up after the change', (await st(A)).on && !(await st(A)).error)

  // a stranger
  const X = await signUp('Nosy')
  const spy = await X.evaluate(async ({ me, f }) => {
    const { sb } = await import('/src/lib/supabase.ts'); const s = sb.storage.from('zt-backup')
    const my = (await import('/src/lib/app.ts')).app.get().userId
    return { rows: (await sb.from('zt_backups').select('*')).data.length, list: ((await s.list(me + '/d')).data || []).length, dl: !!(await s.download(me + '/' + f)).data,
      up: !(await s.upload(me + '/m/x.bin', new Blob(['x'], { type: 'application/octet-stream' }))).error, del: ((await s.remove([me + '/' + f])).data || []).length,
      noBackup: !(await s.upload(my + '/m/x.bin', new Blob(['x'], { type: 'application/octet-stream' }))).error }
  }, { me, f: (await files(A, me))[0] })
  ok("a stranger can't see, open, add or delete anything", !spy.rows && !spy.list && !spy.dl && !spy.up && !spy.del && !spy.noBackup, JSON.stringify(spy))

  // delete backup: everything goes, other phones notice
  await C.evaluate(async () => (await import('/src/lib/backup.ts')).removeBackup())
  ok('delete backup removes every file', (await files(A, me)).length === 0)
  await run(A)
  const s = await st(A)
  ok('phone 1 sees it is off, and keeps its chats', !s.on && !s.row && (await ids(A)).length === 9 && !(await files(A, me)).length)
  await A.evaluate(async () => (await import('/src/lib/app.ts')).go('chats'))
  await A.waitForTimeout(800)
  await A.screenshot({ path: OUT + '/chats.png' })
} catch (e) { fails++; console.log('FAIL crashed', e.message.slice(0, 400)) }
ok('no page errors', !errors.length)
console.log(fails ? fails + ' FAILED' : 'ALL PASS')
await browser.close(); await server.close(); process.exit(fails ? 1 : 0)
