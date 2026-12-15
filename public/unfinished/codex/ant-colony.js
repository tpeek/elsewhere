import { mount } from '../../scenes/codex/ambient.js'
mount(({ W, H, random, ellipse, poly, linear, layer }) => {
  const r = random(609)
  const nodes = [
    [170, 215],
    [350, 240],
    [515, 310],
    [700, 400],
    [940, 430],
    [820, 570],
    [560, 590],
    [360, 470],
    [180, 385],
  ]
  const links = [
    [0, 1],
    [1, 2],
    [2, 3],
    [3, 4],
    [3, 5],
    [5, 6],
    [6, 7],
    [7, 2],
    [7, 8],
    [8, 0],
  ]
  const soil = layer((c) => {
    c.fillStyle = linear(c, 0, 180, 0, H, [
      [0, '#795b3c'],
      [0.5, '#63442e'],
      [1, '#382c23'],
    ])
    c.fillRect(0, 0, W, H)
    for (let i = 0; i < 1800; i++) {
      const x = r() * W,
        y = 190 + r() * 570
      ellipse(
        c,
        x,
        y,
        1 + r() * 4,
        1 + r() * 2,
        r() > 0.5 ? 'rgba(201,155,98,.18)' : 'rgba(44,31,23,.22)',
      )
    }
    for (const [a, b] of links) {
      const [x, y] = nodes[a],
        [X, Y] = nodes[b]
      c.lineCap = 'round'
      c.strokeStyle = '#463325'
      c.lineWidth = 32
      c.beginPath()
      c.moveTo(x, y)
      c.quadraticCurveTo((x + X) / 2 + 12, (y + Y) / 2 - 12, X, Y)
      c.stroke()
      c.strokeStyle = '#94704b'
      c.lineWidth = 23
      c.stroke()
    }
    for (let i = 0; i < nodes.length; i++) {
      const [x, y] = nodes[i]
      ellipse(c, x, y, 48, 28, '#493527')
      ellipse(c, x, y - 2, 43, 24, '#95704a')
      if (i % 3 === 0)
        for (let j = 0; j < 9; j++)
          ellipse(c, x - 24 + r() * 48, y + r() * 12, 5, 2, '#d1b27d', r())
    }
    c.fillStyle = linear(c, 0, 0, 0, 200, [
      [0, '#98b8a1'],
      [1, '#c5bc87'],
    ])
    c.fillRect(0, 0, W, 192)
    poly(
      c,
      [
        [0, 173],
        [170, 160],
        [360, 174],
        [600, 157],
        [850, 172],
        [1050, 159],
        [W, 169],
        [W, 205],
        [0, 205],
      ],
      '#607044',
    )
    for (let i = 0; i < 240; i++) {
      const x = r() * W,
        y = 174 + r() * 23
      c.strokeStyle = r() > 0.5 ? '#6e854e' : '#87945c'
      c.lineWidth = 2
      c.beginPath()
      c.moveTo(x, y)
      c.lineTo(x - 5 + r() * 10, y - 8 - r() * 18)
      c.stroke()
    }
    for (let i = 0; i < 25; i++)
      ellipse(c, 110 + r() * 140, 198 + r() * 13, 4, 2, '#d4a35a', r() * 3)
  })
  const ants = Array.from({ length: 52 }, (_, i) => ({
    route: i % 3,
    phase: r(),
    speed: 0.035 + r() * 0.025,
  }))
  const routes = [
    [0, 1, 2, 3, 4, 3, 2, 1, 0],
    [0, 1, 2, 7, 6, 5, 3, 2, 1, 0],
    [0, 8, 7, 6, 5, 3, 2, 7, 8, 0],
  ]
  function ant(c, x, y, angle, t) {
    c.save()
    c.translate(x, y)
    c.rotate(angle)
    c.strokeStyle = '#3c271e'
    c.lineWidth = 1.2
    for (let j = -1; j <= 1; j++) {
      const wig = Math.sin(t * 19 + j * 2) * 2
      c.beginPath()
      c.moveTo(j * 3, 0)
      c.lineTo(j * 5 - 3, -5 - wig)
      c.moveTo(j * 3, 0)
      c.lineTo(j * 5 - 3, 5 + wig)
      c.stroke()
    }
    ellipse(c, -6, 0, 5, 3, '#42291e')
    ellipse(c, 0, 0, 3, 2.5, '#59301d')
    ellipse(c, 4, 0, 3.4, 3, '#42291e')
    c.beginPath()
    c.moveTo(6, 0)
    c.lineTo(10, -4)
    c.moveTo(6, 0)
    c.lineTo(10, 4)
    c.stroke()
    c.restore()
  }
  return (c, t) => {
    c.drawImage(soil, 0, 0)
    for (const a of ants) {
      const route = routes[a.route],
        p = ((a.phase + t * a.speed) % 1) * (route.length - 1),
        i = Math.floor(p),
        u = p - i
      const [x, y] = nodes[route[i]],
        [X, Y] = nodes[route[i + 1]]
      ant(c, x + (X - x) * u, y + (Y - y) * u, Math.atan2(Y - y, X - x), t + a.phase)
    }
  }
})
