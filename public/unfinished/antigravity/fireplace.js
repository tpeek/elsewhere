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

  const flames = []
  const embers = []
  const bricks = []

  const MAX_FLAMES = 70
  const MAX_EMBERS = 60

  let flameSpawnAcc = 0
  let emberSpawnAcc = 0
  let fireIntensity = 1.0
  let intensityTarget = 1.0
  let intensityTimer = 4

  function rand(min, max) {
    return min + Math.random() * (max - min)
  }

  function clamp(v, lo, hi) {
    return Math.max(lo, Math.min(hi, v))
  }

  function layoutScene() {
    dpr = Math.min(window.devicePixelRatio || 1, 2)
    width = window.innerWidth
    height = window.innerHeight
    canvas.width = Math.floor(width * dpr)
    canvas.height = Math.floor(height * dpr)
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)

    // Precompute subtle brick texture inside firebox
    bricks.length = 0
    const boxW = clamp(width * 0.48, 300, 580)
    const boxH = clamp(height * 0.56, 260, 440)
    const left = width * 0.5 - boxW * 0.5
    const top = height * 0.84 - boxH
    const rows = 9
    const cols = 7
    const bw = boxW / cols
    const bh = boxH / rows
    for (let r = 0; r < rows; r++) {
      const offset = r % 2 === 0 ? 0 : bw * 0.5
      for (let c = -1; c <= cols; c++) {
        bricks.push({
          x: left + c * bw + offset,
          y: top + r * bh,
          w: bw - 3,
          h: bh - 3,
          shade: rand(0.85, 1.15),
        })
      }
    }
  }

  function getFirebox() {
    const w = clamp(width * 0.48, 300, 580)
    const h = clamp(height * 0.56, 260, 440)
    const cx = width * 0.5
    const bottom = height * 0.84
    return { cx, bottom, w, h, left: cx - w * 0.5, top: bottom - h }
  }

  function spawnFlame() {
    if (flames.length >= MAX_FLAMES) return
    const fb = getFirebox()
    const spread = fb.w * 0.24
    const x = fb.cx + rand(-spread, spread)
    const distNorm = Math.abs(x - fb.cx) / spread
    flames.push({
      x,
      y: fb.bottom - rand(28, 46),
      vx: rand(-10, 10),
      vy: rand(-85, -145) * (1.08 - distNorm * 0.25),
      size: rand(20, 42) * (1.1 - distNorm * 0.25),
      life: 1.0,
      decay: rand(0.75, 1.35),
      swayPhase: rand(0, Math.PI * 2),
      swayAmp: rand(10, 26),
    })
  }

  function spawnEmber() {
    if (embers.length >= MAX_EMBERS) return
    const fb = getFirebox()
    embers.push({
      x: fb.cx + rand(-fb.w * 0.25, fb.w * 0.25),
      y: fb.bottom - rand(24, 56),
      vx: rand(-18, 18),
      vy: rand(-55, -125),
      r: rand(1.1, 2.5),
      life: 1.0,
      decay: rand(0.32, 0.72),
      phase: rand(0, Math.PI * 2),
    })
  }

  function update(dt) {
    elapsed += dt

    intensityTimer -= dt
    if (intensityTimer <= 0) {
      intensityTarget = rand(0.84, 1.16)
      intensityTimer = rand(2.5, 6.5)
    }
    fireIntensity += (intensityTarget - fireIntensity) * dt * 1.1

    flameSpawnAcc += dt * 42 * fireIntensity
    while (flameSpawnAcc >= 1) {
      spawnFlame()
      flameSpawnAcc -= 1
    }

    emberSpawnAcc += dt * 14 * fireIntensity
    while (emberSpawnAcc >= 1) {
      spawnEmber()
      emberSpawnAcc -= 1
    }

    for (let i = flames.length - 1; i >= 0; i--) {
      const f = flames[i]
      f.swayPhase += dt * 5.2
      f.x += (f.vx + Math.sin(f.swayPhase) * f.swayAmp) * dt
      f.y += f.vy * dt
      f.life -= f.decay * dt
      if (f.life <= 0) flames.splice(i, 1)
    }

    for (let i = embers.length - 1; i >= 0; i--) {
      const e = embers[i]
      e.phase += dt * 4.5
      e.x += (e.vx + Math.sin(e.phase) * 22) * dt
      e.y += e.vy * dt
      e.life -= e.decay * dt
      if (e.life <= 0) embers.splice(i, 1)
    }
  }

  function render() {
    const fb = getFirebox()
    const flicker =
      fireIntensity * (0.94 + 0.06 * Math.sin(elapsed * 7.3) + 0.04 * Math.sin(elapsed * 13.7))

    // Dark cozy room wall
    ctx.fillStyle = '#0e0a09'
    ctx.fillRect(0, 0, width, height)

    // Warm room glow cast from the hearth
    const roomGlow = ctx.createRadialGradient(
      fb.cx,
      fb.bottom - fb.h * 0.28,
      20,
      fb.cx,
      fb.bottom - fb.h * 0.25,
      Math.max(width, height) * 0.65,
    )
    roomGlow.addColorStop(0, `rgba(255, 138, 48, ${0.26 * flicker})`)
    roomGlow.addColorStop(0.45, `rgba(170, 68, 22, ${0.12 * flicker})`)
    roomGlow.addColorStop(1, 'rgba(14, 10, 9, 0)')
    ctx.fillStyle = roomGlow
    ctx.fillRect(0, 0, width, height)

    // Hearth floor
    const floorGrad = ctx.createLinearGradient(0, fb.bottom, 0, height)
    floorGrad.addColorStop(0, '#1d1411')
    floorGrad.addColorStop(1, '#0b0807')
    ctx.fillStyle = floorGrad
    ctx.fillRect(0, fb.bottom, width, height - fb.bottom)

    // Firebox recess & brick backwall
    ctx.save()
    ctx.beginPath()
    ctx.roundRect(fb.left, fb.top, fb.w, fb.h, [18, 18, 2, 2])
    ctx.clip()

    ctx.fillStyle = '#160e0b'
    ctx.fillRect(fb.left, fb.top, fb.w, fb.h)

    for (const b of bricks) {
      const distY = clamp((b.y - fb.top) / fb.h, 0, 1)
      const r = Math.round((34 + distY * 28 * flicker) * b.shade)
      const g = Math.round((20 + distY * 14 * flicker) * b.shade)
      const bl = Math.round(16 * b.shade)
      ctx.fillStyle = `rgb(${r}, ${g}, ${bl})`
      ctx.fillRect(b.x, b.y, b.w, b.h)
    }

    // Inner firebox ember glow
    const innerGlow = ctx.createRadialGradient(
      fb.cx,
      fb.bottom - 35,
      10,
      fb.cx,
      fb.bottom - 40,
      fb.w * 0.65,
    )
    innerGlow.addColorStop(0, `rgba(255, 165, 60, ${0.55 * flicker})`)
    innerGlow.addColorStop(0.55, `rgba(210, 72, 18, ${0.25 * flicker})`)
    innerGlow.addColorStop(1, 'rgba(20, 10, 8, 0)')
    ctx.fillStyle = innerGlow
    ctx.fillRect(fb.left, fb.top, fb.w, fb.h)

    // Ember bed
    const bedGrad = ctx.createRadialGradient(
      fb.cx,
      fb.bottom - 14,
      12,
      fb.cx,
      fb.bottom - 14,
      fb.w * 0.36,
    )
    bedGrad.addColorStop(0, `rgba(255, 196, 84, ${0.85 * flicker})`)
    bedGrad.addColorStop(0.6, `rgba(220, 72, 20, ${0.65 * flicker})`)
    bedGrad.addColorStop(1, 'rgba(60, 18, 10, 0)')
    ctx.fillStyle = bedGrad
    ctx.beginPath()
    ctx.ellipse(fb.cx, fb.bottom - 12, fb.w * 0.36, 22, 0, 0, Math.PI * 2)
    ctx.fill()

    // Stacked logs
    const logW = fb.w * 0.56
    const drawLog = (x, y, w, h, angle) => {
      ctx.save()
      ctx.translate(x, y)
      ctx.rotate(angle)
      ctx.fillStyle = '#261812'
      ctx.beginPath()
      ctx.roundRect(-w * 0.5, -h * 0.5, w, h, h * 0.45)
      ctx.fill()

      // Glowing char crack along bottom of log
      ctx.strokeStyle = `rgba(255, 130, 35, ${0.55 * flicker})`
      ctx.lineWidth = 2.2
      ctx.beginPath()
      ctx.moveTo(-w * 0.35, h * 0.25)
      ctx.quadraticCurveTo(0, h * 0.05, w * 0.35, h * 0.28)
      ctx.stroke()
      ctx.restore()
    }

    drawLog(fb.cx - logW * 0.14, fb.bottom - 26, logW * 0.78, 24, -0.07)
    drawLog(fb.cx + logW * 0.16, fb.bottom - 24, logW * 0.75, 22, 0.08)
    drawLog(fb.cx, fb.bottom - 42, logW * 0.68, 21, -0.02)

    // Flames (additive glow)
    ctx.globalCompositeOperation = 'screen'
    for (const f of flames) {
      const r = f.size * (0.35 + f.life * 0.75)
      const grad = ctx.createRadialGradient(f.x, f.y, 1, f.x, f.y, r)
      const alpha = clamp(f.life * 0.78, 0, 1)
      grad.addColorStop(0, `rgba(255, 245, 195, ${alpha})`)
      grad.addColorStop(0.35, `rgba(255, 165, 52, ${alpha * 0.85})`)
      grad.addColorStop(0.75, `rgba(218, 68, 18, ${alpha * 0.42})`)
      grad.addColorStop(1, 'rgba(180, 30, 8, 0)')
      ctx.fillStyle = grad
      ctx.beginPath()
      ctx.ellipse(f.x, f.y, r * 0.68, r * 1.18, 0, 0, Math.PI * 2)
      ctx.fill()
    }

    // Rising embers
    for (const e of embers) {
      ctx.fillStyle = `rgba(255, 200, 96, ${clamp(e.life * 0.9, 0, 1)})`
      ctx.beginPath()
      ctx.arc(e.x, e.y, e.r, 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.globalCompositeOperation = 'source-over'

    // Cast-iron grate bars
    ctx.strokeStyle = '#120d0c'
    ctx.lineWidth = 4
    for (let i = -2; i <= 2; i++) {
      const gx = fb.cx + i * (fb.w * 0.11)
      ctx.beginPath()
      ctx.moveTo(gx, fb.bottom - 34)
      ctx.lineTo(gx, fb.bottom)
      ctx.stroke()
    }

    ctx.restore()

    // Stone mantel & surround
    ctx.strokeStyle = '#2b201c'
    ctx.lineWidth = 14
    ctx.beginPath()
    ctx.roundRect(fb.left - 7, fb.top - 7, fb.w + 14, fb.h + 10, [22, 22, 2, 2])
    ctx.stroke()

    // Mantel shelf
    ctx.fillStyle = '#261b16'
    ctx.beginPath()
    ctx.roundRect(fb.left - 44, fb.top - 32, fb.w + 88, 22, 4)
    ctx.fill()

    // Warm rim highlight on mantel underside
    ctx.fillStyle = `rgba(255, 145, 55, ${0.14 * flicker})`
    ctx.fillRect(fb.left - 38, fb.top - 12, fb.w + 76, 3)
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
  for (let i = 0; i < 35; i++) spawnFlame()
  schedule(frame)
})()
