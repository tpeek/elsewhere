import { test, expect } from '@playwright/test'
import { AxeBuilder } from '@axe-core/playwright'

test('scan both playback states', async ({ page }, info) => {
  await page.goto('/')
  const button = page.getByRole('button')
  await expect(button).toBeVisible()
  for (let i = 0; i < 2; i++) {
    const results = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze()
    await info.attach(await button.innerText(), {
      body: JSON.stringify(results), contentType: 'application/json'
    })
    expect.soft(results.violations).toEqual([])
    expect.soft(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    await button.click()
  }
})
