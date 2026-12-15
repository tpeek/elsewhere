# Accessibility plan

Target WCAG 2.2 A and AA. Automated checks cover a subset of the criteria.
Track each applicable criterion and the evidence for it before claiming conformance.

## Automated checks

Playwright checks focus, Space and Enter, live changes to reduced motion,
reduced motion at startup and the experience without JavaScript.
Chromium runs axe and checks horizontal overflow at 320 and 1280 pixels in both playback states and color schemes. Additional checks cover keyboard focus, target size, forced colors and 200% root text.

## Manual review for each piece

- [ ] With VoiceOver in Safari, read the title, description and control. Activate the control and verify the new action is announced.
- [ ] Navigate forward and backward with a keyboard. Check focus visibility and order. Try Option-Tab in Safari if Tab skips buttons.
- [ ] Zoom to 200% and 400%. Check for clipped text and unreachable controls in both orientations.
- [ ] Review text, controls and focus contrast across the animation cycle and in forced colors.
- [ ] Check for flashing, unexpected restarts and motion before consent when reduced motion is enabled.
- [ ] Try touch playback on a phone and check the still image with scripting disabled.

## Evidence

Record date, piece, commit, platform, browser, assistive technology, criterion,
steps, expected and observed behavior, and issue or retest link. Manual review is pending for Dusk and the imported scenes. Include the gallery filters, paired version links, idle controls and thunderstorm warning.
