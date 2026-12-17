# Agent Protocol — Sandflow UI System

## Contents
- [Overview](#overview)
- [Phase 1: Discovery](#phase-1-discovery)
- [Phase 2: Content Mapping](#phase-2-content-mapping)
- [Phase 3: Token Decisions](#phase-3-token-decisions)
- [Phase 4: Build Plan Output](#phase-4-build-plan-output)
- [Phase 5: Iteration](#phase-5-iteration)
- [Quick-Reference Decision Trees](#quick-reference-decision-trees)

---

## Overview

This protocol governs every interaction where the user wants to build or adapt a Sandflow-style UI. Its purpose is to prevent the two failure modes that plague template-based design tools:

1. **Generic output** — building a page that "looks dark" but misses the design logic
2. **Mismatched structure** — using hero video when the product has no video, or benchmark charts when there's no benchmark

The protocol forces specificity before any code is emitted.

---

## Phase 1: Discovery

**Goal:** Understand the application's product, evidence, and assets in 5–7 questions. Ask all in one message — do not spread them across multiple turns.

### Discovery questions (ask all at once)

> I need to map your content to this design system before generating anything. Answer as much as you can — I'll work with what you give me and flag what I'll need to decide for you.
>
> 1. **What is the product/application?** (a SaaS tool, a model release, a portfolio, an internal dashboard, an e-commerce site, a docs page, something else?)
> 2. **What is the primary "evidence" you want to show?** This is the one thing that should make a visitor say "oh, this actually works." Examples: before/after demos, a live playground, benchmark numbers, generated output samples, a video, code output.
> 3. **What hero asset do you have?** A video (MP4), a 3D scene, an image, animated code, or nothing (text-only hero)?
> 4. **What are the 3–5 main sections the page needs?** ("Features, pricing, testimonials", "Model card, examples, download", "About, work, contact", etc.)
> 5. **Do you want an accent color?** The base system is ink (#121117) + chalk (#F7F6F3). If you have a brand color, share its hex. If not, say "no" and I'll keep the defaults.
> 6. **What framework/stack?** (plain HTML/CSS/JS, Next.js, React, Vue, Svelte, etc.)
> 7. **Is this a single landing page or multi-page site?** (If multi-page, we're designing the landing page first, then I'll ask about the others.)

### Interpreting answers

| Answer | Implication |
|--------|-------------|
| "AI tool / SaaS" | Hero: text + demo card or animated code. Sections: hero, feature grid, demo, pricing, CTA. |
| "Model release" | Hero: sticky video or large model card. Sections: hero, evidence block (I/O demos), benchmark chart, download badges. |
| "Portfolio" | Hero: left-aligned identity statement + selected work grid. No benchmark, no model badges. |
| "Docs / reference" | No sticky video. Use feature grid + code examples + minimal hero. |
| "E-commerce" | Product carousel (card-swap variant), I/O becomes "product + on-model" pairs, CTA = cart/buy. |
| "No hero asset" | Use animated code typewriter or waves background. Skip sticky video entirely. |
| "No accent color" | Keep defaults — ink/chalk is complete without an accent. |

---

## Phase 2: Content Mapping

**Goal:** Assign the user's content to component slots. Produce a filled slot table as the deliverable of this phase — confirm it with the user before writing any code.

### Slot assignment table (fill this in, then show the user)

```
[ SITE HEADER ]
  Logo: [user's logo or placeholder SVG]
  Nav items: [list from their sections]
  CTA: [primary action — "Try now", "Download", "Get started"]

[ HERO ]
  Eyebrow: [CATEGORY · QUALIFIER]
  Headline: [primary claim — specific, verb-led or declarative]
  Subline: [one supporting sentence]
  Hero asset: [video / image / animated code / none]
  Actions: [primary btn] + [secondary btn]

[ BACKGROUND TEXTURE ]
  Choice: [ASCII horizon / Waves / Plain dark]
  Reason: [why this texture fits this content]

[ EVIDENCE BLOCK 1 ]
  Component: [sticky video / I/O demo cards / card swap / code typewriter]
  Content: [what exactly it shows]

[ EVIDENCE BLOCK 2 ]
  Component: [benchmark chart / feature grid / testimonial strip]
  Content: [data or copy]

[ EVIDENCE BLOCK 3 — if needed ]
  Component: [spec table / dataset explorer / model card]
  Content: [...]

[ CTA / DOWNLOAD ]
  Variants: [model sizes / pricing tiers / single CTA]
  Links: [Hugging Face / GitHub / /app / pricing page]

[ SITE FOOTER ]
  Logo: [same as header]
  Nav columns: [from sections + legal]
  Socials: [list]
```

### Rules for good mapping

- **One evidence block = one proof point.** Don't stack two chart types in one section.
- **If the user has no video:** replace sticky video with the code typewriter or a card-swap of output images.
- **If the user has no benchmark data:** replace the chart section with a feature grid. Never invent fake benchmark data.
- **If the product is a portfolio:** "evidence" = selected work images. I/O cards become "concept → result" pairs.
- **If the product is a SaaS with pricing:** the CTA section gets the pricing tier variant of the model-size badges.

---

## Phase 3: Token Decisions

**Goal:** Confirm the design tokens before generating code. Usually a short exchange — most projects keep the defaults.

### Questions for this phase

1. **Accent color:** If the user gave a hex in Discovery, check it passes WCAG AA against `#121117`. If not, adjust lightness until it does, and show them both.
2. **Code color:** If the product has code output, confirm the `--code-em` purple (`#9D7FEA`) works for their language's syntax (Python keywords, JS, SQL, etc.). Offer to swap to a different hue.
3. **Font override:** Default is Inter + Geist Mono. If the user has a licensed typeface they want to use, confirm it's variable-weight and advise on the `font-optical-sizing` setting.
4. **Motion level:** Ask if they want `prefers-reduced-motion` support (always yes for a production site) and whether animations should be more subtle or more dramatic than the defaults.

### Token modification rules

- **Never change** `--ink`, `--chalk`, `--border`, `--muted` — these are the core contrast ratios that make the system work.
- **Can change** `--code-em` (the purple accent) — any saturated hue at ~65% lightness against `--ink`.
- **Can add** a secondary accent, e.g. `--accent-brand: #YOUR_HEX` — used only for badge backgrounds or chart subject bars.
- **Can change** `--panel` to a slightly warmer or cooler dark (e.g. `#1A1A1F` for cooler, `#211E1A` for warmer) but keep it within 10% of the base.

---

## Phase 4: Build Plan Output

**Goal:** Emit the full page as a build plan — one section per slot, in order, with ready-to-paste code.

### Output format

For each section:

```markdown
### [N]. [SLOT NAME] — [Component variant]

**Purpose:** [one sentence: what this proves or communicates]

**HTML:**
```html
[ready-to-paste snippet, tokens already applied]
```

**CSS** (paste after the token block from tokens.md):
```css
[only rules that this component adds — no token redeclarations]
```

**JS** (if needed, native ES module):
```js
[IntersectionObserver logic or animation driver]
```

**Tweaks available:**
- [parameter]: [what it controls and what range is safe]
```

### Output rules

1. All code uses `var(--token-name)` — never hardcoded hex values.
2. All JS uses `style.setProperty()` for dynamic values — never inline `style=` attribute.
3. `loading="lazy"` and `decoding="async"` on every `<img>` below the fold.
4. `preload="none"` on every `<video>` — lazy-loaded via `IntersectionObserver` and `data-src`.
5. All motion respects `@media (prefers-reduced-motion: reduce)`:
   ```css
   @media (prefers-reduced-motion: reduce) {
     *, *::before, *::after {
       animation-duration: 0.01ms !important;
       transition-duration: 0.01ms !important;
     }
   }
   ```
6. All `aria-hidden="true"` on decorative elements (canvas backgrounds, SVG icons used purely visually).
7. Skip-to-content link at the top of `<body>`:
   ```html
   <a class="skip-link" href="#main">Skip to content</a>
   ```
   ```css
   .skip-link { position: absolute; transform: translateY(-100%); }
   .skip-link:focus { transform: none; }
   ```

---

## Phase 5: Iteration

**Goal:** Refine any component the user flags without touching the others.

### Iteration protocol

When the user asks to change a component:

1. **Identify the component** by name from the components catalog.
2. **Identify the parameter** — is this a token change, an HTML structure change, a behavior change, or a content change?
3. **Make the minimum change** — do not rewrite surrounding components.
4. **Show the diff** — `before:` / `after:` for the specific block changed.
5. **State side effects** — if the change cascades (e.g. changing the grid column count affects breakpoint behavior), say so explicitly.

### Common iteration requests and correct responses

| Request | Correct response |
|---------|-----------------|
| "Make the hero bigger" | Increase `clamp()` max value for `h1` font-size, adjust section padding |
| "Add a third CTA button" | Add a `.btn.creux` variant styled as a text link — keep the button cluster max 3 items |
| "Make it lighter / less dark" | Lighten `--panel` by 8–10% only — never change `--ink` or `--chalk` |
| "Remove animations" | Add `prefers-reduced-motion` rule, or strip `data-reveal` attributes from HTML |
| "Add a nav dropdown" | Add a `<details><summary>` item following the mega-menu pattern in components.md |
| "Make it work with React" | Translate the HTML to JSX (class→className), extract each section as a component, convert the JS IntersectionObserver logic to a `useEffect` hook |
| "Make it work with Next.js" | Same as React + add `'use client'` to any component with `useEffect`, use `next/image` for `<img>` tags |
| "Make the chart interactive" | Replace inline SVG bars with a client-side charting library (Recharts for React, Chart.js for vanilla) — keep the existing CSS wrapper and caption |

---

## Quick-Reference Decision Trees

### Which background texture?

```
Has the product a strong visual output (3D, images, generated art)?
  → Plain dark — let the content provide visual interest

Is the page technical/code-first (model release, API docs, dev tool)?
  → ASCII horizon — signals "this is built by engineers"

Is the page a small card or mega-menu header?
  → Waves — small-scale, looping, low distraction
```

### Which evidence block?

```
Has a video of the product working?
  → Sticky video hero (desktop) + fallback static on mobile

Has static before/after examples?
  → I/O evidence cards (most reliable, no JS required)

Has a rotating set of output examples?
  → Card swap carousel

Has code as the primary output?
  → Animated code typewriter

Has benchmark/comparison data?
  → SVG benchmark chart (must have real data — never fabricate)

Has a list of features?
  → Feature grid (3-column)
```

### Which CTA section?

```
Open source model?             → Model size badges + Hugging Face links
SaaS with paid tiers?          → Pricing badge variant (Free/Pro/Enterprise)
Portfolio?                     → Single "Get in touch" btn + email/calendar link
Docs/library?                  → "Get started" + GitHub star button
```
