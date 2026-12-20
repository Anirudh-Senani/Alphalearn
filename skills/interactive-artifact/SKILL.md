---
name: interactive-artifact
description: Design and generate a self-contained, offline interactive teaching instrument (single-file HTML) for one concept and its causal relationship. Use whenever AlphaLearn builds a lesson artifact, an interactive explainer, a manipulable simulation, or any generated widget that must pass browser verification inside an opaque-origin iframe. Adapts the workspace density and layout quality of Deep-ML-style interactive notebooks without any network dependency.
license: AGPL-3.0-only
---

# Interactive artifact

An artifact is not a quiz card and not a static paragraph with a slider bolted on. It is a
compact interactive workbench where one causal relationship becomes visible the moment a
learner changes a control.

This skill codifies the structure taken from the Deep-ML interactive workbench reference
(`DeepSeek-V4_Hybrid_Attention_Interactive_Workbench.html`, 158 KB single file) and adapts it
to AlphaLearn's stricter offline/verification contract.

## When to use

Use this skill whenever a generated HTML artifact is authored, briefed, or reviewed:

- coding-agent prompts for `buildArtifact` (`lib/ai/artifact.ts`);
- the instrument brief prompt (`lib/ai/brief.ts`);
- fallback artifact HTML (`lib/artifact/spec.ts`);
- verification rules (`lib/artifact/verify.ts`);
- human or model review of a forged artifact.

Do not use it for grading logic. The widget never owns correctness, scores, or progression.

## What the Deep-ML reference does well

The reference is a single self-contained HTML file with inline CSS and JavaScript. Patterns
worth keeping:

1. **Product shell, not a document dump.** A top bar carries a small class/style label, a
   clear title and a one-line purpose statement. A side navigation / phase rail shows where
   the learner is and how the blocks relate.
2. **Workspace layout.** A wide primary work surface (visualisation, diagram, console or
   editable explanation) sits next to a narrower control/inspection panel. Metrics appear as
   compact numeric tiles, not buried in prose.
3. **Dense but readable typography.** Small monospace uppercase labels, one strong heading,
   generous body line-height, warm dark palette, hairline borders, restrained accent colour.
   No gradients, emoji, decorative illustration or hype.
4. **Worked math inline in the flow.** Equations sit inside the explanation with short
   numbered reasoning steps and named variables, not as a separate wall of formulas.
5. **State is always visible.** Every control shows its current value, and a live readout or
   state panel updates as the learner manipulates it. Input and consequence are on screen at
   once.
6. **Progressive disclosure.** Tabs, collapsible sections or numbered parts split reading,
   manipulation and reflection into digestible blocks instead of one long scroll.
7. **A clear action loop.** Reset, run/step and inspect are distinct actions; the learner can
   try, observe, retry and compare without reloading or losing context.
8. **Progress feeling without dark patterns.** Completion ticks or step markers show what
   has been visited. No streaks, coins, loss framing or fake urgency.

## What must change for AlphaLearn

The reference loads Google Fonts, KaTeX and CDN libraries. AlphaLearn artifacts are verified
inside an iframe with `default-src 'none'`, `connect-src 'none'` and no network. Therefore:

- One complete HTML document. All CSS and JS inline. No external fonts, scripts, images,
  stylesheets, KaTeX/MathJax, embeds or module imports.
- No `fetch`, `XMLHttpRequest`, `WebSocket`, `EventSource`, `localStorage`, cookies or
  navigation.
- No `Math.random` and no state derived from `Date`; two `reset()` calls must produce
  byte-identical state.
- No console output and no uncaught errors.
- Content must fit without horizontal scrolling at 1024px and at 380px.
- Use system fonts (`ui-serif`/`ui-sans-serif`/`ui-monospace`) and Unicode math
  (`×`, `÷`, `Δ`, `β`, `θ`, `√`, superscripts/subscripts in `<sup>`/`<sub>` or `_`/`^` text).
- Every interactive control is a real `<input>`, `<button>` or `<select>` with a label and
  keyboard access.

## Required structure (in prompt and review)

Build the document as a compact interactive workbench:

1. **Header**
   - small uppercase kicker (e.g. `Interactive lab` or the domain area);
   - `<h1>` naming the concept;
   - one-sentence causal claim from the brief;
   - a small status pill showing `ready`, `stepped` or similar current state.
