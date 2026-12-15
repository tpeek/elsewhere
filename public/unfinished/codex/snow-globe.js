import { mount } from '../../scenes/codex/ambient.js'
mount(({ W, H, random, ellipse, poly, linear, glow, layer }) => {
  const r = random(581)
  const globe = layer((c) => {
    c.fillStyle = linear(c, 0, 0, W, H, [
      [0, '#b1bdb7'],
      [0.5, '#758f90'],
      [1, '#4b6466'],
    ])
    c.fillRect(0, 0, W, H)
    glow(c, 320, 10, 530, 'rgba(255,235,185,.45)')
    ellipse(c, 600, 685, 300, 30, 'rgba(34,51,48,.25)')
    c.save()
    c.beginPath()
    c.arc(600, 330, 255, 0, Math.PI * 2)
    c.clip()
    c.fillStyle = linear(c, 0, 75, 0, 590, [
      [0, '#587d9b'],
      [1, '#b7ced0'],
    ])
    c.fillRect(340, 70, 520, 520)
    poly(
      c,
      [
        [330, 430],
        [425, 305],
        [494, 366],
        [590, 275],
        [709, 377],
        [780, 315],
        [865, 430],
        [865, 590],
        [330, 590],
      ],
      '#7899a3',
    )
    poly(
      c,
      [
        [330, 459],
        [434, 385],
        [541, 420],
        [700, 377],
        [865, 454],
        [865, 590],
        [330, 590],
      ],
      '#d9e2d9',
    )
    for (let i = 0; i < 26; i++) {
      const x = 365 + r() * 470,
        y = 420 + r() * 95,
        h = 15 + r() * 35
      poly(
        c,
        [
          [x, y - h],
          [x - h * 0.35, y],
          [x + h * 0.35, y],
        ],
        '#476b65',
      )
      poly(
        c,
        [
          [x, y - h],
          [x - h * 0.23, y - h * 0.4],
          [x + h * 0.15, y - h * 0.5],
        ],
        '#b4c9c2',
      )
    }
    for (const [x, y, s] of [
      [490, 493, 1],
      [552, 511, 1.2],
      [634, 492, 0.9],
      [692, 513, 1.1],
    ]) {
      c.save()
      c.translate(x, y)
      c.scale(s, s)
      c.fillStyle = '#a47559'
      c.fillRect(-18, -28, 36, 28)
      poly(
        c,
        [
          [-24, -28],
          [0, -49],
          [24, -28],
        ],
        '#e4e4d5',
      )
      c.fillStyle = '#f0bd71'
      c.fillRect(-10, -20, 8, 9)
      c.fillRect(5, -20, 8, 9)
      c.restore()
    }
    c.restore()
    c.strokeStyle = 'rgba(231,242,231,.6)'
    c.lineWidth = 5
    c.beginPath()
    c.arc(600, 330, 255, 0, Math.PI * 2)
    c.stroke()
    c.strokeStyle = 'rgba(245,250,232,.5)'
    c.lineWidth = 9
    c.beginPath()
    c.arc(600, 330, 238, 3.7, 4.45)
    c.stroke()
    poly(
      c,
      [
        [389, 551],
        [811, 551],
        [847, 650],
        [353, 650],
      ],
      '#72533a',
    )
    c.fillStyle = linear(c, 0, 550, 0, 660, [
      [0, '#a67c51'],
      [0.4, '#89613e'],
      [1, '#59402e'],
    ])
    c.fillRect(362, 616, 476, 44)
    c.fillStyle = '#b58d5e'
    c.fillRect(389, 550, 422, 8)
  })
  const flakes = Array.from({ length: 170 }, () => ({
    x: r() * 500,
    y: r() * 500,
    s: 8 + r() * 20,
    p: r() * 6.28,
  }))
  return (c, t) => {
    c.drawImage(globe, 0, 0)
    c.save()
    c.beginPath()
    c.arc(600, 330, 250, 0, Math.PI * 2)
    c.clip()
    for (const f of flakes) {
      const y = 80 + ((f.y + t * f.s) % 500),
        x = 350 + f.x + Math.sin(t * 0.7 + f.p) * 12
      ellipse(c, x, y, 1.6, 1.6, 'rgba(245,248,236,.8)')
    }
    c.restore()
  }
})
