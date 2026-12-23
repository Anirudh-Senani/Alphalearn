# Reverse-engineering teardown: deep-ml.com problem widgets

Evidence base (captured 2026-12-20):
- `study/13.html` is the problem 13 page HTML (89 KB).
- `study/*.js` holds 43 Next.js/Turbopack chunks.
- `references/p13-dom-capture.txt` holds the outerHTML plus computed styles of the signed-in problem 13 widget.

Labels: **[C]** means confirmed from the files. **[I]** means inferred. **[U]** means unknown.

## 1. Scope and limits
- [C] The widget renders only for signed-in users. Signed-out HTML shows a sign-in wall.
- [C] No downloaded chunk contains the widget's strings (e.g. "One Term at a Time"). The widget code is therefore lazy-loaded after auth and was **not** captured. All behaviour below comes from the DOM and computed styles, not from widget source.
- [U] Only problem 13 was inspected. Other archetypes are inferred from ML problem categories, not observed.

## 2. DOM structure (problem 13, "Laplace, One Term at a Time") [C]
```
div.rounded-xl.border.border-zinc-800.overflow-hidden.[contain:inline-size]      592×319
├─ header div.flex.items-center.gap-3.px-4.py-3.border-b.border-zinc-800/80
│   ├─ icon box 32×32 rounded-lg border-emerald-500/40 bg-emerald-500/10 (inline SVG 16×16, stroke 1.2)
│   └─ h3 (14px bold, truncate) + p (12px zinc-400, truncate)
└─ div.overflow-x-auto > div.p-4
    ├─ div.flex.flex-wrap.justify-center.gap-4
    │   ├─ grid-cols-4 gap-1: 16 cells (32×32, rounded-md, mono 11px, transition-colors)
    │   └─ 3×3 minor grid + 3-line mono calc ("minor = -467" / "+ 3 × -467" / "= -1401")
    ├─ div.mt-3.5.flex.gap-2: <button>Add term j = 1</button> + mono status "partial sum = 0 of 0 / 4 terms"
    └─ div.mt-2.flex.gap-1.5: term chips (−1401, +171, +1304, +24) + "det(A) = 98"
```
- [C] State is expressed with **inline style** opacity: 1 for live cells, 0.25 for deleted row/col cells, 0.45 for pending chips. The active cell has inline emerald border and background. This looks like React state, with CSS transitions doing the motion.
- [C] The grid is HTML divs, not canvas or SVG. The page has 56 `svg` and 3 `canvas` elements, all outside the widget.

## 3. Motion [C unless marked]
- Every widget element carries `transition: background-color, color, border-color 0.3s cubic-bezier(0.4,0,0.2,1)`, i.e. Tailwind `transition-colors` defaults.
- The button uses `transition-all active:scale-95` as press feedback.
- No `animation` other than `none` appears on any widget node.
- The JS bundles (site-wide, owner not confirmed) contain:
  - 10 files with `requestAnimationFrame` and 3 with `getContext`.
  - Easings: `cubic-bezier(0.22,1,0.36,1)` ×6, `(0.34,1.56,0.64,1)` ×2, `(0.4,0,0.6,1)` ×2, `(0.4,0,0.2,1)` ×1, `(0.28,0.84,0.42,1)` ×1.
  - Spring configs: stiffness/damping 300/28 ×3, 300/30, 340/26, 170/12, 100/10. These are typical of a motion library. [I] Framer-motion style springs drive site chrome, and possibly widgets.

## 4. Interaction model [C for p13]
- Discrete click-to-advance. One button whose label names the next action ("Add term j = 1"). The status line gives progress as "k / N".
- No play/pause, slider or reset was observed on p13. [I] Reset probably appears after the last step, but that was not observed.

## 5. Archetype catalogue
| # | Archetype | Evidence | Example problems |
|---|---|---|---|
| 1 | Step-through (discrete) | [C] p13 | 13 Laplace determinant. [I] other linear-algebra problems |
| 2 | Continuous plot (rAF + lerp) | [I] rAF/canvas present in bundles; ML category | [I] gradient descent, linear regression, activation functions |
| 3 | Matrix/heatmap stepping | [C] p13 cell highlighting + dimming pattern | [I] matrix multiply, convolution, attention |
| 4 | Iterative algorithm (scatter) | [I] | [I] k-means, KNN, decision boundary |

Problem numbers other than 13 are **not** verified mappings.

## 6. Design takeaways (what makes it feel "deep-ml")
1. A single compact card with a header strip (icon + title + one-line explainer) over a dense body.
2. Monospace tabular numbers everywhere data appears.
3. State is shown by **opacity dimming plus an accent tint**. There is no movement for its own sake.
4. Arithmetic is narrated in 2–3 mono lines next to the visual: muted context, then the accent operation, then the dimmer result.
5. One primary action button with a label naming the next action, plus a mono progress string.
6. All colour changes run 300ms on `cubic-bezier(0.4,0,0.2,1)`.
