# Agent protocol: building a new animation

## 1. Receive the topic
Write down three things in one line each:
- the concept,
- the data (shapes and sizes),
- the "aha" moment the learner must see.

Precompute all states in JS. Never compute anything that depends on animation timing.

## 2. Choose an archetype
```
Is the output a matrix filled cell by cell?               → 3 matrix-multiply.html
Does a point or line move through a continuous space?     → 2 gradient-descent.html
Otherwise (discrete phases, clustering, trees, search)    → 1 step-through-algorithm.html
```

## 3. Lay out the card
- Copy the chosen template. Keep the `:root` token block from `tokens.md` unchanged.
- Structure, top to bottom:
  1. `h3` title (14px/600), in the form "X, One Step at a Time".
  2. One-line `.sub` explainer (12px, `--text-2`).
  3. `.stage`, with min-height 300px.
  4. `.controls`.
  5. Narration or readout, in mono 11px.

## 4. Implement the core
- **Discrete:** use `state = {step}` and `render()`, and derive everything from `step`. Toggle CSS classes and let the 300ms transitions animate.
- **Continuous:** keep `target = path[k]` and `pos`, and run a single `requestAnimationFrame(tick)` loop that:
  - computes `dt` clamped to 64ms,
  - accumulates time to advance `k` while playing,
  - lerps `pos` with the frame-rate-independent factor,
  - calls `draw()`.
- Canvas: use a ResizeObserver, `canvas.width = cssW * devicePixelRatio`, `ctx.setTransform(dpr,0,0,dpr,0,0)`, and cache static layers offscreen.
- SVG: use a `viewBox` for responsiveness and update attributes, not innerHTML, every frame.

## 5. Wire the controls
- Play toggles its label Play ↔ Pause.
- Step pauses, then advances one step.
- Reset pauses and restores the initial state.
- Disable Step/Next at the end.
- The speed slider scales the advance interval.
- Buttons use mono 13px, 6px radius, accent outline, `#22c55e22` hover and `scale(.95)` active.

## 6. Self-check (all must hold)
- [ ] Single `.html` with no `<link>`, CDN `<script src>` or URL imports (`grep -E 'src=|href=|import '`).
- [ ] No console errors. Playwright: open the file, click the primary button, the screenshot changes.
- [ ] Motion is smooth: one rAF loop, no layout thrash, background cached.
- [ ] `prefers-reduced-motion` makes the lerp jump (`f=1`) and disables CSS transitions.
- [ ] Width works from 320px to 900px. The canvas is crisp on DPR 2.
- [ ] Numbers are mono and tabular. The accent is used only for active or primary items.
- [ ] Axes are labelled. The readout or narration updates on every step.
- [ ] The math is correct. Verify one step by hand.

## 7. Failure modes
| Symptom | Fix |
|---|---|
| Blurry canvas | Apply the DPR scaling and `setTransform`. |
| Drawing spills outside the axes | Call `ctx.clip()` to the plot rect before drawing contours or heatmaps. |
| Speed varies with monitor Hz | Use `1-(1-f)^(dt/16.67)`, not a constant `f`. |
| Jump after a tab switch | Clamp `dt` to ≤64ms. |
| Multiple loops after Reset | Start rAF once. Reset only state. |
| Transition does not play on a new cell | Add the class in the next `requestAnimationFrame`. |
| Hover looks wrong on touch | Keep the `:active` scale as the feedback. |
| Font fallback shifts layout | Use `font-variant-numeric: tabular-nums` and fixed cell sizes. |
