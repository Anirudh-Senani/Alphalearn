# Design tokens

Paste this block into the `<style>` of every animation. The **Source** column in the table below tells you whether each value was measured in the deep-ml.com computed-style capture (`p13-dom-capture.txt`), found in the JS bundles, or set by the skill spec.

```css
:root{
  /* surfaces */
  --bg-page:#000;            /* spec (page bg not captured) */
  --bg-card:#09090b;         /* spec; deep-ml card itself is transparent on a dark page */
  --border:#27272a;          /* CONFIRMED rgb(39,39,42) = zinc-800 */
  /* text */
  --text:#fafafa;            /* spec; deep-ml title measured #f4f4f5 (zinc-100) */
  --text-2:#a1a1aa;          /* CONFIRMED rgb(161,161,170) = zinc-400 (subtitle, status) */
  --cell-text:#d4d4d8;       /* CONFIRMED rgb(212,212,216) = zinc-300 (matrix numbers) */
  --text-3:#71717a;          /* CONFIRMED rgb(113,113,122) = zinc-500 (result line) */
  --muted:#52525b;           /* spec (zinc-600) */
  /* accent */
  --accent:#22c55e;          /* spec (green-500). deep-ml actually uses emerald, see below */
  --accent-12:#22c55e22;     /* hover / active-cell fill */
  --accent-50:#22c55e80;     /* active-cell border */
  /* type */
  --mono:'JetBrains Mono','Fira Mono','Cascadia Code',monospace;  /* CONFIRMED "JetBrains Mono" */
  --sans:Inter,system-ui,-apple-system,'Segoe UI',sans-serif;     /* CONFIRMED Inter */
  /* motion */
  --ease:cubic-bezier(0.4,0,0.2,1);   /* CONFIRMED on every widget element, 0.3s */
  --dur:300ms;                        /* CONFIRMED */
  --ease-out-expo:cubic-bezier(0.22,1,0.36,1);  /* FOUND in JS bundles (6 occurrences) */
  --ease-back:cubic-bezier(0.34,1.56,0.64,1);   /* FOUND in JS bundles (2x), use for "pop" */
  /* shape */
  --radius-card:12px;  /* CONFIRMED rounded-xl */
  --radius-btn:6px;    /* spec; deep-ml button is rounded-lg = 8px */
  --radius-cell:6px;   /* CONFIRMED rounded-md */
}
```

| Token | Value | Source |
|---|---|---|
| Card border | 1.5px solid #27272a (deep-ml) / 1px (spec) | confirmed (computed style) |
| Card radius | 12px | confirmed |
| Header padding | 12px 16px, gap 12px | confirmed (`px-4 py-3 gap-3`) |
| Body padding | 16px (deep-ml) / 24px card padding (spec) | confirmed / spec |
| Title | Inter 14px, weight 700 measured (class says `font-semibold`=600), #f4f4f5 | confirmed |
| Subtitle | 12px #a1a1aa, truncated | confirmed |
| Matrix cell | 32×32px, gap 4px, radius 6px, JetBrains Mono 11px, tabular-nums | confirmed |
| Active cell | border rgba(16,185,129,.5), bg rgba(16,185,129,.1), text #34d399 | confirmed (emerald-500/emerald-400) |
| Dimmed cell | opacity 0.25 | confirmed (inline style) |
| Inactive chip | opacity 0.45, mono 10px, padding 2px 6px | confirmed |
| Primary button | h 36px, px 12px, radius 8px, mono 12px/500, border emerald-500/40, bg emerald-500/10, text #34d399, `active:scale-95` | confirmed (class + computed) |
| Transition | background-color, color, border-color 0.3s cubic-bezier(0.4,0,0.2,1) | confirmed |
| Spring presets (JS) | stiffness/damping 300/28 (3x), 300/30, 340/26, 170/12, 100/10 | found in bundles. The bundle owner (the widget or site chrome) is not confirmed |
| Spacing | Tailwind 4px scale: gap 4/6/8/12/16, mt 14px (`mt-3.5`), mt 8px | confirmed |

**Accent discrepancy.** deep-ml's widget is **emerald** (#10b981 border/fill, #34d399 text). The skill spec standardises on **#22c55e**. If you want pixel parity with deep-ml, swap `--accent` to `#34d399` and use `rgba(16,185,129,.1/.4/.5)` for the fill and borders.
