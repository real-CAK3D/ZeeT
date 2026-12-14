// v0.19: Ideas (caterpillar -> cocoon -> butterfly), the bug button's Idea tab, sign-up pages that scroll on short phones.
// Run: node tests/v19.mjs
//  - it prints GRANT_CREATOR=<uid>: add that t_ user to zt_role_members as 'creator' in SQL, then create G:/ZeeT-work/go-v19.txt
import { chromium } from 'playwright'
import { createServer } from 'vite'
import { mkdirSync, existsSync, rmSync } from 'node:fs'
import { passSignup } from './signup.mjs'
import { giveKeys } from './botkey.mjs'

const PORT = 5198
const SHOTS = 'G:/ZeeT-work/v19'
const GO = 'G:/ZeeT-work/go-v19.txt'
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

async function user(name, mobile = false) {
  const ctx = await browser.newContext(mobile ? { viewport: { width: 375, height: 667 }, isMobile: true, hasTouch: true } : { viewport: { width: 1280, height: 860 } })
  await ctx.addInitScript(() => localStorage.setItem('zeet:tour-done', '1'))
  const page = await ctx.newPage()
  page.on('pageerror', (e) => { errors.push(name + ': ' + e.message); console.log(`[${name} pageerror]`, e.message) })
  await page.goto(BASE)
  await page.getByRole('button', { name: "Let's go" }).click({ timeout: 15000 })
  await page.locator('.legalbox').evaluate((el) => (el.scrollTop = el.scrollHeight))
  await page.locator('.legalcheck [role=checkbox]').check()
  await page.getByRole('button', { name: 'I agree' }).click()
  await page.getByPlaceholder('Your name').fill(name)
  const handle = 't_v19' + Math.floor(Math.random() * 1e6)
  await page.locator('input.in').nth(1).fill(handle)
  await passSignup(page)
  await page.getByRole('button', { name: 'Next' }).click()
  await page.getByRole('button', { name: 'Pull up', exact: true }).click()
  await page.getByText("Who's around").waitFor({ timeout: 15000 })
  const id = await page.evaluate(async () => (await import('/src/lib/app.ts')).app.get().userId)
  return { page, handle, id }
}
const go = (p, tab) => p.evaluate((t) => import('/src/lib/app.ts').then((m) => m.app.set({ tab: t, openDM: null })), tab)
const openDM = (p, id) => p.evaluate((fid) => import('/src/lib/app.ts').then((m) => m.app.set({ tab: 'chats', openDM: fid })), id)
const rpc = (p, fn, args) => p.evaluate(async ([f, a]) => { const { sb } = await import('/src/lib/supabase.ts'); const r = await sb.rpc(f, a); return { data: r.data, error: r.error?.message || null } }, [fn, args])
async function say(p, text) {
  const box = p.getByPlaceholder('Message (type /)')
  await box.fill(text)
  await box.press('Enter')
  await p.waitForTimeout(1500)
}
const cardText = async (p) => (await p.locator('.gcard').last().innerText().catch(() => '')).replace(/\s+/g, ' ')


