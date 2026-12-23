// ZeeT Net setup check: two test users who are gang, B "sets up" with a made-up public key, A gets a one-time code.
// Prints CODE=... for: adb shell am start -d "zeetnet://open?c=CODE"   (test users start with t_, clean them up after)
import { chromium } from 'playwright'
import { createServer } from 'vite'
import { passAge, passSignup } from './signup.mjs'
const server = await createServer({ root: 'G:/ZeeT', server: { port: 5261, strictPort: true, host: '127.0.0.1' }, logLevel: 'error' })
await server.listen()
const browser = await chromium.launch()
async function user(name) {
  const ctx = await browser.newContext({ viewport: { width: 900, height: 800 } })
  await ctx.addInitScript(() => localStorage.setItem('zeet:tour-done', '1'))
  const page = await ctx.newPage()
  await page.goto('http://127.0.0.1:5261')
  await page.getByRole('button', { name: "Let's go" }).click({ timeout: 20000 })
  await passAge(page)
  await page.locator('.legalbox').evaluate((el) => (el.scrollTop = el.scrollHeight))
  await page.locator('.legalcheck [role=checkbox]').check()
  await page.getByRole('button', { name: 'I agree' }).click()
  await page.getByPlaceholder('Your name').fill(name)
  const handle = 't_net' + Math.floor(Math.random() * 1e6)
  await page.locator('input.in').nth(1).fill(handle)
  await passSignup(page)
  await page.getByRole('button', { name: 'Next' }).click()
  await page.getByRole('button', { name: 'Pull up', exact: true }).click()
  await page.getByText("Who's around").waitFor({ timeout: 20000 })
  const id = await page.evaluate(async () => (await import('/src/lib/app.ts')).app.get().userId)
  return { page, handle, id }
}
const rpc = (p, fn, args) => p.evaluate(async ([f, a]) => { const { sb } = await import('/src/lib/supabase.ts'); const r = await sb.rpc(f, a); return { data: r.data, error: r.error?.message || null } }, [fn, args])
const A = await user('Net Alpha'), B = await user('Net Bravo')
await rpc(A.page, 'zt_add_friend', { p_code: B.handle })
await B.page.evaluate(async (aid) => { const m = await import('/src/lib/app.ts'); await m.loadFriends(); await m.acceptFriend(aid) }, A.id)
console.log('USERS=' + A.id + ',' + B.id)
await browser.close(); await server.close(); process.exit(0)
