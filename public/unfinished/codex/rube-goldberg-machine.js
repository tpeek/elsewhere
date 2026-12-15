import { mount } from '../../scenes/codex/ambient.js'
mount(({ W, H, random, ellipse, linear, layer }) => {
  const r = random(321)
  const board = layer((c) => {
    c.fillStyle = linear(c, 0, 0, 0, H, [
      [0, '#ded0b0'],
      [1, '#a99270'],
    ])
    c.fillRect(0, 0, W, H)
    for (let x = 0; x < W; x += 100) {
      c.fillStyle = 'rgba(94,68,43,.12)'
      c.fillRect(x, 0, 2, H)
    }
    for (let i = 0; i < 250; i++) {
      const x = r() * W,
        y = r() * H
      c.fillStyle = 'rgba(98,70,40,.09)'
      c.fillRect(x, y, 1 + r() * 3, 1)
    }
    function rail(x, y, X, Y) {
      c.strokeStyle = '#594b3b'
      c.lineWidth = 12
      c.lineCap = 'round'
      c.beginPath()
      c.moveTo(x, y)
      c.lineTo(X, Y)
      c.stroke()
      c.strokeStyle = '#b8905e'
      c.lineWidth = 5
      c.stroke()
    }
    rail(175, 225, 450, 282)
    rail(454, 292, 712, 292)
    rail(790, 418, 917, 418)
    rail(945, 488, 1000, 530)
    rail(1000, 530, 172, 631)
    // Enclosed return tube from the first cup to the second ramp.
    c.strokeStyle = '#5c5143'
    c.lineWidth = 24
    c.beginPath()
    c.moveTo(451, 284)
    c.bezierCurveTo(450, 383, 600, 404, 790, 409)
    c.stroke()
    c.strokeStyle = '#96836b'
    c.lineWidth = 13
    c.stroke()
    c.strokeStyle = 'rgba(221,205,171,.55)'
    c.lineWidth = 2
    c.stroke()
    c.fillStyle = '#6d5941'
    c.fillRect(142, 192, 8, 451)
    c.fillRect(183, 192, 8, 451)
    for (const x of [232, 390, 550, 690, 820, 965]) {
      const y = x < 450 ? 225 + ((x - 175) * 57) / 275 : x < 730 ? 292 : x < 930 ? 418 : 516
      c.fillStyle = '#806748'
      c.fillRect(x, y + 5, 7, 70)
      ellipse(c, x + 3, y + 12, 3, 3, '#4a4033')
    }
    c.fillStyle = '#715739'
    c.fillRect(125, 642, 84, 13)
    c.fillStyle = '#5e4935'
    c.fillRect(119, 180, 78, 10)
    ellipse(c, 167, 185, 13, 13, '#8e724c')
  })
  const clamp = (x) => Math.max(0, Math.min(1, x))
  const smooth = (x) => {
    x = clamp(x)
    return x * x * (3 - 2 * x)
  }
  const points = [
    [0, 175, 208],
    [3, 442, 265],
    [3.25, 451, 275],
    [7.1, 790, 400],
    [8.5, 909, 400],
    [9.2, 948, 470],
    [10, 999, 511],
    [13, 174, 612],
    [16, 175, 208],
  ]
  function ballPosition(t) {
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1],
        b = points[i]
      if (t <= b[0]) {
        let u = (t - a[0]) / (b[0] - a[0])
        if (i === points.length - 1) u = smooth(u)
        return [a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u]
      }
    }
    return [175, 208]
  }
  return (c, time) => {
    const t = time % 16
    c.drawImage(board, 0, 0)
    for (let i = 0; i < 13; i++) {
      const x = 465 + i * 19,
        fall = smooth((t - 3.15 - i * 0.19) / 0.36)
      const reset = smooth((t - 12 - i * 0.08) / 1.1)
      const angle = fall * (1 - reset) * 1.18
      c.save()
      c.translate(x, 290)
      c.rotate(angle)
      c.fillStyle = linear(c, -6, 0, 6, 0, [
        [0, '#355d68'],
        [0.5, '#6a9ea3'],
        [1, '#33535d'],
      ])
      c.fillRect(-6, -31, 12, 31)
      c.restore()
    }
    const tilt = smooth((t - 8.4) / 0.5) * (1 - smooth((t - 11) / 1))
    c.save()
    c.translate(923, 420)
    c.rotate(tilt * 0.48)
    c.fillStyle = '#91603d'
    c.fillRect(-36, -5, 76, 10)
    c.restore()
    ellipse(c, 923, 423, 8, 8, '#614a36')
    const bell = smooth((t - 8.7) / 0.25) * (1 - smooth((t - 9.6) / 0.5))
    c.save()
    c.translate(970, 392)
    c.rotate(Math.sin(t * 32) * bell * 0.3)
    c.fillStyle = '#b28b49'
    c.beginPath()
    c.moveTo(-15, 20)
    c.quadraticCurveTo(-13, -2, 0, -4)
    c.quadraticCurveTo(13, -2, 15, 20)
    c.closePath()
    c.fill()
    c.restore()
    const [x, y] = ballPosition(t)
    if (t > 13) {
      c.fillStyle = '#816340'
      c.fillRect(152, y + 10, 35, 5)
    }
    if (!(t > 3.25 && t < 7.1)) {
      ellipse(c, x, y, 10, 10, '#65482e')
      ellipse(c, x - 2, y - 3, 7, 7, '#d6aa62')
      ellipse(c, x - 4, y - 5, 2, 2, '#f4d898')
    }
  }
})
