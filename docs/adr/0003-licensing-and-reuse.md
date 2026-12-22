# ADR 0003 — Selective code reuse under AGPL-3.0

Status: accepted  
Date: 2026-12-15 (provenance updated 2026-12-22)

## Context

The project is private for now but is expected to become open source later. The owner does
not want to spend time rebuilding working, accessible functionality from scratch. The main
reference implementations have different licenses:

- **LearnHarness** — AGPL-3.0(-only). Strong fit for the harness idea, theme, sandboxed demo
  builder and headless verification.
- **Game-Anything** (`HKUDS/Game-Anything`) — MIT. Reusable with attribution and license
  notice.
- **OpenUI** — MIT. Not currently adopted.
- **Manim / Manim MCP** — MIT. Optional later.
- **Deep-ML** — no license found for its code or assets. Not safe to copy.

## Decision

1. The application is licensed **AGPL-3.0-only**.
2. Reuse LearnHarness selectively, not by forking the whole application. Suitable candidates
   are the design-token/theme approach, the single-file demo-builder pattern, the headless
   verification loop, and selected accessible UI primitives after review. The chat/plugin/
   Electron architecture is not imported.
3. Reuse MIT code only with its copyright and permission notice preserved, and record the
   source, commit/version and files used in `THIRD_PARTY_NOTICES.md`.
4. Do not copy Deep-ML code, assets or distinctive visual files. Reimplement interaction
   patterns from observation.
5. Keep a provenance record for every copied or adapted module. If a module is adapted rather
   than copied, state the original file and the nature of the change.
6. Before any public release, add the AGPL license text, copyright notice, third-party notices
   and a source-availability statement. Publishing the repository or operating a modified
   network service triggers AGPL obligations.
7. Private local use does not require publishing modifications, but the license decision is
   made now so the codebase does not need relicensing later.

This ADR records an engineering decision, not legal advice. If the project becomes commercial
or the license obligations become unclear, obtain legal review.

## Provenance update (2026-12-17)

- The two-pane shell, phase workbenches, model gateway and prompt-first structured-output layer
  are original implementations informed by observed behaviour and the project's own
  specifications. No LearnHarness source files have been copied into the repository for them.
- The UI adaptation references `skills/sandflow-ui-system/` documentation and `docs/adr/0005-ui-system-and-motion.md`;
  only the token/motion approach is adapted, with no third-party application code or assets.
- If any future LearnHarness primitive is copied or adapted, record its source file, commit and
  the nature of the change here before merging.

## Provenance update (2026-12-22) — Game-Anything contract

- Inspected `HKUDS/Game-Anything` at commit `96932d8d07b05f5d39b30f8ff19bf01bfbc27efb`
  (MIT, Copyright (c) 2026 Game-Anything contributors).
- Reference files: `LICENSE`; the seeded browser kernel pattern in
  `games/*/game/ga-kernel.js`; the policy/tag verification pattern in
  `gamehub/policy.mjs` and `.github/verify-games.mjs`.
- Adapted into original AlphaLearn code (no verbatim source copied):
  - `lib/artifact/game-spec.ts` — narrowed JSON module contract with knowledge rules,
    informed/misconception policies and pure rules expression.
  - `lib/artifact/game-shell.ts` — original host-owned card, seeded deterministic runtime,
    action bar, HUD and parent snapshot bridge.
  - `lib/artifact/verify-game.ts` — original Playwright verifier replaying both policies and
    checking `K:follow` / `K:violate` coverage, determinism, blind leaks, layout and CSP.
  - `lib/artifact/insight.ts` — original deterministic trace-to-insight derivation.
- Not reused: Game-Anything generation pipeline, models, datasets, HTML/CSS/JS game files,
  assets, CDN dependencies or hub service.
- Full MIT notice is in `THIRD_PARTY_NOTICES.md`.

## Consequences

- We can reuse LearnHarness code where it genuinely saves time, provided attribution and AGPL
  compliance are maintained.
- The repository cannot later be relicensed as proprietary while it contains AGPL-derived
  code without removing or replacing that code.
- Any future open-source release must include the complete corresponding source under
  AGPL-3.0 and `THIRD_PARTY_NOTICES.md`.
