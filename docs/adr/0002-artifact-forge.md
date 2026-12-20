# ADR 0002 — Generated, verified interactive artifacts

Status: accepted  
Date: 2026-12-15

## Context

Deep-ML-style intuitions are bespoke, stateful interactive scenes. Game-Anything produces
bespoke worlds through generation plus verification. LearnHarness already demonstrates the
core mechanism in its `demo-builder`: a model writes a self-contained HTML document, a
headless browser runs it, and the builder repairs it until checks pass.

A fixed catalog of instruments would make the app consistent but would not meet the
requirement that the UI be designed for the current concept. Shipping arbitrary generated
HTML without verification would be unsafe and unreliable.

## Decision

Interactive teaching artifacts are generated per concept and verified before display.

The pipeline is:

1. The planner writes an instrument brief: objective, causal relationship, parameters,
   controls, prediction moment, misconception, success criteria and style constraints.
2. A builder writes one self-contained HTML document using inline CSS/JS and Canvas or SVG,
   following the workbench structure in `skills/interactive-artifact/SKILL.md` (header, stage
   and controls, live readout tiles, prediction card, worked relation, what-to-notice, state
   strip) with the host's warm-dark tokens and no external dependencies.
   It exposes a deterministic harness API: `reset(seed)`, `setParam(name, value)`, `step()`,
   `getState()`, and emits validated interaction events.
3. The artifact runs in an opaque-origin iframe with `sandbox="allow-scripts"` and a
   network-blocking policy. It has no parent DOM, storage, navigation or host filesystem
   access.
4. A Playwright verifier runs generic and concept-specific probes derived independently of
   the builder:
   - initial render at desktop and narrow widths;
   - required controls and observable state changes;
   - reset and deterministic replay;
   - causal/ablation behaviour from the brief;
   - no console errors, page errors or external requests;
   - reduced-motion behaviour;
   - frame-time budget.
5. A vision-capable model reviews screenshots for truth, legibility and style when available.
   Structural overflow and label checks run regardless.
6. Failures return exact evidence to the builder for repair, up to a fixed attempt cap.
7. Verified artifacts are cached by content hash with their brief, probe results, screenshots,
   and model/prompt versions.
8. If verification cannot pass, the lesson falls back to a safe static diagram and prose.
   Untested artifacts are never shown.

A minimal trusted plot/diagram renderer may remain as a fallback. It is not the primary
content strategy.

Manim video generation is an optional later enrichment, not a replacement for interactive
artifacts. OpenUI is not adopted; phase UI is project-owned and artifacts are self-contained.

## Consequences

- Generated UI quality is a pipeline property, not a per-topic hand-crafting property.
- Curated seed topics serve as regression benchmarks for the same pipeline used elsewhere.
- Generation has latency and cost; artifacts can be prefetched during reading and grading.
- Verification is mandatory and can reject content; a safe fallback is part of the design.
- The sandbox and probe contract must be built and security-tested early, before artifact
  generation is used in real sessions.
