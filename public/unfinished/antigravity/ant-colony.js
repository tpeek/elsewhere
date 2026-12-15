import { schedule } from '../../scenes/clock.js'
;(() => {
  'use strict'

  const canvas = document.getElementById('scene')
  const ctx = canvas.getContext('2d')

  let width = 0
  let height = 0
  let dpr = 1
  let lastTime = 0

  // Normalized tunnel graph nodes (x in [0,1], y in [0,1])
  const nodes = [
    { x: 0.14, y: 0.23 }, // 0 surface left
    { x: 0.5, y: 0.21 }, // 1 mound entrance
    { x: 0.86, y: 0.23 }, // 2 surface right
    { x: 0.48, y: 0.34 }, // 3 upper junction
    { x: 0.31, y: 0.44 }, // 4 food chamber
    { x: 0.68, y: 0.46 }, // 5 mid-right hub
    { x: 0.5, y: 0.6 }, // 6 central chamber
    { x: 0.27, y: 0.72 }, // 7 lower-left gallery
    { x: 0.54, y: 0.8 }, // 8 queen chamber
    { x: 0.77, y: 0.7 }, // 9 lower-right storage
  ]

  const edges = [
    [0, 1],
    [1, 2],
    [1, 3],
    [3, 4],
    [3, 5],
    [4, 6],
    [5, 6],
    [6, 7],
    [6, 8],
    [5, 9],
    [8, 9],
    [7, 8],
  ]

  const adj = nodes.map(() => [])
  for (const [a, b] of edges) {
    adj[a].push(b)
    adj[b].push(a)
  }

  const chambers = [
    { node: 4, rx: 44, ry: 24 },
    { node: 6, rx: 48, ry: 26 },
    { node: 8, rx: 62, ry: 28 },
    { node: 9, rx: 42, ry: 22 },
  ]

  const ants = []
  const pebbles = []

  function rand(min, max) {
    return min + Math.random() * (max - min)
  }

  function initColony() {
    pebbles.length = 0
    for (let i = 0; i < 95; i++) {
      pebbles.push({
        x: Math.random(),
        y: rand(0.27, 0.97),
        r: rand(1.5, 4.5),
        alpha: rand(0.14, 0.32),
      })
    }

    ants.length = 0
    for (let i = 0; i < 48; i++) {
      const from = Math.floor(Math.random() * nodes.length)
      const neighbors = adj[from]
      const to = neighbors[Math.floor(Math.random() * neighbors.length)]
      ants.push({
        from,
        to,
        t: Math.random(),
        speed: rand(0.28, 0.52),
        carrying: Math.random() < 0.35,
        lane: rand(-4, 4),
        legPhase: rand(0, Math.PI * 2),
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
    for (const a of ants) {
      a.legPhase += dt * 24
      a.t += a.speed * dt
      if (a.t >= 1) {
        a.t -= 1
        const prev = a.from
        a.from = a.to
        const opts = adj[a.from]
        const filtered = opts.length > 1 ? opts.filter((n) => n !== prev) : opts
        a.to = filtered[Math.floor(Math.random() * filtered.length)]

        // Pick up or drop off crumbs at food/surface/storage nodes
        if (a.from === 0 || a.from === 2) a.carrying = true
        if (a.from === 4 || a.from === 9) a.carrying = false
      }
    }
  }

  function render() {
    const surfaceY = height * 0.23

    // Morning sky above ground
    const sky = ctx.createLinearGradient(0, 0, 0, surfaceY)
    sky.addColorStop(0, '#4f7a9e')
    sky.addColorStop(1, '#a9c5c9')
    ctx.fillStyle = sky
    ctx.fillRect(0, 0, width, surfaceY)

    // Subterranean soil layers
    const soil = ctx.createLinearGradient(0, surfaceY, 0, height)
    soil.addColorStop(0, '#5c402c')
    soil.addColorStop(0.25, '#473020')
    soil.addColorStop(0.7, '#332217')
    soil.addColorStop(1, '#22160f')
    ctx.fillStyle = soil
    ctx.fillRect(0, surfaceY, width, height - surfaceY)

    // Ant hill mound
    ctx.fillStyle = '#664832'
    ctx.beginPath()
    ctx.moveTo(width * 0.42, surfaceY + 2)
    ctx.quadraticCurveTo(width * 0.5, surfaceY - 28, width * 0.58, surfaceY + 2)
    ctx.closePath()
    ctx.fill()

    // Grassy surface strip
    ctx.fillStyle = '#48703c'
    ctx.fillRect(0, surfaceY - 4, width, 9)

    // Soil pebbles
    for (const p of pebbles) {
      ctx.fillStyle = `rgba(20, 12, 8, ${p.alpha})`
      ctx.beginPath()
      ctx.arc(p.x * width, p.y * height, p.r, 0, Math.PI * 2)
      ctx.fill()
    }

    // Carve tunnels
    ctx.lineCap = 'round'
    ctx.strokeStyle = '#261911'
    ctx.lineWidth = 22
    for (const [a, b] of edges) {
      if (a <= 2 && b <= 2) continue // surface walk
      ctx.beginPath()
      ctx.moveTo(nodes[a].x * width, nodes[a].y * height)
      ctx.lineTo(nodes[b].x * width, nodes[b].y * height)
      ctx.stroke()
    }

    ctx.strokeStyle = '#180f0a'
    ctx.lineWidth = 15
    for (const [a, b] of edges) {
      if (a <= 2 && b <= 2) continue
      ctx.beginPath()
      ctx.moveTo(nodes[a].x * width, nodes[a].y * height)
      ctx.lineTo(nodes[b].x * width, nodes[b].y * height)
      ctx.stroke()
    }

    // Carve chambers
    for (const ch of chambers) {
      const cx = nodes[ch.node].x * width
      const cy = nodes[ch.node].y * height
      ctx.fillStyle = '#261911'
      ctx.beginPath()
      ctx.ellipse(cx, cy, ch.rx + 4, ch.ry + 4, 0, 0, Math.PI * 2)
      ctx.fill()

      ctx.fillStyle = '#170e09'
      ctx.beginPath()
      ctx.ellipse(cx, cy, ch.rx, ch.ry, 0, 0, Math.PI * 2)
      ctx.fill()
    }

    // Tiny stored food crumbs in food chambers
    for (const chIdx of [4, 9]) {
      const cx = nodes[chIdx].x * width
      const cy = nodes[chIdx].y * height
      ctx.fillStyle = '#d9b462'
      for (let i = -3; i <= 3; i++) {
        ctx.beginPath()
        ctx.arc(cx + i * 7, cy + 12 + (i % 2) * 3, 2.5, 0, Math.PI * 2)
        ctx.fill()
      }
    }

    // Draw queen in chamber 8
    const qx = nodes[8].x * width
    const qy = nodes[8].y * height + 2
    ctx.fillStyle = '#7a2c1c'
    ctx.beginPath()
    ctx.ellipse(qx - 8, qy, 8, 5.5, 0, 0, Math.PI * 2)
    ctx.ellipse(qx + 2, qy, 5, 3.8, 0, 0, Math.PI * 2)
    ctx.arc(qx + 8, qy, 3.2, 0, Math.PI * 2)
    ctx.fill()

    // Draw ants
    for (const a of ants) {
      const n1 = nodes[a.from]
      const n2 = nodes[a.to]
      const x1 = n1.x * width
      const y1 = n1.y * height
      const x2 = n2.x * width
      const y2 = n2.y * height

      const ang = Math.atan2(y2 - y1, x2 - x1)
      const ax = x1 + (x2 - x1) * a.t - Math.sin(ang) * a.lane
      const ay = y1 + (y2 - y1) * a.t + Math.cos(ang) * a.lane

      ctx.save()
      ctx.translate(ax, ay)
      ctx.rotate(ang)

      // Legs
      ctx.strokeStyle = '#8a422c'
      ctx.lineWidth = 1
      const legSwing = Math.sin(a.legPhase) * 1.4
      ctx.beginPath()
      ctx.moveTo(-2, -3)
      ctx.lineTo(-2 + legSwing, -5)
      ctx.moveTo(0, -3)
      ctx.lineTo(0 - legSwing, -5)
      ctx.moveTo(-2, 3)
      ctx.lineTo(-2 - legSwing, 5)
      ctx.moveTo(0, 3)
      ctx.lineTo(0 + legSwing, 5)
      ctx.stroke()

      // Body segments
      ctx.fillStyle = '#9e4830'
      ctx.beginPath()
      ctx.ellipse(-4, 0, 2.8, 1.9, 0, 0, Math.PI * 2)
      ctx.ellipse(0, 0, 2.0, 1.4, 0, 0, Math.PI * 2)
      ctx.arc(3.2, 0, 1.5, 0, Math.PI * 2)
      ctx.fill()

      if (a.carrying) {
        ctx.fillStyle = '#e6c36e'
        ctx.beginPath()
        ctx.arc(5.5, 0, 1.8, 0, Math.PI * 2)
        ctx.fill()
      }

      ctx.restore()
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
  initColony()
  schedule(frame)
})()
