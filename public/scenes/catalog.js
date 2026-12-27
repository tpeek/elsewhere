export const scenes = [
  {
    id: 'night-shift',
    subject: 'night-shift',
    title: 'Night shift',
    description:
      'A simulated security camera watches rain fall on an empty gas station as cars pass on the road beyond.',
    source: 'Canvas 2D',
    load: () => import('./night-shift.js'),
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
