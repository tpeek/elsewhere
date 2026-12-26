import { test, expect } from '@playwright/test'

test('filter cards by title or description, then clear the search', async ({ page }) => {
  await page.goto('/')
  const input = page.getByRole('searchbox')
  const cards = page.locator('.gallery a:visible')
  await input.fill('  JELLYFISH  ')
  await expect(cards).toHaveCount(1)
  await expect(cards).toHaveAccessibleName('Jellyfish')
  await expect(cards).toHaveAccessibleDescription(/above a reef/)
  await input.fill('above a reef')
  await expect(cards).toHaveCount(1)
  await expect(page.getByRole('status')).toHaveText('1 scene')
  await input.fill('no such scene')
  await expect(cards).toHaveCount(0)
  await expect(page.getByRole('status')).toContainText('No scenes found')
  await input.clear()
  await expect(cards).toHaveCount(7)
})

test('theme follows the system and remembers a manual override', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' })
  await page.goto('/')
  const toggle = page.getByRole('button', { name: 'Dark mode' })
  await expect(toggle).toHaveAttribute('aria-pressed', 'true')
  await toggle.press('Space')
  await page.reload()
  await expect(toggle).toHaveAttribute('aria-pressed', 'false')
  await toggle.click()
  await page.emulateMedia({ colorScheme: 'light' })
  await expect(toggle).toHaveAttribute('aria-pressed', 'false')
})

test('Meanwhile opens from garden search and restores the filtered gallery', async ({ page }) => {
  await page.goto('/')
  const search = page.getByRole('searchbox')
  await search.fill('garden')
  const card = page.getByRole('link', { name: 'Meanwhile' })
  await expect(page.locator('.gallery a:visible')).toHaveCount(1)
  await card.click()
  await expect(page).toHaveTitle('Meanwhile · Elsewhere')
  await expect(page.locator('#previous')).toHaveAttribute('href', '?scene=jellyfish&q=garden')
  await expect(page.locator('#next')).toHaveAttribute(
    'href',
    '?scene=codex-space-station-window&q=garden',
  )
  await page.locator('#back').click()
  await expect(search).toHaveValue('garden')
  await expect(card).toBeFocused()
})
