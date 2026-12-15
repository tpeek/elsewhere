# Elsewhere

A collection of ambient graphics. **Dusk** is a starter piece for testing playback and accessibility.

[Roadmap](ROADMAP.md) · [Accessibility plan](ACCESSIBILITY-PLAN.md) · [Security](SECURITY.md)

## Preview

Use Node 22 or later. Run `npm ci` and `npm run dev`, then visit [localhost](http://127.0.0.1:48212).
The site runs directly from `public/` with no build step or runtime dependencies.

## Verify

```sh
npm test
npm run audit
npx playwright install chromium firefox webkit
npm run browser
```

The browser suite starts its own server on port 48213. Run a single project with
`npm run browser -- --project=axe-320`. GitHub Actions keeps HTML reports for seven days.
Open the failed test in its report to see the screenshot and trace.

## Add a piece

Keep artwork styles in `public/pieces/`. Use Dusk as a reference for a static first frame.
Add a description in `public/index.html` and wire playback through `public/player.js`.
The current player targets one piece. Extend the tests to visit each piece when adding navigation.
Include a still preview and manual accessibility findings in the pull request.
