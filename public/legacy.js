// Classic script selected by browsers without module support.
;(function () {
  document.body.classList.add('legacy')
  var card = document.getElementById('jellyfish')
  if (card) {
    var cards = document.querySelectorAll('.gallery a')
    for (var i = 0; i < cards.length; i++) cards[i].hidden = cards[i] !== card
    return
  }
  var message = document.getElementById('message')
  if (/[?&]scene=/.test(location.search) && !/[?&]scene=jellyfish(&|$)/.test(location.search)) {
    message.textContent = 'Only Jellyfish is available in this browser. '
    var link = document.createElement('a')
    link.href = '?scene=jellyfish'
    link.textContent = 'Watch Jellyfish'
    message.appendChild(link)
    return
  }
  document.title = 'Jellyfish · Elsewhere'
  document.querySelector('h1').textContent = 'Jellyfish'
  document.getElementById('scene').setAttribute('aria-label', 'Jellyfish drifting above a reef')
  message.textContent = 'Loading Jellyfish…'
  var script = document.createElement('script')
  script.src = 'legacy-tank.js'
  script.onerror = function () {
    message.textContent = 'Jellyfish could not load. Please refresh the page.'
  }
  document.body.appendChild(script)
})()
