import { mount } from '../../scenes/codex/ambient.js'
mount(({ W, H, random, ellipse, poly, linear, layer }) => {
  const r = random(188)
  function rock(c, x, y, rx, ry) {
    const pts = []
    for (let j = 0; j < 12; j++) {
      const a = (j / 12) * Math.PI * 2,
        s = 0.8 + r() * 0.2
      pts.push([x + Math.cos(a) * rx * s, y + Math.sin(a) * ry * s])
    }
    poly(c, pts, '#4e6158')
    poly(
      c,
      [pts[7], pts[8], pts[9], pts[10], [x + rx * 0.25, y], [x - rx * 0.5, y + ry * 0.1]],
      '#71816b',
    )
    for (let j = 0; j < 15; j++)
      ellipse(
        c,
        x + (r() - 0.5) * rx,
        y + (r() - 0.5) * ry,
        3 + r() * 7,
        2 + r() * 4,
        'rgba(144,159,94,.3)',
      )
  }
  const bed = layer((c) => {
    c.fillStyle = linear(c, 0, 0, W, H, [
      [0, '#79a6a0'],
      [0.5, '#467f7a'],
      [1, '#2d5b60'],
    ])
    c.fillRect(0, 0, W, H)
    for (let i = 0; i < 900; i++)
      ellipse(c, r() * W, r() * H, 1 + r() * 5, 1 + r() * 3, 'rgba(179,181,130,.18)')
    for (const v of [
      [65, 130, 150, 105],
      [280, 45, 120, 78],
      [1050, 90, 175, 110],
      [1170, 340, 90, 160],
      [40, 490, 110, 190],
      [190, 705, 180, 90],
      [980, 710, 190, 95],
    ])
      rock(c, ...v)
    // Sea star on the exposed stone.
    const x = 945,
      y = 658,
      pts = []
    for (let j = 0; j < 10; j++) {
      const a = (j * Math.PI) / 5 - 0.3,
        rad = j % 2 ? 16 : 47
      pts.push([x + Math.cos(a) * rad, y + Math.sin(a) * rad])
    }
    poly(c, pts, '#c57d4f')
    ellipse(c, x, y, 12, 12, '#d3945c')
    for (let i = 0; i < 5; i++) {
      const a = (i * Math.PI * 2) / 5 - 0.3
      for (let j = 1; j < 5; j++)
        ellipse(c, x + Math.cos(a) * j * 8, y + Math.sin(a) * j * 8, 1.7, 1.7, '#e1ac70')
    }
  })
  const anemones = Array.from({ length: 22 }, () => ({
    x: 170 + r() * 800,
    y: 180 + r() * 430,
    s: 9 + r() * 13,
    p: r() * 6.28,
  }))
  return (c, t) => {
    c.drawImage(bed, 0, 0)
    for (const a of anemones) {
      ellipse(c, a.x, a.y, a.s, a.s * 0.7, '#456d58')
      for (let j = 0; j < 9; j++) {
        const ang = (j * Math.PI * 2) / 9,
          dx = Math.cos(ang) * a.s,
          dy = Math.sin(ang) * a.s * 0.65
        c.strokeStyle = '#88ad75'
        c.lineWidth = 3
        c.beginPath()
        c.moveTo(a.x + dx * 0.4, a.y + dy * 0.4)
        c.quadraticCurveTo(a.x + dx, a.y + dy, a.x + dx + Math.sin(t * 1.5 + a.p) * 3, a.y + dy - 4)
        c.stroke()
      }
    }
    c.strokeStyle = 'rgba(199,228,199,.13)'
    c.lineWidth = 2
    for (let j = 0; j < 12; j++) {
      c.beginPath()
      for (let x = 0; x <= W; x += 10) {
        const y =
          60 + j * 58 + Math.sin(x * 0.023 + t * 0.8 + j) * 8 + Math.sin(x * 0.009 - t * 0.5) * 6
        if (!x) c.moveTo(x, y)
        else c.lineTo(x, y)
      }
      c.stroke()
    }
  }
})
