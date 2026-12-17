# Design Principles & Reverse-Engineering Method

## Design principles
1. **Evidence-first** — every claim on the page is backed by a visible artifact: an input/output card, a chart point with a `<title>` tooltip, a live code sample. Copy never outruns proof.
2. **Dark, high-contrast restraint** — near-black ink canvas, warm off-white text, two panel greys (`#1F1E23`, `#2E2D33`, verified in source). Colour is reserved for data.
3. **Colour means data** — accents appear only in charts, tags and dataset swatches. Verified source accents: benchmark gradient `#fd8a0b → #fc32b6 (55%) → #6105e7`; pastel swatch pairs `#7FB2F0`, `#72CBD8`, `#8ED1B0`, `#F5C842`, `#F29AB5`, `#B79CF0`.
4. **Motion reveals, never decorates** — reveal on scroll, type code, grow bars; all disabled under `prefers-reduced-motion`.
5. **Progressive, lazy, framework-free** — `preload="none"` video with `data-src`, lazy WebP (480w variants), semantic HTML (`details/summary` menus), small vanilla JS modules per component (`card-swap.css`, `objet-code.css`, `dataset.css`).
6. **Generalizes by slot, not by content** — any app (SaaS, dev tool, research, fintech, portfolio) maps its proof onto the same slots: hero claim → evidence cards → benchmark/metrics → feature grid → CTA.

## Reverse-engineering method (embedded; use on any new reference)
1. **Capture** — get the raw HTML plus every linked stylesheet/script. Note: the Dust page HTML references external CSS (`/lab.css`, `/illus.css`, …); values such as clamp sizes and easing curves live there, not in the HTML.
2. **Extract tokens** — grep hex colours by frequency, font preloads, `clamp()`, `cubic-bezier`, breakpoints. Mark each token *verified* (seen in source) or *inferred*.
3. **Inventory components** — count class names (`grep -o 'class="…"' | sort | uniq -c`) to find repeated building blocks (e.g. `vg-*` chart, `du-*` bars, `mega-*` menu, `ds-*` dataset).
4. **Map interactions** — list data-attributes driving JS (`data-src`, `data-de`, `data-frappe`, `data-cellule`, `data-fond`, `data-couleur`) and the trigger (scroll, hover, click, timer).
5. **Document** — write tokens.md / components.md entries with verified/inferred labels.
6. **Rebuild & diff** — build the minimal slice, compare side-by-side screenshots, adjust.

## Fidelity vs. tweaks
- **Locked (identity):** ink/chalk/panel greys, Inter + Geist Mono pairing, evidence-first structure, reveal-on-scroll motion language.
- **Tweakable:** accent palette (keep "colour = data"), section order, which evidence components appear, density, copy, light-mode variant (invert ink/chalk, keep panels as tinted neutrals).
- When the user asks for a tweak that breaks a locked rule, say so, offer the closest compliant option, and proceed with their choice.

## Verification caveat
Values in tokens.md not listed above as verified (type scale clamps, easing, spacing, IntersectionObserver options) are reconstructions from the earlier page analysis; confirm them against the live stylesheets when exact fidelity matters.
