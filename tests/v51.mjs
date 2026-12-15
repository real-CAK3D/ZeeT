// v0.51: verified socials, link previews, pins. Real server, real embeds, throwaway t_ account.
import { createServer } from 'vite'
import { chromium } from 'playwright'
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import { passAge, passSignup } from './signup.mjs'
const OUT = process.env.OUT || 'G:/MyPetID-work/zeet-v51'
fs.mkdirSync(OUT, { recursive: true })
const PORT = 5253
const server = await createServer({ root: 'G:/ZeeT', server: { port: PORT, strictPort: true, host: 'localhost' }, logLevel: 'error' })
await server.listen()
const BASE = `http://localhost:${PORT}`
const browser = await chromium.launch()
let fails = 0
const ok = (name, pass, extra = '') => { if (!pass) fails++; console.log((pass ? 'PASS ' : 'FAIL ') + name + (extra ? ' - ' + extra : '')) }
const vis = (l, t = 8000) => l.first().waitFor({ timeout: t }).then(() => true, () => false)
const errors = []
try {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, acceptDownloads: true })
  await ctx.addInitScript(() => { localStorage.setItem('zeet:tour-done', '1'); localStorage.setItem('zeet:buddy-met', '1'); localStorage.setItem('zeet:buddy-tips', JSON.stringify(['home', 'rooms', 'chats', 'friends', 'progress', 'shop', 'settings', 'board', 'admin', 'feed'])); sessionStorage.setItem('zeet:buddy-hi', '1'); sessionStorage.setItem('zeet:settings-sec', 'profile') })
  const P = await ctx.newPage()
  P.on('pageerror', (e) => { if (!/getLayoutMap/.test(e.message)) errors.push(e.message) }) // that one is Twitch/YouTube's own
  P.on('dialog', (d) => d.accept())
  await P.goto(BASE)
  await P.getByRole('button', { name: "Let's go" }).click({ timeout: 30000 })
  await passAge(P)
  await P.locator('.legalbox').evaluate((el) => (el.scrollTop = el.scrollHeight))
  await P.locator('.legalcheck [role=checkbox]').check()
  await P.getByRole('button', { name: 'I agree' }).click()
  await P.getByPlaceholder('Your name').fill('Vera')
  await P.locator('input.in').nth(1).fill('t_v51' + Math.floor(Math.random() * 1e6))
  await passSignup(P)
  await P.getByRole('button', { name: 'Next' }).click()
  await P.getByRole('button', { name: 'Pull up', exact: true }).click()
  await P.getByText("Who's around").waitFor({ timeout: 15000 })

  // ---- links are parsed right
  const parsed = await P.evaluate(async () => {
    const { parseEmbed, splitLinks } = await import('/src/lib/embed.ts')
    const L = { 'https://youtu.be/jNQXAC9IVRw?si=x': 'youtube', 'https://www.youtube.com/shorts/jNQXAC9IVRw': 'youtube', 'https://music.youtube.com/watch?v=jNQXAC9IVRw': 'youtube', 'https://www.twitch.tv/lofigirl': 'twitch', 'https://www.tiktok.com/@scout2015/video/6718335390845095173': 'tiktok', 'https://vm.tiktok.com/ZM123/': 'tiktok', 'https://open.spotify.com/intl-de/track/4uLU6hMCjMI75M1A2tKUQC': 'spotify', 'https://soundcloud.com/forss/flickermood': 'soundcloud', 'https://www.instagram.com/p/CUbHfhpswxt/': 'instagram', 'https://www.facebook.com/facebook/videos/10153231379946729/': 'facebook', 'https://www.bandlab.com/track/b1a1a5a2-0000-4000-8000-000000000000': 'bandlab', 'https://kick.com/xqc': 'kick', 'https://vimeo.com/76979871': 'vimeo' }
    const bad = Object.entries(L).filter(([u, id]) => parseEmbed(u)?.id !== id).map(([u]) => u)
    const evil = ['javascript:alert(1)', 'https://youtube.com.evil.com/watch?v=jNQXAC9IVRw', 'https://evil.com/?u=https://youtu.be/jNQXAC9IVRw', 'https://notsoundcloud.com/a/b', 'https://www.youtube.com/watch?v="><script>'].filter((u) => parseEmbed(u))
    return { bad, evil, split: splitLinks('see (https://a.co/x). ok').map((x) => x.t) }
  })
  ok('known links recognised', !parsed.bad.length, parsed.bad.join())
  ok('lookalike and bad links refused', !parsed.evil.length, parsed.evil.join())
  ok('punctuation stays out of the link', parsed.split[1] === 'https://a.co/x', JSON.stringify(parsed.split))

  // ---- pins + editor + verify buttons
  const set = (patch) => P.evaluate(async (p) => { const { updateProfile } = await import('/src/lib/app.ts'); await updateProfile(p) }, patch)
  await set({ socials: [{ id: 'instagram', handle: 'bee.gram' }, { id: 'tiktok', handle: 'scout2015' }], gamertags: { chesscom: 'hikaru', minecraft: 'Notch', riot: 'Bee#NA1' } })
  await P.evaluate(async () => (await import('/src/lib/app.ts')).go('settings'))
  const pin = P.getByLabel('Link to pin')
  ok('pin editor shows', await vis(pin))
  for (const u of ['https://example.com/x', 'https://soundcloud.com/forss/flickermood', 'https://www.youtube.com/watch?v=jNQXAC9IVRw']) { await pin.fill(u); await P.getByRole('button', { name: 'Pin it' }).click(); await P.waitForTimeout(1200) }
  const pins = await P.evaluate(async () => { const { sb } = await import('/src/lib/supabase.ts'); const { app } = await import('/src/lib/app.ts'); return (await sb.from('zt_profiles').select('pins').eq('id', app.get().userId).single()).data.pins })
  ok('pins save, unknown site refused', pins?.length === 2, JSON.stringify(pins))
  ok('nothing loaded before a tap', (await P.locator('.embed iframe').count()) === 0)

  // self-verify attempts straight at the server
  const hack = await P.evaluate(async () => {
    const { sb } = await import('/src/lib/supabase.ts'); const { app } = await import('/src/lib/app.ts'); const id = app.get().userId
    return [(await sb.from('zt_profiles').update({ verified: { instagram: 'discord' } }).eq('id', id)).error?.code, (await sb.from('zt_links').insert({ user_id: id, platform: 'instagram', name: 'x', method: 'discord' })).error?.code, (await sb.rpc('zt_link_save', { p_user: id, p_platform: 'instagram', p_name: 'x', p_ext: '', p_method: 'discord' })).error?.code, (await sb.rpc('zt_link_queue')).error?.message, (await sb.from('zt_profiles').update({ pins: ['javascript:alert(1)'] }).eq('id', id)).error?.code]
  })
  ok("can't verify yourself by hand or pin junk", hack.every(Boolean), JSON.stringify(hack))

  // ---- code flow (staff)
  const row = (name) => P.locator('.row', { has: P.locator(`input[aria-label="${name}"]`) }).last()
  const open = async (platform, name) => { await P.evaluate(() => 0); await row(name).getByRole('button', { name: 'Verify' }).click(); return vis(P.getByText('Verify ' + name, { exact: true })) }
  const closeSheet = async () => { await P.keyboard.press('Escape'); await P.waitForTimeout(600) }
  ok('verify sheet opens for Chess.com', await open('chesscom', 'Chess.com'))
  await P.getByRole('button', { name: 'Get my code' }).click()
  ok('gives a code', await vis(P.getByRole('button', { name: /ZT-[0-9A-F]{6}/ })))
  await P.screenshot({ path: OUT + '/verify-chess.png' })
  await P.getByRole('button', { name: 'Check it' }).click()
  ok('Chess.com really checked, code not there', await vis(P.getByText(/isn't in your Location yet/), 20000))
  await closeSheet()
  ok('verify sheet opens for Minecraft', await open('minecraft', 'Minecraft'))
  await P.getByRole('button', { name: 'Get my code' }).click()
  const [dl] = await Promise.all([P.waitForEvent('download', { timeout: 10000 }), P.getByRole('button', { name: 'Save my ZeeT skin' }).click()])
  await dl.saveAs(OUT + '/skin.png')
  const same = await P.evaluate(async () => { const { skinCanvas } = await import('/src/ui/Verify.tsx'); const c = await skinCanvas('ZT-ABC123'); return Array.from({ length: 16 }, (_, i) => [...c.getContext('2d').getImageData(20 + (i % 8), 24 + (i >> 3), 1, 1).data].slice(0, 3)) })
  const PAL = [[255, 255, 255], [255, 209, 102], [255, 95, 176], [46, 230, 197]], h = createHash('sha256').update('ZT-ABC123').digest()
  ok('skin matches what the server looks for', same.every((c, i) => c.join() === PAL[(h[i >> 2] >> ((i % 4) * 2)) & 3].join()))
  await P.getByRole('button', { name: 'Check it' }).click()
  ok('Minecraft really checked, wrong skin', await vis(P.getByText(/isn't wearing the ZeeT skin yet/), 20000))
  await closeSheet()
  ok('Riot explains the gang way', (await open('riot', 'Riot ID').catch(() => false)) && (await vis(P.getByText(/2 people in your gang/))))
  await closeSheet()

  // ---- back from Discord: pick list (Discord's part is faked here)
  await P.route('**/functions/v1/zt-verify', async (r) => { const b = r.request().postDataJSON(); if (b.do !== 'discord') return r.continue(); r.fulfill({ json: b.picks ? { done: b.picks } : { links: [{ platform: 'discord', name: 'vera' }, { platform: 'twitch', name: 'vera_tv' }] }, headers: { 'access-control-allow-origin': '*' } }) })
  await P.evaluate(async () => (await import('/src/ui/Verify.tsx')).offerLinks('faketokenfaketokenfake'))
  ok('pick list shows, nothing ticked', (await vis(P.getByText('vera_tv'))) && (await P.locator('.sheet input[type=checkbox]:checked').count()) === 0)
  await P.waitForTimeout(700)
  await P.screenshot({ path: OUT + '/picks.png' })
  await closeSheet()

  // ---- profile card with real embeds
  await P.evaluate(async () => { const { app } = await import('/src/lib/app.ts'); window.__me = app.get().me })
  await P.locator('button[aria-label="Open your profile"], .me-btn, .avatar').first().click().catch(() => {})
  const pinned = P.getByText('Pinned', { exact: true })
  ok('pins show on the profile', await vis(pinned))
  ok('not-verified note shows', await vis(P.getByText(/No check mark/)))
  await P.screenshot({ path: OUT + '/profile.png', fullPage: true })

  // ---- message rendering, with the real players
  await P.evaluate(async () => {
    const R = (await import('/node_modules/.vite/deps/react.js')).default, D = (await import('/node_modules/.vite/deps/react-dom_client.js')).default
    const { LinkText } = await import('/src/ui/Embed.tsx')
    const el = document.createElement('div'); el.id = 'lab'; el.style.cssText = 'position:fixed;inset:0;z-index:99999;overflow:auto;background:#1a1030;color:#fff;padding:10px'; document.body.append(el)
    D.createRoot(el).render(R.createElement('div', null, ['song https://soundcloud.com/forss/flickermood', 'https://open.spotify.com/track/4uLU6hMCjMI75M1A2tKUQC', 'https://www.tiktok.com/@scout2015/video/6718335390845095173', 'https://www.youtube.com/watch?v=jNQXAC9IVRw', 'https://www.instagram.com/p/CUbHfhpswxt/', 'https://www.twitch.tv/lofigirl', 'https://www.facebook.com/facebook/videos/10153231379946729/', 'https://kick.com/xqc', '<b>no html</b> https://example.com'].map((t) => R.createElement('div', { key: t }, R.createElement(LinkText, { text: t })))))
  })
  const lab = P.locator('#lab')
  ok('links tappable, html stays text', (await vis(lab.locator('a.msg-link'))) && (await lab.locator('b', { hasText: 'no html' }).count()) === 0 && (await lab.locator('.embed').count()) === 8)
  for (let i = 0; i < 8; i++) {
    const em = lab.locator('.embed').nth(i), name = await em.locator('b').first().innerText()
    await em.getByRole('button', { name: /^Show this/ }).click()
    const f = await em.locator('iframe').elementHandle().then((x) => x.contentFrame())
    await P.waitForTimeout(6000)
    const t = await f.evaluate(() => [document.body?.innerText.length || 0, document.querySelectorAll('video,audio,img,canvas,svg').length, (document.body?.innerText || '').slice(0, 90).replace(/\s+/g, ' ')]).catch((e) => [0, 0, e.message.slice(0, 80)])
    ok('player loads: ' + name, t[1] > 0 || t[0] > 20, JSON.stringify(t))
    await em.scrollIntoViewIfNeeded()
    await P.screenshot({ path: `${OUT}/embed-${i}.png` })
    await em.getByRole('button', { name: 'Close preview' }).click()
  }
  ok('no page errors', !errors.length, errors.join(' | ').slice(0, 300))
} catch (e) { fails++; console.log('FAIL crashed -', e.message.slice(0, 700)) } finally {
  console.log(fails ? `${fails} FAILED` : 'ALL PASSED')
  await browser.close()
  await server.close()
}
