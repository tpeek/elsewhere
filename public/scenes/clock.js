// Each viewer loads one scene. Its next frame remains queued while playback is paused.
const motion = matchMedia('(prefers-reduced-motion: reduce)')
let paused = motion.matches
let draw
let pending = 0
let elapsed = 0
let last
let rendering = false
let interval = 0
let nextFrame = 0
function tick(now) {
  pending = 0
  if (interval && !paused && last !== undefined && now < nextFrame - 1) {
    schedule(draw)
    return
  }
  if (interval) nextFrame = now - nextFrame >= interval ? now + interval : nextFrame + interval
  if (!paused && last !== undefined) elapsed += Math.min(now - last, interval ? 250 : 50)
  last = now
  rendering = true
  try {
    draw(elapsed)
  } finally {
    rendering = false
  }
}
export function isPaused() {
  return paused
}
export function schedule(callback) {
  draw = callback
  if (!pending && !document.hidden && !(paused && rendering)) pending = requestAnimationFrame(tick)
}
function refresh() {
  if (pending) cancelAnimationFrame(pending)
  pending = 0
  last = undefined
  nextFrame = 0
  if (draw) schedule(draw)
}
export function connect(button, initiallyPaused = false, fps = 0) {
  interval = fps ? 1000 / fps : 0
  paused ||= initiallyPaused
  const sync = () => {
    button.textContent = paused ? 'Play' : 'Pause'
  }
  sync()
  button.onclick = () => {
    paused = !paused
    sync()
    refresh()
  }
  motion.onchange = () => {
    if (motion.matches) {
      paused = true
      sync()
      refresh()
    }
  }
  document.addEventListener('visibilitychange', refresh)
  window.addEventListener('resize', refresh)
}
