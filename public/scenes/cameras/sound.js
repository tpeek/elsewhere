export function soundControl(toggle) {
  const button = document.createElement('button')
  button.type = 'button'
  button.id = 'sound'
  button.title = 'Toggle sound (M)'
  button.setAttribute('aria-keyshortcuts', 'm')
  button.setAttribute('aria-pressed', 'false')
  button.textContent = 'Sound off'
  const controls = document.querySelector('.controls')
  ;(controls || document.body).append(button)
  const playback = document.getElementById('play')
  let ctx,
    enabled = false
  function sync() {
    if (!ctx) return
    if (!enabled || document.hidden || playback?.textContent === 'Play') ctx.suspend()
    else ctx.resume()
  }
  button.onclick = () => {
    enabled = !enabled
    ctx = toggle(enabled)
    button.setAttribute('aria-pressed', String(enabled))
    button.textContent = enabled ? 'Sound on' : 'Sound off'
    sync()
  }
  if (playback)
    new MutationObserver(sync).observe(playback, {
      childList: true,
      characterData: true,
      subtree: true,
    })
  document.addEventListener('visibilitychange', sync)
  addEventListener('keydown', (e) => {
    if (!e.repeat && !e.metaKey && !e.altKey && !e.ctrlKey && e.key.toLowerCase() === 'm')
      button.click()
  })
}
