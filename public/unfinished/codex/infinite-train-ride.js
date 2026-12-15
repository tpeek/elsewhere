import { mount } from '../../scenes/codex/ambient.js'
mount(({ W, H, random, ellipse, poly, linear, glow, layer }) => {
  const r = random(7024)
  const sky = layer((c) => {
    c.fillStyle = linear(c, 0, 0, 0, H, [
      [0, '#6d9cae'],
      [0.45, '#e7c9a0'],
      [1, '#9aab87'],
    ])
    c.fillRect(0, 0, W, H)
    glow(c, 930, 180, 210, 'rgba(255,228,165,.65)')
    ellipse(c, 930, 180, 27, 27, '#f9dfaa')
    for (let i = 0; i < 35; i++) {
      const x = r() * W,
        y = 90 + r() * 150
      ellipse(c, x, y, 22 + r() * 75, 2 + r() * 5, 'rgba(249,224,191,.19)')
    }
  })
  function hills(base, amp, color, seed, trees) {
    const rand = random(seed)
    return layer((c) => {
      const y = (x) =>
        base +
        amp *
          (0.48 * Math.sin((x / W) * Math.PI * 2 + seed) +
            0.32 * Math.sin((x / W) * Math.PI * 6 + seed * 0.7) +
            0.2 * Math.cos((x / W) * Math.PI * 10))
      c.beginPath()
      c.moveTo(0, H)
      c.lineTo(0, y(0))
      for (let x = 4; x <= W; x += 4) c.lineTo(x, y(x))
      c.lineTo(W, H)
      c.closePath()
      c.fillStyle = color
      c.fill()
      if (trees)
        for (let i = 0; i < trees; i++) {
          const x = rand() * (W - 24) + 12,
            yy = y(x) + rand() * 25,
            h = 8 + rand() * 23
          poly(
            c,
            [
              [x, yy - h],
              [x - h * 0.28, yy],
              [x + h * 0.28, yy],
            ],
            '#506c52',
          )
          poly(
            c,
            [
              [x, yy - h],
              [x, yy],
              [x + h * 0.28, yy],
            ],
            '#405c49',
          )
        }
    })
  }
  const distant = hills(320, 76, '#809ca1', 2, 0)
  const middle = hills(395, 53, '#718e78', 5, 110)
  const field = hills(485, 30, '#9d9d64', 8, 0)
  const near = layer((c) => {
    c.fillStyle = linear(c, 0, 520, 0, H, [
      [0, '#888f54'],
      [1, '#455c3d'],
    ])
    c.fillRect(0, 520, W, 240)
    for (let i = 0; i < 350; i++) {
      const x = 20 + r() * (W - 40),
        y = 530 + r() * 220
      ellipse(c, x, y, 3 + r() * 20, 1 + r() * 2, 'rgba(206,188,109,.22)')
    }
    for (const x of [180, 610, 1030]) {
      const y = 550 + r() * 18
      c.fillStyle = '#c8b58a'
      c.fillRect(x, y - 24, 46, 24)
      poly(
        c,
        [
          [x - 5, y - 24],
          [x + 22, y - 40],
          [x + 51, y - 24],
        ],
        '#865c48',
      )
      c.fillStyle = '#62594b'
      c.fillRect(x + 9, y - 15, 7, 15)
      c.fillRect(x + 29, y - 17, 9, 8)
    }
  })
  const frame = layer((c) => {
    c.fillStyle = linear(c, 0, 0, 0, 90, [
      [0, '#46372c'],
      [0.45, '#73563d'],
      [1, '#362a22'],
    ])
    c.fillRect(0, 0, W, 44)
    c.fillStyle = '#49382a'
    c.fillRect(0, 0, 30, H)
    c.fillRect(W - 30, 0, 30, H)
    c.fillStyle = '#a17b55'
    c.fillRect(28, 38, 5, 585)
    c.fillRect(W - 33, 38, 5, 585)
    c.fillStyle = linear(c, 0, 620, 0, H, [
      [0, '#9b7957'],
      [0.12, '#684b35'],
      [0.45, '#533d2d'],
      [1, '#36291f'],
    ])
    c.fillRect(0, 620, W, 140)
    c.fillStyle = '#b29169'
    c.fillRect(0, 620, W, 4)
    c.fillStyle = 'rgba(255,236,198,.06)'
    poly(
      c,
      [
        [200, 43],
        [290, 43],
        [530, 620],
        [490, 620],
      ],
      c.fillStyle,
    )
  })
  function tile(c, img, x, y = 0) {
    const off = ((x % W) + W) % W
    c.drawImage(img, -off, y)
    c.drawImage(img, W - off, y)
  }
  return (c, t) => {
    c.drawImage(sky, 0, 0)
    tile(c, distant, t * 3)
    tile(c, middle, t * 9)
    tile(c, field, t * 17)
    tile(c, near, t * 38)
    // Trackside poles pass quickly across the glass.
    for (let i = 0; i < 3; i++) {
      const x = ((((i * 480 - t * 105) % 1440) + 1440) % 1440) - 100
      c.fillStyle = '#554a38'
      c.fillRect(x, 410, 8, 210)
      c.fillRect(x - 18, 425, 45, 5)
    }
    c.drawImage(frame, 0, 0)
  }
})
