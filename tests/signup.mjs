// Shared sign-up step for the test scripts: password twice + the "tap every X" human check.
const CLASS = { cats: 'cat', dogs: 'dog', rockets: 'rocket', stars: 'star', hearts: 'heart', 'music notes': 'music', pizzas: 'pizza', ghosts: 'ghost', crowns: 'crown', controllers: 'gamepad-2' }
export const TEST_PW = 'tpw-' + Math.random().toString(36).slice(2, 12)
export async function passSignup(page, { tap = false, pw = TEST_PW } = {}) {
  await page.getByPlaceholder('At least 8 characters').fill(pw)
  await page.getByPlaceholder('Type it again').fill(pw)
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
