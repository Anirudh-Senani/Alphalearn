# Component Catalog — Sandflow UI System

## Contents
- [Site Header](#1-site-header)
- [Hero Section](#2-hero-section)
- [Background Textures](#3-background-textures)
- [Sticky Video Hero](#4-sticky-video-hero)
- [Animated Code Typewriter](#5-animated-code-typewriter)
- [Card Swap Carousel](#6-card-swap-carousel)
- [I/O Evidence Cards](#7-io-evidence-cards)
- [Benchmark Chart (SVG)](#8-benchmark-chart-svg)
- [Feature Grid](#9-feature-grid)
- [Model Size Badges / CTA Row](#10-model-size-badges--cta-row)
- [Buttons](#11-buttons)
- [Site Footer](#12-site-footer)

---

## 1. Site Header

**What it is:** Sticky top bar with logo, mega-dropdown navigation, single CTA, and burger for mobile.

**HTML structure:**
```html
<header class="site-header">
  <div class="wrap barre">
    <a class="brand" href="/" aria-label="[Brand], home">
      <!-- SVG logo inline, currentColor fill so it adapts to theme -->
    </a>

    <!-- Desktop nav (details/summary = no JS needed for open/close) -->
    <nav class="menu" aria-label="Main">
      <ul>
        <li class="dd">
          <details>
            <summary>Product</summary>
            <div class="panel mega">
              <!-- mega-menu content -->
            </div>
          </details>
        </li>
        <!-- more nav items -->
      </ul>
    </nav>

    <a class="btn plein" href="/app/" target="_blank" rel="noopener">Try now</a>

    <!-- Mobile burger (details/summary, no JS) -->
    <details class="burger">
      <summary>
        <span class="burger-ic" aria-hidden="true"><i></i><i></i><i></i></span>
        <span class="sr-only">Menu</span>
      </summary>
      <nav class="drawer" aria-label="Main, mobile"><!-- mobile nav --></nav>
    </details>
  </div>
</header>
```

**CSS:**
```css
.site-header {
  position: sticky;
  top: 0;
  z-index: 100;
  background: rgba(18, 17, 23, 0.85);
  backdrop-filter: blur(16px);
  border-bottom: 1px solid var(--border);
}

.barre {
  display: flex;
  align-items: center;
  gap: 2rem;
  height: 60px;
  max-width: 1200px;
  margin: 0 auto;
  padding: 0 clamp(1rem, 4vw, 3rem);
}

.brand svg { height: 28px; width: auto; color: var(--chalk); }
.menu { margin-left: auto; }
.menu ul { display: flex; list-style: none; gap: 0.25rem; }
.menu summary {
  cursor: pointer;
  list-style: none;
  padding: 0.5rem 0.75rem;
  border-radius: 6px;
  font-size: 0.9rem;
  color: var(--muted);
  transition: color var(--dur-fast);
}
.menu summary:hover { color: var(--chalk); }
.menu details[open] summary { color: var(--chalk); }

/* Mega-menu panel */
.panel.mega {
  position: absolute;
  top: calc(100% + 8px);
  left: 0;
  right: 0;
  background: var(--panel);
  border: 1px solid var(--border);
  border-radius: 12px;
  padding: 1.5rem;
  box-shadow: 0 24px 64px rgba(0,0,0,0.5);
}

/* Mobile: hide desktop nav, show burger */
@media (max-width: 760px) {
  .menu { display: none; }
  .burger { display: block; margin-left: auto; }
}
@media (min-width: 761px) {
  .burger { display: none; }
}

/* Burger icon */
.burger-ic { display: flex; flex-direction: column; gap: 5px; width: 22px; }
.burger-ic i { height: 1.5px; background: var(--chalk); border-radius: 1px; display: block; }
```

**Key pattern:** `<details>/<summary>` for all dropdowns — zero JS, full keyboard support, no library needed. Close-on-outside-click can be added with a small `blur` listener if required.

---

## 2. Hero Section

**What it is:** Full-width opening section with eyebrow label, large headline, subline, and 2 CTAs.

**HTML:**
```html
<section class="hero">
  <div class="wrap-narrow">
    <span class="eyebrow" data-reveal>Category · Qualifier</span>
    <h1 data-reveal>Primary claim<br>in two lines max</h1>
    <p class="hero-sub" data-reveal>
      One sentence of supporting detail. Specific, not generic.
    </p>
    <div class="hero-actions cluster" data-reveal>
      <a class="btn plein" href="/app/">Primary action</a>
      <a class="btn creux" href="https://huggingface.co/...">Secondary action</a>
    </div>
  </div>
</section>
```

**CSS:**
```css
.hero {
  padding: clamp(5rem, 10vw, 10rem) 0 clamp(4rem, 8vw, 8rem);
  text-align: center; /* or left for product-focused layouts */
}

.hero h1 {
  font-size: clamp(2.5rem, 6vw, 5.5rem);
  font-weight: 500;
  letter-spacing: -0.04em;
  line-height: 1.08;
  color: var(--chalk);
  margin: 1rem 0;
}

.hero-sub {
  font-size: clamp(1rem, 1.5vw, 1.25rem);
  color: var(--muted);
  max-width: 540px;
  margin: 0 auto 2rem;
}
```

**Adaptation rules:**
- For a tool/SaaS: center alignment, verb-first headline ("Generate", "Analyze", "Build")
- For a research/model page: left alignment, declarative headline ("Dust writes the code that builds a 3D object")
- For a portfolio: left alignment, identity headline ("Designer working at the edge of motion + code")
- The eyebrow always reads: `[CATEGORY] · [QUALIFIER]` — e.g. "MODEL · OPEN WEIGHTS", "TOOL · BETA", "DESIGN · PORTFOLIO"

---

## 3. Background Textures

Three options — pick one per page. Never combine.

### Option A: ASCII Horizon (most distinctive)
Animated canvas with ASCII characters revealed by a moving gradient. Used as the hero background on the Dust page.

```html
<div class="ascii-bg" aria-hidden="true">
  <canvas class="ascii-canvas"></canvas>
</div>
```

```css
.ascii-bg {
  position: absolute;
  inset: 0;
  overflow: hidden;
  pointer-events: none;
  z-index: 0;
}
.ascii-canvas { width: 100%; height: 100%; opacity: 0.18; }
```

```js
// ASCII horizon — gradient sweeps characters into view
function initAsciiHorizon(canvas) {
  const ctx = canvas.getContext('2d');
  const chars = '01·∙░▒▓█│─┼╋';
  const cellSize = 20;
  let frame = 0;

  function draw() {
    canvas.width = canvas.offsetWidth;
    canvas.height = canvas.offsetHeight;
    const cols = Math.ceil(canvas.width / cellSize);
    const rows = Math.ceil(canvas.height / cellSize);
    ctx.font = `${cellSize * 0.65}px monospace`;
    ctx.textAlign = 'center';

    const progress = (frame % 240) / 240; // 0→1 loop
    const gradientX = progress * canvas.width;

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const x = c * cellSize + cellSize / 2;
        const y = r * cellSize + cellSize * 0.75;
        const dist = Math.abs(x - gradientX);
        const alpha = Math.max(0, 1 - dist / (canvas.width * 0.3));
        if (alpha < 0.01) continue;
        ctx.fillStyle = `rgba(247,246,243,${alpha})`;
        const ci = (c * 7 + r * 3) % chars.length;
        ctx.fillText(chars[ci], x, y);
      }
    }
    frame++;
    requestAnimationFrame(draw);
  }
  draw();
}
```

### Option B: Waves (cellular grid, used in nav card headers)
```html
<span class="waves" data-cellule="6" data-fond="#1F1E23" data-couleur="#2E2D33" aria-hidden="true"></span>
```

```js
// Waves — sine-displaced dot grid
function initWaves(el) {
  const fond   = el.dataset.fond    || '#1F1E23';
  const colour = el.dataset.couleur || '#2E2D33';
  const cell   = parseInt(el.dataset.cellule) || 6;
  const canvas = document.createElement('canvas');
  el.appendChild(canvas);
  const ctx = canvas.getContext('2d');
  let t = 0;

  function draw() {
    canvas.width  = el.offsetWidth;
    canvas.height = el.offsetHeight;
    ctx.fillStyle = fond;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = colour;
    for (let x = 0; x < canvas.width; x += cell * 2) {
      for (let y = 0; y < canvas.height; y += cell * 2) {
        const dx = Math.sin(t + x * 0.04) * 2;
        const dy = Math.cos(t + y * 0.04) * 2;
        ctx.beginPath();
        ctx.arc(x + dx, y + dy, cell * 0.35, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    t += 0.015;
    requestAnimationFrame(draw);
  }
  draw();
}
```

### Option C: Plain dark (no texture)
Just `background: var(--ink)` on `<body>`. Use for content-heavy pages where the texture would compete.

---

## 4. Sticky Video Hero

The page's most sophisticated layout: a video element `position: sticky` within a tall scroll container, then transitions to normal flow when the user has scrolled past it.

**HTML:**
```html
<section class="video-section">
  <!-- The sticky container — tall enough to give scroll time -->
  <div class="video-sticky-wrap">
    <div class="video-sticky" aria-hidden="true">
      <video
        muted loop playsinline preload="none"
        poster="/media/hero-poster.webp"
        data-src="/media/hero.mp4"><!-- lazy loaded -->
      </video>
    </div>
  </div>

  <!-- Content that scrolls beneath the sticky video -->
  <div class="video-content wrap">
    <p class="eyebrow">Section label</p>
    <h2>Headline that explains what you're watching</h2>
    <p>Supporting copy.</p>
  </div>
</section>
```

**CSS:**
```css
.video-section { position: relative; }

.video-sticky-wrap {
  height: 300vh; /* 3× viewport = 2 viewports of scroll travel */
  position: relative;
}

.video-sticky {
  position: sticky;
  top: 0;
  height: 100vh;
  overflow: hidden;
}

.video-sticky video {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

/* Mobile: drop sticky, let video be normal block */
@media (max-width: 760px) {
  .video-sticky-wrap { height: auto; }
  .video-sticky { position: static; height: auto; aspect-ratio: 16/9; }
}
```

**JS (lazy video + sticky-to-static transition):**
```js
// Lazy load video when near viewport
const videoObs = new IntersectionObserver(entries => {
  entries.forEach(entry => {
    if (entry.isIntersecting) {
      const video = entry.target;
      video.src = video.dataset.src;
      video.play();
      videoObs.unobserve(video);
    }
  });
}, { rootMargin: '200px' });

document.querySelectorAll('video[data-src]').forEach(v => videoObs.observe(v));

// Transition sticky → static after scroll clears the section
const wrap = document.querySelector('.video-sticky-wrap');
const sticky = document.querySelector('.video-sticky');
const scrollObs = new IntersectionObserver(entries => {
  entries.forEach(entry => {
    sticky.classList.toggle('unstuck', !entry.isIntersecting);
  });
}, { threshold: 0, rootMargin: '0px 0px -100% 0px' });
if (wrap) scrollObs.observe(wrap);
```

---

## 5. Animated Code Typewriter

Mimics live code being typed. Used to show the product's output as code.

**HTML:**
```html
<figure class="code-demo">
  <code>
    <span class="code-line" data-de="0" data-frappe="1.4">
      <span><b>def</b> <em>make_object</em>():</span>
      <span>    base = api.<em>at</em>(<em>shape</em>(), …)</span>
    </span>
    <span class="code-line" data-de="2.3" data-frappe="1.7" hidden>
      <span><b>def</b> <em>add_detail</em>():</span>
      <span>    part = api.<em>extrude</em>(<em>sketch</em>(), …)</span>
    </span>
  </code>
</figure>
```

**CSS:**
```css
.code-demo {
  background: var(--panel);
  border: 1px solid var(--border);
  border-radius: 12px;
  padding: 1.5rem 2rem;
  font-family: var(--font-mono);
  font-size: 0.9rem;
}

.code-line { display: block; }
.code-line span { display: block; }

@keyframes type-in {
  from { opacity: 0; clip-path: inset(0 100% 0 0); }
  to   { opacity: 1; clip-path: inset(0 0% 0 0); }
}

.code-line.typing {
  animation: type-in var(--frappe, 1s) steps(30) forwards;
}
```

**JS:**
```js
document.querySelectorAll('.code-line[data-de]').forEach(line => {
  const delay    = parseFloat(line.dataset.de)     * 1000; // ms
  const duration = parseFloat(line.dataset.frappe) * 1000; // ms
  setTimeout(() => {
    line.removeAttribute('hidden');
    line.style.setProperty('--frappe', `${duration}ms`);
    line.classList.add('typing');
  }, delay);
});
```

**Adaptation:** Change the code content to match your product's actual output syntax. The pattern is: `<b>` for keywords, `<em>` for domain-specific identifiers. Keep lines short — 2–3 lines per "snippet" block.

---

## 6. Card Swap Carousel

A stack of cards with 3D perspective that cycle on scroll or on a timer.

**HTML:**
```html
<div class="card-swap-wrap" aria-label="Examples carousel">
  <div class="card-swap">
    <article class="swap-card">
      <img src="/media/example-1.webp" alt="Example 1">
      <p>Short caption for this card</p>
    </article>
    <article class="swap-card">
      <img src="/media/example-2.webp" alt="Example 2">
      <p>Short caption for this card</p>
    </article>
    <article class="swap-card">
      <img src="/media/example-3.webp" alt="Example 3">
      <p>Short caption for this card</p>
    </article>
  </div>
</div>
```

**CSS:**
```css
.card-swap-wrap {
  perspective: 800px;
  height: 420px;
  position: relative;
}

.card-swap {
  position: relative;
  width: 100%;
  height: 100%;
  transform-style: preserve-3d;
}

.swap-card {
  position: absolute;
  inset: 0;
  background: var(--panel);
  border: 1px solid var(--border);
  border-radius: 16px;
  overflow: hidden;
  transition:
    transform var(--dur-reveal) var(--ease-out-expo),
    opacity 400ms ease;
}

/* Stacked depth positions */
.swap-card:nth-child(1) { transform: translateZ(0px)   rotateY(0deg);   opacity: 1; }
.swap-card:nth-child(2) { transform: translateZ(-40px)  rotateY(-3deg); opacity: 0.7; }
.swap-card:nth-child(3) { transform: translateZ(-80px)  rotateY(-6deg); opacity: 0.4; }
```

**JS (auto-cycle every 3s):**
```js
function initCardSwap(wrap) {
  const cards = [...wrap.querySelectorAll('.swap-card')];
  let current = 0;

  function cycle() {
    cards.forEach((card, i) => {
      const offset = (i - current + cards.length) % cards.length;
      card.style.setProperty('--z',  `${-offset * 40}px`);
      card.style.setProperty('--ry', `${-offset * 3}deg`);
      card.style.setProperty('--op', offset === 0 ? '1' : offset === 1 ? '0.7' : '0.4');
      card.style.transform = `translateZ(var(--z)) rotateY(var(--ry))`;
      card.style.opacity   = `var(--op)`;
    });
    current = (current + 1) % cards.length;
  }

  setInterval(cycle, 3000);
  cycle();
}
```

---

## 7. I/O Evidence Cards

The simplest and most reliable "evidence-first" component. No interactivity needed.

**HTML:**
```html
<div class="io-demo grid-2">
  <figure class="io-card io-input">
    <img src="/media/input.webp" alt="Input: [description]" loading="lazy">
    <figcaption>Input</figcaption>
  </figure>

  <div class="io-arrow" aria-hidden="true">
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
      <path d="M5 12h14m-7-7 7 7-7 7"/>
    </svg>
  </div>

  <figure class="io-card io-output">
    <img src="/media/output.webp" alt="Output: [description]" loading="lazy">
    <figcaption>Output</figcaption>
  </figure>
</div>
```

**CSS:**
```css
.io-demo {
  display: grid;
  grid-template-columns: 1fr auto 1fr;
  gap: 1.5rem;
  align-items: center;
}

.io-card {
  background: var(--panel);
  border: 1px solid var(--border);
  border-radius: 12px;
  overflow: hidden;
}
.io-card img { width: 100%; display: block; aspect-ratio: 1; object-fit: cover; }
.io-card figcaption {
  padding: 0.75rem 1rem;
  font-size: 0.8125rem;
  color: var(--muted);
  text-transform: uppercase;
  letter-spacing: 0.06em;
}

.io-arrow { color: var(--muted); width: 24px; }

@media (max-width: 760px) {
  .io-demo { grid-template-columns: 1fr; }
  .io-arrow { transform: rotate(90deg); justify-self: center; }
}
```

**Adaptation:** Works for any domain — "prompt → image", "sketch → 3D model", "raw data → chart", "bug description → patch". Keep images square (1:1) or use `aspect-ratio: 4/3`.

---

## 8. Benchmark Chart (SVG)

Horizontal bar chart for desktop, vertical for mobile. Both are inline SVGs — no chart library.

**Pattern (desktop):**
```html
<figure class="benchmark" aria-label="Performance comparison">
  <!-- Desktop SVG (shown above 1200px) -->
  <svg class="bench-desktop" viewBox="0 0 760 240" aria-hidden="true">
    <!-- Axis label -->
    <text x="0" y="20" fill="#A8A6B0" font-size="11" font-family="Inter">Metric name ↑ higher is better</text>

    <!-- Subject model bar (animates in) -->
    <text x="0" y="52" fill="#F7F6F3" font-size="12">Your Model</text>
    <rect class="bar-subject" x="120" y="38" width="0" height="20" rx="3" fill="#F7F6F3"
          data-width="420" /> <!-- data-width = final width in SVG units -->
    <text class="bar-label" x="548" y="52" fill="#F7F6F3" font-size="12">87.3</text>

    <!-- Competitor bars -->
    <text x="0" y="90" fill="#A8A6B0" font-size="12">Competitor A</text>
    <rect class="bar-comp" x="120" y="76" width="0" height="20" rx="3" fill="rgba(255,255,255,0.18)"
          data-width="310" />
    <text class="bar-label-comp" x="438" y="90" fill="#A8A6B0" font-size="12">64.1</text>

    <!-- repeat for more competitors -->
  </svg>

  <!-- Mobile SVG (shown below 1200px) — same data, vertical layout -->
  <svg class="bench-mobile" viewBox="0 0 320 300" aria-hidden="true" hidden>
    <!-- vertical bars -->
  </svg>

  <figcaption class="bench-caption">
    <strong>Your Model</strong> vs Competitor A on [benchmark name].
    Higher is better. Evaluated on [dataset].
  </figcaption>
</figure>
```

**CSS:**
```css
.bench-mobile  { display: none; }

@media (max-width: 1200px) {
  .bench-desktop { display: none; }
  .bench-mobile  { display: block; }
  .bench-mobile[hidden] { display: none; }
}

.benchmark { margin: 2rem 0; }
.bench-caption {
  margin-top: 1rem;
  font-size: 0.8125rem;
  color: var(--muted);
}
```

**JS (bar animation on IntersectionObserver):**
```js
const benchObs = new IntersectionObserver(entries => {
  entries.forEach(entry => {
    if (!entry.isIntersecting) return;
    entry.target.querySelectorAll('[data-width]').forEach((rect, i) => {
      const targetWidth = rect.dataset.width;
      rect.style.setProperty('--target-w', `${targetWidth}px`);
      rect.style.animation = `bar-grow 600ms ${i * 80}ms var(--ease-out-expo) forwards`;
    });
    benchObs.unobserve(entry.target);
  });
}, { threshold: 0.3 });

document.querySelectorAll('.benchmark').forEach(b => benchObs.observe(b));
```

```css
@keyframes bar-grow {
  from { width: 0; }
  to   { width: var(--target-w); }
}
```

---

## 9. Feature Grid

Three-column grid of capability cards. Each card: icon + title + 1-line description.

**HTML:**
```html
<section>
  <div class="wrap">
    <h2 data-reveal>What it does</h2>
    <div class="grid-3" data-reveal-group>
      <div class="feature-card">
        <span class="feature-ic"><!-- 24px SVG icon, currentColor --></span>
        <strong>Feature name</strong>
        <p>One sentence. Specific capability, not marketing speak.</p>
      </div>
      <!-- repeat ×3–6 -->
    </div>
  </div>
</section>
```

**CSS:**
```css
.feature-card {
  background: var(--panel);
  border: 1px solid var(--border);
  border-radius: 12px;
  padding: 1.5rem;
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
  transition: border-color var(--dur-fast);
}
.feature-card:hover { border-color: var(--border-strong); }
.feature-ic { width: 24px; height: 24px; color: var(--muted); }
.feature-card strong { font-size: 1rem; color: var(--chalk); font-weight: 500; }
.feature-card p { font-size: 0.875rem; color: var(--muted); line-height: 1.55; }
```

---

## 10. Model Size Badges / CTA Row

For multi-tier products (model sizes, pricing, plans).

**HTML:**
```html
<section class="cta-section">
  <div class="wrap-narrow">
    <span class="eyebrow">Available now</span>
    <h2>Open weights · Three sizes</h2>
    <div class="size-badges cluster">
      <a class="size-badge" href="https://huggingface.co/.../2B">
        <strong>2B</strong>
        <span>Parameters</span>
      </a>
      <a class="size-badge" href="https://huggingface.co/.../4B">
        <strong>4B</strong>
        <span>Parameters</span>
      </a>
      <a class="size-badge size-badge-featured" href="https://huggingface.co/.../9B">
        <strong>9B</strong>
        <span>Parameters</span>
      </a>
    </div>
    <div class="cluster" style="margin-top: 2rem;">
      <a class="btn plein" href="/app/">Try in browser</a>
      <a class="btn creux" href="https://github.com/...">GitHub</a>
    </div>
  </div>
</section>
```

**CSS:**
```css
.size-badges { gap: 1rem; justify-content: center; }

.size-badge {
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: 1.25rem 2rem;
  background: var(--panel);
  border: 1px solid var(--border);
  border-radius: 12px;
  text-decoration: none;
  transition: border-color var(--dur-fast);
  gap: 0.25rem;
}
.size-badge:hover { border-color: var(--border-strong); }
.size-badge strong { font-size: 1.5rem; color: var(--chalk); font-weight: 600; }
.size-badge span   { font-size: 0.75rem; color: var(--muted); text-transform: uppercase; letter-spacing: 0.06em; }

/* Featured tier */
.size-badge-featured { border-color: rgba(255,255,255,0.25); }
.size-badge-featured strong { color: var(--chalk); }
```

**Adaptation for SaaS pricing:** Replace "2B/4B/9B" with "Free/Pro/Enterprise" — same visual structure, different copy.

---

## 11. Buttons

**HTML:**
```html
<a class="btn plein" href="...">Filled CTA</a>   <!-- primary -->
<a class="btn creux" href="...">Outline CTA</a>  <!-- secondary -->
```

**CSS:**
```css
.btn {
  display: inline-flex;
  align-items: center;
  gap: 0.5rem;
  padding: 0.625rem 1.25rem;
  border-radius: 8px;
  font-size: 0.9rem;
  font-weight: 500;
  text-decoration: none;
  cursor: pointer;
  transition: opacity var(--dur-fast), background var(--dur-fast);
  white-space: nowrap;
}
.btn:hover { opacity: 0.85; }

/* Filled (primary) */
.btn.plein {
  background: var(--chalk);
  color: var(--ink);
  border: 1px solid transparent;
}

/* Outline (secondary) */
.btn.creux {
  background: transparent;
  color: var(--chalk);
  border: 1px solid var(--border-strong);
}
.btn.creux:hover { background: rgba(255,255,255,0.05); }
```

---

## 12. Site Footer

Minimal — logo, nav links in columns, social icons, legal line.

**HTML:**
```html
<footer>
  <div class="wrap footer-wrap">
    <a class="brand" href="/" aria-label="[Brand], home"><!-- SVG logo --></a>
    <nav class="footer-nav" aria-label="Footer">
      <div class="footer-col">
        <p class="footer-t">Product</p>
        <ul><li><a href="/...">Link</a></li></ul>
      </div>
      <!-- more columns -->
    </nav>
    <div class="footer-socials">
      <a href="https://github.com/..." aria-label="GitHub"><!-- icon --></a>
      <a href="https://x.com/..."    aria-label="X/Twitter"><!-- icon --></a>
    </div>
  </div>
  <div class="wrap footer-legal">
    <small>© 2026 [Company name]. All rights reserved.</small>
  </div>
</footer>
```

**CSS:**
```css
footer {
  border-top: 1px solid var(--border);
  padding: 3rem 0 2rem;
  margin-top: 4rem;
}
.footer-wrap {
  display: grid;
  grid-template-columns: auto 1fr auto;
  gap: 3rem;
  align-items: start;
}
.footer-nav { display: flex; gap: 3rem; }
.footer-t {
  font-size: 0.75rem;
  font-weight: 500;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--muted);
  margin-bottom: 0.75rem;
}
.footer-nav a { font-size: 0.875rem; color: var(--muted); text-decoration: none; }
.footer-nav a:hover { color: var(--chalk); }
.footer-legal { margin-top: 2rem; border-top: 1px solid var(--border); padding-top: 1.5rem; }
.footer-legal small { color: var(--muted); font-size: 0.8125rem; }

@media (max-width: 760px) {
  .footer-wrap { grid-template-columns: 1fr; }
  .footer-nav  { flex-wrap: wrap; gap: 2rem; }
}
```
