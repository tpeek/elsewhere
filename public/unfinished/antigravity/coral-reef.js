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

  const fish = []
  const bubbles = []
  const corals = []
  const kelp = []

  const FISH_TYPES = [
    { body: '#f26b2c', stripe: '#f7f5f0', size: 11 }, // clownfish
    { body: '#2c7be5', stripe: '#162642', size: 13 }, // blue tang
    { body: '#f2c138', stripe: '#f7e38d', size: 9 }, // yellow damselfish
    { body: '#e85d88', stripe: '#f5b8cb', size: 10 }, // anthias
  ]

  function rand(min, max) {
    return min + Math.random() * (max - min)
  }

  function initReef() {
    corals.length = 0
    const coralColors = ['#e06a5c', '#d97ca3', '#e89c4a', '#9c72cf', '#58b09c']
    for (let i = 0; i < 16; i++) {
      corals.push({
        x: (i / 15) * width + rand(-25, 25),
        h: rand(42, 115),
        w: rand(26, 60),
        kind: i % 3, // 0: branching, 1: brain dome, 2: fan
        color: coralColors[i % coralColors.length],
        phase: rand(0, Math.PI * 2),
      })
    }

    kelp.length = 0
    for (let i = 0; i < 22; i++) {
      kelp.push({
        x: rand(0.03, 0.97) * width,
        h: rand(55, 130),
        phase: rand(0, Math.PI * 2),
        color: Math.random() < 0.5 ? '#2e7358' : '#3d8768',
      })
    }

    fish.length = 0
    for (let i = 0; i < 24; i++) {
      const type = FISH_TYPES[i % FISH_TYPES.length]
      const dir = Math.random() < 0.5 ? 1 : -1
      fish.push({
        x: rand(0, width),
        y: rand(height * 0.16, height * 0.78),
        dir,
        speed: rand(26, 56),
        bobPhase: rand(0, Math.PI * 2),
        tailPhase: rand(0, Math.PI * 2),
        type,
      })
    }

    bubbles.length = 0
    for (let i = 0; i < 42; i++) {
      bubbles.push({
        x: rand(0, width),
        y: rand(0, height),
        r: rand(1.5, 4.2),
        vy: rand(22, 46),
        phase: rand(0, Math.PI * 2),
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
    initReef()
  }

  function update(dt) {
    elapsed += dt

    for (const f of fish) {
      f.tailPhase += dt * (f.speed * 0.25)
      f.bobPhase += dt * 1.4
      f.x += f.dir * f.speed * dt
      f.y += Math.sin(f.bobPhase) * 8 * dt

      if (f.dir > 0 && f.x > width + 40) {
        f.x = -40
        f.y = rand(height * 0.16, height * 0.78)
      } else if (f.dir < 0 && f.x < -40) {
        f.x = width + 40
        f.y = rand(height * 0.16, height * 0.78)
      }
    }

    for (const b of bubbles) {
      b.phase += dt * 2.2
      b.x += Math.sin(b.phase) * 8 * dt
      b.y -= b.vy * dt
      if (b.y < -12) {
        b.y = height * 0.88
        b.x = rand(0, width)
      }
    }
  }

  function drawCorals(sandY) {
    // Swaying sea grass / kelp
    for (const k of kelp) {
      const sway = Math.sin(elapsed * 1.3 + k.phase) * 14
      ctx.strokeStyle = k.color
      ctx.lineWidth = 5
      ctx.lineCap = 'round'
      ctx.beginPath()
      ctx.moveTo(k.x, sandY + 8)
      ctx.quadraticCurveTo(k.x + sway * 0.5, sandY - k.h * 0.5, k.x + sway, sandY - k.h)
      ctx.stroke()
    }

    for (const c of corals) {
      const sway = Math.sin(elapsed * 1.1 + c.phase) * 5
      ctx.fillStyle = c.color
      ctx.strokeStyle = c.color
      if (c.kind === 0) {
        // Branching coral
        ctx.lineWidth = 8
        ctx.lineCap = 'round'
        ctx.beginPath()
        ctx.moveTo(c.x, sandY + 8)
        ctx.lineTo(c.x + sway * 0.3, sandY - c.h * 0.55)
        ctx.lineTo(c.x - c.w * 0.4 + sway, sandY - c.h)
        ctx.moveTo(c.x + sway * 0.3, sandY - c.h * 0.55)
        ctx.lineTo(c.x + c.w * 0.4 + sway, sandY - c.h * 0.88)
        ctx.stroke()
      } else if (c.kind === 1) {
        // Dome coral
        ctx.beginPath()
        ctx.arc(c.x, sandY + 6, c.w * 0.58, Math.PI, 0)
        ctx.fill()
      } else {
        // Sea fan
        ctx.globalAlpha = 0.82
        ctx.beginPath()
        ctx.ellipse(
          c.x + sway * 0.5,
          sandY - c.h * 0.45,
          c.w * 0.5,
          c.h * 0.5,
          sway * 0.015,
          0,
          Math.PI * 2,
        )
        ctx.fill()
        ctx.globalAlpha = 1
      }
    }
  }

  function drawFish(f) {
    const s = f.type.size
    const wag = Math.sin(f.tailPhase) * 0.32

    ctx.save()
    ctx.translate(f.x, f.y)
    ctx.scale(f.dir, 1)

    // Tail
    ctx.save()
    ctx.translate(-s * 0.85, 0)
    ctx.rotate(wag)
    ctx.fillStyle = f.type.stripe
    ctx.beginPath()
    ctx.moveTo(0, 0)
    ctx.lineTo(-s * 0.75, -s * 0.55)
    ctx.lineTo(-s * 0.75, s * 0.55)
    ctx.closePath()
    ctx.fill()
    ctx.restore()

    // Body
    ctx.fillStyle = f.type.body
    ctx.beginPath()
    ctx.ellipse(0, 0, s, s * 0.62, 0, 0, Math.PI * 2)
    ctx.fill()

    // Accent stripe
    ctx.fillStyle = f.type.stripe
    ctx.beginPath()
    ctx.ellipse(-s * 0.15, 0, s * 0.22, s * 0.58, 0, 0, Math.PI * 2)
    ctx.fill()

    // Eye
    ctx.fillStyle = '#11161d'
    ctx.beginPath()
    ctx.arc(s * 0.52, -s * 0.12, 1.8, 0, Math.PI * 2)
    ctx.fill()

    ctx.restore()
  }

  function render() {
    // Ocean depth gradient
    const bg = ctx.createLinearGradient(0, 0, 0, height)
    bg.addColorStop(0, '#19758d')
    bg.addColorStop(0.55, '#0d4a64')
    bg.addColorStop(1, '#072a3e')
    ctx.fillStyle = bg
    ctx.fillRect(0, 0, width, height)

    // Shimmering sunlight shafts
    ctx.save()
    ctx.globalCompositeOperation = 'screen'
    for (let i = 0; i < 5; i++) {
      const rx = width * (0.14 + i * 0.19) + Math.sin(elapsed * 0.4 + i) * 30
      const g = ctx.createLinearGradient(rx, 0, rx + 70, height * 0.82)
      g.addColorStop(0, 'rgba(170, 240, 255, 0.16)')
      g.addColorStop(1, 'rgba(170, 240, 255, 0)')
      ctx.fillStyle = g
      ctx.beginPath()
      ctx.moveTo(rx - 30, 0)
      ctx.lineTo(rx + 45, 0)
      ctx.lineTo(rx + 145, height * 0.85)
      ctx.lineTo(rx - 10, height * 0.85)
      ctx.closePath()
      ctx.fill()
    }
    ctx.restore()

    // Sandy reef bed
    const sandY = height * 0.86
    const sand = ctx.createLinearGradient(0, sandY - 12, 0, height)
    sand.addColorStop(0, '#998f72')
    sand.addColorStop(1, '#5c5746')
    ctx.fillStyle = sand
    ctx.beginPath()
    ctx.moveTo(0, sandY)
    ctx.quadraticCurveTo(width * 0.35, sandY - 14, width * 0.7, sandY + 6)
    ctx.lineTo(width, sandY - 4)
    ctx.lineTo(width, height)
    ctx.lineTo(0, height)
    ctx.closePath()
    ctx.fill()

    drawCorals(sandY)

    for (const f of fish) {
      drawFish(f)
    }

    // Rising bubbles
    ctx.strokeStyle = 'rgba(215, 245, 255, 0.5)'
    ctx.lineWidth = 1.2
    for (const b of bubbles) {
      ctx.beginPath()
      ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2)
      ctx.stroke()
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
  schedule(frame)
})()