const openIdeas = async (p) => {
  await p.evaluate(() => sessionStorage.setItem('zeet:settings-sec', 'ideas'))
  await go(p, 'home'); await p.waitForTimeout(300); await go(p, 'settings')
  await p.getByRole('heading', { name: 'Ideas' }).waitFor({ timeout: 8000 }).catch(() => {})
}
const TITLE = 'Pet hamsters ' + Math.random().toString(36).slice(2, 7)
const setStage = (p, id, stage, bonus) => rpc(p, 'zt_idea_stage', { p_id: id, p_stage: stage, p_note: stage === 'butterfly' ? 'Shipped in v0.19' : null, p_bonus: bonus })
try {
  // ---------- short phone: every sign-up page scrolls to its buttons with a real swipe ----------
  {
    const ctx = await browser.newContext({ viewport: { width: 375, height: 600 } })
    const p = await ctx.newPage()
    await p.goto(BASE)
    await p.getByRole('button', { name: "Let's go" }).click({ timeout: 15000 })
    await p.waitForTimeout(500)
    await p.mouse.move(180, 90)
    await p.mouse.wheel(0, 4000)
    await p.waitForTimeout(500)
    const btn = await p.getByRole('button', { name: 'I agree' }).boundingBox()
    ok('rules page scrolls to "I agree" on a 600px-tall phone', !!btn && btn.y + btn.height <= 600, btn ? `button bottom ${Math.round(btn.y + btn.height)}` : 'no button')
    await ctx.close()
  }

  const A = await user('Idea Boss')         // becomes a creator
  const B = await user('Idea Kid', true)    // has the idea, on a small phone
  await giveKeys([A, B], 'v19') // own bots need their Bot Room key (v0.24)
  const errs0 = errors.length

  // ---------- B drops a caterpillar from the bug button ----------
  await B.page.evaluate(() => import('/src/ui/BugReport.tsx').then((m) => m.openBugReport()))
  ok('bug sheet has an Idea tab', await vis(B.page.getByRole('tab', { name: /Idea/ })))
  await B.page.getByRole('tab', { name: /Idea/ }).tap()
  await B.page.getByPlaceholder('Your idea in a few words').fill(TITLE)
  await B.page.getByPlaceholder('How would it work? (optional)').fill('Every room gets a tiny hamster that runs when people talk')
  await B.page.screenshot({ path: SHOTS + '/idea-form.png' })
  await B.page.getByRole('button', { name: /Drop my caterpillar/ }).tap()
  ok('caterpillar dropped', await vis(B.page.getByText('Caterpillar dropped!')))
  const mine = await B.page.evaluate(async () => { const { sb } = await import('/src/lib/supabase.ts'); const r = await sb.from('zt_ideas').select('id, stage').order('id', { ascending: false }).limit(1); return r.data?.[0] })
  ok('it starts as a caterpillar', mine?.stage === 'caterpillar', JSON.stringify(mine))
  const IDEA = mine?.id

  // A (not staff yet) can't see it, and can't move it along
  const seen = await A.page.evaluate(async (id) => { const { sb } = await import('/src/lib/supabase.ts'); const r = await sb.from('zt_ideas').select('id').eq('id', id); return r.data?.length }, IDEA)
  ok('caterpillars are private to the author', seen === 0)
  ok('non-staff can\'t change stages', !!(await setStage(A.page, IDEA, 'cocoon')).error)
  ok('can\'t vote on a caterpillar', !!(await rpc(A.page, 'zt_idea_vote', { p_id: IDEA, p_on: true })).error)

  // B sees it under Settings -> Ideas -> Mine
  await openIdeas(B.page)
  ok('Settings has an Ideas page', await vis(B.page.getByRole('heading', { name: 'Ideas' })))
  await B.page.locator('.seg button', { hasText: 'Mine' }).tap()
  ok('my idea shows as a caterpillar', await vis(B.page.locator('.idea-card', { hasText: TITLE }).locator('.idea-tag.idea-caterpillar')))
  await B.page.screenshot({ path: SHOTS + '/ideas-mine.png' })

  // ---------- A becomes a creator ----------
  console.log('GRANT_CREATOR=' + A.id)
  for (let i = 0; i < 150 && !existsSync(GO); i++) await A.page.waitForTimeout(2000)
  await A.page.reload()
  await A.page.getByText("Who's around").waitFor({ timeout: 20000 })
  await openIdeas(A.page)
  await A.page.locator('.seg button', { hasText: 'Review' }).click()
  const card = A.page.locator('.idea-card', { hasText: TITLE })
  ok('creator sees it in Review', await vis(card))
  await card.getByRole('button', { name: /Let it out for votes/ }).click()
  ok('let out as a cocoon', await vis(A.page.getByText('Out as a cocoon for votes')))

  // ---------- voting ----------
  await A.page.locator('.seg button', { hasText: 'Vote' }).click()
  const vbtn = A.page.locator('.idea-card', { hasText: TITLE }).locator('.idea-vote')
  ok('cocoon is up for votes', await vis(vbtn))
  await vbtn.click()
  ok('vote counts', await vis(A.page.locator('.idea-vote.on', { hasText: '1' })))
  await A.page.screenshot({ path: SHOTS + '/ideas-vote.png' })
  ok('author can\'t vote on their own idea', !!(await rpc(B.page, 'zt_idea_vote', { p_id: IDEA, p_on: true })).error)
  await B.page.locator('.seg button', { hasText: 'Vote' }).tap()
  ok('author sees the vote button locked', await vis(B.page.locator('.idea-card', { hasText: TITLE }).locator('.idea-vote[disabled]')))

  // ---------- A builds it: butterfly ----------
  const before = await B.page.evaluate(async () => { const { sb } = await import('/src/lib/supabase.ts'); const { app } = await import('/src/lib/app.ts'); const r = await sb.from('zt_profiles').select('points').eq('id', app.get().userId).single(); return r.data?.points })
  const answers = ['12000', 'Your hamsters are live!']
  const onDialog = (d) => { const a = answers.shift(); a === undefined ? d.dismiss() : d.accept(a); if (!answers.length) A.page.off('dialog', onDialog) }
  A.page.on('dialog', onDialog)
  await A.page.locator('.seg button', { hasText: 'Review' }).click()
  const card2 = A.page.locator('.idea-card', { hasText: TITLE })
  await card2.getByRole('button', { name: /make it a butterfly/ }).click()
  ok('butterfly made', await vis(A.page.getByText('Butterfly made!')))
  ok('can\'t butterfly it twice', !!(await setStage(A.page, IDEA, 'butterfly', 5000)).error)

  // ---------- B opens the app again: butterflies, toast, Home card, aura, badge ----------
  await B.page.reload()
  await B.page.getByText("Who's around").waitFor({ timeout: 20000 })
  ok('butterflies fly on screen', await vis(B.page.locator('.bfly-host .bfly'), 8000))
  await B.page.waitForTimeout(900)
  await B.page.screenshot({ path: SHOTS + '/butterflies.png' })
  ok('toast tells them', await vis(B.page.getByText(/is now in ZeeT!/)))
  ok('Home card: your idea is in ZeeT', await vis(B.page.locator('.idea-news', { hasText: TITLE })))
  const after = await B.page.evaluate(async () => { const { sb } = await import('/src/lib/supabase.ts'); const { app } = await import('/src/lib/app.ts'); const r = await sb.from('zt_profiles').select('points').eq('id', app.get().userId).single(); return r.data?.points })
  ok('bonus aura paid', after - before === 12000, `${before} -> ${after}`)
  const badge = await B.page.evaluate(async () => { const { sb } = await import('/src/lib/supabase.ts'); const { app } = await import('/src/lib/app.ts'); const r = await sb.from('zt_user_badges').select('badge_key').eq('user_id', app.get().userId).eq('badge_key', 'butterfly'); return r.data?.length })
  ok('Butterfly badge awarded', badge === 1)
  await B.page.locator('.idea-news button[aria-label="Close"]').tap()
  await B.page.waitForTimeout(800)
  await B.page.reload()
  await B.page.getByText("Who's around").waitFor({ timeout: 20000 })
  await B.page.waitForTimeout(3500)
  ok('butterflies only fly once', (await B.page.locator('.bfly-host').count()) === 0)
  ok('Home card stays closed', (await B.page.locator('.idea-news').count()) === 0)
  await openIdeas(B.page)
  await B.page.locator('.seg button', { hasText: 'Butterflies' }).tap()
  ok('it is listed under Butterflies', await vis(B.page.locator('.idea-card.idea-butterfly', { hasText: TITLE })))
  await B.page.screenshot({ path: SHOTS + '/ideas-butterflies.png' })

  // ---------- inbox ----------
  await go(B.page, 'home')
  ok('bell shows unread count', await vis(B.page.locator('.inbox-bell .inbox-count')))
  await B.page.locator('.inbox-bell').tap()
  ok('inbox: cocoon news', await vis(B.page.locator('.inbox-item', { hasText: 'Your caterpillar is a cocoon!' })))
  ok('inbox: butterfly news', await vis(B.page.locator('.inbox-item', { hasText: 'Your idea is in ZeeT!' })))
  ok('inbox: new badge', await vis(B.page.locator('.inbox-item', { hasText: 'New badge: Life Cycle' })))
  await B.page.screenshot({ path: SHOTS + '/inbox.png' })
  await B.page.getByRole('button', { name: /Mark all read/ }).tap()
  ok('mark all read clears the count', await B.page.locator('.inbox-item.new').first().waitFor({ state: 'detached', timeout: 5000 }).then(() => true, () => false))
  await B.page.locator('.inbox-item', { hasText: 'Your caterpillar is a cocoon!' }).tap()
  ok('tapping an item opens the right page', await vis(B.page.getByRole('heading', { name: 'Ideas' })))
  ok('bell count gone', (await B.page.locator('.inbox-bell .inbox-count').count()) === 0 || !(await B.page.locator('.inbox-bell').isVisible()))
  // live: A sends B a gang request -> B's count goes up without a reload
  await go(B.page, 'home')
  const req = await rpc(A.page, 'zt_add_friend', { p_code: B.handle })
  if (req.error) { const r2 = await A.page.evaluate(async (bid) => { const { sb } = await import('/src/lib/supabase.ts'); const { app } = await import('/src/lib/app.ts'); const r = await sb.from('zt_friends').insert({ from_id: app.get().userId, to_id: bid, status: 'pending' }); return r.error?.message || null }, B.id); console.log('friend insert:', req.error, '/', r2) }
  ok('gang request lands live in the inbox', await vis(B.page.locator('.inbox-bell .inbox-count'), 8000))

  // ---------- bot games: B builds one, a creator approves, B's bot runs it in B's room ----------
  const GAME = 'pets' + Math.random().toString(36).slice(2, 6).replace(/[^a-z0-9]/g, 'x')
  const botSheet = (p) => p.evaluate(() => window.dispatchEvent(new CustomEvent('zeet:bot')))
  await go(B.page, 'home')
  await botSheet(B.page)
  await B.page.getByRole('button', { name: 'Make a game' }).click()
  await B.page.getByLabel('Game command').fill(GAME)
  const QA = [['What do hamsters store food in?', 'cheeks'], ['How many legs does a spider have?', '8'], ['What sound does a cat make?', 'meow']]
  for (let i = 0; i < 3; i++) {
    await B.page.getByLabel('Question ' + (i + 1)).fill(QA[i][0])
    await B.page.getByLabel('Answer ' + (i + 1)).fill(QA[i][1])
  }
  await B.page.getByRole('button', { name: 'Send for approval' }).click()
  ok('game sent for approval', await vis(B.page.locator('.bgame-row', { hasText: '/' + GAME }).locator('.bgame-st.pending')))
  await B.page.screenshot({ path: SHOTS + '/botgame-made.png' })
  const bad = await rpc(B.page, 'zt_bot_game_review', { p_id: 1, p_ok: true })
  ok('normal users can\'t approve games', /Only creators/.test(bad.error || ''), bad.error)
  const early = await rpc(B.page, 'zt_bot_game_save', { p_name: 'x y', p_about: '', p_kind: 'quiz', p_data: { items: [] } })
  ok('bad game names are refused', !!early.error, early.error)

  await go(A.page, 'home')
  await botSheet(A.page)
  const rev = A.page.locator('.bgame-review', { hasText: '/' + GAME })
  ok('creator sees the game to check', await vis(rev))
  await A.page.screenshot({ path: SHOTS + '/botgame-review.png' })
  await rev.getByRole('button', { name: 'Approve' }).click()
  ok('approved', await rev.waitFor({ state: 'detached', timeout: 8000 }).then(() => true, () => false))
  await A.page.keyboard.press('Escape')
  ok('approval lands in the inbox', await vis(B.page.locator('.inbox-bell .inbox-count'), 8000))

  // B: my bot runs my rooms, then a room
  ok('B sees it approved', await vis(B.page.locator('.bgame-row', { hasText: '/' + GAME }).locator('.bgame-st.approved'), 3000).then(async (v) => v || (await botSheet(B.page), await B.page.keyboard.press('Escape'), await botSheet(B.page), await vis(B.page.locator('.bgame-row', { hasText: '/' + GAME }).locator('.bgame-st.approved')))))
  await B.page.getByRole('switch', { name: 'My bot runs my rooms' }).click()
  ok('room switch on', await vis(B.page.locator('.toggle.on[role=switch]')))
  await B.page.keyboard.press('Escape')
  await go(B.page, 'home')
  await B.page.getByRole('button', { name: /New room/ }).first().click()
  await B.page.getByPlaceholder(/Room name/).fill('Bot Room')
  await B.page.locator('.sheet .card', { hasText: 'Study' }).click()
  await B.page.getByRole('button', { name: 'Create room' }).click()
  await B.page.locator('.sheet .code').waitFor({ timeout: 15000 })
  const code = (await B.page.locator('.sheet .code').innerText()).trim()
  await B.page.getByRole('button', { name: 'Go in →' }).click()
  await B.page.getByRole('button', { name: /Start the hangout|Pull up to the hangout/ }).first().click({ timeout: 15000 })
  await A.page.goto(`${BASE}/j/${code}`)
  await A.page.getByRole('button', { name: /Pull up to the hangout|Start the hangout/ }).click({ timeout: 25000 })
  await A.page.waitForTimeout(3000)
  for (const P of [A.page, B.page]) await P.getByRole('button', { name: 'Chat', exact: true }).click()
  const roomSay = async (P, t) => { const box = P.getByPlaceholder('Message the room (type /)'); await box.fill(t); await box.press('Enter'); await P.waitForTimeout(1500) }
  await B.page.getByPlaceholder('Message the room (type /)').fill('/' + GAME.slice(0, 4))
  ok('room game shows in the / menu', await vis(B.page.locator('.slash-item', { hasText: '/' + GAME })))
  ok('/ menu is headed by B\'s bot', await vis(B.page.locator('.slash-head', { hasText: "Idea Kid's Bot" })))
  await roomSay(B.page, '/' + GAME)
  const gcard = A.page.locator(".gcard", { hasText: "Answer with /answer" }).last()
  ok('A sees the game card', await vis(gcard, 12000))
  const botName = "Idea Kid's Bot" // a default-named bot goes by its owner's name, never "ZeeT Bot"
  ok('card is from B\'s bot, with a BOT tag', await vis(gcard.locator('.gcard-head', { hasText: botName })) && await vis(gcard.locator('.bot-tag')), botName)
  await A.page.screenshot({ path: SHOTS + '/botgame-room.png' })
  const q = await gcard.innerText()
  const ans = QA.find(([qq]) => q.includes(qq))?.[1] || 'x'
  await roomSay(A.page, '/answer wrong guess')
  ok('wrong answer is a nope', /Nope/.test(await cardText(A.page)), await cardText(A.page))
  await roomSay(A.page, '/answer ' + ans)
  ok('A answers B\'s bot game right', await vis(A.page.locator('.gcard', { hasText: 'Correct!' })), await cardText(A.page))
  await roomSay(B.page, '/answer ' + ans)
  ok('a solved question stays solved', /Nothing to answer/.test(await cardText(B.page)), await cardText(B.page))
  await roomSay(A.page, '/roll')
  ok('built-in commands in B\'s room come from B\'s bot too', await vis(A.page.locator('.gcard', { hasText: 'rolled' }).last().locator('.gcard-head', { hasText: botName })))
  // outside B's room, ZeeT Bot answers
  const dmBot = await A.page.evaluate(async () => { const { runSlash } = await import('/src/lib/commands.ts'); let c = null; await runSlash('/flip', { where: 'dm', friendId: 'x', people: [], post: (x) => { c = x }, local: (x) => { c = x } }); return c?.bot + '|' + c?.face })
  const fake = await rpc(B.page, 'zt_bot_set', { p_name: 'ZeeT  bot!', p_face: null, p_vibe: null })
  ok('nobody can name their bot ZeeT Bot', /taken by ZeeT Bot/.test(fake.error || ''), fake.error)
  ok('DMs use ZeeT Bot', dmBot === 'ZeeT Bot|zeet', dmBot)

  await go(B.page, 'home')
  ok('no page errors', errors.length === errs0, errors.slice(errs0).join(' | '))
} catch (e) {
  ok('test crashed', false, e.message.split('\n').slice(0, 3).join(' | '))
}
await browser.close()
await server.close()
console.log(fails ? `\n${fails} FAILED` : '\nALL PASSED')
process.exit(0)
