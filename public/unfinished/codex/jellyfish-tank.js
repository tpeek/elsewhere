import { mount } from '../../scenes/codex/ambient.js'
mount(({ W, H, random, ellipse, linear, glow, layer }) => {
  const r = random(734)
  const water = layer((c) => {
    c.fillStyle = linear(c, 0, 0, 0, H, [
      [0, '#174562'],
      [0.38, '#102e50'],
      [1, '#090f29'],
    ])
    c.fillRect(0, 0, W, H)
    glow(c, 580, -30, 550, 'rgba(89,175,209,.34)')
    for (let i = 0; i < 12; i++) {
      const x = r() * W
      c.fillStyle = 'rgba(112,192,210,.035)'
      c.beginPath()
      c.moveTo(x, 0)
      c.lineTo(x + 18, 0)
      c.lineTo(x + 150, 640)
      c.lineTo(x + 65, 640)
      c.fill()
    }
  })
  const jellies = Array.from({ length: 7 }, (_, i) => ({
    x: 100 + r() * 1000,
    y: 110 + r() * 380,
    s: 0.48 + r() * 0.7,
    p: r() * Math.PI * 2,
    hue: [184, 277, 323][i % 3],
  }))
  const motes = Array.from({ length: 180 }, () => ({
    x: r() * W,
    y: r() * H,
    s: 0.5 + r() * 1.5,
    p: r() * 6.28,
  }))
  function jelly(c, x, y, s, hue, t) {
    c.save()
    c.translate(x, y)
    c.scale(s, s)
    const pulse = 1 + Math.sin(t * 1.8) * 0.09
    glow(c, 0, 0, 105, 'hsla(' + hue + ',75%,65%,.15)')
    for (let i = 0; i < 17; i++) {
      const xx = (i - 8) * 4,
        len = 62 + Math.cos(i * 1.7) * 22 + (i % 3) * 17
      c.strokeStyle = 'hsla(' + hue + ',75%,75%,' + (0.22 + (i % 4) * 0.09) + ')'
      c.lineWidth = i % 3 === 0 ? 2 : 1
      c.beginPath()
      c.moveTo(xx, 5)
      c.bezierCurveTo(
        xx + Math.sin(t + i) * 18,
        36,
        xx - 18 + Math.cos(t * 0.8 + i) * 13,
        len * 0.7,
        xx + Math.sin(t * 0.9 + i) * 18,
        len,
      )
      c.stroke()
    }
    c.save()
    c.scale(pulse, 1 / pulse)
    const bell = c.createRadialGradient(-14, -24, 2, 0, 0, 53)
    bell.addColorStop(0, 'hsla(' + hue + ',80%,88%,.85)')
    bell.addColorStop(0.5, 'hsla(' + hue + ',70%,68%,.64)')
    bell.addColorStop(1, 'hsla(' + hue + ',80%,56%,.28)')
    c.fillStyle = bell
    c.beginPath()
    c.moveTo(-47, 8)
    c.bezierCurveTo(-44, -49, 38, -56, 47, 8)
    c.quadraticCurveTo(32, 22, 21, 11)
    c.quadraticCurveTo(8, 24, 0, 13)
    c.quadraticCurveTo(-13, 23, -23, 12)
    c.quadraticCurveTo(-37, 23, -47, 8)
    c.fill()
    c.strokeStyle = 'hsla(' + hue + ',80%,85%,.58)'
    c.lineWidth = 1.5
    for (let i = -3; i <= 3; i++) {
      c.beginPath()
      c.moveTo(i * 4, -32)
      c.quadraticCurveTo(i * 12, -12, i * 13, 10)
      c.stroke()
    }
    c.restore()
    c.restore()
  }
  return (c, t) => {
    c.drawImage(water, 0, 0)
    for (const m of motes)
      ellipse(
        c,
        m.x + Math.sin(t * 0.25 + m.p) * 9,
        (((m.y - t * 3) % H) + H) % H,
        m.s,
        m.s,
        'rgba(166,214,225,.3)',
      )
    for (const j of jellies) {
      const x = j.x + Math.sin(t * 0.22 + j.p) * 45,
        y = j.y + Math.cos(t * 0.35 + j.p) * 30
      jelly(c, x, y, j.s, j.hue, t + j.p)
    }
  }
})
