---
name: sandflow-ui-system
description: Recreates the Sandflow/Dust evidence-first dark UI design system for any web application. Guides the user through a structured discussion to understand their product, maps their content to the design system's component slots, then produces a precise component-by-component build plan with exact CSS tokens, animation specs, and copy-ready HTML/CSS/JS patterns. Use when the user wants to build, clone, adapt, or iterate on the Sandflow/Dust aesthetic — a high-contrast dark technical UI with fluid typography, IntersectionObserver scroll reveals, sticky video heroes, animated code snippets, and static evidence-first demos.
---

## Overview

This skill encodes the full Sandflow/Dust product page design system, reverse-engineered from source HTML and CSS. It operates as a **conversational build guide**: the agent first interviews the user to understand their application, then maps their content to the design system's component palette, then emits a precise build plan with exact tokens and patterns.

The design system is called **"evidence-first dark"**: every section is built to demonstrate product capability before asking anything of the user. It is not a template — it is a *philosophy* expressed through a specific visual language, and that language adapts to any domain.

## Contents
- [Reference Files](#reference-files)
- [Agent Workflow](#agent-workflow)
- [Component Slots](#component-slots)
- [Output Format](#output-format)

## Reference Files

| File | What it covers |
|------|---------------|
| `references/tokens.md` | All CSS custom properties: colors, type scale, spacing, motion, breakpoints |
| `references/components.md` | Every component with HTML structure, CSS rules, and JS logic |
| `references/agent-protocol.md` | The 5-phase discussion flow to adapt the system to any application |
| `references/philosophy.md` | Design principles, REA methodology, and adaptation rules |

## Agent Workflow

When this skill is active, follow the 5-phase protocol in `references/agent-protocol.md` exactly:

1. **Discovery** — 5–7 targeted questions about the application, product, and assets
2. **Mapping** — assign the user's content to component slots (see below)
3. **Token decisions** — confirm palette, accent, any overrides
4. **Build plan** — emit a section-by-section plan with exact code for each component
5. **Iteration** — refine any component on request, using the patterns in `references/components.md`

**Never skip to the build plan without completing Discovery.** The design system only produces the right output when it understands what "evidence" the application needs to show.

## Component Slots

Every page built on this system is composed from these slots (in order):

```
[ SITE HEADER ]          Sticky nav, mega-menu or simple, logo, single CTA
[ HERO ]                 Headline + subline + actions + hero asset (video/image/3D/none)
[ BACKGROUND TEXTURE ]   ASCII horizon, Waves canvas, or solid dark — one per page
[ EVIDENCE BLOCK 1 ]     Primary proof: I/O demos, animated code, sticky video scroll
[ EVIDENCE BLOCK 2 ]     Secondary proof: benchmark chart, feature grid, or testimonial strip
[ EVIDENCE BLOCK 3 ]     (optional) Tertiary proof: dataset explorer, model card, or spec table
[ CTA / DOWNLOAD ]       Model sizes, pricing tiers, or action buttons — always last
[ SITE FOOTER ]          Minimal: logo, nav links, socials, legal line
```

Not all slots are required. Mapping the user's content to these slots is the core of phase 2.

## Output Format

The build plan emitted in phase 4 follows this structure for each component:

```
### [SLOT NAME] — [Component variant chosen]

**Purpose:** one sentence on what this proves to the user

**HTML:**
```html
<!-- ready-to-paste snippet -->
```

**CSS** (vars from tokens.md, no overrides needed unless noted):
```css
/* targeted rules only */
```

**JS** (if needed):
```js
// IntersectionObserver or scroll logic
```

**Tweaks available:** list of parameters the user can change without breaking the system
```

Always use `style.setProperty()` for JS-driven CSS changes (not inline `style=` attribute) to stay CSP-safe.

## Dependencies

- **Inter Variable** woff2 — preloaded, variable font 100–900
- **Geist Mono** — for all code blocks (Google Fonts CDN or self-hosted)
- **No framework required** — all patterns are native ES modules
- **Three.js** — only needed if the user wants a live 3D hero; not required for the static design system
