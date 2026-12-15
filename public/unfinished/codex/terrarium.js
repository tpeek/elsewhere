import { mount } from '../../scenes/codex/ambient.js'
mount(({ W, H, random, ellipse, linear, glow, layer }) => {
  const r = random(76)
  function frond(c, x, y, h, lean, color) {
    c.strokeStyle = color
    c.lineWidth = 3
    c.beginPath()
    c.moveTo(x, y)
    c.quadraticCurveTo(x + lean * 0.2, y - h * 0.6, x + lean, y - h)
    c.stroke()
    for (let j = 1; j < 10; j++) {
      const p = j / 10,
        xx = x + lean * p * p,
        yy = y - h * p,
        len = (1 - p) * h * 0.2
      for (const side of [-1, 1])
        ellipse(
          c,
          xx + side * len * 0.52,
          yy,
          len * 0.65,
          Math.max(2, len * 0.21),
          color,
          side * -0.55,
        )
    }
  }
  const glass = layer((c) => {
    c.fillStyle = linear(c, 0, 0, W, H, [
      [0, '#a3b7a1'],
      [0.5, '#657e70'],
      [1, '#374a41'],
    ])
    c.fillRect(0, 0, W, H)
    glow(c, 270, 60, 500, 'rgba(255,237,176,.5)')
    c.save()
    c.beginPath()
    c.roundRect(230, 90, 740, 610, 115)
    c.clip()
    c.fillStyle = linear(c, 0, 100, 0, 700, [
      [0, 'rgba(132,177,146,.4)'],
      [1, '#3b5840'],
    ])
    c.fillRect(230, 90, 740, 610)
    c.fillStyle = '#5b4a35'
    c.fillRect(230, 545, 740, 155)
    c.fillStyle = '#846e4c'
    c.fillRect(230, 626, 740, 35)
    for (let i = 0; i < 250; i++)
      ellipse(c, 235 + r() * 730, 630 + r() * 65, 2 + r() * 8, 2 + r() * 4, 'rgba(184,160,112,.45)')
    for (let i = 0; i < 40; i++) {
      const x = 260 + r() * 680,
        y = 565 + r() * 35
      frond(
        c,
        x,
        y,
        55 + r() * 210,
        (r() - 0.5) * 100,
        ['#466c43', '#62864e', '#789a55', '#365b3e'][Math.floor(r() * 4)],
      )
    }
    for (let i = 0; i < 200; i++)
      ellipse(
        c,
        250 + r() * 700,
        544 + r() * 34,
        4 + r() * 10,
        3 + r() * 6,
        ['#567446', '#6a8750', '#829653'][i % 3],
      )
    c.restore()
    c.strokeStyle = 'rgba(226,238,207,.65)'
    c.lineWidth = 7
    c.beginPath()
    c.roundRect(230, 90, 740, 610, 115)
    c.stroke()
    c.strokeStyle = 'rgba(246,247,214,.24)'
    c.lineWidth = 12
    c.beginPath()
    c.moveTo(270, 230)
    c.quadraticCurveTo(268, 140, 338, 125)
    c.stroke()
    c.fillStyle = '#55483a'
    c.fillRect(330, 72, 540, 25)
    c.fillStyle = '#77644e'
    c.fillRect(315, 68, 570, 10)
    c.fillStyle = '#473d32'
    c.fillRect(260, 698, 680, 20)
  })
  const beads = Array.from({ length: 90 }, () => ({
    x: 260 + r() * 680,
    y: 150 + r() * 350,
    s: 1 + r() * 3,
    p: r() * 6.28,
  }))
  return (c, t) => {
    c.drawImage(glass, 0, 0)
    for (const b of beads) {
      const y = b.y + Math.sin(t * 0.18 + b.p) * 3
      ellipse(c, b.x, y, b.s, b.s * 1.5, 'rgba(201,225,198,.34)')
      ellipse(c, b.x - 0.6, y - 1, b.s * 0.4, b.s * 0.5, 'rgba(249,251,221,.6)')
    }
    glow(c, 350 + Math.sin(t * 0.2) * 50, 170, 155, 'rgba(255,231,166,.1)')
  }
})
