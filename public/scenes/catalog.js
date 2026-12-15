export const scenes = [
  {
    id: 'antigravity-infinite-fractal-zoom',
    subject: 'infinite-fractal-zoom',
    title: 'Infinite fractal zoom',
    description:
      'A continuous, hypnotic Mandelbrot dive smoothly crossfading through spirals and seahorse valleys.',
    source: 'Antigravity',
    load: () => import('./antigravity/infinite-fractal-zoom.js'),
  },
  {
    id: 'codex-jellyfish-tank',
    subject: 'jellyfish-tank',
    title: 'Jellyfish tank',
    description: 'Translucent jellyfish drift through a deep blue tank',
    source: 'Codex',
    load: () => import('./codex/jellyfish-tank.js'),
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
    title: 'Space station window',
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
