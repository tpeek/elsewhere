export const scenes = [
  {
    id: 'oil-platform-cam',
    camera: true,
    subject: 'oil-platform-cam',
    title: 'Oil platform',
    caption: 'Floodlights pick out steel walkways above the waves as a ship passes offshore.',
    description:
      'A simulated camera looks down from an offshore oil platform onto floodlit decks and dark, moving water.',
    source: 'WebGL',
    load: () => import('./cameras/oil-platform-cam.js'),
  },
  {
    id: 'elevator-cam',
    camera: true,
    subject: 'elevator-cam',
    title: 'Elevator',
    caption: 'The doors slide open on a different empty hallway at each stop.',
    description:
      'A simulated security camera inside an elevator watches the doors open onto empty hallways on different floors.',
    source: 'WebGL',
    load: () => import('./cameras/elevator-cam.js'),
  },
  {
    id: 'railroad-crossing-cam',
    camera: true,
    subject: 'railroad-crossing-cam',
    title: 'Railroad crossing',
    caption: 'An endless freight train rolls past flashing crossing lights on a rainy night.',
    description:
      'A simulated security camera watches a freight train pass through a rural railroad crossing at night.',
    source: 'WebGL',
    load: () => import('./cameras/railroad-crossing-cam.js'),
  },
  {
    id: 'empty-parking-lot-cam',
    camera: true,
    subject: 'empty-parking-lot-cam',
    title: 'Parking lot',
    caption: 'Headlights sweep across rain-soaked pavement between empty parking spaces.',
    description:
      'A simulated security camera watches rain and passing headlights in a nearly empty parking lot.',
    source: 'WebGL',
    load: () => import('./cameras/empty-parking-lot-cam.js'),
  },
  {
    id: 'alaskan-blizzard-cam',
    camera: true,
    subject: 'alaskan-blizzard-cam',
    title: 'Blizzard',
    caption: 'Wind drives snow past a workshop under a single yard light in rural Alaska.',
    description:
      'A simulated security camera watches snow sweep across a workshop yard in rural Alaska.',
    source: 'WebGL',
    load: () => import('./cameras/alaskan-blizzard-cam.js'),
  },
  {
    id: 'foggy-harbor-cam',
    camera: true,
    subject: 'foggy-harbor-cam',
    title: 'Foggy harbor',
    caption: 'Fishing boats rock under the dock lights as fog rolls across the harbor.',
    description:
      'A simulated security camera looks across a foggy fishing harbor at night as boats rock under dock lights.',
    source: 'WebGL',
    load: () => import('./cameras/foggy-harbor-cam.js'),
  },
  {
    id: 'highway-cam',
    camera: true,
    subject: 'highway-cam',
    title: 'Highway',
    caption: 'Headlights and taillights pass on a quiet two-lane highway at night.',
    description:
      'A simulated roadside camera watches headlights and taillights pass on a quiet two-lane highway at night.',
    source: 'Canvas 2D',
    load: () => import('./cameras/highway-cam.js'),
  },
  {
    id: 'aurora-cam',
    camera: true,
    subject: 'aurora-cam',
    title: 'Aurora',
    caption: 'Green ribbons of light drift above a spruce forest in Alaska.',
    description:
      'A simulated camera looks north across a spruce forest as the aurora shifts over Alaska.',
    source: 'WebGL',
    load: () => import('./cameras/aurora-cam.js'),
  },
  {
    id: 'distant-airport-runway-cam',
    camera: true,
    subject: 'distant-airport-runway-cam',
    title: 'Runway',
    caption: 'Aircraft lights fade in and out of the fog above a wet airport runway.',
    description:
      'A simulated camera follows arriving and departing aircraft through the fog above a wet airport runway.',
    source: 'WebGL',
    load: () => import('./cameras/distant-airport-runway-cam.js'),
  },
  {
    id: 'salmon-run-cam',
    camera: true,
    subject: 'salmon-run-cam',
    title: 'Salmon run',
    caption: 'Salmon swim against the current as silt drifts over the riverbed in Alaska.',
    description:
      'A simulated underwater fish-counting camera watches salmon swim upstream through the silty water of an Alaskan river.',
    source: 'WebGL',
    load: () => import('./cameras/salmon-run-cam.js'),
  },
  {
    id: 'warehouse-cam',
    camera: true,
    subject: 'warehouse-cam',
    title: 'Warehouse',
    caption: 'An empty warehouse after closing time. Switch to infrared to see into the shadows.',
    description:
      'A simulated security camera watches an empty warehouse at night. Switch to infrared for a different view.',
    source: 'WebGL',
    load: () => import('./cameras/warehouse-cam.js'),
  },
  {
    id: 'night-shift',
    camera: true,
    subject: 'night-shift',
    title: 'Gas station',
    caption: 'Rain falls on an empty gas station as cars pass on the road beyond.',
    description:
      'A simulated security camera watches rain fall on an empty gas station as cars pass on the road beyond.',
    source: 'Canvas 2D',
    load: () => import('./night-shift.js'),
  },
  {
    id: 'wind-farm-cam',
    camera: true,
    subject: 'wind-farm-cam',
    title: 'Wind farm',
    caption: 'Red lights blink through drifting fog as turbines turn on the ridgeline.',
    description:
      'A simulated security camera watches wind turbines turn on distant ridges above a foggy valley at night.',
    source: 'WebGL',
    load: () => import('./cameras/wind-farm-cam.js'),
  },
  {
    id: 'afterlight',
    subject: 'afterlight',
    title: 'Afterlight',
    description:
      'Fly over a city at night as rain and snow pass through the glow of traffic and neon signs.',
    source: 'WebGL',
    load: () => import('./afterlight.js'),
  },
  {
    id: 'antigravity-infinite-fractal-zoom',
    subject: 'infinite-fractal-zoom',
    title: 'Zoom fractal',
    description:
      'A continuous, hypnotic Mandelbrot dive smoothly crossfading through spirals and seahorse valleys.',
    source: 'Antigravity',
    load: () => import('./antigravity/infinite-fractal-zoom.js'),
  },
  {
    id: 'jellyfish',
    subject: 'jellyfish-tank',
    title: 'Jellyfish',
    description:
      'Pixelated jellyfish drift above a reef as other sea creatures occasionally swim past.',
    source: 'Pixel art',
    load: () => import('./jellyfish.js'),
  },
  {
    id: 'meanwhile',
    subject: 'garden',
    title: 'Meanwhile',
    description:
      'A hand-drawn garden where everyone sees the same gardener plant and harvest a crop every five minutes.',
    source: 'Canvas 2D',
    load: () => import('./meanwhile.js'),
  },
  {
    id: 'antigravity-snowy-streetlamp',
    subject: 'snowy-streetlamp',
    title: 'Snowy streetlamp',
    description:
      'A quiet winter night under a warm amber streetlamp as snowflakes drift softly through its golden cone of light.',
    source: 'Antigravity',
    load: () => import('./antigravity/snowy-streetlamp.js'),
  },
  {
    id: 'codex-space-station-window',
    subject: 'space-station-window',
    title: 'Orbit',
    description:
      'Simulated orbital camera view of Earth, its glowing atmosphere, and station hardware',
    source: 'Codex',
    load: () => import('./codex/space-station-window.js'),
  },
  {
    id: 'antigravity-thunderstorm',
    subject: 'thunderstorm',
    title: 'Thunderstorm over a landscape',
    description:
      'Rolling storm clouds, slanted rain, wind-bent plains, and branching lightning flashes over distant ridges.',
    source: 'Antigravity',
    load: () => import('./antigravity/thunderstorm.js'),
  },
]
