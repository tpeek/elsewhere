# Elsewhere roadmap

## Before the first release

- [ ] Review the 43 imported scenes on physical devices, including the two WebGL fallbacks.
- [ ] Complete the [manual accessibility review](ACCESSIBILITY-PLAN.md) for each piece.
- [ ] Check battery use and frame pacing on a physical phone. Suspend offscreen work when needed.
- [ ] Run the [GitHub setup checklist](SECURITY.md) and confirm checks on a trial pull request.

## In place locally

- [x] Serve a static piece with keyboard playback, reduced motion and a still fallback.
- [x] Exercise playback in Chromium, Firefox and WebKit.
- [x] Scan both playback states at 320 and 1280 CSS pixels.
- [x] Configure dependency audits, weekly updates and CodeQL workflows.
- [x] Compare still frames at 375 and 1280 pixels in pull requests.
- [x] Check initial resource budgets, page metadata, internal links and load errors.
- [x] Report Node test coverage and initial Chromium script usage.

## As the collection grows

- [x] Give imported pieces stable URLs and restore keyboard focus on return.
- [ ] Publish coverage for player logic and browser journeys in pull request summaries.

## Zoom fractal

- [ ] Explore a seamless loop through a self-similar Mandelbrot region. Keep the zoom moving inward without the visible crossfade between landmarks. Check for jumps in scale, rotation and color on both WebGL and the legacy Canvas renderer.

## Jellyfish · Pixel art

Checked events are playable in the [finished tank](public/scenes/jellyfish.js). On localhost, expand Admin controls to try all events, including those still under review. The original ten are the fish school, whale, bubbles, glow, swarm, turtle, manta, crab, giant jelly and sunbeams.

The tank also has a squid, anglerfish, eel, pufferfish, message in a bottle and Nessie. The diver appears during Nessie’s visit. The checklist tracks a standalone diver and a separate sea monster silhouette.

### Creatures

- [x] Seahorse
- [x] Octopus
- [x] Shark
- [x] Dolphin pod
- [x] Clownfish pair
- [x] Lanternfish school
- [x] Barracuda circle (fish tornado)
- [x] Sunfish
- [x] Hammerhead pair
- [x] Hermit crab
- [ ] Creeping starfish
- [ ] Nautilus

### Phenomena

- [ ] Marine snow storm
- [ ] Plankton bloom
- [ ] Current surge that makes everything sway
- [ ] Thermal vent plume
- [ ] Lightning flash through the surface
- [ ] Rain ripples overhead
- [ ] Eclipse dimming
- [ ] Aurora ribbon
- [ ] Sonar rings from whale song
- [ ] Red tide
- [ ] Caustics shimmer
- [ ] Bait ball

### Objects and quirks

- [ ] Treasure chest opening
- [ ] Shipwreck silhouette
- [ ] Sinking anchor
- [ ] Diver
- [ ] Submarine with a light beam
- [ ] Old boot
- [ ] Coins sparkling down
- [ ] Floating lantern
- [ ] Rubber duck at the surface
- [ ] Sea monster silhouette
- [ ] UFO beam
