# ADR 0005 — Evidence-first dark UI system, web fonts and reveal-only motion

Status: accepted  
Date: 2026-12-17

## Context

The phase workbenches were functional but visually inconsistent: buttons, inputs, callouts and
selection rows each repeated their own Tailwind classes, the shell used ad-hoc type sizing, and
there was no shared motion language. The learner-facing product needs a restrained dark
workbench that makes evidence and progress legible without turning learning into a game or a
marketing page.

The design reference is the Sandflow/Dust evidence-first dark language captured in
`skills/sandflow-ui-system/`: near-black ink canvas, warm off-white text, restrained panels,
Inter with Geist Mono, and reveal-on-scroll motion that never decorates. LearnHarness remains
the reference for the two-pane session shell under ADR 0003.

## Decision

### Typography and font loading

- Load **Inter** for interface and display copy and **Geist Mono** for labels, timers, IDs and
  data from Google Fonts using `<link rel="preconnect">` plus a stylesheet `<link>` in
  `app/layout.tsx` (the user explicitly requested HTML-loaded web fonts rather than local font
  files).
- Keep local fallback stacks in `app/globals.css` so the app remains usable offline; the app
  itself stays local-first even though the first font load is a network request.
- Use fluid `clamp()` scales for page-level headings (`.t-hero`, `.t-section`); reserve saturated
  ink for titles and controls, and muted ink for body copy. Labels and data use Geist Mono with
  tabular numerals.

### Palette and primitives

- Preserve the warm-dark, evidence-first identity in CSS custom properties:
  `--background #121117`, `--surface #1f1e23`, `--surface-strong #2e2d33`,
  `--ink #f7f6f3`, `--ink-muted #a8a6b0`, `--ink-faint #85838e`,
  `--accent #d7b56d`, plus `--success`, `--warning` and `--danger`.
- Accent and semantic colour are reserved for actions, state and evidence, not decoration.
- Centralise reusable classes in `app/globals.css`:
  - `.quiet-panel` for the primary workbench surface and aside cards;
  - `.btn` with `.btn-plein` (filled primary), `.btn-creux` (outlined secondary),
    `.btn-ghost`, `.btn-warning`, `.btn-danger` and size modifiers;
  - `.field` / `.field-lg` / `.field-mono` for inputs and textareas;
  - `.choice` for radio and checkbox rows;
  - `.callout` with `.callout-warning`, `.callout-danger` and `.callout-success`.
- Keep existing page labels, navigation names and role/name test selectors intact.

### Motion

- Use CSS timing tokens (`--ease-out-expo: cubic-bezier(0.16, 1, 0.3, 1)`,
  `--ease-in-out`, and short/base/reveal durations) and no animation library.
- `components/shell/motion-observer.tsx` opts server-rendered sections in with
  `data-reveal` (single element) or `data-reveal-group` (staggered direct children). It uses one
  `IntersectionObserver` with `threshold: 0.25` and
  `rootMargin: "0px 0px -60px 0px"`, unobserves after the first reveal, and uses no scroll
  listeners.
- Reveal state is progressive enhancement: `html[data-motion-ready="true"]` is set only after
  the client observer mounts, so content stays visible without JavaScript.
- `prefers-reduced-motion: reduce` reveals everything immediately and collapses animation and
  transition durations.
- Motion is limited to scroll reveals, pending bars, width progress and hover/focus transitions.
  Decorative canvases, scroll-jacked heroes, video backgrounds and 3D scenes from the reference
  system are not adopted.

### Scope of adaptation

- The Sandflow/Dust skill is used as a reference for tokens, typography, buttons and reveal
  motion, not copied wholesale into every marketing slot.
- The app keeps its two-pane shell, mobile sticky header, skip link, focus-visible ring and local
  session navigation.

## Consequences

- Shared CSS primitives make future workbench components consistent with less per-component
  class drift.
- The interface degrades to system fonts and fully visible content offline, without JavaScript
  or under reduced-motion preferences.
- Visual changes can be reviewed against `skills/sandflow-ui-system/references/` and verified
  with the existing Playwright selectors.
- No third-party code or assets were imported for this change beyond the referenced skill
  documentation; provenance obligations under ADR 0003 remain unchanged.
