// Screenshots of a fully flaired profile: onboard, wait for points (granted by the runner via SQL), buy, shoot.
import { chromium } from 'playwright'
import { createServer } from 'vite'
import { existsSync, rmSync } from 'node:fs'
import { passSignup } from './signup.mjs'

const PORT = 5192
const OUT = 'G:/ZeeT-work/shots'
const server = await createServer({ root: 'G:/ZeeT', server: { port: PORT, strictPort: true, host: '127.0.0.1' }, logLevel: 'error' })
await server.listen()
const browser = await chromium.launch()
const page = await (await browser.newContext({ viewport: { width: 400, height: 860 } })).newPage()
try {
  await page.goto(`http://127.0.0.1:${PORT}`)
  await page.getByRole('button', { name: "Let's go" }).click({ timeout: 15000 })
  await page.getByPlaceholder('Your name').fill('Flair Tester')
  await page.locator('input.in').nth(1).fill('t_flair' + Math.floor(Math.random() * 1e5))
  await passSignup(page)
  await page.getByRole('button', { name: 'Next' }).click()
  await page.getByRole('button', { name: 'Pull up', exact: true }).click()
  await page.getByText("Who's around").waitFor({ timeout: 15000 })
  console.log('GRANT_ME=' + (await page.evaluate(() => JSON.parse(localStorage.getItem('zeet-auth')).user.id)))
  for (let i = 0; i < 60 && !existsSync('G:/ZeeT-work/go.txt'); i++) await page.waitForTimeout(2000)
  const bought = await page.evaluate(async () => {
    const s = await import('/src/lib/supabase.ts')
    const out = []
    for (const id of ['fr_gold', 'af_crown', 'nc_gold', 'nf_shimmer', 'ti_royalty', 'cf_stars', 'bu_gold']) {
      const r = await s.sb.rpc('zt_buy_item', { p_item: id })
      out.push(id + ':' + (r.data?.ok ? 'ok' : r.data?.reason || r.error?.message))
    }
    const m = await import('/src/lib/app.ts')
    await m.refreshMe()
    return out.join(' ')
  })
  console.log('BOUGHT', bought)
  await page.waitForTimeout(1500)
  await page.screenshot({ path: `${OUT}/F-1-home.png` })
  await page.evaluate(() => window.dispatchEvent(new CustomEvent('zeet:profile', { detail: JSON.parse(localStorage.getItem('zeet-auth')).user.id })))
  await page.waitForTimeout(2500)
  await page.screenshot({ path: `${OUT}/F-2-card.png` })
} finally {
  if (existsSync('G:/ZeeT-work/go.txt')) rmSync('G:/ZeeT-work/go.txt')
  await browser.close()
  await server.close()
}
