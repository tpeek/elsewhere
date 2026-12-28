import { scenes as finished } from './scenes/catalog.js'
export const local = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname)
const params = new URLSearchParams(location.search)
const id = params.get('scene')
const drafts =
  local && (id ? !finished.some((item) => item.id === id) : params.get('view') === 'unfinished')
    ? (await import('./unfinished/catalog.js')).scenes
    : []
export const unfinished = Boolean(drafts.length && (!id || drafts.some((item) => item.id === id)))
export const scenes = [...(unfinished ? drafts : finished)].sort(
  (a, b) => (b.camera ?? false) - (a.camera ?? false) || a.title.localeCompare(b.title, 'en'),
)
