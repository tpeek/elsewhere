import { schedule } from '../../scenes/clock.js'
;(() => {
  'use strict'

  const canvas = document.getElementById('scene')
  const ctx = canvas.getContext('2d')

  let width = 0
  let height = 0
  let dpr = 1
  let lastTime = 0

  const tracks = []
  const mist = []
  const MAX_TRACKS = 38
  let spawnTimer = 0.2

  function rand(min, max) {
    return min + Math.random() * (max - min)
  }

  function initMist() {
    mist.length = 0
    for (let i = 0; i < 65; i++) {
      mist.push({
        x: rand(0, width),
        y: rand(0, height),
        r: rand(1.0, 2.4),
        vx: rand(-8, 8),
        vy: rand(4, 14),
        alpha: rand(0.05, 0.16),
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
    initMist()
  }

  function spawnTrack() {
    if (tracks.length >= MAX_TRACKS) tracks.shift()

    const roll = Math.random()
    const kind = roll < 0.28 ? 'alpha' : roll < 0.72 ? 'beta' : 'muon'

    const pts = []
    let x = rand(width * 0.08, width * 0.92)
    let y = rand(height * 0.08, height * 0.92)
    let angle = rand(0, Math.PI * 2)

    if (kind === 'alpha') {
      // Short, thick, straight track
      const steps = 12
      const stepLen = rand(5, 9)
      for (let i = 0; i < steps; i++) {
        pts.push({ x, y })
        x += Math.cos(angle) * stepLen
        y += Math.sin(angle) * stepLen
      }
      tracks.push({
        kind,
        pts,
        width: rand(3.2, 4.8),
        life: 1.0,
        decay: rand(0.22, 0.36),
        reveal: 0,
        revealSpeed: 7.5,
      })
    } else if (kind === 'beta') {
      // Thin, curling, magnetic-spiral electron track
      const steps = Math.floor(rand(22, 42))
      let curv = (Math.random() < 0.5 ? 1 : -1) * rand(0.08, 0.22)
      const stepLen = rand(4.5, 7.5)
      for (let i = 0; i < steps; i++) {
        pts.push({ x, y })
        angle += curv + rand(-0.18, 0.18)
        curv *= 1.025
        x += Math.cos(angle) * stepLen
        y += Math.sin(angle) * stepLen
      }
      tracks.push({
        kind,
        pts,
        width: rand(1.1, 1.8),
        life: 1.0,
        decay: rand(0.16, 0.28),
        reveal: 0,
        revealSpeed: 5.0,
      })
    } else {
      // Long cosmic muon slicing across the chamber
      const edge = Math.random() < 0.5
      x = edge ? rand(0, width) : Math.random() < 0.5 ? -10 : width + 10
      y = edge ? (Math.random() < 0.5 ? -10 : height + 10) : rand(0, height)
      angle = Math.atan2(height * 0.5 - y + rand(-180, 180), width * 0.5 - x + rand(-220, 220))
      const steps = 40
      const stepLen = Math.max(width, height) / 32
      for (let i = 0; i < steps; i++) {
        pts.push({ x, y })
        angle += rand(-0.015, 0.015)
        x += Math.cos(angle) * stepLen
        y += Math.sin(angle) * stepLen
      }
      tracks.push({
        kind,
        pts,
        width: rand(1.6, 2.4),
        life: 1.0,
        decay: rand(0.18, 0.3),
        reveal: 0,
        revealSpeed: 10.0,
      })
    }
  }

  function update(dt) {
    spawnTimer -= dt
    if (spawnTimer <= 0) {
      spawnTrack()
      spawnTimer = rand(0.18, 0.58)
    }

    for (let i = tracks.length - 1; i >= 0; i--) {
      const t = tracks[i]
      t.reveal = Math.min(1, t.reveal + t.revealSpeed * dt)
      t.life -= t.decay * dt
      // Gentle vapor drift
      for (const p of t.pts) {
        p.x += rand(-3, 3) * dt
        p.y += 4 * dt
      }
      if (t.life <= 0) tracks.splice(i, 1)
    }

    for (const m of mist) {
      m.x += m.vx * dt
      m.y += m.vy * dt
      if (m.y > height + 10) m.y = -10
      if (m.x > width + 10) m.x = -10
      if (m.x < -10) m.x = width + 10
    }
  }

  function render() {
    // Velvet-black supercooled chamber
    const bg = ctx.createRadialGradient(
      width * 0.5,
      height * 0.5,
      20,
      width * 0.5,
      height * 0.5,
      Math.max(width, height) * 0.68,
    )
    bg.addColorStop(0, '#0b1118')
    bg.addColorStop(1, '#040609')
    ctx.fillStyle = bg
    ctx.fillRect(0, 0, width, height)

    // Subtle side-lit beam
    const beam = ctx.createLinearGradient(0, height * 0.2, width, height * 0.8)
    beam.addColorStop(0, 'rgba(110, 175, 220, 0.05)')
    beam.addColorStop(0.5, 'rgba(110, 175, 220, 0.02)')
    beam.addColorStop(1, 'rgba(110, 175, 220, 0.05)')
    ctx.fillStyle = beam
    ctx.fillRect(0, 0, width, height)

    // Faint background alcohol mist
    for (const m of mist) {
      ctx.fillStyle = `rgba(200, 225, 245, ${m.alpha})`
      ctx.beginPath()
      ctx.arc(m.x, m.y, m.r, 0, Math.PI * 2)
      ctx.fill()
    }

    // Vapor condensation tracks
    ctx.save()
    ctx.globalCompositeOperation = 'screen'
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'

    for (const t of tracks) {
      const count = Math.max(2, Math.floor(t.pts.length * t.reveal))
      const alpha = Math.max(0, t.life * 0.88)
      const blurWidth = t.width * (1 + (1 - t.life) * 2.2)

      // Soft outer vapor halo
      ctx.strokeStyle = `rgba(145, 210, 255, ${alpha * 0.35})`
      ctx.lineWidth = blurWidth * 2.2
      ctx.beginPath()
      ctx.moveTo(t.pts[0].x, t.pts[0].y)
      for (let i = 1; i < count; i++) {
        ctx.lineTo(t.pts[i].x, t.pts[i].y)
      }
      ctx.stroke()

      // Crisp inner condensation core
      ctx.strokeStyle = `rgba(235, 248, 255, ${alpha})`
      ctx.lineWidth = t.width
      ctx.stroke()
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
  for (let i = 0; i < 10; i++) spawnTrack()
  schedule(frame)
})()
