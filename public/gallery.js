import { countView } from './analytics.js'
import { scenes, local, unfinished } from './collection.js'
countView()
if (local) {
  const nav = document.querySelector('nav')
  nav.hidden = false
  nav.querySelectorAll('a')[unfinished ? 1 : 0].setAttribute('aria-current', 'page')
}
if (unfinished) await import('./unfinished/player.js')
const search = document.querySelector('input[type=search]')
const status = document.querySelector('[role=status]')
const grid = document.querySelector('.gallery')
const params = new URLSearchParams(location.search)
// Keep the published links and thumbnails available before the module loads.
if (unfinished) grid.replaceChildren()
const cards = scenes.map((scene) => {
  const published = document.getElementById(scene.id)
  if (published && grid.contains(published)) return published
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
  if (unfinished) link.setAttribute('aria-description', scene.description)
  link.append(image, text)
  grid.append(link)
  return link
})
function render() {
  const q = search.value.trim().toLowerCase()
  const query = new URLSearchParams()
  if (unfinished) query.set('view', 'unfinished')
  if (q) query.set('q', search.value)
  let count = 0
  for (const [i, scene] of scenes.entries()) {
    cards[i].hidden = !scene.title.toLowerCase().includes(q)
    cards[i].href =
      'view.html?' + new URLSearchParams({ scene: scene.id, ...Object.fromEntries(query) })
    if (!cards[i].hidden) count++
  }
  status.textContent =
    count === 0
      ? 'No scenes found. Try a different name.'
      : count + (count === 1 ? ' scene' : ' scenes')
  return query
}
search.value = params.get('q') || ''
search.hidden = false
search.oninput = () => {
  const query = render()
  history.replaceState(null, '', location.pathname + (query.size ? '?' + query : ''))
}
render()
const returned = cards.find((card) => card.id === params.get('focus'))
if (returned && !returned.hidden) returned.focus()
