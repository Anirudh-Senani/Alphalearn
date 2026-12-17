# Design Tokens — Sandflow UI System

## Contents
- [Color palette](#color-palette)
- [Typography](#typography)
- [Spacing and layout](#spacing-and-layout)
- [Motion](#motion)
- [Breakpoints](#breakpoints)
- [CSS custom properties block](#css-custom-properties-block)

---

## Color Palette

| Token | Value | Usage |
|-------|-------|-------|
| `--ink` | `#121117` | Page background, deepest dark |
| `--chalk` | `#F7F6F3` | Primary text, btn-filled bg, near-white warm |
| `--panel` | `#1F1E23` | Card/panel background, nav dropdown bg |
| `--panel-accent` | `#2E2D33` | Waves canvas secondary color, hover states |
| `--border` | `rgba(255,255,255,0.08)` | All subtle borders and dividers |
| `--border-strong` | `rgba(255,255,255,0.15)` | Card outlines, focus rings |
| `--muted` | `#A8A6B0` | Secondary text, metadata, timestamps |
| `--dim` | `rgba(247,246,243,0.4)` | Placeholder text, disabled states |
| `--code-em` | `#9D7FEA` | `<em>` in code (function names, strings) |
| `--code-b` | `#F7F6F3` | `<b>` in code (keywords: def, return, class) |
| `--badge-new` | `#2D6A4F` → text `#52B788` | "New" badge: dark green bg, bright green text |
| `--overlay` | `rgba(18,17,23,0.72)` | Modal/drawer scrim |

**Adaptation rule:** Keep `--ink` and `--chalk` unchanged for maximum contrast. The only safe accent swap is `--code-em` (the purple) — replace with any saturated color at 55–65% lightness against `--ink`.

---

## Typography

### Font loading
```html
<!-- In <head> — Inter preloaded for LCP -->
<link rel="preload" href="/fonts/Inter-Variable.woff2" as="font" type="font/woff2" crossorigin>

<!-- Geist Mono via Google Fonts (or self-host) -->
<link rel="preconnect" href="https://fonts.googleapis.com">
<link href="https://fonts.googleapis.com/css2?family=Geist+Mono:wght@400;500&display=swap" rel="stylesheet">
```

### CSS font stacks
```css
:root {
  --font-sans: "Inter Variable", "Inter", ui-sans-serif, system-ui, sans-serif;
  --font-mono: "Geist Mono", "Fira Code", ui-monospace, monospace;
}

body {
  font-family: var(--font-sans);
  font-optical-sizing: auto;
  -webkit-font-smoothing: antialiased;
  -moz-osx-font-smoothing: grayscale;
}
```

### Type scale (fluid, clamp-based)

| Role | CSS | Weight | Letter-spacing |
|------|-----|--------|----------------|
| **h1 / hero** | `clamp(2.5rem, 6vw, 5.5rem)` | 500–600 | `-0.04em` |
| **h2 / section** | `clamp(1.75rem, 3.5vw, 2.75rem)` | 500 | `-0.03em` |
| **h3 / sub-section** | `clamp(1.25rem, 2vw, 1.75rem)` | 500 | `-0.02em` |
| **body** | `1rem` / `1.6` line-height | 400 | `0` |
| **eyebrow** | `0.75rem` | 500 | `0.08em` |
| **meta / small** | `0.8125rem` | 400 | `0` |
| **code inline** | `0.85em` (relative to parent) | 400 | `0` |
| **code block** | `0.875rem` | 400 | `0` |

```css
h1, .t-hero {
  font-size: clamp(2.5rem, 6vw, 5.5rem);
  font-weight: 500;
  letter-spacing: -0.04em;
  line-height: 1.08;
  color: var(--chalk);
}

h2, .t-section {
  font-size: clamp(1.75rem, 3.5vw, 2.75rem);
  font-weight: 500;
  letter-spacing: -0.03em;
  line-height: 1.15;
  color: var(--chalk);
}

.eyebrow {
  font-size: 0.75rem;
  font-weight: 500;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--muted);
}

p, .body {
  font-size: 1rem;
  line-height: 1.6;
  color: var(--muted);  /* body copy is always muted, not full chalk */
}

code, pre, .mono {
  font-family: var(--font-mono);
  font-size: 0.875rem;
  line-height: 1.65;
  color: var(--chalk);
}
code em  { color: var(--code-em); font-style: normal; }
code b   { color: var(--code-b);  font-weight: 500; }
```

**Key rule:** `var(--chalk)` is for headings and interactive elements. Body copy uses `var(--muted)`. This prevents text fatigue and creates natural hierarchy with no extra visual treatment.

---

## Spacing and Layout

### Container
```css
.wrap {
  max-width: 1200px;
  margin: 0 auto;
  padding: 0 clamp(1rem, 4vw, 3rem);
  width: 100%;
}

/* Narrow content column (prose, hero headline) */
.wrap-narrow {
  max-width: 720px;
  margin: 0 auto;
  padding: 0 clamp(1rem, 4vw, 3rem);
}
```

### Section rhythm
```css
section {
  padding: clamp(4rem, 8vw, 8rem) 0;
}

section + section {
  border-top: 1px solid var(--border);
}
```

### Component gaps
```css
.stack-sm  { display: flex; flex-direction: column; gap: 1rem; }
.stack-md  { display: flex; flex-direction: column; gap: 2rem; }
.stack-lg  { display: flex; flex-direction: column; gap: 3rem; }
.cluster   { display: flex; flex-wrap: wrap; gap: 1rem; align-items: center; }
```

### Grid
```css
/* 2-column equal (I/O demo, feature pairs) */
.grid-2 { display: grid; grid-template-columns: 1fr 1fr; gap: 2rem; }

/* 3-column (feature cards, model size badges) */
.grid-3 { display: grid; grid-template-columns: repeat(3, 1fr); gap: 1.5rem; }

@media (max-width: 760px) {
  .grid-2, .grid-3 { grid-template-columns: 1fr; }
}
```

---

## Motion

The system uses `IntersectionObserver` exclusively — no scroll event listeners, no GSAP.

### Observer configuration
```js
const observer = new IntersectionObserver(
  (entries) => {
    entries.forEach(entry => {
      if (entry.isIntersecting) {
        entry.target.classList.add('visible');
        observer.unobserve(entry.target); // fire once
      }
    });
  },
  { threshold: 0.25, rootMargin: '0px 0px -60px 0px' }
);

document.querySelectorAll('[data-reveal]').forEach(el => observer.observe(el));
```

### Reveal animation
```css
[data-reveal] {
  opacity: 0;
  transform: translateY(24px);
  transition:
    opacity 600ms cubic-bezier(0.16, 1, 0.3, 1),
    transform 600ms cubic-bezier(0.16, 1, 0.3, 1);
}

[data-reveal].visible {
  opacity: 1;
  transform: none;
}
```

### Stagger children
```css
[data-reveal-group] > * {
  opacity: 0;
  transform: translateY(16px);
  transition:
    opacity 500ms cubic-bezier(0.16, 1, 0.3, 1),
    transform 500ms cubic-bezier(0.16, 1, 0.3, 1);
}

[data-reveal-group].visible > *:nth-child(1) { transition-delay: 0ms; }
[data-reveal-group].visible > *:nth-child(2) { transition-delay: 80ms; }
[data-reveal-group].visible > *:nth-child(3) { transition-delay: 160ms; }
[data-reveal-group].visible > *:nth-child(4) { transition-delay: 240ms; }
[data-reveal-group].visible > *:nth-child(5) { transition-delay: 320ms; }

[data-reveal-group].visible > * { opacity: 1; transform: none; }
```

**CSP note:** When inline styles are blocked, drive delay via `style.setProperty()`:
```js
el.style.setProperty('--delay', `${index * 80}ms`);
// then in CSS: transition-delay: var(--delay, 0ms);
```

### Timing tokens
| Name | Value | Use |
|------|-------|-----|
| `--ease-out-expo` | `cubic-bezier(0.16, 1, 0.3, 1)` | Reveals, slides in |
| `--ease-in-out` | `cubic-bezier(0.4, 0, 0.2, 1)` | Tabs, toggles |
| `--duration-fast` | `200ms` | Hover states |
| `--duration-base` | `400ms` | UI transitions |
| `--duration-reveal` | `600ms` | Scroll reveals |
| `--duration-slow` | `1000ms` | Hero entrances |

---

## Breakpoints

| Name | Value | Key behavior change |
|------|-------|---------------------|
| `--bp-mobile` | `400px` | Font minimums, narrow padding |
| `--bp-nav` | `760px` | **Critical** — sticky video → static flow; burger menu activates; mega-menu hides |
| `--bp-content` | `1200px` | Container max-width; benchmark chart switches desktop↔mobile SVG |

```css
/* Mobile-first base, desktop enhancements */
@media (min-width: 760px) { /* desktop nav, sticky video */ }
@media (max-width: 760px) { /* burger, static video, single-column */ }
@media (max-width: 400px) { /* tight mobile, font floor */ }
```

---

## CSS Custom Properties Block

Paste this into `:root` as the full token foundation:

```css
:root {
  /* Color */
  --ink:          #121117;
  --chalk:        #F7F6F3;
  --panel:        #1F1E23;
  --panel-accent: #2E2D33;
  --border:       rgba(255,255,255,0.08);
  --border-strong:rgba(255,255,255,0.15);
  --muted:        #A8A6B0;
  --dim:          rgba(247,246,243,0.4);
  --code-em:      #9D7FEA;
  --code-b:       #F7F6F3;
  --overlay:      rgba(18,17,23,0.72);

  /* Type */
  --font-sans: "Inter Variable", "Inter", ui-sans-serif, system-ui, sans-serif;
  --font-mono: "Geist Mono", "Fira Code", ui-monospace, monospace;

  /* Motion */
  --ease-out-expo: cubic-bezier(0.16, 1, 0.3, 1);
  --ease-in-out:   cubic-bezier(0.4, 0, 0.2, 1);
  --dur-fast:   200ms;
  --dur-base:   400ms;
  --dur-reveal: 600ms;
  --dur-slow:  1000ms;
}

/* Base reset */
*, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }

html {
  color-scheme: dark;
  background: var(--ink);
  color: var(--chalk);
  font-family: var(--font-sans);
  font-size: 16px;
  -webkit-font-smoothing: antialiased;
}
```
