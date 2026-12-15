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

  const kois = []
  const pads = []
  const ripples = []
  const pebbles = []

  const KOI_PALETTES = [
    { base: '#f2ece4', spot: '#e05a2b', spot2: '#e05a2b' },
    { base: '#e86a2c', spot: '#f5efe6', spot2: '#222021' },
    { base: '#f0b443', spot: '#f8d882', spot2: '#d97a26' },
    { base: '#f5f1eb', spot: '#d94528', spot2: '#242426' },
  ]

  function rand(min, max) {
    return min + Math.random() * (max - min)
  }

  function spawnRipple(x, y, maxR = 46) {
    if (ripples.length > 26) ripples.shift()
    ripples.push({ x, y, r: 4, maxR, alpha: 0.45 })
  }

  function initPond() {
    pebbles.length = 0
    for (let i = 0; i < 40; i++) {
      pebbles.push({
        x: Math.random(),
        y: Math.random(),
        rx: rand(12, 34),
        ry: rand(8, 22),
        rot: rand(0, Math.PI),
        shade: rand(18, 32),
      })
    }

    pads.length = 0
    for (let i = 0; i < 11; i++) {
      pads.push({
        x: rand(0.08, 0.92),
        y: rand(0.08, 0.92),
        r: rand(24, 52),
        notch: rand(0, Math.PI * 2),
        phase: rand(0, Math.PI * 2),
        hasFlower: i % 4 === 0,
      })
    }

    kois.length = 0
    for (let i = 0; i < 9; i++) {
      const pal = KOI_PALETTES[i % KOI_PALETTES.length]
      kois.push({
        x: rand(80, Math.max(200, width - 80)),
        y: rand(80, Math.max(200, height - 80)),
        angle: rand(0, Math.PI * 2),
        turnRate: 0,
        speed: rand(34, 58),
        scale: rand(0.75, 1.25),
        phase: rand(0, Math.PI * 2),
        rippleTimer: rand(2, 7),
        pal,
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

    for (const k of kois) {
      k.phase += dt * (k.speed * 0.14)

      // Gentle wandering + soft edge steering
      k.turnRate += rand(-1.4, 1.4) * dt
      k.turnRate *= Math.exp(-1.8 * dt)

      const margin = 90
      let steerX = 0
      let steerY = 0
      if (k.x < margin) steerX += 1
      if (k.x > width - margin) steerX -= 1
      if (k.y < margin) steerY += 1
      if (k.y > height - margin) steerY -= 1

      if (steerX !== 0 || steerY !== 0) {
        const target = Math.atan2(steerY, steerX)
        let diff = target - k.angle
        while (diff > Math.PI) diff -= Math.PI * 2
        while (diff < -Math.PI) diff += Math.PI * 2
        k.angle += diff * dt * 1.8
      } else {
        k.angle += k.turnRate * dt
      }

      k.x += Math.cos(k.angle) * k.speed * dt
      k.y += Math.sin(k.angle) * k.speed * dt

      k.rippleTimer -= dt
      if (k.rippleTimer <= 0) {
        spawnRipple(k.x, k.y, rand(34, 58))
        k.rippleTimer = rand(3.5, 8.5)
      }
    }

    for (let i = ripples.length - 1; i >= 0; i--) {
      const r = ripples[i]
      r.r += 22 * dt
      r.alpha -= 0.18 * dt
      if (r.alpha <= 0 || r.r >= r.maxR) {
        ripples.splice(i, 1)
      }
    }
  }

  function drawKoi(k) {
    const segs = 10
    const bodyLen = 58 * k.scale
    const widths = [6.5, 9.5, 10.5, 9.8, 8.2, 6.4, 4.8, 3.2, 2.0, 1.0]

    ctx.save()
    ctx.translate(k.x, k.y)
    ctx.rotate(k.angle)

    // Soft underwater shadow
    ctx.save()
    ctx.translate(8, 12)
    ctx.fillStyle = 'rgba(4, 14, 14, 0.34)'
    for (let i = 0; i < segs; i++) {
      const sx = -i * (bodyLen / segs)
      const sy = Math.sin(k.phase - i * 0.48) * (1.2 + i * 0.85) * k.scale
      ctx.beginPath()
      ctx.arc(sx, sy, widths[i] * k.scale * 0.95, 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.restore()

    // Pectoral fins
    const finFlutter = Math.sin(k.phase * 0.9) * 0.25
    ctx.fillStyle = 'rgba(255, 245, 232, 0.55)'
    for (const side of [-1, 1]) {
      ctx.save()
      ctx.translate(-bodyLen * 0.22, side * 7 * k.scale)
      ctx.rotate(side * (0.65 + finFlutter))
      ctx.beginPath()
      ctx.ellipse(0, side * 6 * k.scale, 5 * k.scale, 10 * k.scale, 0, 0, Math.PI * 2)
      ctx.fill()
      ctx.restore()
    }

    // Tail fin
    const tailY = Math.sin(k.phase - (segs - 1) * 0.48) * (1.2 + (segs - 1) * 0.85) * k.scale
    const tailX = -(segs - 1) * (bodyLen / segs)
    ctx.fillStyle = 'rgba(255, 245, 232, 0.65)'
    ctx.beginPath()
    ctx.moveTo(tailX, tailY)
    ctx.lineTo(tailX - 15 * k.scale, tailY - 9 * k.scale)
    ctx.lineTo(tailX - 11 * k.scale, tailY)
    ctx.lineTo(tailX - 15 * k.scale, tailY + 9 * k.scale)
    ctx.closePath()
    ctx.fill()

    // Segmented body
    for (let i = segs - 1; i >= 0; i--) {
      const sx = -i * (bodyLen / segs)
      const sy = Math.sin(k.phase - i * 0.48) * (1.2 + i * 0.85) * k.scale
      const r = widths[i] * k.scale

      ctx.fillStyle = k.pal.base
      ctx.beginPath()
      ctx.arc(sx, sy, r, 0, Math.PI * 2)
      ctx.fill()

      if (i === 1 || i === 2 || i === 4) {
        ctx.fillStyle = k.pal.spot
        ctx.beginPath()
        ctx.arc(sx - r * 0.15, sy + (i % 2 === 0 ? -1 : 1) * r * 0.2, r * 0.72, 0, Math.PI * 2)
        ctx.fill()
      } else if (i === 6) {
        ctx.fillStyle = k.pal.spot2
        ctx.beginPath()
        ctx.arc(sx, sy, r * 0.65, 0, Math.PI * 2)
        ctx.fill()
      }
    }

    ctx.restore()
  }

  function drawLilyPad(p) {
    const px = p.x * width + Math.sin(elapsed * 0.5 + p.phase) * 4
    const py = p.y * height + Math.cos(elapsed * 0.4 + p.phase) * 3

    ctx.save()
    ctx.translate(px, py)

    // Shadow
    ctx.fillStyle = 'rgba(3, 12, 12, 0.35)'
    ctx.beginPath()
    ctx.arc(5, 7, p.r, p.notch + 0.22, p.notch + Math.PI * 2 - 0.22)
    ctx.lineTo(5, 7)
    ctx.closePath()
    ctx.fill()

    // Pad
    const grad = ctx.createRadialGradient(-p.r * 0.2, -p.r * 0.2, 4, 0, 0, p.r)
    grad.addColorStop(0, '#4c7a4e')
    grad.addColorStop(1, '#2c5434')
    ctx.fillStyle = grad
    ctx.beginPath()
    ctx.arc(0, 0, p.r, p.notch + 0.22, p.notch + Math.PI * 2 - 0.22)
    ctx.lineTo(0, 0)
    ctx.closePath()
    ctx.fill()

    // Optional lotus blossom
    if (p.hasFlower) {
      const petals = 8
      ctx.fillStyle = '#f4dce2'
      for (let i = 0; i < petals; i++) {
        ctx.save()
        ctx.rotate((i / petals) * Math.PI * 2 + elapsed * 0.05)
        ctx.beginPath()
        ctx.ellipse(0, -p.r * 0.24, p.r * 0.12, p.r * 0.24, 0, 0, Math.PI * 2)
        ctx.fill()
        ctx.restore()
      }
      ctx.fillStyle = '#ebd07a'
      ctx.beginPath()
      ctx.arc(0, 0, p.r * 0.13, 0, Math.PI * 2)
      ctx.fill()
    }

    ctx.restore()
  }

  function render() {
    // Deep jade water
    const water = ctx.createRadialGradient(
      width * 0.5,
      height * 0.45,
      30,
      width * 0.5,
      height * 0.5,
      Math.max(width, height) * 0.75,
    )
    water.addColorStop(0, '#153638')
    water.addColorStop(1, '#0a1d21')
    ctx.fillStyle = water
    ctx.fillRect(0, 0, width, height)

    // Subtle river pebbles on pond bed
    for (const peb of pebbles) {
      ctx.save()
      ctx.translate(peb.x * width, peb.y * height)
      ctx.rotate(peb.rot)
      ctx.fillStyle = `rgba(${peb.shade}, ${peb.shade + 12}, ${peb.shade + 10}, 0.35)`
      ctx.beginPath()
      ctx.ellipse(0, 0, peb.rx, peb.ry, 0, 0, Math.PI * 2)
      ctx.fill()
      ctx.restore()
    }

    // Koi fish
    for (const k of kois) {
      drawKoi(k)
    }

    // Water ripples
    for (const r of ripples) {
      ctx.strokeStyle = `rgba(195, 232, 230, ${r.alpha})`
      ctx.lineWidth = 1.4
      ctx.beginPath()
      ctx.arc(r.x, r.y, r.r, 0, Math.PI * 2)
      ctx.stroke()
    }

    // Lily pads on surface
    for (const p of pads) {
      drawLilyPad(p)
    }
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
  initPond()
  schedule(frame)
})()
