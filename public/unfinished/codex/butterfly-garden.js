import { mount } from '../../scenes/codex/ambient.js'
mount(({ W, H, random, ellipse, linear, glow, layer }) => {
  const r = random(816)
  const garden = layer((c) => {
    c.fillStyle = linear(c, 0, 0, 0, H, [
      [0, '#abc8b1'],
      [0.5, '#86a46f'],
      [1, '#426840'],
    ])
    c.fillRect(0, 0, W, H)
    glow(c, 820, 0, 540, 'rgba(255,230,159,.48)')
    for (let i = 0; i < 320; i++) {
      const x = r() * W,
        y = r() * H
      ellipse(c, x, y, 10 + r() * 36, 7 + r() * 19, 'rgba(113,151,88,.14)')
    }
    for (let i = 0; i < 115; i++) {
      const x = r() * W,
        y = 480 + r() * 280,
        h = 20 + r() * 100,
        dx = (r() - 0.5) * 32
      c.strokeStyle = '#527847'
      c.lineWidth = 2
      c.beginPath()
      c.moveTo(x, y)
      c.quadraticCurveTo(x + dx, y - h * 0.45, x + dx, y - h)
      c.stroke()
      ellipse(c, x + dx * 0.5 - 5, y - h * 0.4, 10, 3, '#74944e', -0.5)
      const col = ['#e4b1a0', '#c498c1', '#e3bd65', '#d6c5dc'][i % 4]
      for (let j = 0; j < 5; j++) {
        const a = (j * Math.PI * 2) / 5
        ellipse(c, x + dx + Math.cos(a) * 7, y - h + Math.sin(a) * 7, 6, 4, col, a)
      }
      ellipse(c, x + dx, y - h, 3, 3, '#bd873c')
    }
  })
  const insects = Array.from({ length: 13 }, (_, i) => ({
    x: 100 + r() * 1000,
    y: 180 + r() * 370,
    p: r() * 6.28,
    s: 0.7 + r() * 0.65,
    col: ['#e49a4c', '#729dc6', '#d9ae86'][i % 3],
  }))
  return (c, t) => {
    c.drawImage(garden, 0, 0)
    for (const b of insects) {
      const x = b.x + Math.sin(t * 0.55 + b.p) * 80,
        y = b.y + Math.sin(t * 1.15 + b.p) * 22
      c.save()
      c.translate(x, y)
      c.rotate(Math.cos(t * 0.55 + b.p) * 0.25)
      c.scale(b.s, b.s)
      const flap = 0.35 + Math.abs(Math.sin(t * 10 + b.p)) * 0.65
      c.scale(flap, 1)
      for (const side of [-1, 1]) {
        ellipse(c, side * 9, -6, 9, 15, '#594638', side * 0.55)
        ellipse(c, side * 9, -6, 7, 12, b.col, side * 0.55)
        ellipse(c, side * 7, 8, 7, 9, '#594638', side * -0.4)
        ellipse(c, side * 7, 8, 5, 7, b.col, side * -0.4)
      }
      ellipse(c, 0, 0, 2, 12, '#42372c')
      c.restore()
    }
  }
})
