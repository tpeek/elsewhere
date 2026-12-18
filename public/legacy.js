// Classic script selected by browsers without module support.
;(function () {
  document.body.classList.add('legacy')
  var scenes = {
    jellyfish: {
      title: 'Jellyfish',
      script: 'legacy-tank.js',
      description: 'Jellyfish drifting above a reef',
    },
    'antigravity-infinite-fractal-zoom': {
      title: 'Zoom fractal',
      script: 'legacy-fractal.js',
      description: 'A continuous zoom into the spirals of the Mandelbrot set',
    },
    'codex-space-station-window': {
      title: 'Orbit',
      script: 'legacy-orbit.js',
      description: 'Earth and its glowing atmosphere seen from an orbiting space station',
    },
    'antigravity-thunderstorm': {
      title: 'Thunderstorm over a landscape',
      script: 'legacy-storm.js',
      description: 'Storm clouds, slanted rain and branching lightning over distant ridges',
      lightning: true,
    },
    'antigravity-snowy-streetlamp': {
      title: 'Snowy streetlamp',
      script: 'legacy-snow.js',
      description: 'Snow falling through the warm glow of a streetlamp',
    },
  }
  function supported(id) {
    return Object.prototype.hasOwnProperty.call(scenes, id)
  }
  if (document.querySelector('.gallery')) {
    var cards = document.querySelectorAll('.gallery a')
    for (var i = 0; i < cards.length; i++) cards[i].hidden = !supported(cards[i].id)
    return
  }
  var message = document.getElementById('message')
  var match = /[?&]scene=([^&]*)/.exec(location.search)
  var id = match ? match[1] : 'jellyfish'
  if (!supported(id)) {
    message.textContent = 'This scene is unavailable in this browser. '
    var link = document.createElement('a')
    link.href = '?scene=jellyfish'
    link.textContent = 'Watch Jellyfish'
    message.appendChild(link)
    return
  }
  var scene = scenes[id]
  if (id === 'codex-space-station-window') document.querySelector('details').hidden = false
  if (scene.lightning) document.body.classList.add('lightning')
  document.title = scene.title + ' · Elsewhere'
  document.querySelector('h1').textContent = scene.title
  document.getElementById('scene').setAttribute('aria-label', scene.description)
  message.textContent = 'Loading ' + scene.title + '…'
  var script = document.createElement('script')
  script.src = scene.script
  script.onerror = function () {
    message.textContent = scene.title + ' could not load. Please refresh the page.'
  }
  document.body.appendChild(script)
})()
