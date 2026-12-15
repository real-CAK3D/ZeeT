// Shared sign-up step for the test scripts: password twice + the "tap every X" human check.
const CLASS = { cats: 'cat', dogs: 'dog', rockets: 'rocket', stars: 'star', hearts: 'heart', 'music notes': 'music', pizzas: 'pizza', ghosts: 'ghost', crowns: 'crown', controllers: 'gamepad-2' }
export const TEST_PW = 'tpw-' + Math.random().toString(36).slice(2, 12)
// test accounts carry the beta pass (G:/ZeeT-work/beta-pass.txt) so they never use up a private-beta spot
import { readFileSync, existsSync } from 'node:fs'
const PASS = existsSync('G:/ZeeT-work/beta-pass.txt') ? readFileSync('G:/ZeeT-work/beta-pass.txt', 'utf8').trim() : ''
export async function passSignup(page, { tap = false, pw = TEST_PW } = {}) {
  if (PASS) await page.evaluate((p) => localStorage.setItem('zeet:beta-pass', p), PASS)
  await page.getByPlaceholder('At least 8 characters').fill(pw)
  await page.getByPlaceholder('Type it again').fill(pw)
  await passHuman(page, { tap })
}
/** the "tap every X" human check on its own (sign-up, landing-page help form) */
export async function passHuman(page, { tap = false } = {}) {
  const want = await page.locator('.human .small b').nth(1).textContent()
  await page.waitForTimeout(1300) // the check refuses answers faster than a person
  const tiles = page.locator('.human-tile')
  const n = await tiles.count()
  for (let i = 0; i < n; i++) {
    const t = tiles.nth(i)
    if (await t.locator('svg.lucide-' + CLASS[want.trim()]).count()) tap ? await t.tap() : await t.click()
  }
  const check = page.getByRole('button', { name: 'Check', exact: true })
  tap ? await check.tap() : await check.click()
  await page.locator('.human.ok').waitFor({ timeout: 5000 })
}
/** the birthday step (v0.50): comes right after "let's go" */
export async function passAge(page, year = 1995) {
  await page.getByLabel('Month').selectOption('4')
  await page.getByLabel('Day', { exact: true }).selectOption('9')
  await page.getByLabel('Year').selectOption(String(year))
  await page.getByRole('button', { name: 'Next' }).click()
  await page.getByRole('button', { name: "Yep, that's right" }).click()
}
