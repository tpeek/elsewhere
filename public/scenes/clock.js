// Each viewer loads one scene. Its next frame remains queued while playback is paused.
const motion = matchMedia('(prefers-reduced-motion: reduce)')
let paused = motion.matches
let draw
let pending = 0
let elapsed = 0
let last
let rendering = false
function tick(now) {
  pending = 0
  if (!paused && last !== undefined) elapsed += Math.min(now - last, 50)
  last = now
  rendering = true
  try {
    draw(elapsed)
  } finally {
    rendering = false
  }
}
export function schedule(callback) {
  draw = callback
  if (!pending && !document.hidden && !(paused && rendering)) pending = requestAnimationFrame(tick)
}
function refresh() {
  if (pending) cancelAnimationFrame(pending)
  pending = 0
  last = undefined
  if (draw) schedule(draw)
}
export function connect(button, initiallyPaused = false) {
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
