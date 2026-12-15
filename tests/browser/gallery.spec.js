import { test, expect } from '@playwright/test'
import { scenes } from '../../public/scenes/catalog.js'
test('search and switch versions, then return to the same gallery selection', async ({ page }) => {
  await page.goto('/')
  const links = page.locator('.gallery a:visible')
  await expect(links).toHaveCount(43)
  await page.getByRole('combobox').selectOption('paired')
  await expect(links).toHaveCount(28)
  await page.getByRole('searchbox').fill('Koi')
  await expect(links).toHaveCount(2)
  await links.first().click()
  await expect(page.getByRole('heading')).toContainText('Codex')
  await page.getByText('View Antigravity').click()
  await expect(page.getByRole('heading')).toContainText('Antigravity')
  await page.getByText('← Elsewhere').click()
  await expect(links).toHaveCount(2)
  await expect(links.last()).toBeFocused()
})
test('reduced motion and manual playback in both collections', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.setViewportSize({ width: 480, height: 320 })
  for (const source of ['codex', 'antigravity']) {
    await page.goto('/view.html?scene=' + source + '-fireplace')
    const button = page.getByRole('button')
    await expect(button).toHaveAccessibleName('Play')
    const canvas = page.locator('canvas')
    const changed = () =>
      canvas.evaluate(async (el) => {
        const frame = () => new Promise((resolve) => requestAnimationFrame(resolve))
        await frame()
        const before = el.toDataURL()
        await frame()
        await frame()
        return before !== el.toDataURL()
      })
    expect(await changed()).toBe(false)
    await button.click()
    await expect(button).toHaveAccessibleName('Pause')
    await expect.poll(changed).toBe(true)
    await button.click()
    await expect(button).toHaveAccessibleName('Play')
    expect(await changed()).toBe(false)
  }
})
test('all catalog entries load and draw without script or asset errors', async ({
  page,
  browserName,
}) => {
  test.skip(browserName !== 'chromium', 'Full catalog smoke test in Chromium')
  test.setTimeout(180000)
  await page.setViewportSize({ width: 640, height: 400 })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('response', (r) => {
    if (!r.ok()) errors.push(r.url())
  })
  for (const item of scenes) {
    await page.goto('/view.html?scene=' + item.id)
    await expect(page.getByRole('button'), item.id).toHaveAccessibleName('Play')
    await expect(page.locator('canvas')).toHaveAttribute('aria-label', item.description)
    await expect.poll(() => page.locator('canvas').evaluate((el) => el.width)).toBeGreaterThan(300)
    if (item.id === 'codex-space-station-window')
      await expect(page.locator('#renderer-mode')).toHaveText(/Software|WebGL/, { timeout: 15000 })
    await page.evaluate(
      () =>
        new Promise((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
        ),
    )
    expect(errors, item.id).toEqual([])
  }
})
