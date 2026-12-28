import { test, expect } from '@playwright/test'

// Prefer native graphics for the camera shaders in headless Chromium on macOS.
test.use({
  launchOptions: async ({ browserName }, use) => {
    await use(
      browserName === 'chromium' && process.platform === 'darwin'
        ? { args: ['--enable-gpu', '--use-angle=metal'] }
        : {},
    )
  },
})

for (const [id, number] of [
  ['empty-parking-lot-cam', '01'],
  ['alaskan-blizzard-cam', '02'],
  ['foggy-harbor-cam', '03'],
  ['highway-cam', '06'],
  ['aurora-cam', '05'],
  ['warehouse-cam', '07'],
  ['distant-airport-runway-cam', '14'],
  ['oil-platform-cam', '08'],
  ['elevator-cam', '09'],
  ['railroad-crossing-cam', '10'],
  ['salmon-run-cam', '12'],
  ['wind-farm-cam', '11'],
]) {
  test(
    id + ' opens from Security cameras with the shared night clock',
    async ({ page, browserName }) => {
      test.skip(
        id !== 'highway-cam' && browserName !== 'chromium',
        'WebGL 2 with floating-point render targets',
      )
      test.slow()
      await page.emulateMedia({ reducedMotion: 'reduce' })
      await page.goto('/')
      const card = page.locator('#' + id)
      await expect.poll(() => card.locator('img').evaluate((img) => img.naturalWidth)).toBe(960)
      await card.click()
      const start = page.getByRole('button', { name: 'Play' })
      if (id !== 'highway-cam') {
        await expect(page.locator('#scene')).toHaveCSS(
          'background-image',
          new RegExp(id + '\\.jpg'),
        )
        const accelerated = await page.evaluate(() => {
          const gl = document.createElement('canvas').getContext('webgl2')
          if (!gl) return false
          const info = gl.getExtension('WEBGL_debug_renderer_info')
          const renderer = info
            ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL)
            : gl.getParameter(gl.RENDERER)
          return !/swiftshader|llvmpipe/i.test(renderer)
        })
        test.skip(!accelerated, 'Real-time shader playback needs an accelerated WebGL 2 context')
        await start.click()
      }
      const overlay = page.locator('#camera-display')
      const time = overlay.locator('time')
      await expect(overlay.getByText('CAM ' + number, { exact: true })).toBeVisible()
      await expect(overlay.getByText('SIMULATED FEED')).toBeVisible()
      await expect(page.locator('#message')).toBeEmpty({ timeout: 60000 })
      if (id === 'highway-cam') {
        await expect(time).toHaveText('02:17:38')
        await start.click()
      }
      await expect(time).toHaveText(/^02:17:\d{2}$/)
      if (id === 'wind-farm-cam') {
        await page.keyboard.press('c')
        const dialog = page.getByRole('dialog', { name: 'Conditions' })
        await dialog.getByLabel('Wind', { exact: true }).press('End')
        await expect(dialog.locator('#o-wind')).toHaveText('16.0 m/s')
        await dialog.getByText('Reset to auto').click()
        await expect(dialog.getByText('Changing by itself')).toBeVisible()
        await page.keyboard.press('Escape')
        await expect(dialog).toBeHidden()
      }
      if (['elevator-cam', 'railroad-crossing-cam', 'wind-farm-cam'].includes(id)) {
        const sound = page.locator('#sound')
        await expect(sound).toHaveAttribute('aria-pressed', 'false')
        await page.keyboard.press('m')
        await expect(sound).toHaveAttribute('aria-pressed', 'true')
        await sound.click()
        await expect(sound).toHaveAttribute('aria-pressed', 'false')
      }
      const initial = await time.textContent()
      await expect(time).not.toHaveText(initial, { timeout: 15000 })
      // Controls hide after four seconds of inactivity, including shader warmup.
      await page.mouse.move(30, 30)
      await page.getByRole('button', { name: 'Pause' }).click()
      const frozen = await time.textContent()
      await page.setViewportSize({ width: 375, height: 812 })
      await expect(time).toBeInViewport()
      await expect(time).toHaveText(frozen)
    },
  )
}
