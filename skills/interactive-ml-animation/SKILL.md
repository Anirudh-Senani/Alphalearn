---
name: interactive-ml-animation
description: Builds self-contained, deep-ml.com-style interactive ML/maths animations (dark card, green accent, monospace data, play/pause/step/reset controls) as single HTML files with inline CSS/JS. Use when asked to create an interactive visualization, animated explainer or step-through widget for an ML, linear-algebra or algorithm concept (gradient descent, matrix multiplication, k-means, convolution, decision trees, etc.).
---

# Interactive ML Animation

Produces compact, educational animations that look and feel like the widgets on deep-ml.com problem pages. These widgets were reverse-engineered from a signed-in capture of problem 13.

## Read in this order
1. `references/agent-protocol.md` explains how to build one, with a decision tree, a self-check and failure modes.
2. `references/tokens.md` holds the CSS variable block to paste verbatim.
3. `references/archetypes.md` covers data shape, timeline and controls per archetype.
4. `references/reverse-engineering.md` is the evidence behind the design (confirmed vs inferred). Read it only if fidelity questions arise.
5. `templates/*.html` are working starting points: `gradient-descent`, `matrix-multiply` and `step-through-algorithm` (k-means).

## Output contract
- **One self-contained `.html` file per animation.** All CSS and JS are inline. No CDN, no external fonts, no URL imports. Use browser APIs only (Canvas 2D, SVG, rAF, CSS transitions).
- The file must contain:
  - the token `:root` block,
  - a card with a title and one-line explainer,
  - a stage at least 300px tall with responsive width (ResizeObserver or `viewBox`),
  - controls (at minimum Step/Next and Reset; add Play/Pause and Speed for continuous archetypes),
  - a live mono readout or narration,
  - `prefers-reduced-motion` handling.

## Quality bar
- Motion is smooth and frame-rate independent:
  - lerp 0.08–0.12 per 60fps frame,
  - CSS transitions of 300ms `cubic-bezier(0.4,0,0.2,1)`,
  - a single rAF loop.
- Visual fidelity:
  - card `#09090b`, border `#27272a`, 12px radius;
  - text `#fafafa`, `#a1a1aa` and `#52525b`;
  - accent `#22c55e` only on active or primary items;
  - JetBrains Mono stack for all numbers.
- Controls respond immediately. Step always pauses playback. No console errors. Verify with a headless screenshot before and after clicking.

## Quick start
1. Pick an archetype with the decision tree in `agent-protocol.md`.
2. Copy the matching template and keep its token block and control wiring.
3. Replace the data and math, then update the title, explainer and narration strings.
4. Run the self-check list and a Playwright before/after screenshot.
