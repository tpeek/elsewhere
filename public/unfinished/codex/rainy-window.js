import { mount } from '../../scenes/codex/ambient.js'
mount(({ W, H, random, ellipse, linear, glow, layer }) => {
  const r = random(8821)
  const city = layer((c) => {
    c.fillStyle = linear(c, 0, 0, 0, H, [
      [0, '#18263c'],
      [0.52, '#526678'],
      [1, '#aa7862'],
    ])
    c.fillRect(0, 0, W, H)
    glow(c, 885, 345, 300, 'rgba(250,171,101,.28)')
    // Haze and distant towers.
    for (let depth = 0; depth < 3; depth++) {
      const base = 540 + depth * 65
      let x = -30
      while (x < W + 40) {
        const w = 24 + r() * 62,
          top = 260 + r() * 180 - depth * 15
        c.fillStyle = ['#526475', '#344a60', '#26394e'][depth]
        c.fillRect(x, top, w, base - top)
        if (r() > 0.55) c.fillRect(x + w * 0.4, top - 8 - r() * 15, 2, 20)
        for (let y = top + 11; y < base - 8; y += 12 + depth * 2) {
          for (let xx = x + 6; xx < x + w - 4; xx += 9 + depth * 2) {
            if (r() > 0.5) {
              c.fillStyle = r() > 0.45 ? 'rgba(255,193,113,.65)' : 'rgba(150,206,217,.46)'
              c.fillRect(xx, y, 3 + depth, 4)
            }
          }
        }
        x += w + 3 + r() * 10
      }
      c.fillStyle = linear(c, 0, base - 38, 0, base + 18, [
        [0, 'rgba(127,135,142,0)'],
        [1, 'rgba(127,135,142,.5)'],
      ])
      c.fillRect(0, base - 38, W, 56)
    }
    c.fillStyle = linear(c, 0, 585, 0, H, [
      [0, '#344659'],
      [1, '#172535'],
    ])
    c.fillRect(0, 585, W, 175)
    for (let i = 0; i < 140; i++) {
      const x = r() * W,
        y = 590 + r() * 165
      ellipse(
        c,
        x,
        y,
        3 + r() * 15,
        1 + r() * 2,
        r() > 0.5 ? 'rgba(234,157,94,.3)' : 'rgba(118,184,197,.23)',
      )
    }
    // Soft interior window frame.
    c.fillStyle = '#1c2830'
    c.fillRect(0, 0, 25, H)
    c.fillRect(W - 25, 0, 25, H)
    c.fillRect(0, 0, W, 22)
    c.fillRect(0, H - 34, W, 34)
    c.fillStyle = linear(c, 25, 0, 38, 0, [
      [0, '#52616a'],
      [1, '#263440'],
    ])
    c.fillRect(25, 22, 13, H - 56)
    c.fillStyle = '#25323c'
    c.fillRect(783, 20, 14, H - 52)
    c.fillStyle = '#53606a'
    c.fillRect(783, 20, 3, H - 52)
    c.fillStyle = '#36434b'
    c.fillRect(0, H - 36, W, 7)
  })
  const drops = Array.from({ length: 125 }, () => ({
    x: 42 + r() * 738,
    y: r() * 700,
    speed: 18 + r() * 85,
    radius: 1 + r() * 2.5,
    drift: r() * 6.28,
  }))
  const streaks = Array.from({ length: 200 }, () => ({
    x: 38 + r() * 740,
    y: r() * 720,
    speed: 250 + r() * 460,
    len: 8 + r() * 22,
  }))
  const rightDrops = Array.from({ length: 65 }, () => ({
    x: 805 + r() * 360,
    y: r() * 700,
    speed: 20 + r() * 80,
    radius: 1 + r() * 2.5,
    drift: r() * 6.28,
  }))
  function pane(c, t, list) {
    for (const d of list) {
      const y = 30 + ((d.y + t * d.speed) % 690)
      const x = d.x + Math.sin(y * 0.014 + d.drift) * 3
      const tail = 12 + d.radius * 8
      c.strokeStyle = 'rgba(181,215,228,.22)'
      c.lineWidth = d.radius * 0.65
      c.beginPath()
      c.moveTo(x - 1, y - tail)
      c.quadraticCurveTo(x + 2, y - tail * 0.5, x, y)
      c.stroke()
      ellipse(c, x, y, d.radius * 0.8, d.radius * 1.65, 'rgba(173,207,218,.48)')
      ellipse(c, x - 0.6, y - 1, d.radius * 0.32, d.radius * 0.65, 'rgba(237,244,225,.7)')
    }
  }
  return (c, t) => {
    c.drawImage(city, 0, 0)
    c.save()
    c.beginPath()
    c.rect(38, 23, 744, 699)
    c.rect(798, 23, 377, 699)
    c.clip()
    for (const d of streaks) {
      const y = 23 + ((d.y + t * d.speed) % 700)
      const x = d.x
      c.strokeStyle = 'rgba(191,218,231,.23)'
      c.lineWidth = 1
      c.beginPath()
      c.moveTo(x + 3, y - d.len)
      c.lineTo(x, y)
      c.stroke()
    }
    pane(c, t, drops)
    pane(c, t, rightDrops)
    c.restore()
  }
})
