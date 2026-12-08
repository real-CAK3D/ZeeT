// Checks the update alert end to end: serve a build, load it, rebuild (new build number), confirm the banner shows
// and "Update now" lands on the new build.
import { chromium } from 'playwright'
import { build, preview } from 'vite'
import { readFileSync } from 'node:fs'

const PORT = 5193
const ver = () => JSON.parse(readFileSync('G:/ZeeT/dist/version.json', 'utf8')).build
await build({ root: 'G:/ZeeT', logLevel: 'error' })
const first = ver()
const server = await preview({ root: 'G:/ZeeT', preview: { port: PORT, strictPort: true, host: '127.0.0.1' }, logLevel: 'error' })
const browser = await chromium.launch()
const page = await (await browser.newContext()).newPage()
let ok = true
const check = (name, cond) => {
  console.log((cond ? 'PASS ' : 'FAIL ') + name)
  if (!cond) ok = false
}
try {
  await page.goto(`http://127.0.0.1:${PORT}`)
  await page.waitForFunction(async () => !!(await navigator.serviceWorker?.getRegistration())?.active, null, { timeout: 30000 }).catch(() => {})
  await new Promise((r) => setTimeout(r, 61000)) // build numbers are per minute
  await build({ root: 'G:/ZeeT', logLevel: 'error' })
  const second = ver()
  check(`rebuild has a newer build (${first} -> ${second})`, second > first)
  // reopening the app (or the 10-minute timer / coming back to the foreground) finds the new build
  await page.reload()
  await page.getByText('New ZeeT update ready').waitFor({ timeout: 40000 })
  check('update banner shows', true)
  check('banner names the new build', await page.getByText(`build ${second}`).first().isVisible())
  await page.getByRole('button', { name: 'Update now' }).click()
  await page.waitForLoadState('load')
  await page.getByText('ZeeT updated to').waitFor({ timeout: 20000 })
  check('after reload: "updated" toast', true)
  await page.screenshot({ path: 'G:/ZeeT-work/shots/U-1-updated.png' })
} catch (e) {
  check('flow: ' + e.message.split('\n')[0], false)
  await page.screenshot({ path: 'G:/ZeeT-work/shots/U-fail.png' })
} finally {
  await browser.close()
  server.httpServer.close()
  console.log(ok ? 'ALL PASS' : 'SOME FAILED')
}
