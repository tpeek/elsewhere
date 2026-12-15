import { mount } from '../../scenes/codex/ambient.js'
mount(({ W, H, random, ellipse, poly, linear, glow, layer }) => {
  const r = random(330)
  const cabin = layer((c) => {
    c.fillStyle = linear(c, 0, 0, 0, H, [
      [0, '#829ab1'],
      [0.5, '#c1c7c4'],
      [1, '#e2d4bc'],
    ])
    c.fillRect(0, 0, W, H)
    glow(c, 870, 180, 190, 'rgba(255,223,178,.5)')
    for (let d = 0; d < 3; d++) {
      const pts = [[0, H]],
        base = 270 + d * 77
      for (let x = 0; x <= W; x += 45 + r() * 35) {
        const y = base + Math.sin(x * 0.014 + d * 2) * 35 - r() * (100 - d * 20)
        pts.push([x, y])
      }
      pts.push([W, base], [W, H])
      poly(c, pts, ['#8a9ca6', '#748b94', '#59757c'][d])
      for (let i = 1; i < pts.length - 3; i++) {
        const [x, y] = pts[i],
          next = pts[i + 1]
        poly(
          c,
          [
            [x, y],
            [next[0], next[1]],
            [x + 22, y + 32],
            [x + 7, y + 21],
          ],
          ['#d8d9ce', '#bdc8c1', '#a6b9b4'][d],
        )
      }
    }
    for (let i = 0; i < 230; i++) {
      const x = r() * W,
        y = 450 + r() * 150,
        s = 8 + r() * 28
      poly(
        c,
        [
          [x, y - s],
          [x - s * 0.35, y],
          [x + s * 0.35, y],
        ],
        '#405d5b',
      )
      poly(
        c,
        [
          [x, y - s],
          [x - s * 0.2, y - s * 0.5],
          [x + s * 0.13, y - s * 0.56],
        ],
        '#a6bbb1',
      )
    }
    c.fillStyle = '#554032'
    c.fillRect(0, 0, W, 19)
    c.fillRect(0, 0, 29, H)
    c.fillRect(W - 29, 0, 29, H)
    c.fillStyle = '#674b35'
    c.fillRect(590, 0, 15, 625)
    c.fillRect(22, 390, 1156, 10)
    c.fillStyle = linear(c, 0, 615, 0, H, [
      [0, '#aa7950'],
      [0.16, '#795034'],
      [1, '#453326'],
    ])
    c.fillRect(0, 615, W, 145)
    c.fillStyle = '#bd8e60'
    c.fillRect(0, 615, W, 5)
    for (let i = 0; i < 35; i++) {
      const y = 634 + r() * 120
      c.strokeStyle = 'rgba(66,40,24,.16)'
      c.lineWidth = 1
      c.beginPath()
      c.moveTo(0, y)
      c.quadraticCurveTo(600, y + 8, W, y)
      c.stroke()
    }
    // A small lantern on the sill.
    glow(c, 1025, 600, 115, 'rgba(255,168,62,.34)')
    c.fillStyle = '#574333'
    c.fillRect(1000, 607, 50, 8)
    c.fillRect(1006, 556, 5, 51)
    c.fillRect(1039, 556, 5, 51)
    c.fillStyle = '#dba358'
    c.fillRect(1011, 563, 28, 40)
    poly(
      c,
      [
        [1000, 557],
        [1025, 540],
        [1050, 557],
      ],
      '#66503a',
    )
  })
  const snow = Array.from({ length: 180 }, () => ({
    x: r() * W,
    y: r() * 610,
    s: 8 + r() * 24,
    p: r() * 6.28,
  }))
  return (c, t) => {
    c.drawImage(cabin, 0, 0)
    c.save()
    c.beginPath()
    c.rect(30, 20, 560, 590)
    c.rect(606, 20, 564, 590)
    c.clip()
    for (const f of snow) {
      const y = (f.y + t * f.s) % 610,
        x = (f.x + Math.sin(t * 0.6 + f.p) * 18 + t * 4) % W
      ellipse(c, x, y, 1 + f.s * 0.045, 1 + f.s * 0.045, 'rgba(240,244,234,.68)')
    }
    c.restore()
    glow(c, 1025, 590, 35, 'rgba(255,193,92,' + (0.22 + 0.05 * Math.sin(t * 4)) + ')')
  }
})
