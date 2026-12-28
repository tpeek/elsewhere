import { test, expect } from '@playwright/test'
import { scenes } from '../../public/scenes/catalog.js'
import { scenes as drafts } from '../../public/unfinished/catalog.js'
const ids = [
  'aurora-cam',
  'alaskan-blizzard-cam',
  'elevator-cam',
  'foggy-harbor-cam',
  'night-shift',
  'highway-cam',
  'oil-platform-cam',
  'empty-parking-lot-cam',
  'railroad-crossing-cam',
  'distant-airport-runway-cam',
  'salmon-run-cam',
  'warehouse-cam',
  'wind-farm-cam',
  'afterlight',
  'jellyfish',
  'meanwhile',
  'codex-space-station-window',
  'antigravity-snowy-streetlamp',
  'antigravity-thunderstorm',
  'antigravity-infinite-fractal-zoom',
]
test('production ignores draft requests and cycles only through finished scenes', async ({
  page,
  baseURL,
}) => {
  const origin = 'https://elsewhere.test'
  await page.route(origin + '/**', async (route) => {
    const response = await route.fetch({ url: route.request().url().replace(origin, baseURL) })
    await route.fulfill({ response })
  })
  await page.goto(origin + '/?view=unfinished')
  await expect(page.getByRole('navigation')).toHaveCount(0)
  await expect(page.locator('.gallery a')).toHaveCount(20)
  expect(await page.locator('.gallery a').evaluateAll((nodes) => nodes.map((n) => n.id))).toEqual(
    ids,
  )
  await page.goto(origin + '/view.html?scene=codex-jellyfish-tank&view=unfinished')
  await expect(page.getByRole('heading')).toHaveText('Jellyfish')
  await expect(page.locator('#play')).toBeVisible()
  await expect(page.locator('.tank-admin')).toHaveCount(0)
  await expect(page.locator('#alternate')).toBeHidden()
  await expect(page.locator('#next')).toHaveAttribute('href', '?scene=meanwhile')
})
test('search and switch versions, then return to the same gallery selection', async ({ page }) => {
  await page.goto('/')
  const links = page.locator('.gallery a:visible')
  await expect(links).toHaveCount(20)
  await expect(page.getByRole('combobox')).toHaveCount(0)
  await expect(links.first()).toHaveAccessibleName('Aurora')
  await page.getByRole('link', { name: 'Unfinished' }).click()
  await expect(links).toHaveCount(39)
  await expect(page.locator('#codex-jellyfish-tank')).toBeVisible()
  await expect(page.locator('#jellyfish')).toHaveCount(0)
  await expect(page.getByRole('combobox')).toHaveCount(0)
  await page.getByRole('searchbox').fill('Koi')
  await expect(links).toHaveCount(2)
  await links.first().click()
  await expect(page.getByRole('heading')).toHaveText('Koi pond')
  await expect(page).toHaveTitle('Koi pond · Elsewhere')
  await page.getByText('Other version').click()
  await expect(page).toHaveURL(/scene=antigravity-koi-pond/)
  await expect(page.getByRole('heading')).toHaveText('Koi pond')
  await page.getByText('← Elsewhere').click()
  await expect(links).toHaveCount(2)
  await expect(links.last()).toBeFocused()
})
test('reduced motion and manual playback in both collections', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.setViewportSize({ width: 480, height: 320 })
  for (const id of ['codex-fireplace', 'antigravity-fireplace', 'jellyfish', 'night-shift']) {
    await page.goto('/view.html?scene=' + id)
    const button = page.locator('#play')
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
  for (const item of [...scenes, ...drafts]) {
    await page.goto('/view.html?scene=' + item.id)
    await expect(page.locator('#fullscreen'), item.id).toBeVisible()
    await expect(page.locator('#previous'), item.id).toBeVisible()
    await expect(page.locator('#play'), item.id).toHaveAccessibleName('Play')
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

test('local tank controls change resolution and override scheduled events', async ({ page }) => {
  await page.setViewportSize({ width: 640, height: 480 })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/view.html?scene=jellyfish')
  await page.getByText('Admin controls').click()
  await page.getByLabel('Rows', { exact: true }).fill('120')
  await expect(page.locator('canvas')).toHaveAttribute('height', '120')
  await page.getByLabel('Speed').fill('5')
  const shark = page.getByRole('button', { name: 'Shark' })
  await shark.click()
  await expect(shark).toHaveAttribute('aria-pressed', 'true')
  await page.getByRole('button', { name: 'Normal' }).click()
  await expect(shark).toHaveAttribute('aria-pressed', 'false')
  await expect(page.locator('#play')).toHaveText('Play')
  await page.getByText('Admin controls').click()
  await expect(shark).toBeHidden()
})

test('Afterlight supports palette selection and Space playback', async ({ page, browserName }) => {
  test.slow()
  test.skip(browserName !== 'chromium', 'Requires WebGL2')
  await page.setViewportSize({ width: 480, height: 320 })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/view.html?scene=afterlight')
  const button = page.getByRole('button', { name: /^(Play|Pause)$/ })
  await expect(button).toHaveText('Play')
  const palette = page.getByLabel('City color scheme')
  await palette.selectOption({ label: 'Black and White' })
  await expect(page.locator('canvas')).toHaveCSS('filter', 'grayscale(1)')
  await palette.selectOption({ label: 'Neon Noir' })
  await expect(page.locator('canvas')).toHaveCSS('filter', 'none')
  await expect(palette).toHaveValue('1')
  await page.keyboard.press('Space')
  await expect(button).toHaveText('Pause')
  await page.keyboard.press('Space')
  await expect(button).toHaveText('Play')
  await expect(page.getByText('Effects', { exact: true })).toHaveCount(0)
  await expect(page.getByRole('checkbox')).toHaveCount(0)
  expect(await page.locator('canvas').evaluate((c) => c.getContext('webgl2').getError())).toBe(0)
})

test('Afterlight toggles fullscreen without changing the paused scene', async ({
  page,
  browserName,
}) => {
  test.skip(browserName !== 'chromium', 'Requires WebGL2 and fullscreen')
  test.slow()
  await page.setViewportSize({ width: 480, height: 320 })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/view.html?scene=afterlight')
  const toggle = page.getByRole('button', { name: 'Fullscreen', exact: true })
  await toggle.click()
  await expect(page.getByRole('button', { name: 'Exit fullscreen' })).toBeVisible()
  expect(await page.evaluate(() => document.fullscreenElement === document.documentElement)).toBe(
    true,
  )
  await expect(page.getByLabel('City color scheme')).toBeVisible()
  await page.keyboard.press('f')
  await expect(toggle).toBeVisible()
  expect(await page.evaluate(() => document.fullscreenElement === null)).toBe(true)
  await expect(page.getByRole('button', { name: 'Play' })).toBeVisible()
})

test('previous wraps within each collection and keeps gallery filters', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  for (const [gallery, filter] of [
    ['/', 'q=snow'],
    ['/?view=unfinished', 'q=ant&view=unfinished'],
  ]) {
    await page.goto(gallery)
    await expect(page.getByRole('searchbox')).toBeVisible()
    const cards = page.locator('.gallery a')
    const first = '?scene=' + (await cards.first().getAttribute('id')) + '&' + filter
    const last = '?scene=' + (await cards.last().getAttribute('id')) + '&' + filter
    await page.goto('/view.html' + first)
    const previous = page.getByRole('link', { name: /Previous/ })
    await expect(previous).toHaveAttribute('href', last)
    await previous.click()
    await expect(page.locator('#next')).toHaveAttribute('href', first)
  }
})
test('Jellyfish fullscreen works with the keyboard and button', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'Native fullscreen in headless Chromium')
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/view.html?scene=jellyfish')
  await expect(page.locator('#play')).toBeVisible()
  await page.keyboard.press('f')
  await page.getByRole('button', { name: 'Exit fullscreen' }).click()
  await expect(page.locator('#fullscreen')).toHaveText('Fullscreen')
  await expect(page.locator('#play')).toHaveText('Play')
})

test('Gas station rain moves on the pavement but stays behind the yellow post', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 720 })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  // Isolate rain from the sensor noise that normally covers the whole frame.
  await page.addInitScript(() => {
    const put = CanvasRenderingContext2D.prototype.putImageData
    CanvasRenderingContext2D.prototype.putImageData = function (...args) {
      if (this.canvas.width !== 128) return put.apply(this, args)
    }
  })
  await page.goto('/view.html?scene=night-shift')
  const canvas = page.locator('#scene')
  await expect(canvas).toHaveAttribute('width', '768')
  const sample = () =>
    canvas.evaluate((el) => {
      const ctx = el.getContext('2d')
      return [302, 338].map((x) => Array.from(ctx.getImageData(x, 252, 9, 70).data))
    })
  const [post, road] = await sample()
  await page.locator('#play').click()
  await expect.poll(async () => (await sample())[1]).not.toEqual(road)
  expect((await sample())[0]).toEqual(post)
})
