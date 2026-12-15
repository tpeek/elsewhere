import { mount } from '../../scenes/codex/ambient.js'
mount(({ W, H, random, ellipse, poly, linear, glow, layer }) => {
  const r = random(2331)
  const forest = layer((c) => {
    c.fillStyle = linear(c, 0, 0, 0, H, [
      [0, '#132a32'],
      [0.5, '#29483b'],
      [1, '#142820'],
    ])
    c.fillRect(0, 0, W, H)
    glow(c, 650, 260, 390, 'rgba(91,133,93,.4)')
    for (let depth = 0; depth < 3; depth++) {
      const count = [45, 24, 12][depth],
        color = ['#30483e', '#243b32', '#172a25'][depth]
      for (let i = 0; i < count; i++) {
        const x = r() * W,
          base = 550 + depth * 105 + r() * 65,
          w = 5 + depth * 8 + r() * 12,
          lean = (r() - 0.5) * 65
        poly(
          c,
          [
            [x - w, base],
            [x + lean - w * 0.5, -10],
            [x + lean + w * 0.5, -10],
            [x + w, base],
          ],
          color,
        )
        for (let j = 0; j < 3; j++) {
          const y = 65 + r() * 270,
            dir = r() > 0.5 ? 1 : -1
          poly(
            c,
            [
              [x + lean * 0.6, y + 35],
              [x + dir * (25 + r() * 65), y - 30],
              [x + lean * 0.6 + 4, y + 12],
            ],
            color,
          )
        }
      }
    }
    for (let i = 0; i < 500; i++) {
      const x = r() * W,
        y = r() * H
      if (y < 130 || y > 565 || x < 90 || x > 1110) {
        const col = y > 565 ? 'rgba(64,88,52,.6)' : 'rgba(38,67,48,.5)'
        ellipse(c, x, y, 5 + r() * 21, 3 + r() * 9, col, r() * 3)
      }
    }
    for (let i = 0; i < 170; i++) {
      const x = r() * W,
        y = 620 + r() * 140,
        h = 5 + r() * 25
      c.strokeStyle = r() > 0.5 ? '#344d32' : '#40583a'
      c.lineWidth = 1.5
      c.beginPath()
      c.moveTo(x, y)
      c.quadraticCurveTo(x - 4, y - h * 0.6, x + 5, y - h)
      c.stroke()
    }
    const shade = c.createRadialGradient(600, 340, 160, 600, 340, 720)
    shade.addColorStop(0, 'rgba(5,15,13,0)')
    shade.addColorStop(1, 'rgba(5,15,13,.65)')
    c.fillStyle = shade
    c.fillRect(0, 0, W, H)
  })
  const bugs = Array.from({ length: 70 }, () => ({
    x: r() * W,
    y: 180 + r() * 490,
    p: r() * 6.28,
    s: 0.3 + r() * 0.7,
  }))
  return (c, t) => {
    c.drawImage(forest, 0, 0)
    for (const b of bugs) {
      const x = b.x + Math.sin(t * 0.35 * b.s + b.p) * 42 + Math.sin(t * 0.7 + b.p) * 12
      const y = b.y + Math.cos(t * 0.43 * b.s + b.p) * 27
      const pulse = Math.pow((Math.sin(t * (1.6 + b.s) + b.p * 4) + 1) / 2, 4)
      if (pulse > 0.1) {
        glow(c, x, y, 10 + pulse * 22, 'rgba(201,229,99,' + pulse * 0.42 + ')')
        ellipse(c, x, y, 1.2 + pulse * 1.5, 1.2 + pulse * 1.5, 'rgba(232,246,151,' + pulse + ')')
      }
    }
  }
})
