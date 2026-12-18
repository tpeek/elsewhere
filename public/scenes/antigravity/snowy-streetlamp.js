import { schedule } from '../clock.js'
;(() => {
  'use strict'

  const canvas = document.getElementById('scene')
  const ctx = canvas.getContext('2d')

  const legacy = document.body.classList.contains('legacy')
  const backdrop = legacy ? document.createElement('canvas') : null
  const flakeCount = legacy ? 120 : 180

  let width = 0
  let height = 0
  let dpr = 1
  let elapsed = 0
  let lastTime = 0

  const flakes = []
  const houses = []
  let wind = 12
  let windTarget = 12
  let windTimer = 6

  function rand(min, max) {
    return min + Math.random() * (max - min)
  }

  function initScene() {
    flakes.length = 0
    for (let i = 0; i < flakeCount; i++) {
      const depth = rand(0.35, 1.25)
      flakes.push({
        x: rand(0, width),
        y: rand(0, height),
        r: rand(1.1, 3.2) * depth,
        vy: rand(22, 52) * depth,
        swayPhase: rand(0, Math.PI * 2),
        swayAmp: rand(8, 22),
        depth,
      })
    }

    houses.length = 0
    const count = Math.max(6, Math.ceil(width / 170))
    for (let i = 0; i < count; i++) {
      houses.push({
        x: (i / count) * width - 20,
        w: width / count + 28,
        h: rand(height * 0.25, height * 0.44),
        litWindow: Math.random() < 0.42,
      })
    }
  }

  function layoutScene() {
    dpr = legacy ? 1 : Math.min(window.devicePixelRatio || 1, 2)
    width = window.innerWidth
    height = window.innerHeight
    canvas.width = Math.floor(width * dpr)
    canvas.height = Math.floor(height * dpr)
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    initScene()
    if (backdrop) {
      backdrop.width = canvas.width
      backdrop.height = canvas.height
      drawStreet(backdrop.getContext('2d'), height * 0.84)
    }
  }

  function update(dt) {
    elapsed += dt

    windTimer -= dt
    if (windTimer <= 0) {
      windTarget = rand(-18, 32)
      windTimer = rand(5, 11)
    }
    wind += (windTarget - wind) * dt * 0.4

    for (const f of flakes) {
      f.swayPhase += dt * 1.4
      f.x += (wind * f.depth + Math.sin(f.swayPhase) * f.swayAmp) * dt
      f.y += f.vy * dt

      if (f.y > height + 10) {
        f.y = -10
        f.x = rand(-40, width + 40)
      }
      if (f.x > width + 40) f.x = -40
      if (f.x < -40) f.x = width + 40
    }
  }

  function drawStreet(ctx, groundY) {
    // Winter night sky
    const sky = ctx.createLinearGradient(0, 0, 0, groundY)
    sky.addColorStop(0, '#090f1a')
    sky.addColorStop(0.6, '#131d2c')
    sky.addColorStop(1, '#1e2a3a')
    ctx.fillStyle = sky
    ctx.fillRect(0, 0, width, height)

    // Distant row-house silhouettes
    for (const h of houses) {
      ctx.fillStyle = '#0e1520'
      ctx.fillRect(h.x, groundY - h.h, h.w, h.h)
      // Snow cap on roof
      ctx.fillStyle = 'rgba(215, 228, 242, 0.32)'
      ctx.fillRect(h.x, groundY - h.h - 4, h.w, 4)

      if (h.litWindow) {
        ctx.fillStyle = 'rgba(255, 198, 118, 0.35)'
        ctx.fillRect(h.x + h.w * 0.35, groundY - h.h * 0.55, 14, 20)
      }
    }

    // Snow-covered ground
    const ground = ctx.createLinearGradient(0, groundY, 0, height)
    ground.addColorStop(0, '#b8c6d6')
    ground.addColorStop(0.25, '#7d8fa4')
    ground.addColorStop(1, '#2a3544')
    ctx.fillStyle = ground
    ctx.fillRect(0, groundY, width, height - groundY)
  }

  function roundedRect(x, y, w, h, r) {
    if (ctx.roundRect) {
      ctx.roundRect(x, y, w, h, r)
      return
    }
    ctx.moveTo(x + r, y)
    ctx.arcTo(x + w, y, x + w, y + h, r)
    ctx.arcTo(x + w, y + h, x, y + h, r)
    ctx.arcTo(x, y + h, x, y, r)
    ctx.arcTo(x, y, x + w, y, r)
    ctx.closePath()
  }

  function render() {
    const groundY = height * 0.84
    const lampX = width * 0.48
    const lampTopY = height * 0.28
    const flicker = 0.96 + 0.04 * Math.sin(elapsed * 6.5) * Math.sin(elapsed * 2.3)

    if (backdrop) ctx.drawImage(backdrop, 0, 0)
    else drawStreet(ctx, groundY)

    // Warm pool of light on the snow beneath the lamp
    const snowPool = ctx.createRadialGradient(lampX, groundY + 18, 10, lampX, groundY + 18, 210)
    snowPool.addColorStop(0, `rgba(255, 205, 128, ${0.42 * flicker})`)
    snowPool.addColorStop(0.5, `rgba(255, 178, 92, ${0.18 * flicker})`)
    snowPool.addColorStop(1, 'rgba(255, 178, 92, 0)')
    ctx.fillStyle = snowPool
    ctx.beginPath()
    if (ctx.ellipse) ctx.ellipse(lampX, groundY + 18, 220, 44, 0, 0, Math.PI * 2)
    else {
      ctx.save()
      ctx.translate(lampX, groundY + 18)
      ctx.scale(220, 44)
      ctx.arc(0, 0, 1, 0, Math.PI * 2)
      ctx.restore()
    }
    ctx.fill()

    // Volumetric cone of warm streetlamp light
    const cone = ctx.createRadialGradient(
      lampX,
      lampTopY,
      8,
      lampX,
      lampTopY + 140,
      Math.max(240, height * 0.58),
    )
    cone.addColorStop(0, `rgba(255, 222, 158, ${0.38 * flicker})`)
    cone.addColorStop(0.45, `rgba(255, 186, 102, ${0.14 * flicker})`)
    cone.addColorStop(1, 'rgba(255, 170, 88, 0)')
    ctx.fillStyle = cone
    ctx.beginPath()
    ctx.moveTo(lampX - 18, lampTopY)
    ctx.lineTo(lampX + 18, lampTopY)
    ctx.lineTo(lampX + 220, groundY + 28)
    ctx.lineTo(lampX - 220, groundY + 28)
    ctx.closePath()
    ctx.fill()

    // Cast-iron streetlamp post & lantern
    ctx.fillStyle = '#161a20'
    ctx.fillRect(lampX - 4, lampTopY + 14, 8, groundY - lampTopY - 8)
    ctx.beginPath()
    roundedRect(lampX - 12, groundY - 22, 24, 28, 4)
    ctx.fill()

    // Lantern housing
    ctx.fillStyle = '#1a2028'
    ctx.beginPath()
    ctx.moveTo(lampX - 18, lampTopY - 12)
    ctx.lineTo(lampX + 18, lampTopY - 12)
    ctx.lineTo(lampX + 12, lampTopY + 16)
    ctx.lineTo(lampX - 12, lampTopY + 16)
    ctx.closePath()
    ctx.fill()

    // Lantern roof & snow cap
    ctx.beginPath()
    ctx.moveTo(lampX - 22, lampTopY - 12)
    ctx.lineTo(lampX, lampTopY - 28)
    ctx.lineTo(lampX + 22, lampTopY - 12)
    ctx.closePath()
    ctx.fill()

    ctx.fillStyle = 'rgba(235, 242, 250, 0.78)'
    ctx.beginPath()
    ctx.moveTo(lampX - 20, lampTopY - 13)
    ctx.lineTo(lampX, lampTopY - 29)
    ctx.lineTo(lampX + 20, lampTopY - 13)
    ctx.lineTo(lampX, lampTopY - 22)
    ctx.closePath()
    ctx.fill()

    // Glowing lantern core
    ctx.fillStyle = `rgba(255, 224, 152, ${0.95 * flicker})`
    ctx.beginPath()
    roundedRect(lampX - 9, lampTopY - 8, 18, 20, 4)
    ctx.fill()

    // Snowflakes (warm-tinted inside the light cone)
    for (const f of flakes) {
      const dx = f.x - lampX
      const dy = f.y - lampTopY
      const inCone = dy > -10 && Math.abs(dx) < 24 + Math.max(0, dy) * 0.52
      if (inCone) {
        ctx.fillStyle = `rgba(255, 236, 198, ${0.55 + f.depth * 0.32})`
      } else {
        ctx.fillStyle = `rgba(218, 232, 248, ${0.28 + f.depth * 0.32})`
      }
      ctx.beginPath()
      ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2)
      ctx.fill()
    }
  }

  function frame(now) {
    const dt = (now - lastTime) / 1000
    lastTime = now
    update(dt)
    render()
    schedule(frame)
  }

  window.addEventListener('resize', layoutScene)
  layoutScene()
  schedule(frame)
})()
