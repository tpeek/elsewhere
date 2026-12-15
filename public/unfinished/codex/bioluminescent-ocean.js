import { mount } from '../../scenes/codex/ambient.js'
mount(({ W, H, random, ellipse, linear, glow, layer }) => {
  const r = random(921)
  const sky = layer((c) => {
    c.fillStyle = linear(c, 0, 0, 0, 400, [
      [0, '#080f28'],
      [0.7, '#142544'],
      [1, '#244762'],
    ])
    c.fillRect(0, 0, W, H)
    glow(c, 875, 123, 95, 'rgba(179,213,238,.25)')
    ellipse(c, 875, 123, 23, 23, '#c5d9de')
    for (let i = 0; i < 250; i++)
      ellipse(c, r() * W, r() * 310, 0.4 + r() * 1.3, 0.4 + r() * 1.3, 'rgba(201,224,237,.7)')
  })
  const lights = Array.from({ length: 500 }, () => ({ x: r() * W, z: r(), p: r() * 6.28 }))
  return (c, t) => {
    c.drawImage(sky, 0, 0)
    for (let k = 0; k < 7; k++) {
      const base = 300 + k * 67,
        amp = 6 + k * 4
      c.beginPath()
      c.moveTo(0, H)
      for (let x = 0; x <= W; x += 8) {
        const y =
          base +
          amp * Math.sin(x * 0.012 + t * (0.55 + k * 0.035) + k * 2) +
          amp * 0.4 * Math.sin(x * 0.027 - t * 0.7)
        c.lineTo(x, y)
      }
      c.lineTo(W, H)
      c.closePath()
      c.fillStyle = linear(c, 0, base - amp, 0, base + 85, [
        [0, ['#24475d', '#183b53', '#15354a', '#123143', '#112c3e', '#10283a', '#0c2335'][k]],
        [1, '#10283a'],
      ])
      c.fill()
      c.strokeStyle = 'rgba(63,186,197,' + (0.12 + k * 0.025) + ')'
      c.lineWidth = 1.4
      c.beginPath()
      for (let x = 0; x <= W; x += 8) {
        const y =
          base +
          amp * Math.sin(x * 0.012 + t * (0.55 + k * 0.035) + k * 2) +
          amp * 0.4 * Math.sin(x * 0.027 - t * 0.7)
        if (x === 0) c.moveTo(x, y)
        else c.lineTo(x, y)
      }
      c.stroke()
    }
    for (const l of lights) {
      const y = 315 + l.z * l.z * 430,
        x = (l.x + Math.sin(t * 0.3 + l.p) * 18 + W) % W
      const a = Math.pow((Math.sin(t * 1.8 + l.p) + 1) / 2, 3) * (0.3 + l.z * 0.7)
      const wave = Math.sin(x * 0.012 + t * 0.7 + l.z * 8) * l.z * 8
      ellipse(c, x, y + wave, 1 + l.z * 3, 0.6 + l.z, 'rgba(88,235,216,' + a + ')')
      if (a > 0.65) glow(c, x, y + wave, 8 + l.z * 8, 'rgba(67,227,201,' + a * 0.2 + ')')
    }
  }
})
