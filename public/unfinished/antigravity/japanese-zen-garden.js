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

  const petals = []
  const waterDrops = []
  const rocks = [
    { x: 0.34, y: 0.52, rx: 48, ry: 34, rings: 5 },
    { x: 0.39, y: 0.57, rx: 24, ry: 18, rings: 3 },
    { x: 0.68, y: 0.44, rx: 38, ry: 27, rings: 4 },
  ]

  // Bamboo shishi-odoshi cycle (seconds)
  const BAMBOO_CYCLE = 7.5

  function rand(min, max) {
    return min + Math.random() * (max - min)
  }

  function initGarden() {
    petals.length = 0
    for (let i = 0; i < 28; i++) {
      petals.push({
        x: rand(0, width),
        y: rand(0, height),
        vx: rand(6, 18),
        vy: rand(14, 28),
        rot: rand(0, Math.PI * 2),
        phase: rand(0, Math.PI * 2),
        size: rand(4, 7),
        landed: false,
        life: rand(4, 9),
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
    initGarden()
  }

  function update(dt) {
    elapsed += dt

    // Shishi-odoshi tip splash
    const phase = elapsed % BAMBOO_CYCLE
    if (phase > 5.4 && phase < 5.75 && waterDrops.length < 18 && Math.random() < 0.45) {
      waterDrops.push({
        x: width * 0.82 - 28,
        y: height * 0.69,
        vx: rand(-22, 12),
        vy: rand(-25, 10),
        life: 1.0,
      })
    }

    for (let i = waterDrops.length - 1; i >= 0; i--) {
      const d = waterDrops[i]
      d.vy += 180 * dt
      d.x += d.vx * dt
      d.y += d.vy * dt
      d.life -= dt * 1.4
      if (d.life <= 0) waterDrops.splice(i, 1)
    }

    for (const p of petals) {
      if (!p.landed) {
        p.phase += dt * 2.1
        p.x += (p.vx + Math.sin(p.phase) * 14) * dt
        p.y += p.vy * dt
        p.rot += dt * 1.1
        if (p.y > height * rand(0.45, 0.88)) {
          p.landed = true
          p.life = rand(4, 8)
        }
      } else {
        p.life -= dt
        if (p.life <= 0) {
          p.x = rand(-20, width * 0.85)
          p.y = rand(-25, height * 0.12)
          p.landed = false
        }
      }
      if (p.x > width + 20) p.x = -15
    }
  }

  function render() {
    // Raked gravel base
    const gravel = ctx.createLinearGradient(0, 0, 0, height)
    gravel.addColorStop(0, '#cfc9bc')
    gravel.addColorStop(1, '#bdb6a8')
    ctx.fillStyle = gravel
    ctx.fillRect(0, 0, width, height)

    // Subtle wooden garden border at top & bottom
    ctx.fillStyle = '#3a2d22'
    ctx.fillRect(0, 0, width, height * 0.14)
    ctx.fillStyle = '#2b2118'
    ctx.fillRect(0, height * 0.14, width, 6)

    // Raked horizontal gravel grooves
    ctx.strokeStyle = 'rgba(135, 128, 114, 0.28)'
    ctx.lineWidth = 2
    for (let y = height * 0.18; y < height; y += 16) {
      ctx.beginPath()
      ctx.moveTo(0, y)
      ctx.lineTo(width, y)
      ctx.stroke()
    }

    // Concentric raked rings around stones + moss + stones
    for (const r of rocks) {
      const rx = r.x * width
      const ry = r.y * height

      for (let i = r.rings; i >= 1; i--) {
        const pad = i * 16
        ctx.fillStyle = i % 2 === 0 ? '#c8c2b5' : '#d3cdc0'
        ctx.strokeStyle = 'rgba(128, 120, 108, 0.42)'
        ctx.lineWidth = 1.8
        ctx.beginPath()
        ctx.ellipse(rx, ry, r.rx + pad, r.ry + pad * 0.78, 0, 0, Math.PI * 2)
        ctx.fill()
        ctx.stroke()
      }

      // Moss cushion
      ctx.fillStyle = '#4d6b42'
      ctx.beginPath()
      ctx.ellipse(rx + 2, ry + 5, r.rx * 1.06, r.ry * 0.92, 0, 0, Math.PI * 2)
      ctx.fill()

      // Stone
      const stoneGrad = ctx.createRadialGradient(
        rx - r.rx * 0.25,
        ry - r.ry * 0.25,
        4,
        rx,
        ry,
        r.rx * 1.1,
      )
      stoneGrad.addColorStop(0, '#757774')
      stoneGrad.addColorStop(1, '#3f413f')
      ctx.fillStyle = stoneGrad
      ctx.beginPath()
      ctx.ellipse(rx, ry, r.rx * 0.86, r.ry * 0.78, -0.1, 0, Math.PI * 2)
      ctx.fill()
    }

    // Bamboo shishi-odoshi (deer scarer) in lower right
    const bx = width * 0.82
    const by = height * 0.68
    const cycle = elapsed % BAMBOO_CYCLE
    let tilt = -0.22
    if (cycle > 5.0 && cycle <= 5.6) {
      const p = (cycle - 5.0) / 0.6
      tilt = -0.22 + p * 0.78
    } else if (cycle > 5.6 && cycle <= 6.2) {
      const p = (cycle - 5.6) / 0.6
      tilt = 0.56 - p * 0.78
    }

    // Water basin
    ctx.fillStyle = '#3c4240'
    ctx.beginPath()
    ctx.ellipse(bx - 16, by + 32, 34, 15, 0, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = '#2b4244'
    ctx.beginPath()
    ctx.ellipse(bx - 16, by + 31, 26, 10, 0, 0, Math.PI * 2)
    ctx.fill()

    // Trickling water stream
    ctx.strokeStyle = 'rgba(210, 236, 245, 0.55)'
    ctx.lineWidth = 2
    ctx.beginPath()
    ctx.moveTo(bx + 18, by - 48)
    ctx.lineTo(bx + 14, by - 12)
    ctx.stroke()

    // Bamboo support posts
    ctx.strokeStyle = '#627345'
    ctx.lineWidth = 6
    ctx.beginPath()
    ctx.moveTo(bx, by + 26)
    ctx.lineTo(bx, by - 10)
    ctx.stroke()

    // Pivoting bamboo tube
    ctx.save()
    ctx.translate(bx, by - 8)
    ctx.rotate(tilt)
    ctx.fillStyle = '#7a8f54'
    ctx.beginPath()
    ctx.roundRect(-34, -6, 66, 12, 3)
    ctx.fill()
    ctx.restore()

    // Splash droplets
    ctx.fillStyle = 'rgba(210, 236, 245, 0.75)'
    for (const d of waterDrops) {
      ctx.beginPath()
      ctx.arc(d.x, d.y, 2, 0, Math.PI * 2)
      ctx.fill()
    }

    // Drifting sakura petals
    for (const p of petals) {
      const alpha = p.landed ? Math.min(1, p.life * 0.4) * 0.8 : 0.85
      ctx.save()
      ctx.translate(p.x, p.y)
      ctx.rotate(p.rot)
      ctx.fillStyle = `rgba(244, 198, 210, ${alpha})`
      ctx.beginPath()
      ctx.ellipse(0, 0, p.size, p.size * 0.55, 0, 0, Math.PI * 2)
      ctx.fill()
      ctx.restore()
    }

    // Soft warm dappled sunlight overlay
    const sunShift = Math.sin(elapsed * 0.15) * 35
    const light = ctx.createRadialGradient(
      width * 0.28 + sunShift,
      height * 0.28,
      20,
      width * 0.35 + sunShift,
      height * 0.45,
      Math.max(width, height) * 0.65,
    )
    light.addColorStop(0, 'rgba(255, 244, 210, 0.16)')
    light.addColorStop(1, 'rgba(40, 35, 28, 0.12)')
    ctx.fillStyle = light
    ctx.fillRect(0, 0, width, height)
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
