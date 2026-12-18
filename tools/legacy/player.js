import { connect } from '../../public/scenes/clock.js'

const play = document.getElementById('play')
const lightning = document.body.classList.contains('lightning')
const message = document.getElementById('message')
connect(play, lightning, 24)
play.hidden = false
message.textContent = lightning ? 'This scene contains lightning flashes.' : ''
if (lightning)
  play.addEventListener('click', () => {
    message.textContent = ''
  })
let timer
function reveal() {
  document.body.classList.remove('idle')
  clearTimeout(timer)
  if (play.textContent === 'Pause')
    timer = setTimeout(() => {
      if (!document.querySelector('details[open], select:focus'))
        document.body.classList.add('idle')
    }, 4000)
}
for (const event of ['touchstart', 'mousemove', 'keydown', 'click'])
  window.addEventListener(event, reveal)
reveal()
