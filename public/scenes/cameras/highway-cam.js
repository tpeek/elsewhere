import { cameraDisplay } from './display.js'
const { canvas, play, fail } = cameraDisplay('06')
function startCamera() {
  const W = 800,
    H = 450
  canvas.width = W
  canvas.height = H
  const g = canvas.getContext('2d')
  if (!g) return fail('This simulated feed needs Canvas 2D.')
  // Keep the original shoulder and both lanes visible on narrow screens.
  function layout() {
    const w = Math.max(1, innerWidth),
      h = Math.max(1, innerHeight)
    const scale = Math.min(w / W, h / H)
    Object.assign(canvas.style, {
      width: W * scale + 'px',
      height: H * scale + 'px',
      left: (w - W * scale) / 2 + 'px',
      top: (h - H * scale) / 2 + 'px',
    })
  }
  layout()
  addEventListener('resize', layout)
  function layer() {
    let a = document.createElement('canvas')
    a.width = W
    a.height = H
    return a
  }
  const bg = layer(),
    b = bg.getContext('2d'),
    sc = layer(),
    x = sc.getContext('2d')
  let seed = 42
  function r() {
    seed = (1664525 * seed + 1013904223) >>> 0
    return seed / 4294967296
  }
  const vx = 455,
    vy = 218,
    F = 620,
    eye = 1.65
  function p(l, z, h = 0) {
    return [vx + (F * (l - 2.5)) / z, vy + (F * (eye - h)) / z]
  }
  function poly(ctx, pts, color) {
    ctx.fillStyle = color
    ctx.beginPath()
    pts.forEach(([a, d], i) => (i ? ctx.lineTo(a, d) : ctx.moveTo(a, d)))
    ctx.closePath()
    ctx.fill()
  }
  function glow(ctx, a, d, rx, ry, rgb, alpha) {
    ctx.save()
    ctx.translate(a, d)
    ctx.scale(rx, ry)
    let q = ctx.createRadialGradient(0, 0, 0, 0, 0, 1)
    q.addColorStop(0, `rgba(${rgb},${alpha})`)
    q.addColorStop(0.18, `rgba(${rgb},${alpha * 0.72})`)
    q.addColorStop(0.5, `rgba(${rgb},${alpha * 0.18})`)
    q.addColorStop(1, `rgba(${rgb},0)`)
    ctx.fillStyle = q
    ctx.fillRect(-1, -1, 2, 2)
    ctx.restore()
  }
  let sky = b.createLinearGradient(0, 0, 0, H)
  sky.addColorStop(0, '#151919')
  sky.addColorStop(0.48, '#353936')
  sky.addColorStop(1, '#151917')
  b.fillStyle = sky
  b.fillRect(0, 0, W, H)
  glow(b, vx, vy, 330, 125, '118,119,108', 0.22)
  b.filter = 'blur(4px)'
  for (let side of [-1, 1]) {
    b.fillStyle = '#151b19'
    b.beginPath()
    b.moveTo(side < 0 ? 0 : W, vy + 60)
    for (let i = 0; i < 100; i++) {
      let a = side < 0 ? i * 4.2 : W - i * 3.75
      let f = Math.abs(a - vx) / W
      b.lineTo(a, vy - 8 - f * (35 + r() * 110) + r() * 12)
    }
    b.lineTo(vx, vy + 45)
    b.lineTo(side < 0 ? 0 : W, H)
    b.fill()
  }
  b.filter = 'none' // camera on right shoulder, looking along road
  poly(b, [p(-10, 500), p(-0.65, 500), p(-0.65, 1), p(-10, 1)], '#292d2b')
  poly(b, [p(-0.65, 500), p(8, 500), p(8, 1), p(-0.65, 1)], '#1a211e')
  poly(b, [p(-10, 500), p(-10, 1), p(-16, 1), p(-16, 500)], '#1a201d')
  for (let i = 0; i < 24000; i++) {
    let a = r() * W,
      d = vy + r() * (H - vy)
    b.fillStyle = r() < 0.5 ? '#b1b4a008' : '#00000013'
    b.fillRect(a, d, 1 + r() * 4, 1)
  }
  function stripe(l, z1, z2, w, col) {
    poly(b, [p(l - w, z1), p(l + w, z1), p(l + w, z2), p(l - w, z2)], col)
  }
  stripe(-0.85, 4, 350, 0.045, '#a4a39855')
  stripe(-9.8, 4, 350, 0.05, '#a4a39835')
  for (let z = 5; z < 200; z += 12) stripe(-5.3, z, z + 4, 0.05, '#b0a88b50')
  glow(b, vx, vy, 170, 45, '110,114,105', 0.3)
  let cars = [],
    next = [0, 2]
  function spawn(t, dir, age = 0) {
    cars.push({
      t: t - age,
      dir,
      s: 30 + Math.random() * 12,
      l: dir === 0 ? -7.5 : -2.9,
      power: 0.75 + Math.random() * 0.35,
    })
  }
  spawn(0, 0, 9)
  spawn(0, 1, 2)
  const noise = document.createElement('canvas')
  noise.width = 200
  noise.height = 113
  const n = noise.getContext('2d') // Advance both traffic and sensor noise on the original 85 ms cadence.
  let nextFrame = 0
  function frame(ms) {
    if (ms < nextFrame) return
    nextFrame = (Math.floor(ms / 85) + 1) * 85
    const t = ms / 1000
    for (let dir = 0; dir < 2; dir++)
      if (t >= next[dir]) {
        spawn(t, dir)
        next[dir] = t + 7 + Math.random() * 14
      }
    x.drawImage(bg, 0, 0)
    let active = []
    for (let a of cars) {
      let z = a.dir === 0 ? 440 - (t - a.t) * a.s : 5 + (t - a.t) * a.s
      if (z < 2 || z > 470) continue
      active.push({ ...a, z })
    }
    active.sort((a, b) => b.z - a.z)
    for (let a of active) {
      let z = a.z,
        [px, py] = p(a.l, z, 0.65),
        [, ground] = p(a.l, z)
      let s = F / z,
        red = a.dir === 1,
        rgb = red ? '255,49,30' : '255,239,207',
        visibility = Math.exp(-z / 150),
        size = Math.min(110, 3 + s * 0.46)
      let separation = s * 1.55
      // Project a full vehicle in 3D: the illuminated end is at z, the opposite end extends away.
      if (z < 180) {
        const l = a.l,
          length = 4.6,
          fade = Math.min(0.98, Math.max(0, (180 - z) / 100) * visibility)
        const V = (u, d, h) => p(l + u, z + d, h)
        const face = (points, color) =>
          poly(
            x,
            points.map((q) => V(...q)),
            color,
          )
        x.save()
        x.globalAlpha = fade
        x.filter = `blur(${Math.min(7, Math.max(1.5, s * 0.065))}px)`
        // Four tires, including the distant axle.
        for (const d of [0.85, 3.7])
          for (const u of [-0.86, 0.86])
            face(
              [
                [u - 0.14, d - 0.32, 0.04],
                [u + 0.14, d - 0.32, 0.04],
                [u + 0.14, d + 0.32, 0.04],
                [u + 0.14, d + 0.32, 0.65],
                [u - 0.14, d - 0.32, 0.65],
              ],
              '#080a09',
            )
        // Full-length body, visible passenger-side flank, hood and trunk.
        face(
          [
            [-0.94, 0, 0.28],
            [-0.94, length, 0.28],
            [-0.94, length, 0.87],
            [-0.94, 0, 0.87],
          ],
          '#101413',
        )
        face(
          [
            [0.94, 0, 0.28],
            [0.94, length, 0.28],
            [0.94, length, 0.87],
            [0.94, 0, 0.87],
          ],
          '#1b211f',
        )
        face(
          [
            [-0.94, 0, 0.87],
            [0.94, 0, 0.87],
            [0.94, length, 0.87],
            [-0.94, length, 0.87],
          ],
          '#202624',
        )
        const near = red ? 0.85 : 1.25,
          far = red ? 3.35 : 3.75
        // Sloping glass and cabin side, with a roof spanning the wheelbase.
        face(
          [
            [0.84, near, 0.87],
            [0.64, near + 0.65, 1.46],
            [0.64, far - 0.55, 1.46],
            [0.84, far, 0.87],
          ],
          '#101715',
        )
        face(
          [
            [-0.84, near, 0.87],
            [-0.64, near + 0.65, 1.46],
            [-0.64, far - 0.55, 1.46],
            [-0.84, far, 0.87],
          ],
          '#0b100f',
        )
        face(
          [
            [-0.84, far, 0.87],
            [0.84, far, 0.87],
            [0.64, far - 0.55, 1.46],
            [-0.64, far - 0.55, 1.46],
          ],
          '#101614',
        )
        face(
          [
            [-0.64, near + 0.65, 1.46],
            [0.64, near + 0.65, 1.46],
            [0.64, far - 0.55, 1.46],
            [-0.64, far - 0.55, 1.46],
          ],
          '#252b28',
        )
        face(
          [
            [-0.84, near, 0.87],
            [0.84, near, 0.87],
            [0.64, near + 0.65, 1.46],
            [-0.64, near + 0.65, 1.46],
          ],
          '#111917',
        )
        face(
          [
            [-0.94, 0, 0.28],
            [0.94, 0, 0.28],
            [0.98, 0, 0.75],
            [0.83, 0, 0.87],
            [-0.83, 0, 0.87],
            [-0.98, 0, 0.75],
          ],
          '#0b100e',
        )
        x.restore()
      }
      x.globalCompositeOperation = 'screen'
      glow(x, px, ground + size * 0.22, size + separation * 0.55, size * 2, rgb, visibility * 0.23)
      glow(
        x,
        px,
        py,
        size * 2.6 + separation * 0.45,
        size * (red ? 2.1 : 1.35),
        rgb,
        visibility * (red ? 0.28 : 0.15) * a.power,
      )
      for (let side of [-1, 1]) {
        let lx = px + (side * separation) / 2
        glow(
          x,
          lx,
          py,
          size * 1.35,
          size * (red ? 1.1 : 0.78),
          rgb,
          visibility * (red ? 0.46 : 0.34) * a.power,
        )
        glow(
          x,
          lx,
          py,
          Math.max(1.4, size * 0.45),
          Math.max(1.2, size * 0.35),
          red ? '255,100,65' : '255,255,240',
          Math.min(1, visibility * 2.1) * a.power,
        )
      }
      x.globalCompositeOperation = 'source-over'
    }
    cars = cars.filter((a) => t - a.t < 26)
    for (let i = 0; i < 5; i++)
      glow(
        x,
        ((i * 205 + t * 2) % 1100) - 150,
        vy + Math.sin(i) * 23,
        230,
        85,
        '155,160,148',
        0.055,
      )
    g.filter = 'blur(2.5px)'
    g.drawImage(sc, 0, 0)
    g.filter = 'none'
    let im = n.createImageData(200, 113)
    for (let i = 0; i < im.data.length; i += 4) {
      let v = Math.random() * 255
      im.data[i] = im.data[i + 1] = im.data[i + 2] = v
      im.data[i + 3] = 11 + Math.random() * 15
    }
    n.putImageData(im, 0, 0)
    g.drawImage(noise, 0, 0, W, H)
    let v = g.createRadialGradient(400, 220, 100, 400, 220, 480)
    v.addColorStop(0, '#0000')
    v.addColorStop(1, '#0009')
    g.fillStyle = v
    g.fillRect(0, 0, W, H)
  }
  play(frame)
}
try {
  startCamera()
} catch (error) {
  console.error(error)
  fail('The simulated camera could not start on this graphics driver.')
}