2. **Workspace grid** (CSS grid; two columns at >= 760px, single column below)
   - **Stage**: the main visual (SVG or Canvas) showing the mechanism; it must visibly change
     when parameters change and when `step()` advances. Include labelled axes, markers or a
     legend so the direction of change is readable without a table.
   - **Control panel**: one labelled range input per brief parameter, each showing its live
     numeric value and unit; an explicit **Step** button, **Reset** button and, when useful,
     a **Compare / hold** control. Buttons call the harness API, not hidden state.
3. **Live readout tiles**: 2–4 metric tiles with monospace numbers that update on every
   change. At least one tile shows the probe keys named in the brief (for example
   `velocity`, `step`, `distance`) so the causal relationship is explicit.
4. **Prediction card**: the brief's prediction question shown before or beside the first
   interaction, with a plain one-line reveal after the learner steps or changes a parameter.
   Never hide the controls behind an answer gate.
5. **Worked relation block**: one compact equation or recurrence from the concept, typeset
   with Unicode/HTML, plus 2–4 numbered steps explaining what changes what. Highlight the
   variable that the controls manipulate.
6. **What to notice**: one or two short neutral sentences, generated from the current state
   or fixed to the claim, describing the relation just observed (for example "Higher beta
   carries more of the previous step forward"). Update it after a step when practical.
7. **State / console strip**: a compact monospace readout or JSON-like state summary, or a
   short event trace of the last action. This is the learner's inspection window, not a
   debugging dump.

Keep the whole page focused: one relationship, one visual, one prediction, no more than the
brief's 1–3 parameters. If the brief has a misconception, let the controls demonstrate what
would happen under that misconception (for example a comparison marker) without building a
second app.

## Visual language for AlphaLearn artifacts

Use the host's warm-dark tokens so an embedded artifact belongs to the session page:

- canvas `#121117`, panel `#1f1e23`, raised `#2e2d33`;
- ink `#f7f6f3`, muted `#a8a6b0`, faint `#85838e`;
- accent `#d7b56d`, success `#52b788`, warning `#e3aa5f`, danger `#e37b76`;
- hairline borders `rgba(255,255,255,0.08)` / stronger `rgba(255,255,255,0.16)`;
- radius 10–14px on panels, 8px on controls; no shadows heavier than a subtle top highlight;
- sans-serif body, serif or strong sans heading, monospace labels and numbers;
- motion: transitions only on value/colour changes, respect `prefers-reduced-motion`.

The older `#14120f` palette is acceptable only for legacy artifacts; new prompts must use
the tokens above.

## Harness contract (non-negotiable)

Expose exactly these methods on `window.__alphalearn` before any interaction:

- `reset()` — restore the initial parameter values and step index, redraw, and reset every
  readout to the same bytes every time;
- `setParam(name, value)` — set a named parameter (clamp to its range) and redraw without
  advancing the step;
- `step()` — advance the simulation by one fixed increment and redraw; must stay fast (60
  steps under 900ms) and never depend on wall-clock time;
- `getState()` — return a plain JSON-serialisable object whose numeric fields include every
  key named by the brief's probes.

The verifier calls these directly, before any click. Controls must also call the same
internal functions so keyboard and pointer interaction stay in sync with the harness.

## Verification and fallback

`forgeArtifact` sanitizes the document (rejects external URLs, external scripts, `@import`,
network APIs and oversized files), then runs it in Chromium:

- the harness exists and exposes all four methods;
- two resets produce identical state;
- 60 steps complete within the time budget;
- every probe in the brief moves in its claimed direction (or changes);
- no console errors, no network requests;
- no horizontal scroll at 1024px or 380px.

If verification fails after the attempt cap, the host shows the static fallback diagram
instead. Never show an unverified document, and never weaken verification to let a visually
nice artifact through. On a repair attempt, fix every failure listed while preserving the
working structure.

## Authoring checklist

- [ ] Single self-contained HTML with inline CSS and JS; zero external references.
- [ ] Header states concept and causal claim.
- [ ] Workspace has a changing visual, labelled controls with live values, Step and Reset.
- [ ] Readout tiles include every probe key; worked relation and numbered steps are present.
- [ ] Prediction card and "what to notice" state the relation without hype.
- [ ] `window.__alphalearn` exposes `reset`, `setParam`, `step`, `getState`.
- [ ] Deterministic: no `Math.random`, no `Date`-dependent state, no console output.
- [ ] Responsive at 380px and 1024px; keyboard reachable; reduced-motion safe.
- [ ] Looks like part of AlphaLearn: warm-dark tokens, restrained accent, quiet panels.
