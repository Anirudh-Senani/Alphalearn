---
name: interactive-artifact
description: Author and review AlphaLearn's host-wrapped interactive teaching artifacts and decision games. Use when changing explain/game modules, briefs, rules expressions, stage renderers, layout audits, policy verification, insight derivation or the artifact failure policy. The model supplies JSON modules; the host owns every shell, control, theme and grading gate.
license: AGPL-3.0-only
---

# Interactive artifact

An artifact is not a quiz card, a static diagram with a slider, or a model-authored web page.
AlphaLearn has two artifact kinds sharing one host-owned shell contract:

- **`explain`** — an opt-in interactive instrument where one causal relationship becomes visible
  when a control changes.
- **`game`** — a short deterministic decision game (3–5 decisions, 60–120 seconds) that makes a
  concept consequential in play.

The model authors only a JSON module validated by Zod. The host supplies the card, warm-dark
theme, seeded kernel, action bar, HUD, accessibility, reduced-motion support, CSP and
verification. The verified document is cached and served from an opaque-origin sandboxed
iframe. There is no static fallback: a failed forge shows the exact failure copy and records
`game.failed` / `artifact.failed`; the lesson still clears through its checks.

## When to use

Use this skill when touching:

- artifact prompts and schemas (`lib/ai/artifact.ts`, `lib/ai/game.ts`,
  `lib/artifact/explain-spec.ts`, `lib/artifact/game-spec.ts`);
- host shells and runtime contracts (`lib/artifact/explain-shell.ts`,
  `lib/artifact/game-shell.ts`, `lib/artifact/stage-layout.ts`);
- briefs and forging (`lib/ai/brief.ts`, `lib/artifact/game-brief.ts`,
  `lib/artifact/forge.ts`, `lib/server/artifact.ts`);
- audits and verification (`lib/artifact/explain-audit.ts`, `lib/artifact/game-audit.ts`,
  `lib/artifact/verify.ts`, `lib/artifact/verify-game.ts`);
- game insight (`lib/artifact/insight.ts`) or the lesson/diagnostic/final/explore game UI.

Do not use it for grading logic. Artifacts never own correctness, scores or progression.

## Module contracts

### Explain module

```jsonc
{
  "copy": {
    "title": "…",
    "subtitle": "…",
    "predictionResult": "shown only after the first change or step",
    "relationTitle": "…",
    "relationSteps": ["2–4 numbered lines"],
    "notice": "one or two neutral sentences"
  },
  "readouts": [{ "key": "velocity", "label": "Carried velocity", "unit": "optional" }],
  "rules": "({ init, setParam, step, getState, describe? })",
  "render": "function (stage, state, view) { … }"
}
```

- `rules` is a pure JS expression. `init()` returns the initial plain-object state;
  `setParam(state, name, value)` returns the next state; `step(state)` returns the next state;
  `getState(state)` returns numeric keys covering every brief probe; optional `describe(state)`
  returns one short live sentence.
- `render(stage, state, view)` draws into the supplied stage element. `view` has
  `{ steps, parameters, lastAction }`.

### Game module

```jsonc
{
  "copy": {
    "title": "…",
    "subtitle": "…",
    "goal": "…",
    "howTo": "…",
    "resultWon": "…",
    "resultLost": "…"
  },
  "knowledge": [
    { "id": "K1", "statement": "…", "source": "optional" }
  ],
  "policies": {
    "informed": ["action", "…", "…"],
    "misconception": ["action", "…", "…"]
  },
  "rules": "({ init, actions, apply, status, tags, progress?, phase?, describe? })",
  "render": "function (stage, state, view) { … }"
}
```

- 1–4 knowledge rules `K1..`; 3–5 actions per policy.
- `init(seed)` is deterministic for the seed; `actions(state)` returns 1–6
  `{ id, label, detail? }` entries while playing; `apply(state, actionId)` returns the next state;
  `status(state)` returns `"playing" | "won" | "lost"`.
- `tags(state, actionId)` returns knowledge tags (for example `"K1:follow"` or `"K2:violate"`).
  The informed policy must win and its trace must contain every `K<n>:follow`. The misconception
  policy must end `lost` (or at least not `won`) and contain every `K<n>:violate`.
- Same seed means same state and trace. No randomness, time, network, storage or DOM outside
  the stage.
- `render(stage, state, view)` receives `{ turn, status, progress, phase, lastActionId,
  lastActionLabel }`. In a blind game `status` is always `"playing"` until the host grades.
- The host shell posts `{ type, version, seed, status, ready, progress, phase, trace }` to its
  parent. In blind mode it forces status to `"playing"`, strips trace tags, and only sets
  `ready` at the end of the run, so no outcome leaks before server grading or replay.

## Stage layout contract (both kinds)

The renderer draws one responsive inline SVG:

- `viewBox="0 0 640 380"`, `width="100%"`, `role="img"`, accessible `aria-label`;
- one group `data-alphalearn-role="scene"` containing a large background panel `rect` and every
  scene mark inside it;
