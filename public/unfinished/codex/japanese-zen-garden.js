import { mount } from '../../scenes/codex/ambient.js'
mount(({ W, H, random, ellipse, poly, linear, glow, layer }) => {
  const r = random(658)
  const garden = layer((c) => {
    c.fillStyle = linear(c, 0, 0, W, H, [
      [0, '#c9b892'],
      [0.5, '#b8a57e'],
      [1, '#9e8b66'],
    ])
    c.fillRect(0, 0, W, H)
    for (let i = 0; i < 2400; i++)
      ellipse(c, r() * W, r() * H, 0.7 + r() * 1.3, 0.5 + r(), 'rgba(100,81,53,.18)')
    // Parallel rake marks bend around the stones.
    const stones = [
      [280, 340, 65, 34],
      [370, 378, 38, 22],
      [800, 475, 86, 44],
      [908, 510, 42, 23],
    ]
    for (let y = 20; y < H; y += 10) {
      c.beginPath()
      for (let x = 0; x <= W; x += 5) {
        let yy = y + Math.sin(x * 0.008) * 6
        for (const [sx, sy, rx, ry] of stones) {
          const dx = (x - sx) / (rx * 1.7),
            dy = (y - sy) / (ry * 2.3)
          yy += Math.sign(dy) * ry * 0.75 * Math.exp(-dx * dx - dy * dy)
        }
        if (!x) c.moveTo(x, yy)
        else c.lineTo(x, yy)
      }
      c.strokeStyle = 'rgba(108,91,60,.3)'
      c.lineWidth = 1.5
      c.stroke()
    }
    for (const [x, y, rx, ry] of stones) {
      ellipse(c, x + 7, y + 9, rx, ry * 0.65, 'rgba(77,67,47,.32)')
      poly(
        c,
        [
          [x - rx, y],
          [x - rx * 0.65, y - ry * 0.7],
          [x - rx * 0.2, y - ry],
          [x + rx * 0.6, y - ry * 0.7],
          [x + rx, y],
          [x + rx * 0.5, y + ry * 0.4],
          [x - rx * 0.6, y + ry * 0.4],
        ],
        '#62675b',
      )
      poly(
        c,
        [
          [x - rx, y],
          [x - rx * 0.65, y - ry * 0.7],
          [x - rx * 0.2, y - ry],
          [x + rx * 0.6, y - ry * 0.7],
          [x, y - ry * 0.1],
        ],
        '#858675',
      )
    }
    glow(c, 50, 20, 420, 'rgba(255,223,153,.22)')
  })
  const petals = Array.from({ length: 45 }, () => ({
    x: r() * W,
    y: r() * H,
    p: r() * 6.28,
    s: 4 + r() * 9,
  }))
  return (c, t) => {
    c.drawImage(garden, 0, 0)
    for (const p of petals) {
      const x = (p.x + t * p.s) % W,
        y = (p.y + t * p.s * 0.35 + Math.sin(t * 0.8 + p.p) * 12 + H) % H
      ellipse(c, x, y, 3.8, 1.7, '#dca39b', t * 0.6 + p.p)
    }
  }
})
