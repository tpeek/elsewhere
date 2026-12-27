import { test, expect } from '@playwright/test'
import { AxeBuilder } from '@axe-core/playwright'
import { pages } from '../pages.js'
for (const path of [
  ...pages,
  '/view.html?scene=afterlight',
  '/view.html?scene=meanwhile',
  '/view.html?scene=night-shift',
  '/?view=unfinished',
]) {
  for (const colorScheme of ['light', 'dark']) {
    test(path + ' ' + colorScheme, async ({ page }, info) => {
      await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' })
      await page.goto(path)
      const scan = async (state) => {
        const results = await new AxeBuilder({ page })
          .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
          .analyze()
        await info.attach(state, { body: JSON.stringify(results), contentType: 'application/json' })
        expect.soft(results.violations).toEqual([])
        expect
          .soft(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
          .toBe(true)
      }
      if (
        path === '/?view=unfinished' ||
        path === '/view.html' ||
        path === '/view.html?scene=meanwhile' ||
        path === '/view.html?scene=night-shift'
      ) {
        const button = page.getByRole('button', { name: /^(Play|Pause)$/ })
        await expect(button).toHaveAccessibleName('Play')
        await scan('paused')
        await button.click()
        await expect(button).toHaveAccessibleName('Pause')
        await scan('playing')
        await button.click()
      } else {
        await scan('initial')
      }
      if (path === '/') {
        await page.getByRole('button', { name: 'Dark mode' }).click()
        await page.getByRole('searchbox').fill('no matches')
        await scan('empty grid after toggling dark mode')
      }
      for (const item of await page.locator('details > summary:visible').all()) {
        await item.click()
        await scan('toggled')
        await item.click()
      }
    })
  }
  test(path + ' text scaling and forced colors', async ({ page }) => {
    await page.emulateMedia({ forcedColors: 'active', reducedMotion: 'reduce' })
    await page.goto(path)
    await page.evaluate(() => {
      document.documentElement.style.fontSize = '200%'
    })
    await expect(page.locator('main')).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  })
}
