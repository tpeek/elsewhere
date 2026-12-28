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
const cameras = document.getElementById('cameras')
const ambient = document.getElementById('ambient')
const grid = ambient.querySelector('.gallery')
const params = new URLSearchParams(location.search)
// Keep the published links and thumbnails available before the module loads.
if (unfinished) {
  cameras.remove()
  ambient.querySelector('.section-heading').remove()
  ambient.removeAttribute('aria-labelledby')
  ambient.setAttribute('aria-label', 'Scenes')
  grid.replaceChildren()
}
const links = scenes.map((scene) => {
  if (!unfinished) return document.getElementById(scene.id)
  const link = document.createElement('a')
  link.id = scene.id
  const tiled = Number.isInteger(scene.tile)
  const image = document.createElement(tiled ? 'span' : 'img')
  image.className = 'thumb preview'
  if (tiled) {
    image.classList.add('tile')
    image.style.backgroundPosition =
      (scene.tile % 5) * 25 + '% ' + Math.floor(scene.tile / 5) * 12.5 + '%'
  } else {
    image.src = scene.preview ?? 'stills/' + scene.id + '.jpg'
    image.alt = ''
  }
  const text = document.createElement('h2')
  text.className = 'card-title'
  text.textContent = scene.title
  link.append(image, text)
  grid.append(link)
  return link
})
const cards = links.map((link, i) => {
  const card = document.createElement('article')
  const caption = document.createElement('p')
  caption.id = link.id + '-description'
  caption.textContent = scenes[i].caption ?? scenes[i].description
  link.setAttribute('aria-describedby', caption.id)
  link.replaceWith(card)
  card.append(link, caption)
  return card
})
function render() {
  const q = search.value.trim().toLowerCase()
  const query = new URLSearchParams()
  if (unfinished) query.set('view', 'unfinished')
  if (q) query.set('q', search.value)
  let count = 0
  for (const [i, scene] of scenes.entries()) {
    const group = unfinished ? '' : scene.camera ? 'security cameras' : 'ambient scenes'
    cards[i].hidden = ![scene.title, scene.caption, scene.description, group]
      .join(' ')
      .toLowerCase()
      .includes(q)
    links[i].href =
      'view.html?' + new URLSearchParams({ scene: scene.id, ...Object.fromEntries(query) })
    if (!cards[i].hidden) count++
  }
  if (!unfinished) {
    cameras.hidden = !cameras.querySelector('article:not([hidden])')
    ambient.hidden = !ambient.querySelector('article:not([hidden])')
    for (const jump of document.querySelectorAll('.section-heading a')) {
      jump.hidden = cameras.hidden || ambient.hidden
    }
  }
  status.classList.toggle('empty', !count)
  status.textContent =
    count === 0
      ? 'No scenes found. Try a different search.'
      : count + (count === 1 ? ' scene' : ' scenes')
  return query
}
search.value = params.get('q') || ''
document.getElementById('filter').hidden = false
search.oninput = () => {
  const query = render()
  history.replaceState(null, '', location.pathname + (query.size ? '?' + query : ''))
}
render()
const returned = links.findIndex((link) => link.id === params.get('focus'))
if (returned >= 0 && !cards[returned].hidden) links[returned].focus()
