import { mount } from '../../scenes/codex/ambient.js'
mount(({ W, H, random, ellipse, poly, linear, glow, layer }) => {
  const r = random(6719)
  const hearth = layer((c) => {
    c.fillStyle = linear(c, 0, 0, 0, H, [
      [0, '#25231f'],
      [0.7, '#44382d'],
      [1, '#2a2521'],
    ])
    c.fillRect(0, 0, W, H)
    // Hand-cut masonry, with slightly uneven joints.
    for (let row = 0; row < 9; row++) {
      let x = -100 - (row % 2) * 60,
        y = row * 75
      while (x < W) {
        const w = 92 + r() * 88,
          shade = Math.floor(53 + r() * 19)
        poly(
          c,
          [
            [x + 3, y + 3],
            [x + w - 3, y + 2],
            [x + w - 1, y + 70],
            [x + 4, y + 72],
          ],
          'rgb(' + shade + ',' + (shade - 5) + ',' + (shade - 11) + ')',
        )
        c.fillStyle = 'rgba(190,165,130,.09)'
        c.fillRect(x + 8, y + 5, w - 15, 2)
        x += w
      }
    }
    c.fillStyle = '#241d17'
    c.fillRect(120, 154, 960, 43)
    c.fillStyle = linear(c, 0, 150, 0, 198, [
      [0, '#705039'],
      [0.25, '#513824'],
      [1, '#2b2119'],
    ])
    c.fillRect(105, 150, 990, 43)
    c.fillStyle = '#211c19'
    c.fillRect(220, 205, 760, 450)
    c.fillStyle = linear(c, 0, 210, 0, 640, [
      [0, '#161719'],
      [0.7, '#33201a'],
      [1, '#51291b'],
    ])
    c.fillRect(246, 220, 708, 422)
    for (let i = 0; i < 180; i++) {
      const x = 250 + r() * 700,
        y = 230 + r() * 400
      ellipse(c, x, y, 1 + r() * 6, 1 + r() * 3, 'rgba(105,69,45,.18)')
    }
    c.fillStyle = '#332923'
    c.fillRect(160, 640, 880, 30)
    c.fillStyle = linear(c, 0, 640, 0, 700, [
      [0, '#6c5543'],
      [0.3, '#4f3e31'],
      [1, '#2c241e'],
    ])
    c.fillRect(145, 642, 910, 55)
    c.fillStyle = '#2c211b'
    c.fillRect(0, 698, W, 62)
    for (let x = 0; x < W; x += 150) {
      c.fillStyle = '#453327'
      c.fillRect(x, 700, 2, 60)
    }
  })
  const sparks = Array.from({ length: 90 }, () => ({
    x: r() * 370 - 185,
    y: r(),
    speed: 0.13 + r() * 0.3,
    phase: r() * 6.28,
  }))
  const flames = Array.from({ length: 19 }, (_, i) => ({
    x: 370 + i * 26 + r() * 9,
    phase: r() * 6.28,
    rate: 2 + r() * 3,
    h: 90 + r() * 145,
  }))
  function log(c, x, y, angle, len) {
    c.save()
    c.translate(x, y)
    c.rotate(angle)
    c.fillStyle = linear(c, 0, -17, 0, 17, [
      [0, '#65402a'],
      [0.45, '#39291e'],
      [1, '#211d19'],
    ])
    c.fillRect(-len / 2, -17, len, 34)
    for (let i = 0; i < 5; i++) {
      c.strokeStyle = i % 2 ? '#805337' : '#251d18'
      c.lineWidth = 1.5
      c.beginPath()
      c.moveTo(-len / 2 + 8, -12 + i * 6)
      c.quadraticCurveTo(0, -15 + i * 6, len / 2 - 8, -12 + i * 6)
      c.stroke()
    }
    ellipse(c, len / 2, 0, 11, 17, '#8d5b37')
    ellipse(c, len / 2, 0, 6, 11, '#60402a')
    c.restore()
  }
  return (c, t) => {
    c.drawImage(hearth, 0, 0)
    glow(c, 600, 527, 450, 'rgba(255,119,34,' + (0.29 + Math.sin(t * 3.3) * 0.035) + ')')
    c.save()
    c.beginPath()
    c.rect(247, 221, 706, 420)
    c.clip()
    for (let i = 0; i < 55; i++) {
      const x = 365 + ((i * 71) % 470),
        y = 600 + ((i * 13) % 27)
      ellipse(c, x, y, 5 + (i % 7), 3, '#a74320')
      if (i % 3 === 0) ellipse(c, x, y - 1, 3, 1.5, '#f59137')
    }
    log(c, 568, 594, -0.12, 300)
    log(c, 646, 590, 0.18, 265)
    for (const f of flames) {
      const h =
        f.h * (0.75 + 0.19 * Math.sin(t * f.rate + f.phase) + 0.1 * Math.sin(t * 7 + f.phase))
      const x = f.x,
        y = 583 + Math.sin(f.phase) * 8,
        sway = Math.sin(t * 2.5 + f.phase) * 24
      c.fillStyle = linear(c, 0, y - h, 0, y, [
        [0, 'rgba(255,112,32,0)'],
        [0.2, 'rgba(255,116,27,.72)'],
        [0.62, '#ffad35'],
        [1, '#ffdd74'],
      ])
      c.beginPath()
      c.moveTo(x - 22, y)
      c.bezierCurveTo(x - 39, y - h * 0.35, x + 10 + sway, y - h * 0.68, x + sway, y - h)
      c.bezierCurveTo(x + 42 + sway, y - h * 0.57, x + 31, y - h * 0.2, x + 20, y)
      c.fill()
      c.fillStyle = 'rgba(255,225,127,.55)'
      c.beginPath()
      c.moveTo(x - 9, y)
      c.quadraticCurveTo(x - 16, y - h * 0.3, x + sway * 0.4, y - h * 0.59)
      c.quadraticCurveTo(x + 18, y - h * 0.24, x + 10, y)
      c.fill()
    }
    log(c, 600, 618, -0.07, 280)
    for (const s of sparks) {
      const p = (s.y + t * s.speed) % 1,
        x = 600 + s.x * (0.55 + p * 0.6) + Math.sin(t * 2 + s.phase + p * 7) * 20,
        y = 590 - p * 345
      ellipse(c, x, y, 1.8 * (1 - p), 3 * (1 - p), 'rgba(255,184,76,' + (1 - p) * 0.8 + ')')
    }
    c.restore()
  }
})
