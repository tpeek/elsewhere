import { schedule } from '../../scenes/clock.js'
;(() => {
  'use strict'

  const canvas = document.getElementById('scene')
  const ctx = canvas.getContext('2d')

  let width = 0
  let height = 0
  let dpr = 1
  let elapsed = 0
  let lastTime = 0

  const stars = []
  const trees = []
  const fireflies = []
  const mistBands = []

  function rand(min, max) {
    return min + Math.random() * (max - min)
  }

  function initForest() {
    stars.length = 0
    for (let i = 0; i < 85; i++) {
      stars.push({
        x: Math.random(),
        y: Math.random() * 0.48,
        r: rand(0.6, 1.5),
        phase: rand(0, Math.PI * 2),
      })
    }

    trees.length = 0
    const count = Math.max(18, Math.ceil(width / 55))
    for (let i = 0; i < count; i++) {
      const layer = i % 3 // 0 = far, 1 = mid, 2 = near
      trees.push({
        x: (i / count) * width + rand(-25, 25),
        trunkW: rand(10, 24) * (0.7 + layer * 0.35),
        layer,
        lean: rand(-0.04, 0.04),
        swayPhase: rand(0, Math.PI * 2),
      })
    }

    fireflies.length = 0
    for (let i = 0; i < 75; i++) {
      fireflies.push({
        x: rand(0, width),
        y: rand(height * 0.28, height * 0.92),
        vx: rand(-12, 12),
        vy: rand(-8, 8),
        r: rand(1.6, 3.2),
        phase: rand(0, Math.PI * 2),
        pulseSpeed: rand(0.8, 1.9),
        wanderPhase: rand(0, Math.PI * 2),
        depth: rand(0.55, 1.15),
      })
    }

    mistBands.length = 0
    for (let i = 0; i < 5; i++) {
      mistBands.push({
        x: rand(0, width),
        y: height * rand(0.66, 0.88),
        rx: rand(180, 340),
        ry: rand(26, 48),
        vx: rand(6, 14),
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
    initForest()
  }

  function update(dt) {
    elapsed += dt

    for (const m of mistBands) {
      m.x += m.vx * dt
      if (m.x - m.rx > width) m.x = -m.rx
    }

    for (const f of fireflies) {
      f.wanderPhase += dt * 1.4
      f.vx += Math.cos(f.wanderPhase) * 14 * dt
      f.vy += Math.sin(f.wanderPhase * 0.85) * 10 * dt

      // Gentle damping
      f.vx *= Math.exp(-0.8 * dt)
      f.vy *= Math.exp(-0.8 * dt)

      f.x += f.vx * f.depth * dt
      f.y += f.vy * f.depth * dt

      if (f.x < -20) f.x = width + 20
      if (f.x > width + 20) f.x = -20
      if (f.y < height * 0.22) f.vy += 12 * dt
      if (f.y > height * 0.94) f.vy -= 12 * dt
    }
  }

  function render() {
    // Deep forest night sky
    const sky = ctx.createLinearGradient(0, 0, 0, height)
    sky.addColorStop(0, '#050b14')
    sky.addColorStop(0.5, '#0b1822')
    sky.addColorStop(1, '#091314')
    ctx.fillStyle = sky
    ctx.fillRect(0, 0, width, height)

    // Stars
    for (const s of stars) {
      const tw = 0.55 + 0.45 * Math.sin(elapsed * 1.8 + s.phase)
      ctx.fillStyle = `rgba(218, 232, 248, ${0.55 * tw})`
      ctx.beginPath()
      ctx.arc(s.x * width, s.y * height, s.r, 0, Math.PI * 2)
      ctx.fill()
    }

    // Soft moon & moonbeam
    const moonX = width * 0.74
    const moonY = height * 0.16
    const moonGlow = ctx.createRadialGradient(moonX, moonY, 6, moonX, moonY, 170)
    moonGlow.addColorStop(0, 'rgba(220, 238, 255, 0.32)')
    moonGlow.addColorStop(0.5, 'rgba(130, 175, 210, 0.08)')
    moonGlow.addColorStop(1, 'rgba(10, 20, 30, 0)')
    ctx.fillStyle = moonGlow
    ctx.beginPath()
    ctx.arc(moonX, moonY, 170, 0, Math.PI * 2)
    ctx.fill()

    ctx.fillStyle = 'rgba(235, 244, 255, 0.85)'
    ctx.beginPath()
    ctx.arc(moonX, moonY, 18, 0, Math.PI * 2)
    ctx.fill()

    // Layered tree silhouettes
    const layerColors = ['#0a161a', '#071114', '#040a0c']
    for (let layer = 0; layer <= 2; layer++) {
      ctx.fillStyle = layerColors[layer]
      for (const t of trees) {
        if (t.layer !== layer) continue
        const sway = Math.sin(elapsed * 0.55 + t.swayPhase) * (2 + layer * 1.5)
        ctx.beginPath()
        ctx.moveTo(t.x - t.trunkW * 0.55, height)
        ctx.lineTo(t.x - t.trunkW * 0.35 + sway, 0)
        ctx.lineTo(t.x + t.trunkW * 0.35 + sway, 0)
        ctx.lineTo(t.x + t.trunkW * 0.55, height)
        ctx.closePath()
        ctx.fill()
      }
    }

    // Soft ground mist
    for (const m of mistBands) {
      const g = ctx.createRadialGradient(m.x, m.y, 10, m.x, m.y, m.rx)
      g.addColorStop(0, 'rgba(140, 180, 185, 0.08)')
      g.addColorStop(1, 'rgba(140, 180, 185, 0)')
      ctx.fillStyle = g
      ctx.beginPath()
      ctx.ellipse(m.x, m.y, m.rx, m.ry, 0, 0, Math.PI * 2)
      ctx.fill()
    }

    // Fireflies (additive glow)
    ctx.globalCompositeOperation = 'screen'
    for (const f of fireflies) {
      const pulse = Math.pow(0.5 + 0.5 * Math.sin(elapsed * f.pulseSpeed + f.phase), 2.4)
      if (pulse < 0.03) continue

      const glowR = f.r * (5.5 + pulse * 6.5) * f.depth
      const g = ctx.createRadialGradient(f.x, f.y, 0.5, f.x, f.y, glowR)
      g.addColorStop(0, `rgba(245, 255, 185, ${0.95 * pulse})`)
      g.addColorStop(0.35, `rgba(195, 238, 92, ${0.55 * pulse})`)
      g.addColorStop(1, 'rgba(120, 180, 40, 0)')

      ctx.fillStyle = g
      ctx.beginPath()
      ctx.arc(f.x, f.y, glowR, 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.globalCompositeOperation = 'source-over'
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
  schedule(frame)
})()
