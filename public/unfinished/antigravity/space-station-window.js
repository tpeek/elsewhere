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
  const clouds = []
  const landmasses = []
  const cityClusters = []
  let satellite = null
  let satTimer = 8

  function rand(min, max) {
    return min + Math.random() * (max - min)
  }

  function initWorld() {
    stars.length = 0
    const starCount = 220
    for (let i = 0; i < starCount; i++) {
      stars.push({
        x: Math.random(),
        y: Math.random() * 0.78,
        r: rand(0.5, 1.7),
        alpha: rand(0.25, 0.95),
        phase: rand(0, Math.PI * 2),
        speed: rand(0.6, 2.2),
      })
    }

    landmasses.length = 0
    for (let i = 0; i < 14; i++) {
      landmasses.push({
        angle: (i / 14) * Math.PI * 2 + rand(-0.15, 0.15),
        latOffset: rand(-0.18, 0.22),
        rx: rand(0.11, 0.28),
        ry: rand(0.05, 0.14),
        rot: rand(-0.5, 0.5),
        hue: rand(88, 132),
      })
    }

    clouds.length = 0
    for (let i = 0; i < 24; i++) {
      clouds.push({
        angle: rand(0, Math.PI * 2),
        latOffset: rand(-0.22, 0.22),
        rx: rand(0.08, 0.24),
        ry: rand(0.018, 0.048),
        speed: rand(0.004, 0.012),
        alpha: rand(0.25, 0.62),
      })
    }

    cityClusters.length = 0
    for (let i = 0; i < 26; i++) {
      cityClusters.push({
        angle: rand(0, Math.PI * 2),
        latOffset: rand(-0.14, 0.18),
        r: rand(1.2, 2.6),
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
  }

  function update(dt) {
    elapsed += dt

    for (const c of clouds) {
      c.angle += c.speed * dt
    }

    satTimer -= dt
    if (satTimer <= 0 && !satellite) {
      const fromLeft = Math.random() < 0.5
      satellite = {
        x: fromLeft ? -40 : width + 40,
        y: rand(height * 0.14, height * 0.42),
        vx: fromLeft ? rand(26, 44) : -rand(26, 44),
        vy: rand(-4, 4),
      }
      satTimer = rand(18, 34)
    }

    if (satellite) {
      satellite.x += satellite.vx * dt
      satellite.y += satellite.vy * dt
      if (satellite.x < -80 || satellite.x > width + 80) {
        satellite = null
      }
    }
  }

  function drawEarth() {
    const earthR = Math.max(width, height) * 0.92
    const cx = width * 0.5
    const cy = height * 0.58 + earthR

    // Atmospheric outer halo
    const halo = ctx.createRadialGradient(cx, cy, earthR * 0.96, cx, cy, earthR * 1.07)
    halo.addColorStop(0, 'rgba(76, 175, 255, 0.48)')
    halo.addColorStop(0.45, 'rgba(56, 138, 224, 0.2)')
    halo.addColorStop(1, 'rgba(10, 22, 40, 0)')
    ctx.fillStyle = halo
    ctx.beginPath()
    ctx.arc(cx, cy, earthR * 1.07, 0, Math.PI * 2)
    ctx.fill()

    // Clip to Earth disc
    ctx.save()
    ctx.beginPath()
    ctx.arc(cx, cy, earthR, 0, Math.PI * 2)
    ctx.clip()

    // Deep ocean base
    const ocean = ctx.createRadialGradient(
      cx - earthR * 0.18,
      cy - earthR * 0.72,
      earthR * 0.1,
      cx,
      cy,
      earthR * 1.05,
    )
    ocean.addColorStop(0, '#24669c')
    ocean.addColorStop(0.55, '#113863')
    ocean.addColorStop(1, '#061529')
    ctx.fillStyle = ocean
    ctx.fillRect(0, 0, width, height)

    const rot = elapsed * 0.018

    // Rotating landmasses
    for (const l of landmasses) {
      const a = (l.angle + rot) % (Math.PI * 2)
      const xOffset = Math.sin(a) * earthR * 0.85
      const cosA = Math.cos(a)
      if (cosA < -0.15) continue

      const lx = cx + xOffset
      const ly = cy - earthR * (0.76 + l.latOffset) + (1 - cosA) * earthR * 0.18
      ctx.save()
      ctx.translate(lx, ly)
      ctx.rotate(l.rot)
      ctx.scale(Math.max(0.2, cosA), 1)
      ctx.fillStyle = `hsla(${l.hue}, 32%, 34%, ${0.65 * Math.min(1, cosA + 0.3)})`
      ctx.beginPath()
      ctx.ellipse(0, 0, earthR * l.rx, earthR * l.ry, 0, 0, Math.PI * 2)
      ctx.fill()
      ctx.restore()
    }

    // Cloud bands
    for (const c of clouds) {
      const a = (c.angle + rot * 1.12) % (Math.PI * 2)
      const cosA = Math.cos(a)
      if (cosA < -0.1) continue
      const lx = cx + Math.sin(a) * earthR * 0.88
      const ly = cy - earthR * (0.78 + c.latOffset) + (1 - cosA) * earthR * 0.18
      ctx.save()
      ctx.translate(lx, ly)
      ctx.scale(Math.max(0.25, cosA), 1)
      ctx.fillStyle = `rgba(238, 246, 255, ${c.alpha * Math.min(1, cosA + 0.35)})`
      ctx.beginPath()
      ctx.ellipse(0, 0, earthR * c.rx, earthR * c.ry, 0, 0, Math.PI * 2)
      ctx.fill()
      ctx.restore()
    }

    // Slow orbital terminator shadow
    const termX = cx + Math.sin(elapsed * 0.03) * earthR * 0.35 + earthR * 0.42
    const shadow = ctx.createRadialGradient(
      termX,
      cy - earthR * 0.6,
      earthR * 0.1,
      termX,
      cy - earthR * 0.6,
      earthR * 0.85,
    )
    shadow.addColorStop(0, 'rgba(3, 7, 16, 0.88)')
    shadow.addColorStop(0.55, 'rgba(4, 10, 22, 0.65)')
    shadow.addColorStop(1, 'rgba(4, 10, 22, 0)')
    ctx.fillStyle = shadow
    ctx.fillRect(0, 0, width, height)

    // City lights glinting on night side
    for (const city of cityClusters) {
      const a = (city.angle + rot) % (Math.PI * 2)
      const cosA = Math.cos(a)
      if (cosA < 0.05) continue
      const lx = cx + Math.sin(a) * earthR * 0.84
      const ly = cy - earthR * (0.76 + city.latOffset) + (1 - cosA) * earthR * 0.18
      const dx = lx - termX
      if (dx > -earthR * 0.25 && dx < earthR * 0.55) {
        ctx.fillStyle = `rgba(255, 205, 118, ${0.55 * cosA})`
        ctx.beginPath()
        ctx.arc(lx, ly, city.r, 0, Math.PI * 2)
        ctx.fill()
      }
    }

    // Crisp atmospheric inner rim
    ctx.strokeStyle = 'rgba(130, 212, 255, 0.55)'
    ctx.lineWidth = 4
    ctx.beginPath()
    ctx.arc(cx, cy, earthR - 1, 0, Math.PI * 2)
    ctx.stroke()

    ctx.restore()
  }

  function drawCupolaFrame() {
    // Vignette & metallic cupola struts
    const edge = Math.min(width, height) * 0.11
    ctx.save()
    ctx.strokeStyle = '#0b0f15'
    ctx.lineWidth = edge * 1.4
    ctx.beginPath()
    ctx.roundRect(-edge * 0.2, -edge * 0.2, width + edge * 0.4, height + edge * 0.4, edge * 1.6)
    ctx.stroke()

    // Inner metallic bevel
    ctx.strokeStyle = '#1d2633'
    ctx.lineWidth = 6
    ctx.beginPath()
    ctx.roundRect(edge * 0.5, edge * 0.5, width - edge, height - edge, edge * 1.15)
    ctx.stroke()

    // Subtle cupola diagonal ribs
    ctx.strokeStyle = 'rgba(13, 18, 25, 0.9)'
    ctx.lineWidth = 10
    ctx.beginPath()
    ctx.moveTo(0, 0)
    ctx.lineTo(edge * 1.1, edge * 1.1)
    ctx.moveTo(width, 0)
    ctx.lineTo(width - edge * 1.1, edge * 1.1)
    ctx.moveTo(0, height)
    ctx.lineTo(edge * 1.1, height - edge * 1.1)
    ctx.moveTo(width, height)
    ctx.lineTo(width - edge * 1.1, height - edge * 1.1)
    ctx.stroke()

    // Soft breathing console indicator LEDs in bottom corner
    const pulse = 0.45 + 0.55 * Math.sin(elapsed * 1.6)
    ctx.fillStyle = `rgba(92, 214, 184, ${0.45 + pulse * 0.45})`
    ctx.beginPath()
    ctx.arc(width - edge * 0.72, height - edge * 0.42, 3, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = 'rgba(235, 168, 72, 0.65)'
    ctx.beginPath()
    ctx.arc(width - edge * 0.72 - 14, height - edge * 0.42, 2.5, 0, Math.PI * 2)
    ctx.fill()

    ctx.restore()
  }

  function render() {
    // Deep space background
    const bg = ctx.createLinearGradient(0, 0, 0, height)
    bg.addColorStop(0, '#020408')
    bg.addColorStop(0.7, '#060b14')
    bg.addColorStop(1, '#0a1220')
    ctx.fillStyle = bg
    ctx.fillRect(0, 0, width, height)

    // Faint nebula band
    const neb = ctx.createLinearGradient(0, height * 0.1, width, height * 0.45)
    neb.addColorStop(0, 'rgba(45, 72, 115, 0)')
    neb.addColorStop(0.5, 'rgba(58, 92, 145, 0.08)')
    neb.addColorStop(1, 'rgba(45, 72, 115, 0)')
    ctx.fillStyle = neb
    ctx.fillRect(0, 0, width, height * 0.6)

    // Stars
    for (const s of stars) {
      const tw = 0.65 + 0.35 * Math.sin(elapsed * s.speed + s.phase)
      ctx.fillStyle = `rgba(230, 240, 255, ${s.alpha * tw})`
      ctx.beginPath()
      ctx.arc(s.x * width, s.y * height, s.r, 0, Math.PI * 2)
      ctx.fill()
    }

    // Distant satellite
    if (satellite) {
      ctx.save()
      ctx.translate(satellite.x, satellite.y)
      ctx.fillStyle = '#b8c7d9'
      ctx.fillRect(-3, -1.5, 6, 3)
      ctx.fillStyle = '#5a82b5'
      ctx.fillRect(-10, -1, 6, 2)
      ctx.fillRect(4, -1, 6, 2)
      ctx.restore()
    }

    drawEarth()
    drawCupolaFrame()
  }

  function frame(now) {
    const dt = Math.min((now - lastTime) / 1000, 0.05)
    lastTime = now
    update(dt)
    render()
    schedule(frame)
  }

  window.addEventListener('resize', layoutScene)
  initWorld()
  layoutScene()
  schedule(frame)
})()
