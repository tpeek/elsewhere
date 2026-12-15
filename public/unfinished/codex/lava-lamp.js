import { mount } from '../../scenes/codex/ambient.js'
mount(({ W, H, random, ellipse, poly, linear, glow, layer }) => {
  const r = random(8162),
    buf = document.createElement('canvas')
  const bw = 88,
    bh = 180
  buf.width = bw
  buf.height = bh
  const g = buf.getContext('2d'),
    image = g.createImageData(bw, bh),
    data = image.data
  const wax = Array.from({ length: 9 }, () => ({
    p: r() * 6.28,
    s: 0.2 + r() * 0.25,
    x: r() * 2 - 1,
    rad: 5 + r() * 6,
  }))
  function outline(c) {
    c.beginPath()
    c.moveTo(545, 124)
    c.lineTo(655, 124)
    c.bezierCurveTo(667, 211, 742, 401, 705, 540)
    c.quadraticCurveTo(695, 574, 658, 581)
    c.lineTo(542, 581)
    c.quadraticCurveTo(505, 574, 495, 540)
    c.bezierCurveTo(458, 401, 533, 211, 545, 124)
    c.closePath()
  }
  const base = layer((c) => {
    c.fillStyle = linear(c, 0, 0, W, H, [
      [0, '#241d38'],
      [0.5, '#49304a'],
      [1, '#241d31'],
    ])
    c.fillRect(0, 0, W, H)
    glow(c, 600, 380, 400, 'rgba(238,112,78,.32)')
    outline(c)
    c.fillStyle = linear(c, 480, 0, 720, 0, [
      [0, '#7b3944'],
      [0.25, '#d76b4b'],
      [0.6, '#b84c41'],
      [1, '#793548'],
    ])
    c.fill()
    poly(
      c,
      [
        [540, 112],
        [660, 112],
        [673, 139],
        [527, 139],
      ],
      '#64525d',
    )
    poly(
      c,
      [
        [542, 105],
        [658, 105],
        [660, 115],
        [540, 115],
      ],
      '#a08b85',
    )
    poly(
      c,
      [
        [540, 577],
        [660, 577],
        [694, 663],
        [506, 663],
      ],
      '#625463',
    )
    poly(
      c,
      [
        [506, 663],
        [694, 663],
        [701, 680],
        [499, 680],
      ],
      '#403440',
    )
    ellipse(c, 600, 684, 116, 8, 'rgba(26,19,31,.35)')
  })
  let last = -1
  function paint(t) {
    const blobs = wax.map((b) => ({
      x: 44 + b.x * 15 + Math.sin(t * 0.4 + b.p) * 9,
      y: 12 + ((Math.sin(t * b.s + b.p) + 1) / 2) * 155,
      r: b.rad,
    }))
    for (let y = 0, k = 0; y < bh; y++)
      for (let x = 0; x < bw; x++, k += 4) {
        let field = 0
        for (const b of blobs) {
          const dx = x - b.x,
            dy = y - b.y
          field += (b.r * b.r) / (dx * dx + dy * dy + 1)
        }
        const a = Math.max(0, Math.min(1, (field - 1) * 4))
        data[k] = 255
        data[k + 1] = Math.min(224, 122 + field * 17)
        data[k + 2] = 74
        data[k + 3] = Math.round(a * 245)
      }
    g.putImageData(image, 0, 0)
  }
  return (c, t) => {
    c.drawImage(base, 0, 0)
    const tick = Math.floor(t * 12)
    if (tick !== last) {
      paint(t)
      last = tick
    }
    c.save()
    outline(c)
    c.clip()
    c.drawImage(buf, 489, 125, 222, 456)
    c.fillStyle = 'rgba(255,220,169,.18)'
    c.beginPath()
    c.moveTo(546, 143)
    c.bezierCurveTo(525, 255, 493, 410, 510, 492)
    c.lineTo(518, 460)
    c.bezierCurveTo(508, 350, 550, 210, 554, 143)
    c.fill()
    c.restore()
    glow(c, 600, 568, 55, 'rgba(255,183,81,' + (0.22 + 0.03 * Math.sin(t * 2)) + ')')
  }
})
