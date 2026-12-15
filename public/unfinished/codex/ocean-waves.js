import { mount } from '../../scenes/codex/ambient.js'
mount(({ W, H, random, ellipse, linear, glow, layer }) => {
  const r = random(291)
  const sky = layer((c) => {
    c.fillStyle = linear(c, 0, 0, 0, 350, [
      [0, '#7397af'],
      [0.65, '#b7c5bd'],
      [1, '#edcfac'],
    ])
    c.fillRect(0, 0, W, H)
    glow(c, 880, 170, 210, 'rgba(255,227,169,.55)')
    ellipse(c, 880, 170, 20, 20, '#f4d5a5')
    for (let i = 0; i < 34; i++)
      ellipse(c, r() * W, 35 + r() * 220, 20 + r() * 90, 2 + r() * 5, 'rgba(237,220,192,.17)')
  })
  const flecks = Array.from({ length: 340 }, () => ({ x: r() * W, y: r(), p: r() * 6.28 }))
  return (c, t) => {
    c.drawImage(sky, 0, 0)
    for (let k = 0; k < 10; k++) {
      const base = 340 + k * 43,
        amp = 2 + k * 2.8
      function wave(x) {
        return (
          base +
          amp * Math.sin(x * (0.018 - k * 0.0008) + t * (0.65 + k * 0.045) + k * 1.8) +
          amp * 0.27 * Math.sin(x * 0.039 - t * 0.6)
        )
      }
      c.beginPath()
      c.moveTo(0, H)
      for (let x = 0; x <= W; x += 6) c.lineTo(x, wave(x))
      c.lineTo(W, H)
      c.closePath()
      const top = [
        '#648f9a',
        '#568995',
        '#48828e',
        '#377989',
        '#2b7082',
        '#266678',
        '#286275',
        '#316479',
        '#467387',
        '#638994',
      ][k]
      c.fillStyle = linear(c, 0, base - amp, 0, base + 55, [
        [0, top],
        [1, k > 6 ? '#365f70' : '#296378'],
      ])
      c.fill()
      c.strokeStyle = 'rgba(213,232,216,' + (0.1 + k * 0.035) + ')'
      c.lineWidth = 1 + k * 0.25
      c.beginPath()
      for (let x = 0; x <= W; x += 6) {
        if (!x) c.moveTo(x, wave(x))
        else c.lineTo(x, wave(x))
      }
      c.stroke()
    }
    for (const f of flecks) {
      const y = 347 + f.y * 410,
        x = (f.x + Math.sin(t * 0.5 + f.p) * 8 + W) % W
      const a = 0.08 + (0.12 * (1 + Math.sin(t * 1.1 + f.p))) / 2
      ellipse(c, x, y, 2 + f.y * 9, 0.7, 'rgba(216,231,211,' + a + ')')
    }
  }
})
