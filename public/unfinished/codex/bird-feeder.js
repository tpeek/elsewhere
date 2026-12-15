import { schedule } from '../../scenes/clock.js'
;(() => {
  'use strict'
  const canvas = document.getElementById('scene')
  const ctx = canvas.getContext('2d')
  const backdrop = document.createElement('canvas')
  const bg = backdrop.getContext('2d')
  const W = 1200,
    H = 760
  let width = 0,
    height = 0,
    scale = 1,
    offsetX = 0,
    offsetY = 0
  let seed = 741
  function random() {
    seed = (seed * 1664525 + 1013904223) >>> 0
    return seed / 4294967296
  }
  function ellipse(c, x, y, rx, ry, color, angle = 0) {
    c.fillStyle = color
    c.beginPath()
    c.ellipse(x, y, rx, ry, angle, 0, Math.PI * 2)
    c.fill()
  }
  function polygon(c, points, color) {
    c.fillStyle = color
    c.beginPath()
    points.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)))
    c.closePath()
    c.fill()
  }
  function gradient(c, x, y, x2, y2, stops) {
    const g = c.createLinearGradient(x, y, x2, y2)
    stops.forEach(([p, color]) => g.addColorStop(p, color))
    return g
  }
  function leaf(c, x, y, size, angle, color) {
    c.save()
    c.translate(x, y)
    c.rotate(angle)
    c.fillStyle = color
    c.beginPath()
    c.moveTo(0, 0)
    c.quadraticCurveTo(size * 0.35, -size * 0.48, size, 0)
    c.quadraticCurveTo(size * 0.4, size * 0.4, 0, 0)
    c.fill()
    c.restore()
  }
  function paintBackground() {
    seed = 741
    bg.fillStyle = gradient(bg, 0, 0, 0, H, [
      [0, '#b4c99b'],
      [0.46, '#819d70'],
      [1, '#354f3d'],
    ])
    bg.fillRect(0, 0, W, H)
    const light = bg.createRadialGradient(810, 100, 8, 810, 100, 650)
    light.addColorStop(0, 'rgba(255,235,171,.82)')
    light.addColorStop(0.5, 'rgba(226,219,153,.23)')
    light.addColorStop(1, 'rgba(226,219,153,0)')
    bg.fillStyle = light
    bg.fillRect(0, 0, W, H)
    // Distant trunks and soft, overlapping crowns.
    for (let i = 0; i < 45; i++) {
      const x = random() * W,
        y = 210 + random() * 140,
        w = 4 + random() * 14
      polygon(
        bg,
        [
          [x, y],
          [x + w, y],
          [x + w * 2, 650],
          [x - w, 650],
        ],
        'rgba(67,91,64,.19)',
      )
    }
    const foliage = ['#74966c', '#8aa67a', '#a4b589', '#638663', '#b5c393']
    for (let i = 0; i < 650; i++) {
      const x = random() * W,
        y = random() * H
      const r = 8 + random() * 43
      bg.globalAlpha = 0.12 + random() * 0.23
      ellipse(
        bg,
        x,
        y,
        r,
        r * (0.45 + random() * 0.5),
        foliage[Math.floor(random() * foliage.length)],
      )
    }
    bg.globalAlpha = 1
    for (let i = 0; i < 250; i++) {
      const x = random() * W,
        y = random() * H,
        r = 1 + random() * 8
      ellipse(bg, x, y, r, r, 'rgba(244,229,166,' + (0.05 + random() * 0.18) + ')')
    }
    // A branch frames the scene and supports the feeder.
    bg.lineCap = 'round'
    bg.strokeStyle = '#594934'
    bg.lineWidth = 27
    bg.beginPath()
    bg.moveTo(-35, 183)
    bg.bezierCurveTo(150, 188, 360, 111, 613, 104)
    bg.stroke()
    bg.strokeStyle = '#776447'
    bg.lineWidth = 6
    bg.beginPath()
    bg.moveTo(-35, 174)
    bg.bezierCurveTo(150, 179, 360, 105, 613, 99)
    bg.stroke()
    for (let i = 0; i < 85; i++) {
      const x = random() * 430,
        y = 172 - x * 0.16 + (random() - 0.5) * 24
      leaf(
        bg,
        x,
        y,
        13 + random() * 35,
        random() * Math.PI * 2,
        ['#4b704b', '#66845a', '#789362', '#3f6044'][Math.floor(random() * 4)],
      )
    }
    // Foreground undergrowth.
    for (let i = 0; i < 170; i++) {
      const x = random() * W,
        y = H + random() * 30,
        top = y - 12 - random() * 105
      bg.strokeStyle = '#456344'
      bg.lineWidth = 1.5
      bg.beginPath()
      bg.moveTo(x, y)
      bg.quadraticCurveTo(x - 9, top + 22, x + 4, top)
      bg.stroke()
      leaf(bg, x, top + 12, 12 + random() * 23, -2.6, '#59754c')
      leaf(bg, x, top + 25, 12 + random() * 20, -0.5, '#728456')
    }
  }
  function feeder(c) {
    // Suspension, roof, seed tray and timber posts.
    c.strokeStyle = '#5b503c'
    c.lineWidth = 3
    c.beginPath()
    c.moveTo(600, 104)
    c.lineTo(600, 249)
    c.stroke()
    c.lineWidth = 1
    c.strokeStyle = '#a79770'
    c.beginPath()
    c.moveTo(598, 106)
    c.lineTo(598, 247)
    c.stroke()
    ellipse(c, 600, 250, 6, 8, '#68553b')
    polygon(
      c,
      [
        [483, 313],
        [600, 246],
        [718, 313],
        [707, 323],
        [491, 323],
      ],
      '#4e3929',
    )
    polygon(
      c,
      [
        [481, 310],
        [600, 245],
        [719, 310],
        [606, 288],
      ],
      '#886442',
    )
    polygon(
      c,
      [
        [600, 245],
        [719, 310],
        [606, 288],
      ],
      '#a27b4f',
    )
    c.strokeStyle = 'rgba(62,42,29,.45)'
    c.lineWidth = 2
    for (let i = 1; i < 5; i++) {
      const t = i / 5
      c.beginPath()
      c.moveTo(600 - 119 * t, 245 + 65 * t)
      c.lineTo(606 - 2 * t, 288 + 22 * t)
      c.stroke()
    }
    for (const x of [506, 682]) {
      c.fillStyle = gradient(c, x, 0, x + 12, 0, [
        [0, '#65472f'],
        [0.48, '#ac8052'],
        [1, '#62442c'],
      ])
      c.fillRect(x, 318, 12, 124)
    }
    polygon(
      c,
      [
        [485, 437],
        [707, 437],
        [719, 449],
        [495, 451],
      ],
      '#b68c58',
    )
    polygon(
      c,
      [
        [495, 451],
        [719, 449],
        [711, 467],
        [502, 469],
      ],
      '#775338',
    )
    ellipse(c, 594, 440, 90, 5, '#927247')
    let s = 19
    for (let i = 0; i < 100; i++) {
      s = (s * 1664525 + 1013904223) >>> 0
      const x = 507 + (s / 4294967296) * 184
      s = (s * 1664525 + 1013904223) >>> 0
      const y = 437 + (s / 4294967296) * 7
      ellipse(c, x, y, 1.8, 0.8, i % 3 ? '#d3ae72' : '#6d5133', i)
    }
    c.strokeStyle = '#68492f'
    c.lineWidth = 6
    c.lineCap = 'round'
    c.beginPath()
    c.moveTo(471, 467)
    c.lineTo(738, 467)
    c.stroke()
    c.strokeStyle = '#a78356'
    c.lineWidth = 1.5
    c.beginPath()
    c.moveTo(472, 464)
    c.lineTo(737, 464)
    c.stroke()
  }
  const birds = [
    { phase: 0, side: -1, slot: 530, coat: '#896342' },
    { phase: 4.1, side: 1, slot: 662, coat: '#76664e' },
    { phase: 8.4, side: -1, slot: 575, coat: '#99744e' },
  ]
  function bird(c, x, y, dir, flight, t, coat) {
    c.save()
    c.translate(x, y)
    c.scale(dir, 1)
    // Tail and feet.
    polygon(
      c,
      [
        [-17, -2],
        [-38, -9],
        [-32, 1],
        [-39, 4],
        [-14, 7],
      ],
      '#594332',
    )
    if (!flight) {
      c.strokeStyle = '#69503c'
      c.lineWidth = 1.8
      for (const fx of [-6, 5]) {
        c.beginPath()
        c.moveTo(fx, 9)
        c.lineTo(fx - 2, 17)
        c.lineTo(fx + 3, 17)
        c.stroke()
      }
    }
    ellipse(c, 0, 0, 21, 13, coat, -0.15)
    ellipse(c, 5, 5, 14, 8, '#c4aa80', -0.12)
    ellipse(c, 15, -8, 11, 11, '#6b5139')
    ellipse(c, 17, -6, 7, 6, '#aa8a63')
    polygon(
      c,
      [
        [24, -8],
        [33, -5],
        [24, -3],
      ],
      '#534333',
    )
    ellipse(c, 20, -10, 2.1, 2.1, '#241e17')
    ellipse(c, 20.5, -10.7, 0.65, 0.65, '#fff3cf')
    c.save()
    c.translate(-5, -3)
    if (flight) c.rotate(Math.sin(t * 36) * 0.95 - 0.35)
    ellipse(c, -7, 1, 17, 7, '#574230', -0.25)
    ellipse(c, -7, -1, 13, 4, '#886644', -0.25)
    c.strokeStyle = '#bd9764'
    c.lineWidth = 1.5
    for (let i = 0; i < 3; i++) {
      c.beginPath()
      c.moveTo(-17 + i * 5, 2)
      c.lineTo(-12 + i * 5, -2)
      c.stroke()
    }
    c.restore()
    c.restore()
  }
  function smooth(x) {
    return x * x * (3 - 2 * x)
  }
  function drawBird(b, t) {
    const cycle = 14,
      p = (t + b.phase) % cycle
    const side = b.side,
      start = side < 0 ? -65 : W + 65
    const target = b.slot,
      perchY = 450
    let x = target,
      y = perchY,
      flight = false,
      dir
    if (p < 3.2 || p > 10.6) {
      flight = true
      const arriving = p < 3.2
      const u = arriving ? smooth(p / 3.2) : smooth((p - 10.6) / (cycle - 10.6))
      const from = arriving ? start : target,
        to = arriving ? target : start
      x = from + (to - from) * u
      y =
        (arriving ? 300 : perchY) +
        ((arriving ? perchY : 300) - (arriving ? 300 : perchY)) * u -
        Math.sin(Math.PI * u) * 85 +
        Math.sin(t * 9) * 3 * Math.sin(Math.PI * u)
      dir = arriving ? (side < 0 ? 1 : -1) : side < 0 ? -1 : 1
    } else {
      // Brief feeding dips, with long quiet intervals.
      const dip = Math.pow(Math.max(0, Math.sin((p - 3.2) * 3.1)), 12)
      y += dip * 5
      dir = Math.sin(p * 1.7) > 0 ? 1 : -1
    }
    bird(ctx, x, y, dir, flight, t + b.phase, b.coat)
  }
  function resize() {
    width = window.innerWidth
    height = window.innerHeight
    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    canvas.width = Math.round(width * dpr)
    canvas.height = Math.round(height * dpr)
    scale = Math.max(width / W, height / H)
    offsetX = (width - W * scale) / 2
    offsetY = (height - H * scale) / 2
    backdrop.width = W
    backdrop.height = H
    paintBackground()
  }
  let elapsed = 0
  function render(ms) {
    elapsed = ms / 1000
    const dpr = canvas.width / width
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.fillStyle = '#526b49'
    ctx.fillRect(0, 0, width, height)
    ctx.translate(offsetX, offsetY)
    ctx.scale(scale, scale)
    ctx.drawImage(backdrop, 0, 0)
    feeder(ctx)
    birds.forEach((b) => drawBird(b, elapsed))
    for (let i = 0; i < 35; i++) {
      const x = ((i * 137.51 + elapsed * (3 + (i % 4))) % (W + 30)) - 15
      const y = (i * 83.7 + Math.sin(elapsed * 0.5 + i) * 14 + H) % H
      ellipse(ctx, x, y, 1.3, 1.3, 'rgba(255,232,164,.55)')
    }
    schedule(render)
  }
  window.addEventListener('resize', () => {
    resize()
    schedule(render)
  })
  resize()
  schedule(render)
})()
