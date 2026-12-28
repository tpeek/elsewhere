import { test, expect } from '@playwright/test'

test('keyboard playback respects changes to reduced motion', async ({ page, browserName }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.goto('/?view=unfinished')
  const art = page.getByRole('img', { name: /apricot glow/ })
  await expect(art).toHaveCSS('animation-play-state', 'running')
  await page.getByRole('link', { name: 'Unfinished' }).focus()
  await page.keyboard.press(
    browserName === 'webkit' && process.platform === 'darwin' ? 'Alt+Tab' : 'Tab',
  )
  await expect(page.getByRole('button', { name: 'Pause' })).toBeFocused()
  await page.keyboard.press('Space')
  await expect(art).toHaveCSS('animation-play-state', 'paused')
  await page.keyboard.press('Enter')
  await expect(art).toHaveCSS('animation-play-state', 'running')
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await expect(art).toHaveCSS('animation-play-state', 'paused')
  await page.reload()
  await expect(page.getByRole('button', { name: 'Play' })).toBeVisible()
  await expect(art).toHaveCSS('animation-play-state', 'paused')
})

test('static fallback', async ({ browser }) => {
  const page = await browser.newPage({ javaScriptEnabled: false })
  await page.goto('/')
  // Adjacent captions name the links. The thumbnails are decorative.
  const cards = page.locator('.gallery').getByRole('link')
  await expect(cards).toHaveCount(20)
  await expect(page.getByRole('link', { name: 'Jellyfish' })).toBeVisible()
  await expect(cards.locator('img')).toHaveCount(20)
  for (const image of await cards.locator('img').all()) {
    await expect(image).toBeVisible()
    await expect.poll(() => image.evaluate((el) => el.naturalWidth)).toBeGreaterThan(0)
  }
  await expect(page.getByRole('navigation')).toHaveCount(0)
  await page.close()
})
