# Animation archetypes

Each archetype has a template in `templates/`. Copy the template closest to your topic and replace only the data and the math.

## 1. Step-through (discrete state machine)
- **Use when** the concept is a finite sequence of conceptually distinct operations: Laplace expansion terms, algorithm phases, backprop layers.
- **Data shape:** `steps: Array<State>`, precomputed, or `compute(state) -> nextState`. `N = steps.length`.
- **Timeline:** `init → step 1 … step N → done`. Each step changes the highlight, the narration and the progress counter.
- **Controls:** primary `Next`/`Step` (the label can name the action, e.g. "Add term j = 2") and `Reset`. Play/Pause is optional (auto-advance every 700–1000 ms).
- **Elements:** HTML grid or SVG, a narration block (2–3 mono lines), a status string `k / N`.
- **Motion:** CSS `transition` on colour and opacity, 300ms, `cubic-bezier(0.4,0,0.2,1)`. No rAF needed.
- **Template:** `step-through-algorithm.html` (k-means: assign/update phases plus a rAF lerp for centroids).

## 2. Continuous plot animation (rAF + lerp)
- **Use when** a value evolves over a continuous space: gradient descent, regression line fitting, decision boundaries, learning-rate comparisons.
- **Data shape:** `path: Array<[x,y]>` (iterates) plus a field `f(x,y)` for the background. Domain `{x:[a,b], y:[c,d]}`.
- **Timeline:** `idle → playing (advance k every ~450ms/speed) → converged`. The display position `pos` lerps toward `path[k]` every frame.
- **Controls:** Play/Pause, Step, Reset, Speed slider (0.25–3×). Readout: `step k/N · loss X`.
- **Elements:** a `<canvas>` sized by ResizeObserver with a DPR transform. Cache the background (heatmap and contours) in an offscreen canvas and redraw it only on resize.
- **Motion:** frame-rate independent lerp `f = 1 - (1-0.1)^(dt/16.67)`. With reduced motion, use `f = 1`.
- **Template:** `gradient-descent.html`.

## 3. Matrix / heatmap stepping
- **Use when** a matrix operation fills an output cell by cell: matmul, convolution, attention scores, determinant minors.
- **Data shape:** input matrices `A (m×k)`, `B (k×n)`, output `C (m×n)`. Step index `s ∈ [0, m·n]` → `(i,j) = (⌊(s−1)/n⌋, (s−1) mod n)`.
- **Timeline:** for each step, highlight row i of A and column j of B, dim the rest (opacity 0.25–0.35), reveal `C[i][j]` with an accent tint and a brief scale pop, and print the dot-product terms.
- **Controls:** `Next Step`, `Reset`, status `s / m·n cells`.
- **Elements:** CSS grid of 32–36px cells, mono 11px tabular-nums, plus a 3-line calc block.
- **Template:** `matrix-multiply.html`.

## Choosing quickly
| Concept | Archetype |
|---|---|
| Optimiser trajectory, loss curve, fitting | 2 |
| Matrix/tensor op, convolution, attention | 3 |
| Clustering, tree splits, search, recursion | 1 (+ lerp for moving entities) |