- one separate group `data-alphalearn-role="readouts"` below or above the scene, never
  overlapping it.

The host checks geometry in Chromium at desktop and narrow widths:

- the scene panel fits and is the dominant element;
- every scene mark stays inside the scene panel;
- the readout band is disjoint from the scene and inside the stage;
- no horizontal overflow, clipping or console errors at 1024px and 380px.

Controls, sliders, action buttons, state strips and progress live in the **host shell**, never
inside the game/explain SVG. Readouts that are not in the scene belong in the readouts group.
Do not place input controls, long prose or scrolling panels in the stage.

## Visual language

The host shell owns the theme and matching warm-dark tokens:

- canvas `#121117`, panel `#1f1e23`, raised `#2e2d33`;
- ink `#f7f6f3`, muted `#a8a6b0`, faint `#85838e`;
- accent `#d7b56d`, success `#52b788`, warning `#e3aa5f`, danger `#e37b76`;
- hairline borders `rgba(255,255,255,0.08)` / stronger `rgba(255,255,255,0.16)`;
- radii 10–14px on cards, 8px on controls; no heavy shadows, gradients or decoration.

Renderers should draw quiet, labelled scenes with explicit values and clear cause and effect,
using Inter-style sans labels and monospace for numbers. Avoid decorative filler and raw HTML.

## Security and determinism rules

Modules are rejected if they contain:

- `fetch`, `XMLHttpRequest`, `WebSocket`, `EventSource`, `navigator.sendBeacon`, storage,
  cookies or navigation;
- `Math.random`, `Date`, `performance.now`, timers (`setTimeout`, `setInterval`,
  `requestAnimationFrame`), dynamic evaluation (`eval`, `Function`) or imports;
- external URLs, `</script>`, model-drawn interactive controls (`button`, `input`, `select`,
  `textarea`, `a`) in the renderer or `innerHTML`/`outerHTML`/`insertAdjacentHTML` writes;
- access to host globals or parent DOM.

The host runtime wraps the rules and renderer, exposes only its harness API for verification,
and posts a structured snapshot to its parent. Grading always happens on the server from the
replayed trace.

## Verification and failure

Forge runs up to three attempts per artifact:

1. Build the strict-schema JSON module (repair receives explicit failures and the previous
   module).
2. Static audit of the module and wrapped HTML.
3. Playwright verification:
   - explain: harness methods, deterministic reset, 60-step budget, each causal probe moves in
     its claimed direction, layout, console, network, reduced motion;
   - game: harness methods, deterministic reset on several seeds, informed and misconception
     policy replays, statuses, exact tag coverage, distinct insight summaries, blind leak
     checks, layout, console, network, reduced motion.
4. Cache only verified documents under a content key including brief, model, prompt version,
   kind, shell version and `blind`.

When the cap is reached there is **no static fallback**. The UI shows exactly:

> We couldn't build an interaction for this lesson. We'll fix this in the next version and get
> back to you.

The host records `game.failed` (games) or `artifact.failed` (explain) with key, node, exact
verifier failures, attempts, model and prompt version. Untested artifacts are never shown, and
the lesson still clears through its checks.

## Game insight

Every graded run derives a deterministic readable insight from the actual trace:

- the outcome and consequence in plain language;
- the decisive chosen move and turn;
- the same-seed counterfactual from the informed policy (which action it would choose at the
  first divergence and why it meets the goal);
- the named knowledge rule pattern (`K<n>:follow` or `K<n>:violate`) with its statement.

Only ambiguous traces (tied top rules or an untagged loss) may ask a model to interpret a
restricted candidate set; it cannot invent a pattern. The client sends only the seed and action
ids; the server replays them against the cached verified module in a restricted VM context and
records `game.started` (once per game/seed/context), `game.finished` and
`lesson.insight.presented`. The learner confirms or corrects the reading, recorded as
`lesson.insight.answered`; events carry `context` and `nodeId` so lesson, diagnostic, final and
quest readings never mix. A correction feeds the lesson's repair note. Insight never reveals a
fresh game's answer before the learner plays it.

After three failed runs (or immediately after a failed forge) "let the checks decide" records
`game.decided` scoped to the context and node, and the node clears on its checks alone.

## Authoring checklist

- [ ] Module matches the strict Zod schema for its kind.
- [ ] Renderer draws `viewBox="0 0 640 380"` with `scene` and `readouts` role groups and no controls.
- [ ] Scene marks stay inside the scene panel; readouts never overlap the scene.
- [ ] Rules are pure, deterministic and free of timers, randomness, wall-clock, storage and network.
- [ ] Game: every rule appears as `follow` in the informed trace and `violate` in the misconception trace.
- [ ] Game: informed wins, misconception loses or stays short; trace insight summaries differ.
- [ ] Blind game leaks no status, outcome copy, tags or correctness before host grading.
- [ ] Copy uses plain, neutral language with no hype, shaming or fake urgency.
