import { countView } from './analytics.js'
import { scenes, unfinished } from './collection.js'
import { connect, isPaused } from './scenes/clock.js'
const params = new URLSearchParams(location.search)
const index = scenes.findIndex((item) => item.id === params.get('scene'))
const scene = scenes[index] ?? scenes.find((item) => item.id === 'jellyfish') ?? scenes[0]
countView(scene.id)
const message = document.querySelector('#message')
const title = scene.title
document.title = title + ' · Elsewhere'
if (!unfinished) {
  const canonical = document.createElement('link')
  canonical.rel = 'canonical'
  canonical.href = 'https://elsewhere.tylerpeek.com/view.html?scene=' + scene.id
  document.head.append(canonical)
  document.querySelector('meta[name="description"]').content = scene.description
}
document.querySelector('h1').textContent = title
document.querySelector('canvas').setAttribute('aria-label', scene.description)
params.delete('scene')
params.delete('source')
if (unfinished) params.set('view', 'unfinished')
else params.delete('view')
const filters = params.toString()
const back = new URLSearchParams(filters)
back.set('focus', scene.id)
document.querySelector('#back').href = './?' + back
const link = (id, item) => {
  if (!item) return
  const a = document.getElementById(id)
  a.href = '?scene=' + item.id + (filters ? '&' + filters : '')
  a.hidden = false
}
const current = scenes.indexOf(scene)
link('previous', scenes[(current + scenes.length - 1) % scenes.length])
link('next', scenes[(current + 1) % scenes.length])
link(
  'alternate',
  scenes.find((item) => item.subject === scene.subject && item !== scene),
)
if (scene.id === 'codex-space-station-window') document.querySelector('details').hidden = false
const play = document.querySelector('#play')
const fullscreen = document.querySelector('#fullscreen')
if (document.fullscreenEnabled) {
  const error = 'Fullscreen is unavailable in this browser window.'
  function syncFullscreen() {
    fullscreen.textContent = document.fullscreenElement ? 'Exit fullscreen' : 'Fullscreen'
    fullscreen.title = fullscreen.textContent + ' (F)'
    if (message.textContent === error) message.textContent = ''
  }
  syncFullscreen()
  fullscreen.hidden = false
  document.addEventListener('fullscreenchange', syncFullscreen)
  fullscreen.addEventListener('click', async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen()
      else await document.documentElement.requestFullscreen()
    } catch {
      // Preserve scene warnings such as the lightning notice.
      if (!message.textContent) message.textContent = error
    }
  })
  window.addEventListener('keydown', (event) => {
    if (
      event.key.toLowerCase() !== 'f' ||
      event.repeat ||
      event.altKey ||
      event.ctrlKey ||
      event.metaKey ||
      event.defaultPrevented
    )
      return
    if (event.target.closest?.('input, select, textarea, [contenteditable]')) return
    fullscreen.click()
  })
}

const storm = scene.subject === 'thunderstorm'
connect(play, storm, scene.id === 'night-shift' ? 10 : 0)
if (storm) {
  message.textContent = 'This scene contains lightning flashes.'
  play.addEventListener(
    'click',
    () => {
      message.textContent = ''
    },
    { once: true },
  )
}
try {
  // A paused camera can show its still without compiling shaders or baking light maps.
  if (scene.camera && scene.source === 'WebGL' && isPaused()) {
    const canvas = document.getElementById('scene')
    canvas.width = 960
    canvas.height = 540
    canvas.style.background = 'center / contain no-repeat url("stills/' + scene.id + '.jpg")'
    play.hidden = false
    await new Promise((resolve) => play.addEventListener('click', resolve, { once: true }))
    canvas.style.background = ''
  }
  await scene.load()
  play.hidden = false
} catch (error) {
  message.textContent = 'This scene could not load. Try refreshing or choose another scene.'
  console.error(error)
}

// Keep the canvas clear during playback. Reveal controls before keyboard navigation.
let idleTimer
function reveal() {
  document.body.classList.remove('idle')
  clearTimeout(idleTimer)
  idleTimer = setTimeout(() => {
    if (play.textContent === 'Pause' && !document.querySelector('details[open], :focus-visible')) {
      document.body.classList.add('idle')
    }
  }, 4000)
}
for (const event of ['pointermove', 'pointerdown', 'keydown', 'focusin', 'click']) {
  window.addEventListener(event, reveal)
}
reveal()
