const artwork = document.querySelector('.dusk')
const button = document.querySelector('button')
const reduced = matchMedia('(prefers-reduced-motion: reduce)')

function setPlaying(playing) {
  artwork.classList.toggle('playing', playing)
  button.textContent = playing ? 'Pause' : 'Play'
}

setPlaying(!reduced.matches)
button.hidden = false
button.onclick = () => setPlaying(!artwork.classList.contains('playing'))
reduced.onchange = () => {
  if (reduced.matches) setPlaying(false)
}
