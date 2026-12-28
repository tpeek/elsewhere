# Elsewhere

The finished gallery opens with thirteen simulated **Security cameras** followed by seven **Ambient scenes**. Search covers both sections. The player follows the gallery order, alphabetical within each section.

- **Security cameras** — Aurora, Blizzard, Elevator, Foggy harbor, Gas station, Highway, Oil platform, Parking lot, Railroad crossing, Runway, Salmon run, Warehouse and Wind farm. In Wind farm, press C to adjust wind, fog, light and rain. Elevator, Railroad crossing and Wind farm have optional sound. Press M or use the sound button to toggle it. In Salmon run, press S for one salmon or G for a small group. Keys 1 to 4 increase water turbidity from clear to very cloudy. Press 0 to restore natural variation.
- **Ambient scenes** — Afterlight, Jellyfish, [Meanwhile](https://elsewhere.tylerpeek.com/view.html?scene=meanwhile), Orbit, Snowy streetlamp, Thunderstorm over a landscape and Zoom fractal.

Meanwhile brings the [original garden](https://github.com/tpeek/meanwhile) into the scene viewer. The gardener follows Pacific time and plants and harvests every five minutes during the day. Press Play after pausing to catch up with everyone else.

On localhost, switch between **Finished** and **Unfinished**. The latter contains Dusk and 39 experiments. The public repository includes their source, but GitHub Pages excludes the entire `public/unfinished/` directory.

[View Elsewhere](https://elsewhere.tylerpeek.com/) · [Roadmap](ROADMAP.md) · [Accessibility plan](ACCESSIBILITY-PLAN.md) · [Security](SECURITY.md)

## Development

Use Node 22.22.2 (or a version matching the engines field in package.json). Install with `npm ci --ignore-scripts`, then run
`npx playwright install chromium firefox webkit` once per Playwright version.
Run `npm run dev` and open [the preview](http://127.0.0.1:48212). Override
the preview and test ports independently with PORT and TEST_PORT.

Edit public/ directly. The server supports nested directory indexes, scripts,
styles, images, fonts, media and JSON. Use external scripts and styles under
the [sample security policy](tools/headers.js).

## Verification

| Command             | Scope                                                                 |
| ------------------- | --------------------------------------------------------------------- |
| npm run check       | Lint, Node coverage, dependency audit and all required browser checks |
| npm run lint        | ESLint, Stylelint, HTML validation and Prettier                       |
| npm run format      | Apply formatting                                                      |
| npm test            | Node tests                                                            |
| npm run test:e2e    | Three browser engines, including Chromium load budgets                |
| npm run test:a11y   | Axe, forced colors and text scaling at two widths                     |
| npm run test:visual | Advisory comparison against local baselines                           |

Run `npm run test:visual -- --update-snapshots` on the unchanged base before editing.
Compare with the same browser version and OS. Pull requests generate home page
baselines from the base commit at 375 and 1280 pixels. Review any differences
in the visual artifact. Snapshots stay local.

Every HTML file is discovered by tests/pages.js. Add journeys under tests/browser
and interactive states under tests/accessibility. Initial load budgets per page
are 30 requests, 1 MiB of decoded resources and 200 KiB of scripts. Adjust
[the budgets](tests/browser/performance.spec.js) deliberately. Browser reports include
initial script function usage, load sizes, scans and failure diagnostics for seven days.
Node coverage appears in the Actions summary.

## Scene viewer

Open a card for a full-window scene. Move the pointer, tap or press a key to reveal the controls. Use the version link to compare interpretations. Reduced motion starts scenes paused. Thunderstorm always starts paused because it contains lightning.

When publishing a scene, add its card to the alphabetical list in `public/index.html` and its `view.html?scene=` URL to `public/sitemap.xml`. The discovery tests check both against the finished catalog.

Finished scenes have individual JPEG previews. Local experiments share a WebP contact sheet. Only the selected module loads in the viewer. Orbit loads larger [Earth imagery](EARTH-CREDITS.md) on demand. The initial page budgets above cover the gallery and default viewer.

## Add a piece

Start experiments in `public/unfinished/` and register them in its catalog. Use the shared `public/scenes/clock.js` for scheduling. To promote a scene, move its module and catalog entry to `public/scenes/`, update relative imports, remove the tile index and add a 16:9 JPEG named for the scene ID to `public/stills/`. Update the static preview list in `index.html` and the gallery tests. Keep the original contact sheet tile numbers for the remaining experiments.

## GitHub Pages

Changes to `public/` or the Pages workflow on `main` publish automatically. To republish the current site, run **Publish Elsewhere** on `main` in GitHub Actions. Set the Pages custom domain to `elsewhere.tylerpeek.com` and point its DNS CNAME to `tpeek.github.io`. Keep asset paths relative.

### Google Search Console

Use the `https://elsewhere.tylerpeek.com/` property in [Search Console](https://search.google.com/search-console/).
Keep the `google-site-verification` tag in `public/index.html` when editing the homepage.
In **Sitemaps**, check that Google processed the [live sitemap](https://elsewhere.tylerpeek.com/sitemap.xml)
and compare discovered pages with the deployed URLs. Inspect the full `view.html?scene=` URL when checking a new scene.

## Traffic

Only top-level visits on the published GitHub Pages site send a low-priority image request to [GoatCounter](https://tpeek-elsewhere.goatcounter.com/). The counter uses a fixed page or catalog path and a random cache buster. It omits query strings and referrers and skips local previews, embedded pages, Do Not Track and Global Privacy Control.

### Legacy scenes

Run `npm run build:legacy` to generate separate ES5 scripts for all eight finished scenes. Both `npm run dev` and GitHub Pages run this step automatically. Restart the dev server after editing the scene or legacy drawing helpers.

Browsers without module support use the existing gallery and `view.html?scene=jellyfish` URLs. Afterlight needs WebGL 1 and shares the modern city layout and palettes, with simplified signs, traffic, weather and lighting. Jellyfish uses the modern 420-row target. Snowy streetlamp uses one canvas pixel per CSS pixel, caches the street background and animates 120 flakes. Thunderstorm renders the sky at half resolution and starts paused with a lightning warning. Zoom fractal uses WebGL 1 with a live Canvas 2D Mandelbrot fallback for devices without a working high-precision shader. Orbit uses smaller Earth maps and skips regional tiles. It draws Earth directly to a 768 × 486 WebGL canvas at the player frame rate, or at 4 frames per second with software rendering. The player targets up to 24 frames per second. The browser tests simulate script selection and missing canvas APIs. Check animation speed, touch controls and rotation on an actual iOS 9 device as well.
