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
  const sparkles = []
  const MAX_SPARKLES = 160

  function rand(min, max) {
    return min + Math.random() * (max - min)
  }

  function initScene() {
    stars.length = 0
    for (let i = 0; i < 120; i++) {
      stars.push({
        x: Math.random(),
        y: Math.random() * 0.44,
        r: rand(0.5, 1.5),
        phase: rand(0, Math.PI * 2),
      })
    }

    sparkles.length = 0
    for (let i = 0; i < MAX_SPARKLES; i++) {
      sparkles.push({
        x: rand(0, width),
        y: rand(height * 0.48, height * 0.96),
        r: rand(1.0, 2.8),
        vx: rand(-14, 14),
        vy: rand(-6, 8),
        phase: rand(0, Math.PI * 2),
        life: rand(0.2, 1.0),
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
    initScene()
  }

  function update(dt) {
    elapsed += dt
    const horizonY = height * 0.45
    for (const s of sparkles) {
      s.phase += dt * 3.2
      s.x += (s.vx + Math.sin(elapsed * 0.8 + s.phase) * 12) * dt
      s.y += s.vy * dt
      s.life -= dt * 0.25
      if (s.life <= 0 || s.y < horizonY || s.y > height) {
        s.x = rand(0, width)
        s.y = rand(height * 0.52, height * 0.95)
        s.life = rand(0.5, 1.0)
      }
      if (s.x < 0) s.x += width
      if (s.x > width) s.x -= width
    }
  }

  function render() {
    const horizonY = height * 0.45

    // Night sky
    const sky = ctx.createLinearGradient(0, 0, 0, horizonY)
    sky.addColorStop(0, '#02060e')
    sky.addColorStop(1, '#081726')
    ctx.fillStyle = sky
    ctx.fillRect(0, 0, width, horizonY)

    // Stars
    for (const s of stars) {
      const tw = 0.55 + 0.45 * Math.sin(elapsed * 1.7 + s.phase)
      ctx.fillStyle = `rgba(220, 238, 255, ${0.7 * tw})`
      ctx.beginPath()
      ctx.arc(s.x * width, s.y * height, s.r, 0, Math.PI * 2)
      ctx.fill()
    }

    // Deep ocean base
    const sea = ctx.createLinearGradient(0, horizonY, 0, height)
    sea.addColorStop(0, '#051424')
    sea.addColorStop(0.6, '#041a2b')
    sea.addColorStop(1, '#061018')
    ctx.fillStyle = sea
    ctx.fillRect(0, horizonY, width, height - horizonY)

    // Layered rolling waves with glowing bioluminescent crests
    const layers = 7
    for (let l = 0; l < layers; l++) {
      const t = l / (layers - 1)
      const baseY = horizonY + 18 + t * (height - horizonY - 45)
      const amp = 6 + t * 14
      const speed = 0.7 + t * 0.45
      const freq = 0.012 - t * 0.004

      ctx.beginPath()
      ctx.moveTo(0, height)
      for (let x = 0; x <= width + 18; x += 18) {
        const y =
          baseY +
          Math.sin(x * freq + elapsed * speed + l * 1.3) * amp +
          Math.cos(x * freq * 1.9 - elapsed * speed * 0.7) * (amp * 0.35)
        ctx.lineTo(x, y)
      }
      ctx.lineTo(width, height)
      ctx.closePath()

      ctx.fillStyle = l === layers - 1 ? '#071018' : `rgba(4, ${22 + l * 4}, ${38 + l * 5}, 0.85)`
      ctx.fill()

      // Bioluminescent crest line
      ctx.save()
      ctx.globalCompositeOperation = 'screen'
      ctx.beginPath()
      for (let x = 0; x <= width + 18; x += 18) {
        const y =
          baseY +
          Math.sin(x * freq + elapsed * speed + l * 1.3) * amp +
          Math.cos(x * freq * 1.9 - elapsed * speed * 0.7) * (amp * 0.35)
        if (x === 0) ctx.moveTo(x, y)
        else ctx.lineTo(x, y)
      }
      const glowAlpha = 0.25 + 0.35 * Math.sin(elapsed * 0.9 + l) * 0.5 + 0.22
      ctx.strokeStyle = `rgba(38, 226, 255, ${glowAlpha})`
      ctx.lineWidth = 2.2 + t * 2.4
      ctx.shadowColor = 'rgba(38, 226, 255, 0.85)'
      ctx.shadowBlur = 12 + t * 8
      ctx.stroke()
      ctx.restore()
    }

    // Glowing plankton sparkles in water
    ctx.save()
    ctx.globalCompositeOperation = 'screen'
    for (const s of sparkles) {
      const pulse = 0.35 + 0.65 * Math.sin(s.phase)
      const a = Math.max(0, s.life * pulse * 0.75)
      ctx.fillStyle = `rgba(72, 240, 255, ${a})`
      ctx.beginPath()
      ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2)
      ctx.fill()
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
  layoutScene()
  schedule(frame)
})()
