// Odd One Out (Discord Activity): two players in one room through the real realtime channel.
import { chromium } from 'playwright'
import { createServer } from 'node:http'
import { readFileSync } from 'node:fs'
const OUT = process.env.OUT || '.'
const srv = createServer((q, r) => q.url.startsWith('/game.js') ? r.setHeader('content-type', 'text/javascript').end(readFileSync('public/activity/game.js')) : r.setHeader('content-type', 'text/html').end(readFileSync('public/activity/index.html'))).listen(5260)
const b = await chromium.launch(); let fails = 0
const ok = (n, v, x = '') => { if (!v) fails++; console.log(v ? 'PASS' : 'FAIL', n, x) }
const errs = []
const open = async (vp) => { const p = await b.newPage({ viewport: vp }); p.on('pageerror', (e) => errs.push(e.message)); await p.goto(process.env.LIVE ? `https://1582169819631849506.discordsays.com/?frame_id=t&platform=desktop&instance_id=i-t-${process.pid}-x` : 'http://localhost:5260/?room=t-' + process.pid); await p.waitForFunction(() => document.body.dataset.live, null, { timeout: 15000 }); return p }
const emo = (p) => p.locator('.cell').allInnerTexts()
const oddI = (t) => t.findIndex((x) => t.filter((y) => y === x).length === 1)
try {
  const A = await open({ width: 1100, height: 700 }), B = await open({ width: 390, height: 780 })
  await A.waitForTimeout(1500)
  ok('both see each other', (await A.locator('#scores li').count()) === 2 && (await B.locator('#scores li').count()) === 2)
  await A.click('#start'); await A.waitForTimeout(1200)
  ok('same board for both', (await emo(A)).length === 9 && (await emo(A)).join() === (await emo(B)).join())
  for (let i = 0; i < 4; i++) { const t = await emo(B); await B.locator('.cell').nth(oddI(t)).click() }
  await B.waitForTimeout(800)
  ok('score shows on the other screen', (await A.locator('#scores li').first().locator('b').innerText()) === '4')
  const t = await emo(A); await A.locator('.cell').nth(oddI(t) ? 0 : 1).click()
  await A.locator('.cell').nth(oddI(t)).click()
  ok('a miss freezes you', (await A.locator('#scores li.me b').innerText()) === '0')
  const C = await open({ width: 390, height: 700 }); await C.waitForTimeout(5000)
  ok('late joiner gets the round', (await C.locator('.cell').count()) === 9)
  await A.screenshot({ path: OUT + '/act-desktop.png' }); await B.screenshot({ path: OUT + '/act-phone.png' })
  ok('no sideways scroll on a phone', await B.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  await B.waitForFunction(() => /won with 4/.test(document.querySelector('#result').textContent), null, { timeout: 50000 })
  ok('winner announced', /You won with 4! W/.test(await B.locator('#result').innerText()), await A.locator('#result').innerText())
  ok('no page errors', !errs.length, errs.join('|'))
} catch (e) { fails++; console.log('FAIL', e.message.slice(0, 400)) }
console.log(fails ? fails + ' FAILED' : 'ALL PASSED'); await b.close(); srv.close()
