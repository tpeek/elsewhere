import { test, expect } from '@playwright/test'

test('legacy gallery opens a live, pausable Jellyfish tank without modules or Path2D', async ({
  page,
}) => {
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.setViewportSize({ width: 1024, height: 768 })
  await page.addInitScript(() => {
    window.Path2D = undefined
    window.Symbol = undefined
    window.URLSearchParams = undefined
    CanvasRenderingContext2D.prototype.ellipse = undefined
  })
  await useLegacyScripts(page)
  await page.goto('/')
  await expect(page.locator('.gallery a:visible')).toHaveCount(8)
  await page.locator('#jellyfish').click()
  const canvas = page.locator('canvas')
  await expect(canvas).toHaveAttribute('height', '384')
  const image = () => canvas.evaluate((c) => c.toDataURL())
  const first = await image()
  await expect.poll(async () => (await image()) !== first).toBe(true)
  await page.getByRole('button', { name: 'Pause' }).click()
  await page.evaluate(
    () =>
      new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))),
  )
  const still = await image()
  await page.waitForTimeout(150)
  expect((await image()) === still).toBe(true)
  await page.setViewportSize({ width: 768, height: 1024 })
  await expect(canvas).toHaveAttribute('width', '384')
  await page.getByRole('button', { name: 'Play' }).click()
  const rotated = await image()
  await expect.poll(async () => (await image()) !== rotated).toBe(true)
  await page.goto('/view.html?scene=unknown')
  await expect(page.getByRole('link', { name: 'Watch Jellyfish' })).toHaveAttribute(
    'href',
    '?scene=jellyfish',
  )
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.getByRole('link', { name: 'Watch Jellyfish' }).click()
  await expect(page.getByRole('button', { name: 'Play' })).toBeVisible()
  expect(errors).toEqual([])
})

test('modern Jellyfish skips both legacy scripts', async ({ page }) => {
  const requests = []
  page.on('request', (request) => {
    if (request.url().includes('/legacy')) requests.push(request.url())
  })
  await page.goto('/view.html?scene=jellyfish')
  await expect(page.locator('#play')).toBeVisible()
  expect(requests).toEqual([])
})

async function useLegacyScripts(page) {
  // Reproduce script selection in browsers that ignore modules and run nomodule.
  await page.route(/\/(?:view\.html\?.*)?$/, async (route) => {
    const response = await route.fetch()
    const body = (await response.text())
      .replace(/<script type="module"[^>]*><\/script>/g, '')
      .replace('script nomodule', 'script')
    await route.fulfill({ response, body })
  })
}

for (const legacy of [true, false]) {
  test(
    (legacy ? 'legacy' : 'modern') +
      ' Jellyfish catches up to the turtle after missed frames and pauses',
    async ({ page }) => {
      if (legacy) await useLegacyScripts(page)
      await page.setViewportSize({ width: 640, height: 480 })
      // Midway through the deterministic 50-second turtle crossing in slot 18888941.
      const crossing = 1700004753000
      await page.clock.setFixedTime(new Date(crossing))
      await page.goto('/view.html?scene=jellyfish')
      await expect(page.locator('#play')).toHaveText('Pause')
      const frame = () => page.locator('canvas').evaluate((c) => c.toDataURL())
      await expect.poll(async () => (await frame()).length).toBeGreaterThan(5000)
      const turtle = await frame()
      await page.clock.setFixedTime(new Date(crossing + 60000))
      await expect.poll(async () => (await frame()) !== turtle).toBe(true)
      await page.locator('#play').click()
      await page.clock.setFixedTime(new Date(crossing))
      await page.locator('#play').click()
      await expect.poll(async () => (await frame()) === turtle).toBe(true)
    },
  )
}

test('legacy snow animates without modern canvas paths and fits both orientations', async ({
  page,
}) => {
  await useLegacyScripts(page)
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.addInitScript(() => {
    Object.defineProperty(window, 'devicePixelRatio', { value: 2 })
    window.Symbol = undefined
    CanvasRenderingContext2D.prototype.roundRect = undefined
    CanvasRenderingContext2D.prototype.ellipse = undefined
  })
  await page.setViewportSize({ width: 1024, height: 768 })
  await page.goto('/')
  await page.locator('#antigravity-snowy-streetlamp').click()
  await expect(page.locator('h1')).toHaveText('Snowy streetlamp')
  const canvas = page.locator('canvas')
  await expect(canvas).toHaveAttribute('width', '1024')
  const frame = () => canvas.evaluate((c) => c.toDataURL())
  const first = await frame()
  await expect.poll(async () => (await frame()) !== first).toBe(true)
  await page.locator('#play').click()
  await expect(page.locator('#play')).toHaveText('Play')
  await page.setViewportSize({ width: 768, height: 1024 })
  await expect(canvas).toHaveAttribute('height', '1024')
  await expect
    .poll(() => canvas.evaluate((c) => c.getContext('2d').getImageData(369, 287, 1, 1).data[0]))
    .toBeGreaterThan(180)
  await page.locator('#play').click()
  const next = await frame()
  await expect.poll(async () => (await frame()) !== next).toBe(true)
  expect(errors).toEqual([])
})

