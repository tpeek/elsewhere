import { scenes, local, unfinished } from './collection.js'
if (local) {
  const nav = document.querySelector('nav')
  nav.hidden = false
  nav.querySelectorAll('a')[unfinished ? 1 : 0].setAttribute('aria-current', 'page')
}
if (unfinished) await import('./unfinished/player.js')
const form = document.querySelector('.filters')
const search = form.querySelector('input')
const source = form.querySelector('select')
const status = document.querySelector('[role=status]')
const grid = document.querySelector('.gallery')
const params = new URLSearchParams(location.search)
const subjects = new Set(
  scenes
    .filter((s, i) => scenes.some((other, j) => j !== i && s.subject === other.subject))
    .map((s) => s.subject),
)
const paired = source.querySelector('[value=paired]')
for (const version of new Set(scenes.map((scene) => scene.source)))
  source.add(new Option(version), paired)
if (!subjects.size) paired.remove()
const cards = scenes.map((scene) => {
  const link = document.createElement('a')
  link.id = scene.id
  const tiled = Number.isInteger(scene.tile)
  const image = document.createElement(tiled ? 'span' : 'img')
  image.className = 'thumb'
  if (tiled) {
    image.classList.add('tile')
    image.style.backgroundPosition =
      (scene.tile % 5) * 25 + '% ' + Math.floor(scene.tile / 5) * 12.5 + '%'
  } else {
    image.src = scene.preview ?? 'stills/' + scene.id + '.jpg'
    image.alt = ''
  }
  const text = document.createElement('span')
  text.textContent = scene.title
  const version = document.createElement('small')
  version.textContent = scene.source
  link.append(image, text, version)
  grid.append(link)
  return link
})
function render() {
  const q = search.value.trim().toLowerCase()
  const filter = source.value
  const query = new URLSearchParams()
  if (unfinished) query.set('view', 'unfinished')
  if (q) query.set('q', search.value)
  if (filter) query.set('source', filter)
  let count = 0
  for (const [i, scene] of scenes.entries()) {
    const match =
      !filter || filter === scene.source || (filter === 'paired' && subjects.has(scene.subject))
    cards[i].hidden = !match || !scene.title.toLowerCase().includes(q)
    cards[i].href =
      'view.html?' + new URLSearchParams({ scene: scene.id, ...Object.fromEntries(query) })
    if (!cards[i].hidden) count++
  }
  status.textContent =
    count === 0
      ? 'No scenes found. Try a different name or version.'
      : count + (count === 1 ? ' scene' : ' scenes')
  return query
}
search.value = params.get('q') || ''
source.value = params.get('source') || ''
if (source.selectedIndex === -1) source.selectedIndex = 0
form.hidden = false
form.oninput = () => {
  const query = render()
  history.replaceState(null, '', location.pathname + (query.size ? '?' + query : ''))
}
render()
const returned = cards.find((card) => card.id === params.get('focus'))
if (returned && !returned.hidden) returned.focus()
