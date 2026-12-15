import { mount } from '../../scenes/codex/ambient.js'
mount(({ W, H }) => {
  const size = 320,
    rows = 203,
    max = 115
  const buffer = document.createElement('canvas')
  buffer.width = size
  buffer.height = rows
  const g = buffer.getContext('2d'),
    image = g.createImageData(size, rows),
    data = image.data
  const palette = Array.from({ length: 512 }, (_, i) => {
    const a = (i / 511) * Math.PI * 2
    return [
      Math.round(130 + 110 * Math.cos(a + 0.2)),
      Math.round(130 + 105 * Math.cos(a + 2.2)),
      Math.round(145 + 100 * Math.cos(a + 3.8)),
    ]
  })
  const start = document.createElement('canvas')
  start.width = size
  start.height = rows
  let previous = -1
  function paint(progress) {
    const span = 0.055 * Math.pow(0.0018, progress)
    const cx = -0.743643887037151,
      cy = 0.13182590420533
    let k = 0
    for (let y = 0; y < rows; y++) {
      const ci = cy + ((y / rows - 0.5) * span * rows) / size
      for (let x = 0; x < size; x++) {
        const cr = cx + (x / size - 0.5) * span
        let zr = 0,
          zi = 0,
          n = 0,
          rr = 0,
          ii = 0
        while (rr + ii <= 4 && n < max) {
          zi = 2 * zr * zi + ci
          zr = rr - ii + cr
          rr = zr * zr
          ii = zi * zi
          n++
        }
        if (n === max) {
          data[k++] = 12
          data[k++] = 17
          data[k++] = 30
        } else {
          const smooth = n + 1 - Math.log2(Math.log2(Math.sqrt(rr + ii)))
          const col = palette[((Math.floor(smooth * 13) % 512) + 512) % 512]
          data[k++] = col[0]
          data[k++] = col[1]
          data[k++] = col[2]
        }
        data[k++] = 255
      }
    }
    g.putImageData(image, 0, 0)
  }
  paint(0)
  start.getContext('2d').drawImage(buffer, 0, 0)
  return (c, t) => {
    // Overlap the end and beginning of each zoom to soften the restart.
    const p = (t % 32) / 32,
      tick = Math.floor(t * 10)
    if (tick !== previous) {
      paint(p)
      previous = tick
    }
    c.imageSmoothingEnabled = true
    c.drawImage(buffer, 0, 0, W, H)
    if (p > 0.88) {
      const a = (p - 0.88) / 0.12
      c.globalAlpha = a * a * (3 - 2 * a)
      c.drawImage(start, 0, 0, W, H)
      c.globalAlpha = 1
    }
  }
})
