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

Working through the loop. The local store, two-pane shell, provider settings with
keychain-backed secrets, spend budgets, topic scoping, the timed adaptive diagnostic, the
evidence-based profile, the first calibration checkpoint and a goal-conditioned path with a
visible diff are implemented. Lesson steps and their verified artifacts, the final review and
the report are next.

## Documents

- [Canonical loop specification](docs/product/loop.md)
- [Stack decision](docs/adr/0001-local-web-stack.md)
- [Artifact generation decision](docs/adr/0002-artifact-forge.md)
- [Licensing and reuse](docs/adr/0003-licensing-and-reuse.md)
- [Provider and secret handling](docs/adr/0004-model-gateway-and-secrets.md)
- [Portable learning-loop skill](skills/learning-loop/SKILL.md)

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

## Licensing

AlphaLearn is licensed under AGPL-3.0-only. The project reuses selected code from
LearnHarness (AGPL-3.0) and may reuse MIT-licensed code from Game-Anything, OpenUI or
Manim. Third-party notices will be recorded before public release. See
[docs/adr/0003-licensing-and-reuse.md](docs/adr/0003-licensing-and-reuse.md).
