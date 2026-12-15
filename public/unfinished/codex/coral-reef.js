import { mount } from '../../scenes/codex/ambient.js'
mount(({ W, H, random, ellipse, poly, linear, glow, layer }) => {
  const r = random(571)
  const reef = layer((c) => {
    c.fillStyle = linear(c, 0, 0, 0, H, [
      [0, '#55b8bf'],
      [0.45, '#167a91'],
      [1, '#164856'],
    ])
    c.fillRect(0, 0, W, H)
    glow(c, 480, -40, 650, 'rgba(187,238,214,.42)')
    for (let i = 0; i < 13; i++) {
      const x = r() * W
      poly(
        c,
        [
          [x, -10],
          [x + 15, -10],
          [x + 200, 560],
          [x + 115, 560],
        ],
        'rgba(190,238,217,.035)',
      )
    }
    c.fillStyle = '#38636a'
    c.beginPath()
    c.moveTo(0, 600)
    for (let x = 0; x <= W; x += 25) c.lineTo(x, 590 + Math.sin(x * 0.012) * 27 + r() * 15)
    c.lineTo(W, H)
    c.lineTo(0, H)
    c.fill()
    for (let i = 0; i < 210; i++)
      ellipse(c, r() * W, 630 + r() * 130, 4 + r() * 23, 2 + r() * 9, 'rgba(137,151,119,.2)')
    function branch(x, y, len, angle, depth, col) {
      if (depth === 0) return
      const X = x + Math.sin(angle) * len,
        Y = y - Math.cos(angle) * len
      c.strokeStyle = col
      c.lineWidth = depth * 2.7
      c.lineCap = 'round'
      c.beginPath()
      c.moveTo(x, y)
      c.quadraticCurveTo(x, Y, X, Y)
      c.stroke()
      branch(X, Y, len * 0.72, angle - 0.47 - r() * 0.2, depth - 1, col)
      branch(X, Y, len * 0.72, angle + 0.47 + r() * 0.2, depth - 1, col)
    }
    for (const [x, y, col] of [
      [90, 680, '#d17a69'],
      [235, 705, '#c39455'],
      [940, 685, '#a478a1'],
      [1100, 705, '#dc8571'],
    ])
      branch(x, y, 40 + r() * 13, (r() - 0.5) * 0.3, 5, col)
    for (let i = 0; i < 60; i++) {
      const x = r() * W,
        y = 670 + r() * 70
      ellipse(c, x, y, 8 + r() * 18, 4 + r() * 10, ['#648c74', '#b17c68', '#799180'][i % 3])
    }
  })
  const fish = Array.from({ length: 18 }, (_, i) => ({
    x: r() * W,
    y: 170 + r() * 340,
    s: 0.55 + r() * 0.8,
    p: r() * 6.28,
    dir: i % 2 ? 1 : -1,
  }))
  const bubbles = Array.from({ length: 55 }, () => ({
    x: r() * W,
    y: r() * H,
    s: 14 + r() * 32,
    r: 1 + r() * 4,
  }))
  return (c, t) => {
    c.drawImage(reef, 0, 0)
    for (const f of fish) {
      const x = ((((f.x + t * 32 * f.dir + W + 80) % (W + 160)) + (W + 160)) % (W + 160)) - 80
      const y = f.y + Math.sin(t * 0.9 + f.p) * 12
      c.save()
      c.translate(x, y)
      c.scale(f.dir * f.s, f.s)
      poly(
        c,
        [
          [-15, 0],
          [-30, -11 + Math.sin(t * 8) * 3],
          [-28, 11 + Math.sin(t * 8) * 3],
        ],
        '#e39b4d',
      )
      ellipse(c, 0, 0, 19, 10, '#ec9d4c')
      ellipse(c, 5, -1, 11, 8, '#f2bd72')
      ellipse(c, 13, -3, 2, 2, '#283a37')
      c.restore()
    }
    for (const b of bubbles) {
      const y = H - ((b.y + t * b.s) % H),
        x = b.x + Math.sin(y * 0.025) * 6
      c.strokeStyle = 'rgba(204,238,232,.45)'
      c.lineWidth = 1
      c.beginPath()
      c.arc(x, y, b.r, 0, Math.PI * 2)
      c.stroke()
    }
  }
})
