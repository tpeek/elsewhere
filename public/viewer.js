import { scenes, unfinished } from './collection.js'
import { connect } from './scenes/clock.js'
const params = new URLSearchParams(location.search)
const index = scenes.findIndex((item) => item.id === params.get('scene'))
const scene =
  scenes[index] ?? scenes.find((item) => item.id === 'codex-jellyfish-tank') ?? scenes[0]
const message = document.querySelector('#message')
const title = scene.title + ' · ' + scene.source
document.title = title + ' · Elsewhere'
document.querySelector('h1').textContent = title
document.querySelector('canvas').setAttribute('aria-label', scene.description)
params.delete('scene')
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
  if (id === 'alternate') a.textContent = 'View ' + item.source
}
link('next', scenes[(scenes.indexOf(scene) + 1) % scenes.length])
link(
  'alternate',
  scenes.find((item) => item.subject === scene.subject && item !== scene),
)
if (scene.id === 'codex-space-station-window') document.querySelector('details').hidden = false
const play = document.querySelector('button')
const storm = scene.subject === 'thunderstorm'
connect(play, storm)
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
