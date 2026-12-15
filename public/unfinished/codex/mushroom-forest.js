import { mount } from '../../scenes/codex/ambient.js'
mount(({ W, H, random, ellipse, poly, linear, glow, layer }) => {
  const r = random(729)
  const forest = layer((c) => {
    c.fillStyle = linear(c, 0, 0, 0, H, [
      [0, '#233c42'],
      [0.55, '#426253'],
      [1, '#273c31'],
    ])
    c.fillRect(0, 0, W, H)
    glow(c, 630, 200, 420, 'rgba(162,194,131,.34)')
    for (let i = 0; i < 45; i++) {
      const x = r() * W,
        w = 4 + r() * 13
      poly(
        c,
        [
          [x - w, 650],
          [x - 20, -10],
          [x + w, -10],
          [x + w * 2, 650],
        ],
        'rgba(29,51,44,.42)',
      )
    }
    function mushroom(x, y, s, col) {
      c.save()
      c.translate(x, y)
      c.scale(s, s)
      c.fillStyle = linear(c, -12, 0, 16, 0, [
        [0, '#8e8c6c'],
        [0.55, '#d6c8a0'],
        [1, '#877e5f'],
      ])
      c.beginPath()
      c.moveTo(-10, 0)
      c.quadraticCurveTo(-5, -40, -8, -78)
      c.lineTo(9, -78)
      c.quadraticCurveTo(6, -35, 15, 0)
      c.closePath()
      c.fill()
      ellipse(c, 0, -78, 48, 10, '#b4a786')
      c.fillStyle = col
      c.beginPath()
      c.moveTo(-49, -79)
      c.bezierCurveTo(-40, -125, -13, -139, 4, -137)
      c.bezierCurveTo(30, -135, 43, -102, 49, -79)
      c.quadraticCurveTo(0, -67, -49, -79)
      c.fill()
      for (let j = 0; j < 12; j++) {
        const a = r() * Math.PI * 2,
          rad = r() * 30
        ellipse(
          c,
          Math.cos(a) * rad,
          -103 + Math.sin(a) * rad * 0.55,
          2 + r() * 4,
          2 + r() * 2,
          'rgba(242,207,151,.48)',
        )
      }
      c.restore()
    }
    for (let i = 0; i < 45; i++)
      mushroom(r() * W, 520 + r() * 90, 0.35 + r() * 0.55, ['#9b6d4a', '#b08558'][i % 2])
    for (const [x, y, s, col] of [
      [90, 710, 2.2, '#9d6145'],
      [270, 690, 1.4, '#ba8254'],
      [875, 700, 2.5, '#a96e4d'],
      [1080, 735, 1.65, '#c18c5b'],
      [515, 727, 1.15, '#ae7753'],
    ])
      mushroom(x, y, s, col)
    for (let i = 0; i < 240; i++)
      ellipse(c, r() * W, 690 + r() * 70, 3 + r() * 10, 2 + r() * 4, 'rgba(87,115,69,.45)')
  })
  const spores = Array.from({ length: 140 }, () => ({
    x: r() * W,
    y: r() * H,
    p: r() * 6.28,
    s: 4 + r() * 12,
  }))
  return (c, t) => {
    c.drawImage(forest, 0, 0)
    for (const a of spores) {
      const y = H - ((a.y + t * a.s) % H),
        x = a.x + Math.sin(t * 0.5 + a.p) * 15
      const alpha = 0.25 + 0.18 * Math.sin(t * 1.2 + a.p)
      ellipse(c, x, y, 1.5, 1.5, 'rgba(213,225,159,' + alpha + ')')
    }
  }
})
