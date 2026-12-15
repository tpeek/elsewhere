import { scenes } from './scenes/catalog.js'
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
const cards = scenes.map((scene, i) => {
  const link = document.createElement('a')
  link.id = scene.id
  const image = document.createElement('span')
  image.className = 'thumb'
  image.style.backgroundPosition = (i % 5) * 25 + '% ' + Math.floor(i / 5) * 12.5 + '%'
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
