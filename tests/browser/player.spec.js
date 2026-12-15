import { test, expect } from '@playwright/test'

test('keyboard playback respects changes to reduced motion', async ({ page, browserName }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.goto('/')
  const art = page.getByRole('img', { name: /apricot glow/ })
  await expect(art).toHaveCSS('animation-play-state', 'running')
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
  await expect(page.getByRole('img', { name: /apricot glow/ })).toHaveCSS(
    'animation-play-state',
    'paused',
  )
  await expect(page.getByRole('button')).toHaveCount(0)
  await expect(page.getByRole('img', { name: /Still frames/ })).toBeVisible()
  await page.close()
})
