document.querySelector('section').insertAdjacentHTML(
  'beforebegin',
  `<figure>
        <div
          class="dusk"
          role="img"
          aria-label="A soft apricot glow above a violet horizon fading into deep blue"
        ></div>
        <figcaption>Dusk <button type="button" hidden>Play</button></figcaption>
      </figure>`,
)
const artwork = document.querySelector('.dusk')
const button = document.querySelector('figure button')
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
