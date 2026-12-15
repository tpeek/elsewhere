import { mount } from '../../scenes/codex/ambient.js'
mount(({ W, H, random, ellipse, poly, linear, glow, layer }) => {
  const r = random(442)
  const water = layer((c) => {
    c.fillStyle = linear(c, 0, 0, W, H, [
      [0, '#507c76'],
      [0.45, '#285d59'],
      [1, '#163e42'],
    ])
    c.fillRect(0, 0, W, H)
    glow(c, 280, 60, 520, 'rgba(210,215,157,.33)')
    for (let i = 0; i < 750; i++) {
      const x = r() * W,
        y = r() * H
      ellipse(
        c,
        x,
        y,
        4 + r() * 22,
        1 + r() * 4,
        r() > 0.5 ? 'rgba(147,179,140,.1)' : 'rgba(17,53,52,.1)',
        -0.2,
      )
    }
    for (let i = 0; i < 80; i++) {
      const x = r() * W,
        y = r() * H
      c.strokeStyle = 'rgba(165,208,181,.12)'
      c.lineWidth = 1
      c.beginPath()
      c.ellipse(x, y, 8 + r() * 32, 2 + r() * 7, -0.1, 0, Math.PI * 1.4)
      c.stroke()
    }
  })
  const pads = layer((c) => {
    const spots = [
      [100, 110],
      [170, 160],
      [240, 98],
      [1030, 105],
      [1100, 160],
      [955, 180],
      [70, 590],
      [145, 635],
      [220, 690],
      [1000, 620],
      [1080, 670],
      [1150, 580],
    ]
    for (let i = 0; i < spots.length; i++) {
      const [x, y] = spots[i],
        sz = 25 + r() * 20
      c.save()
      c.translate(x, y)
      c.rotate(r() * 6.28)
      ellipse(c, 2, 4, sz, sz * 0.64, 'rgba(15,40,35,.4)')
      c.fillStyle = i % 2 ? '#668c58' : '#789b62'
      c.beginPath()
      c.moveTo(0, 0)
      c.ellipse(0, 0, sz, sz * 0.65, 0, 0.22, Math.PI * 2 - 0.22)
      c.closePath()
      c.fill()
      c.strokeStyle = 'rgba(189,205,131,.45)'
      c.lineWidth = 1
      for (let j = 0; j < 8; j++) {
        const a = (j / 8) * Math.PI * 2
        c.beginPath()
        c.moveTo(0, 0)
        c.lineTo(Math.cos(a) * sz * 0.86, Math.sin(a) * sz * 0.54)
        c.stroke()
      }
      c.restore()
    }
    for (const [x, y] of [
      [165, 145],
      [1025, 95],
      [1080, 650],
    ]) {
      for (let j = 0; j < 9; j++) {
        const a = (j / 9) * Math.PI * 2
        ellipse(c, x + Math.cos(a) * 9, y + Math.sin(a) * 4, 4, 12, '#e7bdba', a + Math.PI / 2)
      }
      ellipse(c, x, y, 5, 4, '#e4c270')
    }
  })
  const fish = Array.from({ length: 6 }, (_, i) => ({
    phase: i * 1.15,
    rx: 180 + r() * 260,
    ry: 110 + r() * 140,
    color: ['#d87d36', '#e5bf80', '#dba453', '#e0c9a3', '#ce6135', '#e6b96e'][i],
  }))
  function koi(c, x, y, a, col, t) {
    c.save()
    c.translate(x, y)
    c.rotate(a)
    const wag = Math.sin(t * 5) * 6
    ellipse(c, 0, 5, 37, 11, 'rgba(13,38,38,.25)')
    poly(
      c,
      [
        [-24, 0],
        [-43, -11 + wag],
        [-37, wag],
        [-45, 11 + wag],
      ],
      col,
    )
    ellipse(c, 0, 0, 30, 11, col)
    ellipse(c, 12, -2, 15, 8, 'rgba(255,221,164,.3)')
    ellipse(c, -6, 0, 7, 8, '#b65832', 0.5)
    ellipse(c, 4, 12, 8, 3, col, 0.55)
    ellipse(c, 4, -12, 8, 3, col, -0.55)
    ellipse(c, 23, 6, 1.6, 1.6, '#352c22')
    ellipse(c, 23, -6, 1.6, 1.6, '#352c22')
    c.restore()
  }
  return (c, t) => {
    c.drawImage(water, 0, 0)
    for (const f of fish) {
      const a = t * 0.12 + f.phase,
        x = 600 + f.rx * Math.cos(a),
        y = 380 + f.ry * Math.sin(a)
      const angle = Math.atan2(f.ry * Math.cos(a), -f.rx * Math.sin(a))
      koi(c, x, y, angle, f.color, t + f.phase)
    }
    c.drawImage(pads, 0, 0)
    for (let i = 0; i < 9; i++) {
      const p = (t * 0.13 + i * 0.17) % 1,
        x = 90 + ((i * 157) % 1020),
        y = 90 + ((i * 93) % 580)
      c.strokeStyle = 'rgba(187,218,184,' + (1 - p) * 0.22 + ')'
      c.lineWidth = 1.5
      c.beginPath()
      c.ellipse(x, y, 3 + p * 34, 1 + p * 10, 0, 0, Math.PI * 2)
      c.stroke()
    }
  }
})
