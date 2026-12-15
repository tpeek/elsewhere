# Elsewhere

A collection of ambient graphics. **Dusk** is a starter piece for testing playback and accessibility.

[View Elsewhere](https://tpeek.github.io/elsewhere/) · [Roadmap](ROADMAP.md) · [Accessibility plan](ACCESSIBILITY-PLAN.md) · [Security](SECURITY.md)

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

## Add a piece

Keep artwork styles in `public/pieces/`. Use Dusk as a reference for a static first frame.
Add a description in `public/index.html` and wire playback through `public/player.js`.
The current player targets one piece. Extend the tests to visit each piece when adding navigation.
Include a still preview and manual accessibility findings in the pull request.

## GitHub Pages

Changes to `public/` or the Pages workflow on `main` publish automatically. To republish the current site, run **Publish Elsewhere** on `main` in GitHub Actions. Use relative paths for assets so they load under `/elsewhere/`.
