// Room moderation goes through the server (migration 040).
// A owns a room, B is a member. Checks:
//  - a member can't fake a kick/mute over the room channel or the control channel
//  - a member can't call zt_room_force
//  - the owner's "Mute everyone" reaches B
// Run: node tests/roomctl.mjs   (no SQL handshakes needed)
import { chromium } from 'playwright'
import { createServer } from 'vite'
import { passSignup } from './signup.mjs'

const PORT = 5197
const server = await createServer({ root: 'G:/ZeeT', server: { port: PORT, strictPort: true, host: '127.0.0.1' }, logLevel: 'error' })
await server.listen()
const BASE = `http://127.0.0.1:${PORT}`
const browser = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] })
let fails = 0
const ok = (name, pass, extra = '') => { if (!pass) fails++; console.log((pass ? 'PASS ' : 'FAIL ') + name + (extra ? ' - ' + extra : '')) }
const vis = (loc, t = 10000) => loc.first().waitFor({ timeout: t }).then(() => true, () => false)

async function user(name) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, permissions: ['camera', 'microphone'] })
  await ctx.addInitScript(() => { localStorage.setItem('zeet:tour-done', '1'); localStorage.setItem('zeet:buddy-met', '1'); localStorage.setItem('zeet:buddy-tips', JSON.stringify(['home', 'rooms', 'chats', 'friends', 'progress', 'shop', 'settings', 'board', 'admin'])); sessionStorage.setItem('zeet:buddy-hi', '1') })
  const page = await ctx.newPage()
  page.on('pageerror', (e) => console.log(`[${name} pageerror]`, e.message))
  await page.goto(BASE)
  await page.getByRole('button', { name: "Let's go" }).click({ timeout: 15000 })
  await page.locator('.legalbox').evaluate((el) => (el.scrollTop = el.scrollHeight))
  await page.locator('.legalcheck [role=checkbox]').check()
  await page.getByRole('button', { name: 'I agree' }).click()
  await page.getByPlaceholder('Your name').fill(name)
  await page.locator('input.in').nth(1).fill('t_rc' + Math.floor(Math.random() * 1e6))
  await passSignup(page)
  await page.getByRole('button', { name: 'Next' }).click()
  await page.getByRole('button', { name: 'Pull up', exact: true }).click()
  await page.getByText("Who's around").waitFor({ timeout: 15000 })
  return page
}

try {
  const A = await user('Ctl Owner')
  const B = await user('Ctl Member')
  await A.getByRole('button', { name: /New room/ }).first().click()
  await A.getByPlaceholder(/Room name/).fill('Ctl Room')
  await A.locator('.sheet .card', { hasText: 'Study' }).click()
  await A.getByRole('button', { name: 'Create room' }).click()
  await A.locator('.sheet .code').waitFor({ timeout: 15000 })
  const code = (await A.locator('.sheet .code').innerText()).trim()
  const roomId = await A.evaluate(async (c) => (await (await import('/src/lib/supabase.ts')).sb.from('zt_rooms').select('id').eq('code', c).single()).data.id, code)
  ok('room made', !!roomId, code)

  await A.getByRole('button', { name: 'Go in →' }).click()
  await A.getByRole('button', { name: /Start the hangout|Pull up to the hangout/ }).first().click({ timeout: 15000 })
  await B.goto(`${BASE}/j/${code}`)
  await B.getByRole('button', { name: /Pull up to the hangout|Start the hangout/ }).click({ timeout: 25000 })
  ok('both in the call', await vis(A.locator('.call')) && await vis(B.locator('.call')))
  await A.waitForTimeout(3000)

  // the owner mutes everyone: B hears about it
  await A.getByRole('button', { name: 'People' }).click()
  await A.getByRole('button', { name: /Mute everyone/ }).click({ timeout: 10000 })
  const muted = await vis(B.getByText(/muted you/), 12000)
  if (!muted) {
    console.log('A toasts:', await A.locator('.toasts').innerText().catch(() => ''))
    console.log('B channels:', JSON.stringify(await B.evaluate(async () => (await import('/src/lib/supabase.ts')).sb.getChannels().map((c) => c.topic + ':' + c.state))))
  }
  ok('B gets muted by the owner', muted)
  // B tries to fake a kick on the open room channel and on the control channel
  const forged = await B.evaluate(async (rid) => {
    const { privateChannel, sb } = await import('/src/lib/supabase.ts')
    const out = {}
    for (const topic of ['zt-room-' + rid, 'zt-roomctl-' + rid]) {
      const ch = await privateChannel(topic)
      const st = await new Promise((res) => { const t = setTimeout(() => res('timeout'), 8000); ch.subscribe((s) => { if (s !== 'CLOSED') { clearTimeout(t); res(s) } }) })
      const r = await ch.send({ type: 'broadcast', event: 'force', payload: { target: '*', what: 'kick', from: 'fake', by: 'fake', name: 'Faker' } })
      out[topic.startsWith('zt-roomctl') ? 'ctl' : 'room'] = st + '/' + r
      await sb.removeChannel(ch)
    }
    const { error } = await sb.rpc('zt_room_force', { p_room: rid, p_target: '*', p_what: 'mute' })
    out.rpc = error ? error.message : 'allowed'
    return out
  }, roomId)
  console.log('forged:', JSON.stringify(forged))
  await A.waitForTimeout(4000)
  ok('fake kick ignored (A still in the call)', (await A.locator('.call').count()) > 0)
  ok('member can\'t call zt_room_force', /Only mods/.test(forged.rpc), forged.rpc)

} catch (e) {
  ok('crashed - ' + e.message.split('\n').slice(0, 3).join(' | '), false)
}
await browser.close()
await server.close()
console.log(fails ? `${fails} FAILED` : 'ALL PASSED')
process.exit(0)
