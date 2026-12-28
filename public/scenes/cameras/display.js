import { schedule } from '../clock.js'
// The same playback-time origin, type scale and lower corners as Gas station.
export function cameraDisplay(number) {
  const canvas = document.getElementById('scene')
  const message = document.getElementById('message')
  const status = 'Connecting to simulated feed…'
  message.textContent = status
  const layer = document.createElement('div')
  layer.id = 'camera-display'
  Object.assign(layer.style, {
    position: 'fixed',
    pointerEvents: 'none',
    userSelect: 'none',
    zIndex: '-1',
    fontFamily: 'monospace',
    fontWeight: 'bold',
    color: '#f1f3eb',
    textShadow: '0 1px 2px #000, 0 0 3px #000b',
    lineHeight: '1',
    whiteSpace: 'nowrap',
  })
  canvas.after(layer)
  const label = (tag, text) => {
    const el = document.createElement(tag)
    el.textContent = text
    el.style.position = 'absolute'
    layer.append(el)
    return el
  }
  const id = label('span', 'CAM ' + number)
  const clock = label('time', '02:17:38')
  clock.setAttribute('aria-label', 'Simulated camera time')
  const badge = label('span', 'SIMULATED FEED')
  badge.style.letterSpacing = '.06em'
  badge.style.opacity = '.88'
  const controls = document.querySelector('.controls')
  const title = document.querySelector('header')
  function layoutDisplay() {
    const r = canvas.getBoundingClientRect()
    const x = Math.max(0, r.left),
      y = Math.max(0, r.top)
    const w = Math.min(innerWidth, r.right) - x,
      h = Math.min(innerHeight, r.bottom) - y
    const size = Math.max(12, Math.round(Math.min(w / 32, h / 26)))
    const px = (n) => Math.round(n) + 'px'
    Object.assign(layer.style, {
      left: px(x),
      top: px(y),
      width: px(w),
      height: px(h),
      fontSize: px(size),
    })
    const inset = px(size)
    id.style.left = clock.style.right = badge.style.right = inset
    const active = !document.body.classList.contains('idle')
    const ui = active && controls && controls.getBoundingClientRect()
    const head = active && title && title.getBoundingClientRect()
    const under = ui && ui.right > x + w - size * 6.5 ? Math.max(0, y + h - ui.top) : 0
    id.style.bottom = clock.style.bottom = px(under + size * 0.83)
    badge.style.top = px(size + (head ? Math.max(0, head.bottom - y) : 0))
    badge.style.fontSize = px(Math.max(10, size * 0.51))
    layer.style.filter = 'blur(' + Math.min(0.8, size * 0.023) + 'px)'
  }
  new ResizeObserver(layoutDisplay).observe(canvas)
  if (controls) {
    new MutationObserver(layoutDisplay).observe(document.body, {
      attributes: true,
      attributeFilter: ['class'],
    })
    new ResizeObserver(layoutDisplay).observe(controls)
    new ResizeObserver(layoutDisplay).observe(title)
  }
  addEventListener('resize', layoutDisplay)
  layoutDisplay()
  const pair = (n) => String(Math.floor(n)).padStart(2, '0')
  function play(render) {
    if (message.textContent === status) message.textContent = ''
    let origin,
      lastSecond = -1
    function frame(ms) {
      origin ??= ms
      const elapsed = ms - origin
      const total = (2 * 3600 + 17 * 60 + 38 + Math.floor(elapsed / 1000)) % 86400
      if (lastSecond !== total) {
        lastSecond = total
        clock.textContent = [total / 3600, (total / 60) % 60, total % 60].map(pair).join(':')
      }
      render(elapsed)
      schedule(frame)
    }
    schedule(frame)
  }
  function fail(reason) {
    message.textContent = reason
  }
  return { canvas, play, fail }
}