test('legacy storm waits for Play before animating rain and lightning', async ({ page }) => {
  await useLegacyScripts(page)
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.setViewportSize({ width: 1024, height: 768 })
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.addInitScript(() => {
    const proto = CanvasRenderingContext2D.prototype
    proto.ellipse = undefined
    // Model a gradient parser that accepts integer RGB channels only.
    const addStop = CanvasGradient.prototype.addColorStop
    CanvasGradient.prototype.addColorStop = function (offset, color) {
      if (color.startsWith('rgba(') && !/^rgba\(\d+,\s*\d+,\s*\d+,/.test(color))
        throw new Error('Invalid legacy gradient color: ' + color)
      return addStop.call(this, offset, color)
    }
    const stroke = proto.stroke
    window.bolts = 0
    proto.stroke = function (...args) {
      if (this.shadowBlur > 0) window.bolts++
      return stroke.apply(this, args)
    }
  })
  await page.goto('/')
  await page.locator('#antigravity-thunderstorm').click()
  const button = page.locator('#play')
  await expect(button).toHaveText('Play')
  await expect(page.locator('#message')).toContainText('lightning flashes')
  const canvas = page.locator('canvas')
  await expect(canvas).toHaveAttribute('width', '1024')
  await expect
    .poll(() => canvas.evaluate((c) => c.getContext('2d').getImageData(20, 20, 1, 1).data[3]))
    .toBe(255)
  const frame = () => canvas.evaluate((c) => c.toDataURL())
  const first = await frame()
  await page.waitForTimeout(200)
  expect((await frame()) === first).toBe(true)
  expect(await page.evaluate(() => window.bolts)).toBe(0)
  await button.click()
  await expect(page.locator('#message')).toBeEmpty()
  await expect.poll(async () => (await frame()) !== first).toBe(true)
  await expect.poll(() => page.evaluate(() => window.bolts), { timeout: 10000 }).toBeGreaterThan(0)
  await page.mouse.move(10, 10) // Reveal controls after the four-second idle timeout.
  await button.click()
  await page.setViewportSize({ width: 768, height: 1024 })
  await expect(canvas).toHaveAttribute('height', '1024')
  await expect(button).toHaveText('Play')
  expect(errors).toEqual([])
})

for (const mode of ['no WebGL', 'low precision', 'link failure', 'WebGL']) {
  test('legacy Zoom fractal with ' + mode, async ({ page, browserName }) => {
    test.skip(mode !== 'no WebGL' && browserName !== 'chromium', 'Requires a WebGL context')
    await useLegacyScripts(page)
    const errors = []
    page.on('pageerror', (error) => errors.push(error.message))
    await page.setViewportSize({ width: 1024, height: 768 })
    await page.addInitScript((mode) => {
      const original = HTMLCanvasElement.prototype.getContext
      HTMLCanvasElement.prototype.getContext = function (type, ...args) {
        if (type.indexOf('webgl') !== -1 && mode === 'no WebGL') return null
        const gl = original.call(this, type, ...args)
        if (gl && type === 'webgl') {
          if (mode === 'low precision') gl.getShaderPrecisionFormat = () => ({ precision: 10 })
          if (mode === 'link failure') gl.getProgramParameter = () => false
          const draw = gl.drawArrays.bind(gl)
          gl.drawArrays = (...args) => {
            draw(...args)
            const pixels = new Uint8Array(4)
            gl.readPixels(1, 1, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixels)
            window.fractalPixel = pixels[0] + pixels[1] + pixels[2]
          }
        }
        return gl
      }
    }, mode)
    await page.goto('/')
    await page.locator('#antigravity-infinite-fractal-zoom').click()
    await expect(page.locator('h1')).toHaveText('Zoom fractal')
    const canvas = page.locator('canvas')
    const gpu = mode === 'WebGL'
    await expect(canvas).toHaveAttribute('width', gpu ? '512' : '224')
    if (gpu) {
      await expect.poll(() => page.evaluate(() => window.fractalPixel)).toBeGreaterThan(30)
    } else {
      const frame = () => canvas.evaluate((c) => c.toDataURL())
      const first = await frame()
      await expect.poll(async () => (await frame()) !== first).toBe(true)
    }
    await page.locator('#play').click()
    await expect(page.locator('#play')).toHaveText('Play')
    await page.setViewportSize({ width: 768, height: 1024 })
    await expect(canvas).toHaveAttribute('height', gpu ? '512' : '224')
    await page.locator('#play').click()
    await expect(page.locator('#play')).toHaveText('Pause')
    expect(errors).toEqual([])
  })
}

for (const mode of ['WebGL', 'Software']) {
  test('legacy Orbit uses compact Earth maps with ' + mode, async ({ page, browserName }) => {
    test.skip(mode === 'WebGL' && browserName !== 'chromium', 'Requires a WebGL context')
    await useLegacyScripts(page)
    const errors = []
    const maps = []
    page.on('pageerror', (error) => errors.push(error.message))
    page.on('request', (request) => {
      const path = new URL(request.url()).pathname
      if (path.includes('/earth/')) maps.push(path)
    })
    await page.setViewportSize({ width: 1024, height: 768 })
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.addInitScript((cpu) => {
      CanvasRenderingContext2D.prototype.ellipse = undefined
      CanvasRenderingContext2D.prototype.roundRect = undefined
      if (cpu) {
        const get = HTMLCanvasElement.prototype.getContext
        HTMLCanvasElement.prototype.getContext = function (type, ...args) {
          return type.includes('webgl') ? null : get.call(this, type, ...args)
        }
      }
    }, mode === 'Software')
    await page.goto('/')
    await page.locator('#codex-space-station-window').click()
    await expect(page.locator('#renderer-mode')).toHaveText('Renderer · ' + mode, {
      timeout: 12000,
    })
    await expect(page.locator('#play')).toHaveText('Play')
    expect(maps.sort()).toEqual([
      '/scenes/earth/legacy/clouds.jpg',
      '/scenes/earth/legacy/day.jpg',
      '/scenes/earth/night.jpg',
    ])
    const canvas = page.locator('#scene')
    const gpu = mode === 'WebGL'
    const earth = page.locator('.orbit-earth')
    await expect(earth).toHaveCount(gpu ? 1 : 0)
    if (gpu) {
      await expect(earth).toHaveAttribute('width', '768')
      await expect(earth).toHaveAttribute('height', '486')
      // Check texture setup and the first draw on the WebGL 1 path.
      expect(await earth.evaluate((c) => c.getContext('webgl').getError())).toBe(0)
    }
    const frame = () =>
      gpu
        ? page
            .screenshot({ clip: { x: 400, y: 360, width: 200, height: 160 } })
            .then((bytes) => bytes.toString('base64'))
        : canvas.evaluate((c) => {
            const ctx = c.getContext('2d')
            return Array.from(ctx.getImageData(c.width / 2, c.height / 2, 1, 120).data).join(',')
          })
    const first = await frame()
    await page.locator('#play').click()
    await expect.poll(async () => (await frame()) !== first).toBe(true)
    await page.setViewportSize({ width: 768, height: 1024 })
    await expect(canvas).toHaveAttribute('height', '1024')
    await page.locator('#play').click()
    await expect(page.locator('#play')).toHaveText('Play')
    expect(errors).toEqual([])
  })
}

test('legacy Orbit reports startup errors instead of waiting indefinitely', async ({ page }) => {
  await useLegacyScripts(page)
  await page.route('**/legacy-orbit.js', (route) =>
    route.fulfill({
      contentType: 'text/javascript',
      body: "throw new Error('Orbit test failure')",
    }),
  )
  await page.goto('/view.html?scene=codex-space-station-window')
  await expect(page.locator('#message')).toContainText('Orbit test failure')
  await expect(page.locator('#play')).toBeHidden()
})

test('legacy Afterlight flies and changes palettes with WebGL 1 alone', async ({
  page,
  browserName,
}) => {
  test.skip(browserName !== 'chromium', 'Requires a WebGL context')
  await useLegacyScripts(page)
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.setViewportSize({ width: 1024, height: 768 })
  await page.addInitScript(() => {
    window.Path2D = undefined
    // The taxi directly ahead starts at x=4, y=78, z=39. Track its
    // green wing light in the moving mesh independently of road traffic.
    const proto = WebGLRenderingContext.prototype
    const upload = proto.bufferData
    proto.bufferData = function (target, data, usage) {
      if (usage === this.STATIC_DRAW) {
        for (let i = 0; i < data.length; i += 12) {
          if (data[i + 5] === 0 && data[i + 11] !== 0) window.hasCornerGlow = true
          if (data[i + 5] === 4 && Math.abs(data[i + 4]) >= 4) window.hasGridPanel = true
        }
      }
      if (usage === this.STREAM_DRAW) {
        for (let i = 0; i < data.length; i += 12) {
          if (
            data[i] > 6 &&
            data[i] < 7 &&
            data[i + 1] > 75 &&
            data[i + 7] === 1 &&
            data[i + 2] < 100
          ) {
            window.taxiDepth = data[i + 2]
            break
          }
        }
      }
      return upload.call(this, target, data, usage)
    }
    const get = HTMLCanvasElement.prototype.getContext
    HTMLCanvasElement.prototype.getContext = function (type, ...args) {
      return type === 'webgl2' ? null : get.call(this, type, ...args)
    }
  })
  await page.goto('/')
  await page.locator('#afterlight').click()
  await expect(page.locator('#play')).toHaveText('Play')
  await expect(page.locator('#scene')).toHaveAttribute('width', '1024')
  await expect(page.locator('#scene')).toHaveAttribute('height', '768')
  const palette = page.getByRole('combobox', { name: 'City color scheme' })
  await expect(palette.locator('option')).toHaveCount(8)
  const frame = async () =>
    (await page.screenshot({ clip: { x: 30, y: 160, width: 290, height: 310 } })).toString('base64')
  await expect.poll(() => page.evaluate(() => window.taxiDepth)).toBeCloseTo(38.7, 1)
  expect(await page.evaluate(() => [window.hasCornerGlow, window.hasGridPanel])).toEqual([
    true,
    true,
  ])
  const start = await frame()
  await palette.selectOption({ label: 'Black and White' })
  await expect.poll(async () => (await frame()) !== start).toBe(true)
  const still = await frame()
  await page.locator('#play').click()
  await expect.poll(async () => (await frame()) !== still).toBe(true)
  await expect.poll(() => page.evaluate(() => window.taxiDepth)).toBeGreaterThan(38.7)
  await page.setViewportSize({ width: 768, height: 1024 })
  await expect(page.locator('#scene')).toHaveAttribute('height', '1024')
  await expect(page.locator('#scene')).toHaveAttribute('width', '768')
  await page.mouse.move(10, 10) // Reveal controls after the four-second idle timeout.
  await page.locator('#play').click()
  await expect(page.locator('#play')).toHaveText('Play')
  expect(await page.locator('#scene').evaluate((c) => c.getContext('webgl').getError())).toBe(0)
  expect(errors).toEqual([])
})

for (const legacy of [true, false]) {
  test(
    (legacy ? 'legacy' : 'modern') +
      ' Meanwhile holds the garden when paused and rejoins the shared clock on play',
    async ({ page }) => {
      if (legacy) {
        await useLegacyScripts(page)
        await page.addInitScript(() => {
          window.Path2D = undefined
          CanvasRenderingContext2D.prototype.ellipse = undefined
          Intl.DateTimeFormat.prototype.formatToParts = undefined
        })
      }
      await page.setViewportSize({ width: 640, height: 400 })
      await page.emulateMedia({ reducedMotion: 'reduce' })
      const now = Date.parse('2026-08-20T19:32:07Z')
      // Only stub Date.now. Playwright's clock also wraps the missing Intl API.
      const setTime = (time) => {
        Date.now = () => time
      }
      await page.addInitScript(setTime, now)
      await page.goto('/view.html?scene=meanwhile')
      const play = page.locator('#play')
      await expect(play).toHaveText('Play')
      const canvas = page.locator('canvas')
      await expect(canvas).toHaveAttribute('width', '640')
      const frame = () => canvas.evaluate((el) => el.toDataURL())
      const first = await frame()
      await page.evaluate(setTime, now + 300000)
      await page.setViewportSize({ width: 400, height: 640 })
      await expect(canvas).toHaveAttribute('width', '400')
      await page.setViewportSize({ width: 640, height: 400 })
      await expect(canvas).toHaveAttribute('width', '640')
      expect((await frame()) === first).toBe(true)
      await play.click()
      await expect.poll(async () => (await frame()) !== first).toBe(true)
      await page.evaluate(setTime, now)
      await expect.poll(async () => (await frame()) === first).toBe(true)
    },
  )
}
