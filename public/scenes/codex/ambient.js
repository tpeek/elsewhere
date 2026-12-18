import { schedule } from '../clock.js'
const W = 1200,
  H = 760
function random(seed) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 4294967296
  }
}
function ellipse(c, x, y, rx, ry, color, angle = 0) {
  c.fillStyle = color
  c.beginPath()
  c.ellipse(x, y, rx, ry, angle, 0, Math.PI * 2)
  c.fill()
}
function poly(c, points, color) {
  c.fillStyle = color
  c.beginPath()
  points.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)))
  c.closePath()
  c.fill()
}
function linear(c, x, y, X, Y, stops) {
  const g = c.createLinearGradient(x, y, X, Y)
  stops.forEach(([p, v]) => g.addColorStop(p, v))
  return g
}
function glow(c, x, y, r, color) {
  const g = c.createRadialGradient(x, y, 0, x, y, r)
  g.addColorStop(0, color)
  g.addColorStop(1, 'rgba(0,0,0,0)')
  c.fillStyle = g
  c.fillRect(x - r, y - r, r * 2, r * 2)
}
function layer(draw) {
  const el = document.createElement('canvas')
  el.width = W
  el.height = H
  draw(el.getContext('2d'))
  return el
}
export function mount(makeScene) {
  const canvas = document.getElementById('scene'),
    c = canvas.getContext('2d')
  const draw = makeScene({
    W,
    H,
    random,
    ellipse,
    poly,
    linear,
    glow,
    layer,
    invalidate: () => schedule(render),
  })
  let w, h, dpr, ox, oy, scale
  function resize() {
    w = innerWidth
    h = innerHeight
    dpr = document.body.classList.contains('legacy') ? 1 : Math.min(devicePixelRatio || 1, 2)
    canvas.width = Math.round(w * dpr)
    canvas.height = Math.round(h * dpr)
    scale = Math.max(w / W, h / H)
    ox = (w - W * scale) / 2
    oy = (h - H * scale) / 2
    schedule(render)
  }
  function render(stamp) {
    const time = stamp / 1000
    c.setTransform(dpr, 0, 0, dpr, 0, 0)
    if (!document.body.classList.contains('legacy')) {
      c.fillStyle = '#101820'
      c.fillRect(0, 0, w, h)
    }
    c.save()
    c.translate(ox, oy)
    c.scale(scale, scale)
    draw(c, time)
    c.restore()
    schedule(render)
  }
  addEventListener('resize', resize)
  resize()
}
