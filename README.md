# AlphaLearn

A local-first learning harness that diagnoses what you can do, forms an explicit working
theory of your understanding, and lets you correct it before it changes the path.

The loop is:

**scope → diagnose → profile → path → learn/practise → reveal evidence → state an
assumption → confirm/refute → update → final check → explore**

The application is not a chat interface with quiz cards and not an "AI tutor" persona. The
model proposes content; deterministic host code owns state, grading gates, persistence and
progression.

## Status

The loop runs end to end locally: the local store, two-pane shell, provider settings with
keychain-backed secrets, spend budgets, topic scoping, the timed adaptive diagnostic (starts at
tier 1, ramps upward, 20-minute default with 15/30-minute options, capped at 2 written and 3
numeric items per sitting), the evidence-based profile and calibration checkpoint, a
goal-conditioned path with a visible diff, lessons whose readings include worked equations and
highlighted key terms and whose nodes clear only when every check passes, trial-and-error
adaptive challenge tiers, per-action insight, the verified artifact forge (host-wrapped
`explain` instruments and deterministic `game` modules with policy replay and knowledge-tag
checks), the timed final review, the report and optional side quests. Persistent carry memory,
labelled patterns behind evidence thresholds, gated advanced analysis, 24-hour warm-ups and
spaced or skip-triggered untimed reviews are also in place. Lesson reading renders KaTeX math
server-side with backtick term highlighting and no client KaTeX bundle. The interface groups
the eleven internal phases into the three learner stages Diagnose, Learn and Prove. The same
loop is available as a portable skill, and the artifact module contract is codified in
`skills/interactive-artifact/SKILL.md`.

The experience layer now sits on a shared host-owned activity engine (`lib/activity/`): a
strict, versioned envelope, allow-listed adapter registry, host-owned verification and
progression, evidence derivation with explicit-only preferences and reviewable repeated-pattern
hypotheses, and an activity store under `<dataDir>/learner/activity/`. It adds a skippable untimed
orientation before the timed diagnostic, an optional lesson-grounded extension after cleared
nodes, the opportunity-cost compare/mark vertical slice at `/prototype/opportunity-cost`, and
inspectable/correctable activity evidence in Memory and JSON export. Existing checks, explain,
and game paths retain their authoritative host grading and gates. Automated contract, evidence,
host-flow, reduced-motion/accessibility contract, export, and browser journey tests cover the
implemented scope. Human assistive-technology adapter review and the D8 usability rounds remain
outstanding release gates; they are documented in `docs/product/implementation-plan.md` §7.7.

Model calls go through an OpenAI-compatible gateway that always sends the JSON Schema contract
in the prompt, validates locally, strips null optional keys, applies boundary normalizers for
known provider drift and repairs malformed output up to twice before failing without changing
session state. The interface uses an evidence-first dark system (Inter and Geist Mono loaded via
HTML font links, shared workbench primitives, and IntersectionObserver reveals that respect
reduced motion).

## Documents

- [Canonical loop specification](docs/product/loop.md)
- [Product vision and experience principles](docs/product/vision.md)
- [Experience system plan](docs/product/experience-system-plan.md)
- [Action-plan decision ledger](docs/product/action-plan-decisions.md)
- [Experience implementation plan](docs/product/implementation-plan.md)
- [Vision prototype brief](docs/product/prototype-brief.md)
- [Opportunity-cost storyboard](docs/product/storyboard-opportunity-cost.md)
- [Assistive-technology adapter review record](docs/product/assistive-technology-adapter-review.md)
- [Open the opportunity-cost interaction prototype](/prototype/opportunity-cost)
- [Stack decision](docs/adr/0001-local-web-stack.md)
- [Artifact generation decision](docs/adr/0002-artifact-forge.md)
- [Licensing and reuse](docs/adr/0003-licensing-and-reuse.md)
- [Provider and secret handling](docs/adr/0004-model-gateway-and-secrets.md)
- [UI system and motion](docs/adr/0005-ui-system-and-motion.md)
- [Portable learning-loop skill](skills/learning-loop/SKILL.md)
- [Interactive artifact generation skill](skills/interactive-artifact/SKILL.md)
- [Sandflow/Dust UI reference skill](skills/sandflow-ui-system/SKILL.md)

## Run

Requires Node.js 20.10 or newer.

```sh
npm install
cp .env.example .env.local
npm run dev
```

Open <http://127.0.0.1:3000>. Learning data is written to `./data/` by default.

```sh
npm run typecheck
npm test
npm run test:e2e
```

The default unit and e2e tests use fixtures and stubs. To smoke-test every authoring module
against the configured provider with a real key (this spends provider credit), run:

```sh
ALPHALEARN_LIVE_PROVIDER=1 npx vitest run tests/unit/provider-live.test.ts
```

## Licensing

AlphaLearn is licensed under AGPL-3.0-only. The project reuses selected code from
LearnHarness (AGPL-3.0) and adapts the deterministic kernel, policy replay and knowledge-tag
verification contract from [Game-Anything](https://github.com/HKUDS/Game-Anything) (MIT).
The full MIT notice and provenance are in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md);
the reuse policy is in [docs/adr/0003-licensing-and-reuse.md](docs/adr/0003-licensing-and-reuse.md).
