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
  const nebulae = []
  let planet = null
  let planetTimer = 6

  function rand(min, max) {
    return min + Math.random() * (max - min)
  }

  function initSpace() {
    stars.length = 0
    const tints = ['#ffffff', '#cfe4ff', '#ffe6c4', '#b8d4ff']
    for (let i = 0; i < 240; i++) {
      stars.push({
        x: rand(-1.2, 1.2),
        y: rand(-1.2, 1.2),
        z: rand(0.08, 1.0),
        color: tints[i % tints.length],
        size: rand(0.8, 2.0),
      })
    }

    nebulae.length = 0
    const nebColors = [
      [88, 124, 210],
      [158, 86, 178],
      [56, 152, 168],
      [196, 118, 86],
    ]
    for (let i = 0; i < 6; i++) {
      const c = nebColors[i % nebColors.length]
      nebulae.push({
        x: rand(-0.6, 0.6),
        y: rand(-0.5, 0.5),
        z: rand(0.25, 1.0),
        r: rand(0.22, 0.42),
        c,
      })
    }
  }

  function spawnPlanet() {
    const palettes = [
      { light: '#d49c6a', dark: '#2b1c14', ring: true },
      { light: '#6898c8', dark: '#122036', ring: false },
      { light: '#9a82b8', dark: '#1f182e', ring: true },
      { light: '#c87862', dark: '#2a1612', ring: false },
    ]
    const pal = palettes[Math.floor(Math.random() * palettes.length)]
    planet = {
      x: rand(-0.48, 0.48),
      y: rand(-0.32, 0.32),
      z: 1.05,
      r: rand(0.05, 0.085),
      tilt: rand(-0.4, 0.4),
      pal,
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

    for (const s of stars) {
      s.z -= 0.14 * dt
      if (s.z <= 0.02) {
        s.x = rand(-1.2, 1.2)
        s.y = rand(-1.2, 1.2)
        s.z = 1.0
      }
    }

    for (const n of nebulae) {
      n.z -= 0.035 * dt
      if (n.z <= 0.06) {
        n.x = rand(-0.65, 0.65)
        n.y = rand(-0.5, 0.5)
        n.z = 1.0
      }
    }

    if (!planet) {
      planetTimer -= dt
      if (planetTimer <= 0) {
        spawnPlanet()
        planetTimer = rand(12, 22)
      }
    } else {
      planet.z -= 0.048 * dt
      if (planet.z <= 0.06) {
        planet = null
      }
    }
  }

  function render() {
    ctx.fillStyle = '#03050a'
    ctx.fillRect(0, 0, width, height)

    const cx = width * 0.5
    const cy = height * 0.5
    const fov = Math.min(width, height) * 0.85
    const roll = Math.sin(elapsed * 0.18) * 0.08

    ctx.save()
    ctx.translate(cx, cy)
    ctx.rotate(roll)

    // Distant nebulae
    ctx.globalCompositeOperation = 'screen'
    for (const n of nebulae) {
      const px = (n.x / n.z) * fov
      const py = (n.y / n.z) * fov
      const pr = (n.r / n.z) * fov
      const alpha = Math.sin(Math.min(1, 1 - n.z) * Math.PI) * 0.18
      if (alpha <= 0.005) continue

      const g = ctx.createRadialGradient(px, py, 2, px, py, pr)
      g.addColorStop(0, `rgba(${n.c[0]}, ${n.c[1]}, ${n.c[2]}, ${alpha})`)
      g.addColorStop(1, `rgba(${n.c[0]}, ${n.c[1]}, ${n.c[2]}, 0)`)
      ctx.fillStyle = g
      ctx.beginPath()
      ctx.arc(px, py, pr, 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.globalCompositeOperation = 'source-over'

    // 3D Starfield
    for (const s of stars) {
      const px = (s.x / s.z) * fov
      const py = (s.y / s.z) * fov
      if (Math.abs(px) > width * 0.8 || Math.abs(py) > height * 0.8) continue

      const r = (s.size / s.z) * 0.35
      const alpha = Math.min(1, (1 - s.z) * 1.4)
      ctx.fillStyle = s.color
      ctx.globalAlpha = alpha
      ctx.beginPath()
      ctx.arc(px, py, Math.min(3.5, Math.max(0.5, r)), 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.globalAlpha = 1

    // Passing exoplanet
    if (planet) {
      const px = (planet.x / planet.z) * fov
      const py = (planet.y / planet.z) * fov
      const pr = (planet.r / planet.z) * fov
      const alpha = Math.min(1, (1.05 - planet.z) * 4)

      ctx.save()
      ctx.globalAlpha = alpha
      ctx.translate(px, py)

      const grad = ctx.createRadialGradient(-pr * 0.35, -pr * 0.35, pr * 0.1, 0, 0, pr)
      grad.addColorStop(0, planet.pal.light)
      grad.addColorStop(0.75, planet.pal.dark)
      grad.addColorStop(1, '#03050a')
      ctx.fillStyle = grad
      ctx.beginPath()
      ctx.arc(0, 0, pr, 0, Math.PI * 2)
      ctx.fill()

      if (planet.pal.ring) {
        ctx.save()
        ctx.rotate(planet.tilt)
        ctx.strokeStyle = 'rgba(225, 205, 175, 0.35)'
        ctx.lineWidth = Math.max(1.5, pr * 0.14)
        ctx.beginPath()
        ctx.ellipse(0, 0, pr * 1.85, pr * 0.36, 0, 0, Math.PI * 2)
        ctx.stroke()
        ctx.restore()
      }

      ctx.restore()
    }

    ctx.restore()
  }

  function frame(now) {
    const dt = Math.min((now - lastTime) / 1000, 0.05)
    lastTime = now
    update(dt)
    render()
    schedule(frame)
  }

  window.addEventListener('resize', layoutScene)
  initSpace()
  spawnPlanet()
  layoutScene()
  schedule(frame)
})()
