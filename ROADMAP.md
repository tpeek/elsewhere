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
