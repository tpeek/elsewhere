import { schedule } from '../../scenes/clock.js'
;(() => {
  'use strict'

  const canvas = document.getElementById('scene')
  const ctx = canvas.getContext('2d')

  const bgCanvas = document.createElement('canvas')
  const bgCtx = bgCanvas.getContext('2d')

  let width = 0
  let height = 0
  let dpr = 1
  let elapsed = 0
  let lastTime = 0

  const microDrops = []
  const runners = []
  const trails = []
  const streaks = []
  const bokehLights = []

  const MAX_MICRO = 240
  const MAX_RUNNERS = 36
  const MAX_TRAILS = 280
  const MAX_STREAKS = 55

  let runnerTimer = 0.2
  let rainIntensity = 0.7
  let intensityTarget = 0.7
  let intensityTimer = 8

  function rand(min, max) {
    return min + Math.random() * (max - min)
  }

  function clamp(v, lo, hi) {
    return Math.max(lo, Math.min(hi, v))
  }

  function buildBackdrop() {
    bgCanvas.width = Math.max(1, Math.floor(width))
    bgCanvas.height = Math.max(1, Math.floor(height))

    // Twilight rainy sky
    const sky = bgCtx.createLinearGradient(0, 0, 0, height)
    sky.addColorStop(0, '#0b1320')
    sky.addColorStop(0.52, '#172434')
    sky.addColorStop(0.82, '#24303c')
    sky.addColorStop(1, '#131820')
    bgCtx.fillStyle = sky
    bgCtx.fillRect(0, 0, width, height)

    // Distant blurred city silhouettes
    const bCount = Math.max(10, Math.ceil(width / 95))
    for (let i = 0; i < bCount; i++) {
      const bx = (i / bCount) * width + rand(-25, 25)
      const bw = rand(60, 140)
      const bh = rand(height * 0.22, height * 0.56)
      bgCtx.fillStyle = `rgba(10, 15, 22, ${rand(0.5, 0.85)})`
      bgCtx.fillRect(bx, height - bh, bw, bh)
    }

    // Soft city bokeh lights
    bokehLights.length = 0
    const colors = [
      [255, 198, 118],
      [255, 148, 88],
      [135, 192, 235],
      [235, 92, 92],
      [255, 230, 170],
    ]
    const lightCount = Math.min(75, Math.max(30, Math.floor((width * height) / 22000)))
    for (let i = 0; i < lightCount; i++) {
      const c = colors[Math.floor(Math.random() * colors.length)]
      const r = rand(14, 52)
      const x = rand(0, width)
      const y = rand(height * 0.34, height * 0.94)
      const alpha = rand(0.08, 0.28)

      const g = bgCtx.createRadialGradient(x, y, r * 0.1, x, y, r)
      g.addColorStop(0, `rgba(${c[0]}, ${c[1]}, ${c[2]}, ${alpha * 1.15})`)
      g.addColorStop(0.65, `rgba(${c[0]}, ${c[1]}, ${c[2]}, ${alpha * 0.65})`)
      g.addColorStop(1, `rgba(${c[0]}, ${c[1]}, ${c[2]}, 0)`)
      bgCtx.fillStyle = g
      bgCtx.beginPath()
      bgCtx.arc(x, y, r, 0, Math.PI * 2)
      bgCtx.fill()

      bokehLights.push({
        x,
        y,
        r: r * 0.65,
        c,
        phase: rand(0, Math.PI * 2),
        speed: rand(0.4, 1.4),
      })
    }

    // Subtle wet-street reflection sheen at bottom
    const street = bgCtx.createLinearGradient(0, height * 0.78, 0, height)
    street.addColorStop(0, 'rgba(18, 25, 36, 0)')
    street.addColorStop(1, 'rgba(10, 14, 20, 0.88)')
    bgCtx.fillStyle = street
    bgCtx.fillRect(0, height * 0.78, width, height * 0.22)
  }

  function initDrops() {
    microDrops.length = 0
    for (let i = 0; i < MAX_MICRO; i++) {
      microDrops.push({
        x: rand(0, width),
        y: rand(0, height),
        r: rand(1.0, 2.7),
        alpha: rand(0.18, 0.48),
      })
    }

    streaks.length = 0
    for (let i = 0; i < MAX_STREAKS; i++) {
      streaks.push({
        x: rand(0, width),
        y: rand(0, height),
        len: rand(24, 65),
        speed: rand(520, 920),
        alpha: rand(0.06, 0.18),
      })
    }
  }

  function layoutScene() {
    dpr = Math.min(window.devicePixelRatio || 1, 2)
    width = window.innerWidth
    height = window.innerHeight
    canvas.width = Math.floor(width * dpr)
    canvas.height = Math.floor(height * dpr)
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)

    buildBackdrop()
    initDrops()
  }

  function spawnRunner() {
    if (runners.length >= MAX_RUNNERS) return
    runners.push({
      x: rand(15, width - 15),
      y: rand(-15, height * 0.35),
      r: rand(2.6, 5.2),
      vy: rand(28, 75),
      vx: rand(-4, 4),
      wobblePhase: rand(0, Math.PI * 2),
      trailAcc: 0,
      pauseTimer: 0,
    })
  }

  function update(dt) {
    elapsed += dt

    intensityTimer -= dt
    if (intensityTimer <= 0) {
      intensityTarget = rand(0.45, 1.0)
      intensityTimer = rand(7, 16)
    }
    rainIntensity += (intensityTarget - rainIntensity) * dt * 0.35

    // Exterior rain streaks
    for (const s of streaks) {
      s.x += -95 * dt
      s.y += s.speed * (0.75 + rainIntensity * 0.45) * dt
      if (s.y > height + 40) {
        s.y = -s.len - rand(0, 80)
        s.x = rand(-40, width + 80)
      }
    }

    // Spawn sliding glass raindrops
    runnerTimer -= dt * (0.6 + rainIntensity * 0.9)
    if (runnerTimer <= 0) {
      spawnRunner()
      runnerTimer = rand(0.18, 0.55)
    }

    // Replenish micro drops gradually
    if (microDrops.length < MAX_MICRO && Math.random() < 0.35) {
      microDrops.push({
        x: rand(0, width),
        y: rand(0, height),
        r: rand(1.0, 2.6),
        alpha: rand(0.18, 0.45),
      })
    }

    // Update runners
    for (let i = runners.length - 1; i >= 0; i--) {
      const d = runners[i]
      if (d.pauseTimer > 0) {
        d.pauseTimer -= dt
        continue
      }

      if (Math.random() < 0.008) {
        d.pauseTimer = rand(0.15, 0.6)
        continue
      }

      d.wobblePhase += dt * rand(3, 6)
      const speedScale = 0.55 + d.r * 0.24
      d.x += (d.vx + Math.sin(d.wobblePhase) * 14) * dt
      d.y += d.vy * speedScale * dt

      d.trailAcc += d.vy * speedScale * dt
      if (d.trailAcc > 7) {
        d.trailAcc = 0
        if (trails.length >= MAX_TRAILS) trails.shift()
        trails.push({
          x: d.x + rand(-0.6, 0.6),
          y: d.y - d.r * 0.7,
          r: clamp(d.r * 0.36, 0.9, 1.8),
          life: 1.0,
        })
      }

      // Absorb nearby micro drops
      for (let j = microDrops.length - 1; j >= 0; j--) {
        const m = microDrops[j]
        const dx = d.x - m.x
        const dy = d.y - m.y
        if (dx * dx + dy * dy < (d.r + m.r + 3) * (d.r + m.r + 3)) {
          d.r = Math.min(7.2, Math.sqrt(d.r * d.r + m.r * m.r * 0.45))
          microDrops.splice(j, 1)
        }
      }

      if (d.y > height + 20) {
        runners.splice(i, 1)
      }
    }

    // Fade trails
    for (let i = trails.length - 1; i >= 0; i--) {
      trails[i].life -= dt * 0.14
      if (trails[i].life <= 0) {
        trails.splice(i, 1)
      }
    }
  }

  function drawWindowFrame() {
    const frameW = clamp(width * 0.022, 14, 28)
    ctx.fillStyle = '#0a0d12'
    // Outer border
    ctx.fillRect(0, 0, width, frameW)
    ctx.fillRect(0, height - frameW * 1.4, width, frameW * 1.4)
    ctx.fillRect(0, 0, frameW, height)
    ctx.fillRect(width - frameW, 0, frameW, height)

    // Subtle center vertical mullion & horizontal transom
    const barW = Math.max(8, frameW * 0.55)
    ctx.fillStyle = '#0d1117'
    ctx.fillRect(width * 0.5 - barW * 0.5, 0, barW, height)
    ctx.fillRect(0, height * 0.36 - barW * 0.4, width, barW * 0.8)

    // Soft interior highlight on sill
    const sill = ctx.createLinearGradient(0, height - frameW * 1.4, 0, height)
    sill.addColorStop(0, 'rgba(180, 200, 220, 0.08)')
    sill.addColorStop(0.25, 'rgba(10, 13, 18, 0.95)')
    sill.addColorStop(1, '#07090c')
    ctx.fillStyle = sill
    ctx.fillRect(0, height - frameW * 1.4, width, frameW * 1.4)
  }

  function render() {
    ctx.drawImage(bgCanvas, 0, 0)

    // Gentle bokeh shimmer
    for (const b of bokehLights) {
      const pulse = 0.5 + 0.5 * Math.sin(elapsed * b.speed + b.phase)
      ctx.fillStyle = `rgba(${b.c[0]}, ${b.c[1]}, ${b.c[2]}, ${0.03 * pulse})`
      ctx.beginPath()
      ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2)
      ctx.fill()
    }

    // Exterior falling rain streaks
    ctx.strokeStyle = `rgba(195, 215, 235, ${0.12 * rainIntensity})`
    ctx.lineWidth = 1
    ctx.beginPath()
    for (const s of streaks) {
      ctx.moveTo(s.x, s.y)
      ctx.lineTo(s.x - 9, s.y + s.len)
    }
    ctx.stroke()

    // Soft glass condensation vignette
    const fog = ctx.createRadialGradient(
      width * 0.5,
      height * 0.5,
      Math.min(width, height) * 0.25,
      width * 0.5,
      height * 0.5,
      Math.max(width, height) * 0.72,
    )
    fog.addColorStop(0, 'rgba(190, 210, 225, 0.02)')
    fog.addColorStop(1, 'rgba(140, 165, 188, 0.12)')
    ctx.fillStyle = fog
    ctx.fillRect(0, 0, width, height)

    // Micro droplets
    for (const m of microDrops) {
      ctx.fillStyle = `rgba(210, 228, 245, ${m.alpha})`
      ctx.beginPath()
      ctx.arc(m.x, m.y, m.r, 0, Math.PI * 2)
      ctx.fill()
    }

    // Droplet trails
    for (const t of trails) {
      ctx.fillStyle = `rgba(215, 232, 248, ${t.life * 0.28})`
      ctx.beginPath()
      ctx.arc(t.x, t.y, t.r, 0, Math.PI * 2)
      ctx.fill()
    }

    // Main sliding raindrops
    for (const d of runners) {
      ctx.fillStyle = 'rgba(210, 230, 248, 0.34)'
      ctx.beginPath()
      ctx.ellipse(d.x, d.y, d.r * 0.88, d.r * 1.15, 0, 0, Math.PI * 2)
      ctx.fill()

      // Tiny specular highlight
      ctx.fillStyle = 'rgba(255, 255, 255, 0.58)'
      ctx.beginPath()
      ctx.arc(d.x - d.r * 0.26, d.y - d.r * 0.32, Math.max(0.8, d.r * 0.26), 0, Math.PI * 2)
      ctx.fill()
    }

    drawWindowFrame()
  }

  function frame(now) {
    const dt = Math.min((now - lastTime) / 1000, 0.05)
    lastTime = now
    update(dt)
    render()
    schedule(frame)
  }

  window.addEventListener('resize', layoutScene)
  layoutScene()
  for (let i = 0; i < 10; i++) spawnRunner()
  schedule(frame)
})()
