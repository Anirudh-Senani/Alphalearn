# ADR 0002 — Generated, verified interactive artifacts and decision games

Status: accepted  
Date: 2026-12-15 (revised 2026-12-22)

## Context

Deep-ML-style intuitions are bespoke, stateful interactive scenes. Game-Anything produces
browser decision games through generation plus headless policy verification. AlphaLearn needs
both kinds without shipping model-authored HTML or trusting the client with grading.

A fixed catalog of instruments would make the app consistent but would not meet the
requirement that the UI be designed for the current concept. Shipping arbitrary generated
HTML without verification would be unsafe and unreliable; model-authored pages also drift
from the host's theme, controls and accessibility.

## Decision

Interactive artifacts come in two kinds, **`explain`** and **`game`**, and share one
host-owned shell contract. The model authors data, not documents.

1. **Briefs.**
   - `explain`: the planner writes an instrument brief (`brief-2`): objective, causal
     relationship, parameters, controls, prediction moment, misconception, success criteria
     and causal probes. Raw learner history never enters the brief.
   - `game`: the host builds a brief from the path node and its lesson package (concept,
     objective, node reason, capability, target tier, key points and up to three checks).
2. **Modules.** The model returns strict-schema JSON:
   - `explain`: `copy`, 1–4 `readouts`, a pure `rules` expression
     (`init`, `setParam`, `step`, `getState`, optional `describe`) and a `render` function
     expression.
   - `game`: `copy`, 1–4 `knowledge` rules (`K1..`), `policies.informed` and
     `policies.misconception` action sequences, a pure `rules` expression
     (`init`, `actions`, `apply`, `status`, `tags`, optional `progress`, `phase`, `describe`)
     and a `render` function expression. No `Math.random`, timers, wall-clock state,
     network, storage, dynamic evaluation or host access.
3. **Host-owned shells.** `explain-shell-1` and `game-shell-1` supply the card, warm-dark
   theme tokens, seeded deterministic kernel, controls or action bar, HUD, prediction card,
   readout tiles, focus handling, reduced-motion support and lock-down CSP. The model's
   renderer receives only the stage SVG element and plain state; the game runtime exposes a
   narrow read-only harness API for verification and posts a structured snapshot to its
   parent without exposing grading decisions.
4. **Stage layout contract.** Both renderers draw one responsive inline SVG
   (`viewBox="0 0 640 380"`, `width="100%"`) containing:
   - one `data-alphalearn-role="scene"` group with a large background panel and every scene
     mark inside it;
   - one separate `data-alphalearn-role="readouts"` group below or above the scene.
   The verifier checks geometry at desktop and narrow widths, including that the readouts
   never overlap the scene and nothing clips or overflows the card.
5. **Static audit plus browser verification.** Modules are audited for forbidden APIs,
   external URLs, model-drawn controls and `</script>` before any document exists. A
   Playwright verifier then drives the wrapped document:
   - explain: deterministic reset, `setParam` direction for every causal probe, 60-step time
     budget, state readouts, responsive layout, console errors, network requests, reduced
     motion;
   - game: deterministic reset on several seeds; full replay of the informed and
     misconception policies from seed 1; informed must win and misconception must lose or
     stay short; every `K` rule must appear as `K:follow` in the informed trace and
     `K:violate` in the misconception trace; no invalid or unknown tags; insight summaries
     must differ; blind games are checked so win/loss status, outcome copy, tags and
     correctness feedback never leak before host grading; same layout, console, network and
     motion checks as explain.
6. **Repair and cache.** Failures return exact verifier messages to the builder for repair,
   up to three attempts. Verified outcomes are cached by a content hash over brief, model,
   prompt version, kind, shell version and (for games) the `blind` flag. Only verified
   documents are stored and served; failed attempts never become documents.
7. **No static fallback.** If verification fails after the cap, the host shows exactly:
   "We couldn't build an interaction for this lesson. We'll fix this in the next version and
   get back to you." and records `game.failed` or `artifact.failed` with key, node, exact
   failures, attempts, model and prompt version. The lesson still clears through its checks.
8. **Placement.** Explain remains opt-in behind the existing build button per lesson node.
   Games are prefetched per lesson node, one blind untimed game is prefetched when a scope
   is accepted for the diagnostic, one composite three-phase game is forged for the final
   review, and side quests reuse optional nodes with a harder game after the required path.
9. **Insight.** Every graded game run derives a deterministic insight from the trace:
   chosen action, consequence, same-seed counterfactual from the informed policy, decisive
   turn and the named knowledge rule pattern. Only ambiguous cases (tied rules or an
   untagged loss) may call a model, constrained to deterministic candidate rules; the
   learner confirms or corrects the reading. A correction feeds repair text and never
   bypasses the node rule.
10. **Grading boundary.** The game frame never decides correctness or updates progression.
    The client sends only the seed and chosen action ids; the server replays them against the
    cached verified module in a restricted VM context and records `game.started` (once per
    game/seed/context), `game.finished` and `lesson.insight.presented`. Insight confirmation
    and correction record `lesson.insight.answered`. All game events carry `context`
    (`lesson`, `diagnostic`, `final`, `quest`) and `nodeId` where applicable, so runs,
    decisions and readings stay isolated per context and node. In blind mode the shell's
    end message sets `ready` while forcing status to `playing` and stripping tags. The node
    clears only when every check in the active package has a correct attempt and the game
    goal is met; after three failed runs or a failed forge the learner may choose "let the
    checks decide", which records `game.decided`. A failed forge opens the gate immediately.
    A timed-out or early-finished final whose forged game is still pending fails and reopens
    the required nodes.

Game-Anything is reused as an adapted contract under MIT; see ADR 0003 and
`THIRD_PARTY_NOTICES.md`.

## Consequences

- Generated UI quality is a pipeline property, not per-topic hand-crafting.
- The host owns every control, theme token, progress gate and grading decision.
- Verification is mandatory and rejects content; there is no static substitute.
- Generation latency is hidden by prefetching during lesson start and scope acceptance.
- The sandbox, module schema and probe contract are security boundaries and are tested
  before real sessions use them.
