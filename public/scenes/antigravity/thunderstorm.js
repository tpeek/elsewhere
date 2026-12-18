import { schedule } from '../clock.js'
;(() => {
  'use strict'

  const canvas = document.getElementById('scene')
  const ctx = canvas.getContext('2d')

  // Only the diffuse sky is downsampled. Rain, lightning and terrain stay crisp.
  const legacy = document.body.classList.contains('legacy')
  const skyLayer = legacy ? document.createElement('canvas') : null
  const skyContext = skyLayer ? skyLayer.getContext('2d') : ctx

  let width = 0
  let height = 0
  let dpr = 1
  let elapsed = 0
  let lastTime = 0

  const clouds = []
  const rain = []
  const grass = []
  let bolt = null
  let flashAlpha = 0
  let nextBoltTimer = 2.4

  function rand(min, max) {
    return min + Math.random() * (max - min)
  }

  function initScene() {
    clouds.length = 0
    for (let i = 0; i < 16; i++) {
      clouds.push({
        x: rand(-0.2, 1.2) * width,
        y: rand(height * 0.05, height * 0.36),
        rx: rand(120, 260),
        ry: rand(42, 85),
        vx: rand(12, 28),
        shade: rand(14, 28),
      })
    }

    rain.length = 0
    for (let i = 0; i < 220; i++) {
      rain.push({
        x: rand(0, width),
        y: rand(0, height),
        len: rand(14, 28),
        speed: rand(620, 960),
        alpha: rand(0.12, 0.34),
      })
    }

    grass.length = 0
    for (let i = 0; i < 90; i++) {
      grass.push({
        x: (i / 90) * width + rand(-8, 8),
        h: rand(12, 28),
        phase: rand(0, Math.PI * 2),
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
    if (skyLayer) {
      skyLayer.width = Math.ceil(width / 2)
      skyLayer.height = Math.ceil(height / 2)
      skyContext.setTransform(0.5, 0, 0, 0.5, 0, 0)
    }
    initScene()
  }

  function createLightningBolt() {
    const startX = rand(width * 0.15, width * 0.85)
    const startY = rand(height * 0.12, height * 0.25)
    const endY = height * 0.76
    const segments = []
    const branches = []

    let x = startX
    let y = startY
    const steps = 14
    for (let i = 0; i < steps; i++) {
      const ny = y + (endY - startY) / steps
      const nx = x + rand(-28, 28)
      segments.push([x, y, nx, ny])

      if (i > 2 && i < steps - 3 && Math.random() < 0.35) {
        let bx = nx
        let by = ny
        const dir = Math.random() < 0.5 ? -1 : 1
        for (let b = 0; b < 4; b++) {
          const bnx = bx + dir * rand(10, 26)
          const bny = by + rand(16, 28)
          branches.push([bx, by, bnx, bny])
          bx = bnx
          by = bny
        }
      }
      x = nx
      y = ny
    }

    bolt = { segments, branches, life: 1.0, x: startX }
    flashAlpha = 0.72
  }

  function update(dt) {
    elapsed += dt

    for (const c of clouds) {
      c.x += c.vx * dt
      if (c.x - c.rx > width + 40) c.x = -c.rx - 40
    }

    for (const r of rain) {
      r.x -= 140 * dt
      r.y += r.speed * dt
      if (r.y > height + 20) {
        r.y = -r.len - rand(0, 60)
        r.x = rand(-40, width + 140)
      }
    }

    nextBoltTimer -= dt
    if (nextBoltTimer <= 0) {
      createLightningBolt()
      nextBoltTimer = rand(2.5, 7.5)
    }

    if (bolt) {
      bolt.life -= dt * 3.4
      if (bolt.life <= 0) bolt = null
    }

    flashAlpha = Math.max(0, flashAlpha - dt * 2.6)
  }

  function drawSky(ctx, horizonY) {
    // Storm sky
    const sky = ctx.createLinearGradient(0, 0, 0, horizonY)
    sky.addColorStop(0, '#0b1019')
    sky.addColorStop(0.55, '#16202e')
    sky.addColorStop(1, '#222c3c')
    ctx.fillStyle = sky
    ctx.fillRect(0, 0, width, height)

    // Sheet lightning sky illumination
    if (flashAlpha > 0.01) {
      const fx = bolt ? bolt.x : width * 0.5
      const fg = ctx.createRadialGradient(fx, height * 0.22, 10, fx, height * 0.3, width * 0.75)
      fg.addColorStop(0, `rgba(210, 226, 255, ${flashAlpha * 0.52})`)
      fg.addColorStop(1, 'rgba(120, 145, 200, 0)')
      ctx.fillStyle = fg
      ctx.fillRect(0, 0, width, horizonY)
    }

    // Rolling storm clouds
    for (const c of clouds) {
      const g = ctx.createRadialGradient(c.x, c.y, 10, c.x, c.y, c.rx)
      // Older Safari can reject fractional RGB channels in gradient stops.
      const shade = (legacy ? Math.round(c.shade) : c.shade) + Math.round(flashAlpha * 55)
      g.addColorStop(0, `rgba(${shade}, ${shade + 6}, ${shade + 16}, 0.88)`)
      g.addColorStop(1, 'rgba(15, 20, 30, 0)')
      ctx.fillStyle = g
      ctx.beginPath()
      if (ctx.ellipse) ctx.ellipse(c.x, c.y, c.rx, c.ry, 0, 0, Math.PI * 2)
      else {
        ctx.save()
        ctx.translate(c.x, c.y)
        ctx.scale(c.rx, c.ry)
        ctx.arc(0, 0, 1, 0, Math.PI * 2)
        ctx.restore()
      }
      ctx.fill()
    }
  }

  function render() {
    const horizonY = height * 0.76
    drawSky(skyContext, horizonY)
    if (skyLayer) ctx.drawImage(skyLayer, 0, 0, skyLayer.width * 2, skyLayer.height * 2)

    // Lightning bolt
    if (bolt) {
      ctx.save()
      ctx.strokeStyle = `rgba(235, 244, 255, ${bolt.life})`
      ctx.shadowColor = 'rgba(150, 195, 255, 0.95)'
      ctx.shadowBlur = legacy ? 8 : 16
      ctx.lineWidth = 2.6
      ctx.beginPath()
      for (const s of bolt.segments) {
        ctx.moveTo(s[0], s[1])
        ctx.lineTo(s[2], s[3])
      }
      ctx.stroke()

      ctx.lineWidth = 1.2
      ctx.beginPath()
      for (const b of bolt.branches) {
        ctx.moveTo(b[0], b[1])
        ctx.lineTo(b[2], b[3])
      }
      ctx.stroke()
      ctx.restore()
    }

    // Distant ridge silhouette
    ctx.fillStyle = '#0b1017'
    ctx.beginPath()
    ctx.moveTo(0, height)
    for (let x = 0; x <= width + 30; x += 30) {
      const y = horizonY - Math.sin(x * 0.005) * 26 - Math.cos(x * 0.013) * 12
      ctx.lineTo(x, y)
    }
    ctx.lineTo(width, height)
    ctx.closePath()
    ctx.fill()

    // Foreground plain & wind-bent grass
    ctx.fillStyle = '#070a0f'
    ctx.fillRect(0, horizonY + 8, width, height - horizonY)

    ctx.strokeStyle = '#0c1218'
    ctx.lineWidth = 1.5
    ctx.beginPath()
    for (const g of grass) {
      const lean = -10 + Math.sin(elapsed * 4.5 + g.phase) * 4
      ctx.moveTo(g.x, horizonY + 12)
      ctx.quadraticCurveTo(
        g.x + lean * 0.5,
        horizonY + 12 - g.h * 0.6,
        g.x + lean,
        horizonY + 12 - g.h,
      )
    }
    ctx.stroke()

    // Slanted driving rain
    ctx.strokeStyle = 'rgba(185, 206, 232, 0.24)'
    ctx.lineWidth = 1
    ctx.beginPath()
    for (const r of rain) {
      ctx.moveTo(r.x, r.y)
      ctx.lineTo(r.x - 4.5, r.y + r.len)
    }
    ctx.stroke()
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
