// Only callers with a catalog entry supply a scene ID. Never forward the URL or filters.
export function countView(sceneId) {
  if (
    location.origin !== 'https://tpeek.github.io' ||
    !location.pathname.startsWith('/elsewhere/') ||
    window !== window.top ||
    navigator.globalPrivacyControl ||
    navigator.doNotTrack === '1'
  )
    return
  const pixel = new Image()
  pixel.fetchPriority = 'low'
  pixel.referrerPolicy = 'no-referrer'
  const params = new URLSearchParams({
    p: sceneId ? '/view/' + sceneId : '/',
    rnd: String(Math.random()),
  })
  pixel.src = 'https://tpeek-elsewhere.goatcounter.com/count?' + params
}
