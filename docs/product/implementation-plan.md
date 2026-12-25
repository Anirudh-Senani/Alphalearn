# AlphaLearn experience implementation plan

Status: implemented locally for the automated scope (including the §8 main-loop integration) · human adapter review and D8 usability rounds remain deferred release gates (see §7.7 and §8.8)

This document translates the agreed experience decisions into an implementation sequence for
the activity experience. The implementation record in §7 describes what was built and verified;
the delivery sequence and acceptance definitions below remain the reference. The canonical loop
in `docs/product/loop.md` is unchanged: no phase transition, score, gate, evidence lifetime, or
progression behavior was altered. Orientation and lesson extension are optional activities
outside the required gates.

## 1. Source of truth

Use these documents in this order when instructions differ:

1. `docs/product/loop.md` is authoritative for current phase transitions, evidence gates,
   grading, persistence, and accepted progression behavior.
2. `docs/product/action-plan-decisions.md` is authoritative for the newly agreed D1–D9
   experience requirements and constraints.
3. `docs/product/experience-system-plan.md` describes intended learner experience and examples.
   Its topic-specific examples are not universal templates.
4. `docs/product/vision.md` gives the product direction and principles.

Do not infer permission to change the canonical loop from a product aspiration. If implementing
an agreed experience rule requires changing a phase transition, score, gate, evidence lifetime,
or progression behavior in `loop.md`, first prepare the proposed spec change for product-owner
review. Keep that change out of implementation until it is accepted.

## 2. Ownership model

One implementation owner takes the activity-engine feature as an end-to-end vertical slice:
shared engine contract, runtime adapters, host integration, learner-facing activity states,
evidence display and correction path, accessibility, persistence integration, and verification.
The owner is responsible for the coherent working result, not only a reusable engine package.

The owner may work in internal stages and ask for reviews, but does not split shared API or UI
ownership across parallel agents. Reviewers can inspect specific areas without editing the same
feature. If the implementation harness requires multiple agents, keep one feature owner as the
integrator and have contributors deliver isolated, explicitly assigned changes against a frozen
interface. The user has not authorized implementation or delegation yet.

## 3. Current implementation surfaces to inspect first

Before editing, the owner maps the existing route and data flow in the repository. Likely
touchpoints include:

- `lib/domain/schemas.ts`, `lib/domain/phases.ts`, and `lib/domain/handoff.ts` for domain
  contracts and phase handoffs;
- `lib/artifact/` for explain/game specs, shells, audits, replay, verification, and rendering;
- `lib/diagnostic/`, `lib/lesson/`, and `lib/final/` for existing activity/check state and gates;
- `lib/server/` for deterministic server-side progression and persistence boundaries;
- `components/session/` for current phase workbenches and learner-facing controls;
- `lib/store/` and `lib/memory/` for local evidence lifetime, deletion, and pattern derivation;
- `tests/unit/` and `tests/e2e/` for current contract and journey coverage.

These are inspection leads, not a prescribed new directory layout. Reuse existing concepts and
state transitions where sound. Before creating a parallel abstraction, document which current
surface it replaces and why.

## 4. Delivery sequence

### Stage A — Repository and contract map

Read `AGENTS.md`, the applicable installed Next.js documentation under `node_modules/next/dist/docs/`,
and the relevant implementation files before changing code. Confirm current APIs and do not
apply remembered Next.js conventions blindly.

Produce an internal map of:

- the activity lifecycle for diagnostic, lesson, final, explain, and game paths;
- which component owns authoritative phase, grading, route, and persistence decisions;
- existing activity schema and verifier coverage;
- where activity outcomes become profile, memory, or preference evidence;
- current local deletion/reset behavior and resume behavior.

Record any conflict between the repository and this plan. Do not silently solve product-level
conflicts in code.

### Stage B — Freeze the shared contract

Define one typed, versioned activity envelope that can be implemented by deterministic host code
and rendered by allow-listed adapters. Fit its exact fields to existing schemas after Stage A;
the following semantic fields are required, though names and nesting may follow repository
conventions:

- stable activity ID and contract version;
- role (orient, diagnose, teach, practice, repair, transfer, extend);
- interaction pattern (choice/predict/reveal, compare/mark/match, causal manipulation, decision
  simulation, response check, extension/connection);
- topic, concept target, relationship being explored, and accepted phase/gate context;
- concise learner-facing purpose and a short route/handoff reason;
- attention plan (`none`, quiet bridge, or purposeful invitation), trigger state, and meaningful
  discovery that pays off the invitation;
- response/action model, expected state consequences, and allowed branches;
- evidence purpose and typed outputs, separated into concept-learning traces, learner-stated
  intent, tentative inferred intent, and preference signals;
- source/concept references for factual and corrective claims;
- accessible equivalent operation, focus/state requirements, and reduced-motion behavior;
- reset, back, skip, resume, correction, and failure behavior.

The host, not generated activity content, owns phase progression, accepted gates, grading,
security policy, persistence, and whether an activity result can change a route. Activities may
recommend a next move with its evidence and uncertainty; they cannot advance themselves or
author arbitrary UI/control behavior.

Contract review is a gate. Once frozen, keep the owner responsible for later changes and update
all affected adapters and tests in the same feature change.

### Stage C — Implement the shared runtime and one complete vertical slice

Implement the allow-listed registry and common lifecycle, then prove the contract end to end
with the opportunity-cost repair route as the first detailed slice. This example is a fixture
for integration, not a universal activity pattern. The learner should be able to:

1. understand the current goal and why this move follows;
2. act on a meaningful representation and see a topic consequence;
3. revise the response without losing the initial action or the current concept target;
4. get a concise evidence-linked handoff, inspect more detail, and correct an interpretation;
5. use keyboard and assistive-technology equivalents and reduced-motion behavior;
6. continue, return, or recover according to existing accepted gates.

Do not turn a route change into an explanation-only screen when the idea can remain perceptible
in the interaction. For concepts without a suitable interaction, use a clear familiar
representation or text when that is the simplest accurate choice.

### Stage D — Adapt current activity families

Bring current checks, `explain` artifacts, and `game` artifacts through the shared contract as
allow-listed adapters. Keep their authoritative grading and progression behavior in the host.
Add the remaining first-release roster only where the repository does not already support it:

- choice / predict / reveal;
- compare / mark / match;
- causal manipulation;
- decision simulation;
- existing response-check modes;
- extension / connection.

Roles such as repair, transfer, and bridge are purposes carried by activities, not additional
runtime types. An activity may have both a learning purpose and a bridge/preference purpose, but
must produce separate evidence channels.

### Stage E — Evidence, memory, and attention behavior

At a natural activity boundary, use the D7 contextual engagement rule: strong evidence means no
extra invitation or a quiet bridge; unclear means continue or offer a light steering choice; low
means identify a plausible cause before trying one relevant invitation, repair, format switch,
or pause. Unknown is the default. Do not escalate stimulation automatically or treat clicks,
speed, or time as engagement evidence.

Implement D3 evidence rules without creating learner-type labels:

- a single response can shape an immediate next activity but cannot establish a persistent
  trait;
- show route-changing evidence inline and make all other observations inspectable in “What
  AlphaLearn noticed” or an equivalent clear evidence surface;
- surface a tentative repeated reasoning pattern after three independent traces across at least
  two sessions and two contexts; require learner review before it can softly influence later
  recommendations;
- retain local evidence until session deletion or reset; recompute derived patterns after
  deletion, removing below-threshold patterns and stale review state;
- keep dismissal of a pattern separate from deletion of its source evidence.

Preference signals require explicit or repeated choices. Ambiguous behavior stays tentative.
Intent is learner-stated only when the learner stated it; otherwise label it as an inference and
link the supporting action and consequence.

### Stage F — Orientation and lesson extension

Add the agreed untimed orientation before the existing timed diagnostic: one topic-relevant
interaction and one response, around 1–2 minutes, skippable without penalty. Its provisional
evidence may affect example or presentation choices only. It cannot change score, placement, or
route compression. If the learner leaves before the diagnostic, resume at diagnostic entry and
retain the orientation observation under D3 deletion rules.

After a lesson, offer an optional extension/connection prompt. State that skipping is normal and
that later lessons provide more to build on. For a response, connect to the closest supported
lesson idea and separate supported intuition, a claim needing a condition/correction/test, and a
novel open connection. Ground factual/corrective feedback in accepted lesson sources; mark
unsupported extensions open and testable. Keep the extension outside required gates unless
`loop.md` is explicitly changed.

### Stage G — Verification and acceptance

Run automated checks for every generated activity before render. The exact test tools and
commands are chosen after repository inspection, using installed project conventions. Required
verification categories:

- schema validation, allow-list and security checks;
- explain causal probes and game informed/misconception policy replays;
- branch-to-evidence consistency, target/gate continuity, deterministic host progression,
  resume/back/skip behavior, and no feedback leakage in blind activities;
- source/reference presence for factual and corrective claims;
- desktop and narrow viewport layout, keyboard operation, accessible names and state, and
  reduced-motion states;
- human review of every new adapter and curated benchmark content, including manual assistive
  technology review for each new adapter.

Never render an activity that fails verification. On failure, use the existing learner-facing
apology and persist the exact verifier/error log. Accepted existing learning checks retain the
fallback progression behavior in `loop.md`.

Acceptance also includes the D8 usability plan: Round 1 with 6–8 varied participants to find
issues, then revise; review provisional thresholds before Round 2 with 8–12 varied participants.
Round 2 targets at least 80% (round up) success on each core task: identify activity purpose,
show the concept in a fresh case, explain an adaptation and its evidence, and find format/skip/
correction controls. Any keyboard, screen-reader, or reduced-motion blocker blocks release.
Two or more independent reports of the same confusion require revision. Treat these as
provisional usability gates, not population estimates.

## 5. Definition of complete

The vertical slice is complete only when:

- the shared engine is used by the first end-to-end slice and existing activity families have
  explicit migration status (adapted, deferred with reason, or blocked by an accepted spec);
- the stable orientation frame is present across the implemented journey;
- meaningful action leads to a visible consequence and evidence-backed next move;
- intent, concept evidence, preference, and engagement are separate typed signals with
  uncertainty and learner correction where applicable;
- adaptation preserves the accepted learning target and host-owned gates;
- accessibility equivalents and reduced-motion behavior work for every implemented pattern;
- every factual/corrective claim has accepted source provenance or is marked open;
- required automated verification and human adapter review pass;
- the agreed validation rounds have been run and release blockers resolved;
- the implementation owner updates the relevant documentation and reports any deferred scope.

## 6. Questions intentionally left for implementation inspection

These are codebase-fit decisions, not product decisions. The owner should resolve them from the
existing repository before coding and document the answer in the implementation change:

- exact TypeScript type and schema names/locations;
- whether current artifacts can become adapters without duplicating their runtime state;
- the correct existing store boundary for activity traces and deletion recomputation;
- how the repository’s generated claims reference concept/source records;
- which test commands cover fast contracts versus browser/accessibility behavior;
- whether any part of the accepted first-release roster is already implemented and verified.

If inspection reveals a new product decision is needed, stop only that dependent change, present
the concrete tradeoff to the product owner, and continue independent work only after
implementation is authorized.

## 7. Implementation record

Status as built: the shared host-owned activity engine, first vertical slice, adapted existing
activity families, evidence/memory/attention rules, orientation, lesson extension, and automated
verification are implemented. The two human review gates listed in §7.7 are still outstanding and
must not be marked passed from automated work alone.

### 7.1 Shared contract, verifier, and evidence engine

- `lib/activity/schemas.ts` defines the typed, versioned activity envelope
  (`ACTIVITY_CONTRACT_VERSION`, `ActivityEnvelopeSchema`), its strict root validation, allow-listed
  roles and interaction patterns, phase/gate targets, evidence channels, branches, lifecycle,
  accessibility, accessibility motion requirements, provenance, host authority, and evidence
  records (`ActivityObservationSchema`, `ActivityPreferencesSchema`, patterns, preferences, and
  pattern reviews).
- `lib/activity/verify.ts` validates every activity before render or persistence:
  schema integrity, allow-listed adapter/role/pattern agreement, response-to-branch coverage,
  branch-to-evidence consistency, gate/phase continuity, `changesRequiredGate === false`, source
  provenance for factual/corrective claims, lifecycle skip/correction semantics, accessible
  equivalents/reduced-motion, failure logging behavior, and security scanning. `auditActivityEnvelope`
  scans raw payload keys before parsing so injected keys or markup cannot bypass strict schemas.
- `lib/activity/derive.ts` builds observations, preserves the first response on learner
  correction, keeps inferred intent tentative, derives repeated reasoning patterns only at three
  independent traces across at least two sessions and two contexts, excludes skipped/unknown/
  non-evidence traces, derives preferences only from explicit preference channels (single choice
  vs. repeated choice), attaches/prunes pattern reviews, selects attention only from typed
  engagement with unknown as default and no recent-family reuse, and only recommends confirmed
  topic-relevant patterns with current-topic evidence. Unreviewed or corrected patterns remain
  optional cues; dismissed patterns do not influence recommendations.
- `lib/activity/registry.ts` is the allow-listed adapter registry and migration status table.
  Unknown adapter IDs cannot render or execute.
- `lib/store/activity-store.ts` persists typed activity data under
  `<dataDir>/learner/activity/` (`observations.jsonl`, `preferences.json`, `failures.jsonl`) with
  locked atomic writes, idempotent observation IDs, corrupt-evidence detection, correction
  replacement, failure append, and session-deletion helpers.

### 7.2 Adapters and first-release migration status

| First-release interaction pattern | Adapter / surface | Runtime status | Notes |
| --- | --- | --- | --- |
| choice / predict / reveal | `orientation_probe` + opportunity-cost slice | implemented / host form | Orientation is one untimed topic-relevant choice before the diagnostic and stays outside placement; opportunity-cost begins with an explicit hour choice. |
| compare / mark / match | `opportunity_cost_marker` | new vertical slice | Same-board movable marker with first-answer preservation, correction, parallel case, transfer context, preview/skip, visual/text views, and keyboard/reduced-motion paths. |
| causal manipulation | `explain_instrument` | adapted | Existing verified explain artifacts and host causal probes remain authoritative; explain shells/contract untouched. |
| decision simulation | `decision_game` | adapted | Existing verified deterministic games/replay policies remain authoritative; blind diagnostic/final game behavior untouched. |
| existing response-check modes | `response_check` | adapted | Existing mcq/numeric/written/matching checks keep host grading, gates, and progression. |
| extension / connection | `lesson_extension` | implemented / host form | Optional post-lesson connection with deterministic, lesson-grounded structured feedback; outside all gates. |

The adapted families retain their existing artifact shells and modules in `lib/artifact/`;
activity envelopes and registry entries wrap them rather than duplicating artifact runtimes.
Response-check and game policy replay verification remain in their existing host verifiers.

### 7.3 Host wiring and boundaries

- `lib/server/activity.ts` owns activity snapshots, observation recording, orientation
  load/record, check and game observation helpers, pattern review/correction, session activity
  removal, and activity failure logs. Session stores remain authoritative for events, phases,
  grading gates, and diagnostics.
- `lib/server/extension.ts` owns optional lesson-extension loading/submission and verifies the
  extension envelope before returning feedback. It only opens for cleared, non-quest lesson nodes
  and never appends session events or changes gates.
- `lib/server/lesson.ts` and `lib/server/game.ts` record observations as side effects after their
  accepted host path; any recording failure cannot alter grading or progression.
- `lib/server/memory.ts` includes the activity snapshot in memory export and `resetLearnerData`
  clears sessions, artifacts, learner data, and all activity evidence (`getActivityStore().clearAll()`).
- `app/actions.ts` deletes a session's activity observations and recomputes derived state without
  touching shared artifacts; fresh-start sessions never read or write learner memory, and their
  deletion leaves learner memory untouched.
- `app/memory/page.tsx`, `app/memory/actions.ts`, and `app/api/export/route.ts` expose inspectable
  activity evidence, explicit preference derivation, pattern review/dismiss/correct flows, learner
  correction, and the activity snapshot in JSON export.
- Fresh-start policy is enforced at persistence and route boundaries: `recordActivityObservation`
  and server failure logging skip learner-memory writes for `memoryPolicy.mode === "fresh"`;
  orientation and extension render their local result with an explicit non-persistence notice and
  no Memory link.

### 7.4 Learner surfaces and accessibility

- `components/session/orientation-probe.tsx` renders the optional untimed orientation before the
  diagnostic start, with accessible heading/group, visible skip control, text equivalent, error
  alert, provisional-only framing, and the diagnostic entry remaining available after skip.
- `components/session/lesson-extension.tsx` and its server actions render optional post-lesson
  connection input, skip path, structured supported / needs-condition / open-connection groups,
  source grounding, and review links where evidence is stored.
- `components/prototype/opportunity-cost-prototype.tsx` plus
  `app/prototype/opportunity-cost/page.tsx` implement the compare/mark vertical slice with keyboard
  arrow movement, explicit controls, live announcements, text equivalent, and reduced-motion CSS.
- `components/session/lesson-workbench.tsx` and `app/sessions/[id]/page.tsx` attach orientation
  and extension without changing the accepted Diagnose → Learn → Prove progression.

### 7.5 Answers to the implementation-inspection questions

- Exact schema/type names and locations: `lib/activity/schemas.ts`,
  `lib/activity/adapters.ts`, `lib/activity/registry.ts`, `lib/activity/verify.ts`, and
  `lib/activity/derive.ts`.
- Existing artifacts can become adapters through the registry/envelope without duplicating their
  runtime state; existing `lib/artifact/` shells, Explain audit, game replay verification, and
  server grading paths remain in place.
- Activity evidence uses `ActivityStore` at `<dataDir>/learner/activity/`; session deletion
  removes that session's traces and recomputes patterns/preferences, while full reset clears all
  activity data with the learner tree. Shared artifact keys are not removed when one session is
  deleted.
- Claims reference accepted concept, lesson, scope, and source identifiers through typed
  `SourceRef` records; extension feedback cites the lesson and concept sources it analyzed and
  keeps novel connections open with empty grounded references.
- Verification commands: `npm run typecheck`, `npm test -- --run`, `npx playwright test`, and
  `npx next build --webpack` (the default Turbopack build in this sandbox hit a local port-binding
  restriction; webpack production build compiled and type-checked successfully).
- First-release roster coverage is recorded in the §7.2 table; roles such as repair, transfer,
  and bridge are carried by adapter role/branch metadata rather than separate runtime types.

### 7.6 Automated verification performed

- Unit/integration suites: `tests/unit/activity-contract.test.ts`,
  `tests/unit/activity-evidence.test.ts`, `tests/unit/activity-server.test.ts`,
  `tests/unit/activity-opportunity-cost.test.ts`, and `tests/unit/activity-extension.test.ts`,
  alongside the existing repository suites.
- Coverage includes strict envelope security/audit failures, adapter allow-listing and migration
  status, repeated-pattern thresholds/exclusions, explicit-only preferences, review attachment
  and stale-review pruning, attention defaults/freshness, recommendation current-topic evidence
  gating, observation correction preserving first responses, store idempotence/corrupt logs/
  failures, orientation and extension host flows, fresh-session isolation, reset/deletion
  recomputation, opportunity-cost reducer branches and envelope checks, extension grounding and
  skip semantics, export/memory integration, and the exact learner-facing failure copy.
- Browser journey coverage: `tests/e2e/scope.spec.ts` and `tests/e2e/diagnostic.spec.ts` exercise
  orientation skip before the timed diagnostic, plus the existing learning-loop, game, review,
  memory, and shell journeys. Automated keyboard, accessible-name, reduced-motion, responsive,
  and non-leakage assertions are part of the contract/component coverage.
- Automated accessibility pre-review: `tests/e2e/accessibility.spec.ts` exercises the
  opportunity-cost slice (single main landmark, keyboard stage/marker/case/reset focus, status
  announcements, text-equivalent view, reduced-motion styles, 375 px reflow and 24 px target) and
  the Memory activity-evidence surface (pattern review descriptions and correction control names).
  Orientation/extension focus assertions live in the scope and diagnostic browser journeys. The
  findings, fixes and remaining human AT protocol are recorded in
  `docs/product/assistive-technology-adapter-review.md`.

### 7.7 Deferred human release gates

These are required release gates from the plan and decision ledger, but cannot be completed by an
automated coding environment:

1. **Manual assistive-technology adapter review** for every new or changed learner surface
   (`orientation_probe`, `lesson_extension`, `opportunity_cost_marker`, the activity evidence/
   correction surface in Memory, and the orientation/extension integrations in lesson/diagnostic
   entry). A human reviewer must confirm screen-reader announcements, focus order, keyboard-only
   operation, reduced-motion behavior, and accessible-name/state fidelity with real assistive
   technology before release. An automated Chromium AX-tree/keyboard/reduced-motion/reflow
   pre-review and its fixes are recorded in `docs/product/assistive-technology-adapter-review.md`;
   that pre-review does not satisfy the human AT signoff, which remains outstanding.
2. **D8 usability rounds**, using the provisional plan: Round 1 with 6–8 varied participants to
   find issues, then revise; review provisional thresholds before Round 2 with 8–12 varied
   participants. Round 2 targets at least 80% (rounded up) success per core task: identify
   activity purpose, show the concept in a fresh case, explain an adaptation and its evidence, and
   find format/skip/correction controls. Any keyboard, screen-reader, or reduced-motion blocker
   blocks release; two or more independent reports of the same confusion require revision.

No participant or human AT results are claimed here. Until both gates pass, the experience
implementation is complete for automated scope but not release-ready.

## 8. Next implementation phase — make the experience visible in the main learning loop

Status: integrated slice implemented locally for the automated scope · manual assistive-technology review of the changed path and D8 Round 1 learner review remain outstanding (see §8.8)

### 8.1 Why this is the next phase

The learner walkthrough reported that the platform feels only a little different from the
previous implementation. The current implementation adds a substantial engine, evidence, and
verification layer, but much of that work is behind the scenes. Orientation is brief and optional;
lesson extension appears after a node clears; evidence review is in Memory; and the detailed
opportunity-cost compare/mark interaction is currently a standalone route at
`/prototype/opportunity-cost`. Existing diagnostic, response-check, explain, and game paths
retain their established learner-facing behavior.

This makes it plausible that a learner following the ordinary session route will not encounter
the clearest new interaction. Treat this as a working explanation to validate, not a user-study
finding. The next phase should make the experience visible during required learning while
keeping the accepted learning gates unchanged.

### 8.2 Goal and boundaries

**Goal:** In the regular Diagnose → Learn → Prove journey, learners can perceive why an activity
is next, act on the concept, see the consequence of their action, and understand how evidence
shaped the next move. The activity engine should be the runtime behind that experience, not only
an internal envelope around existing flows.

Keep this phase to one complete, representative in-product slice plus shared orientation cues.
Do not try to redesign every screen or add new learning gates. Do not force opportunity cost's
hour-and-marker model onto unrelated concepts. A visual or manipulative representation is used
when it makes the target relationship clearer and accessible; otherwise use a concise, familiar
alternative.

### 8.3 First slice: integrate the repair interaction into a normal session

Make the opportunity-cost compare/mark activity reachable through the ordinary session flow
when the accepted scope/lesson actually includes opportunity cost. Keep its standalone prototype
route as a direct preview, but do not count that route alone as integration.

The integrated learner journey must:

1. enter from the accepted learning path and retain the current topic, concept target, and phase;
2. show the stable activity purpose and why this step follows in a compact, inspectable cue;
3. let the learner make or revise the opportunity-cost identification on the same board;
4. visibly update the chosen/forgone relationship and explain the consequence briefly;
5. preserve the first response and distinguish an observation from a tentative intent reading;
6. choose the next repair, transfer, or continuation move from verified current-topic evidence;
7. keep expanded reasoning, source/concept evidence, and learner correction available without
   making the primary interaction a wall of text;
8. return to the existing host-owned lesson gates and progression behavior.

Define the precise entry condition from repository state and the accepted lesson model during
implementation planning. The integration must not infer that every wrong answer needs this
interaction, and must not open the opportunity-cost activity for unrelated concept nodes.

### 8.4 Surface the shared activity contract in learner-facing UI

Use the existing engine fields to provide a compact, consistent activity frame in the integrated
slice:

- **Purpose:** the concept relationship or question this move helps the learner explore;
- **Action:** the learner's next meaningful move;
- **Consequence:** what changed because of the action;
- **Handoff:** why the next activity is continuing, repairing, transferring, or changing format.

Keep a short default presentation and an obvious way to inspect the evidence and fuller
explanation. Reuse the same visual and semantic cues at route transitions. Do not add a generic
paragraph to every activity; the target relationship and consequence should carry the purpose
when the interaction can do so clearly.

Use D7's attention policy at real activity boundaries. In the first slice, demonstrate all
three decisions in deterministic fixtures: engaged → continue/quiet bridge, unclear → continue
or light steering, low → diagnose likely cause before one relevant invitation/repair/format
switch/pause. Unknown remains the default; never add novelty merely because the learner is
quiet.

### 8.5 Implementation sequence

1. **Trace the ordinary journey.** Start from creating a session and follow one supported topic
   through scope, diagnostic, path, lesson, response, repair, and continuation. Identify exactly
   where the current prototype is disconnected and which host transition can safely launch an
   activity without changing a gate.
2. **Write an integration contract.** Specify the accepted topic/concept entry condition,
   source of the activity target, state ownership, return handoff, and failure behavior. Reuse
   the existing typed envelope and verifier; do not add a second activity state model.
3. **Connect the existing activity runtime to the host flow.** Persist the activity attempt
   using existing activity/session ownership boundaries. Keep progression decisions deterministic
   and host-owned. Make retry, correction, resume, and activity failure behavior explicit.
4. **Implement the learner-visible frame.** Add compact purpose/action/consequence/handoff cues
   to the integrated slice, with inspectable evidence and correction. Preserve accessible
   semantic controls, keyboard flow, reduced motion, and narrow-screen layout.
5. **Add non-target fallback.** For sessions whose concept has no approved compare/mark adapter,
   keep the existing valid activity path and give the same compact purpose/handoff orientation.
   Do not show a mismatched metaphor or silently claim the new visual is available.
6. **Verify and review.** Add automated integration coverage for route entry, no cross-topic
   leakage, first-answer preservation, visible consequence, evidence-to-handoff consistency,
   no gate changes, and failure/resume behavior. Conduct manual assistive-technology review for
   the changed path. Run the existing type, unit, browser, and production-build checks.
7. **Review the result with learners.** Use the D8 Round 1 protocol. Specifically compare
   whether participants can identify the purpose, see what changed, explain why the next move
   followed, and find correction/format controls. Revise repeated confusion before Round 2.

### 8.6 Acceptance criteria

- A learner can reach the activity from the ordinary session route, without knowing the
  prototype URL.
- The activity only launches for its supported concept and keeps the existing target/gates.
- The main interaction communicates purpose and consequence without requiring the learner to
  read a long explanation first.
- A changed answer visibly changes the board, preserves the first answer, and produces an
  evidence-linked handoff that the learner can inspect and correct.
- The integrated route records evidence through the shared engine and does not turn clicks,
  speed, or time into intent, preference, or engagement claims.
- Accessible equivalents and reduced-motion behavior remain functionally equivalent.
- Unrelated topics stay on a valid existing route and receive no opportunity-cost metaphor.
- Automated route tests, human adapter review, and D8 validation findings are recorded; no
  release gate is described as passed before its actual review.

### 8.7 Explicitly out of scope for this phase

- Replacing all existing checks, readings, explain instruments, and games with new visuals;
- a universal learner model or fixed learning-style categorization;
- changing the canonical phase graph, diagnostic timing, assessment gates, or memory lifetime;
- implementing every activity pattern or a broad visual authoring system;
- treating the standalone prototype as evidence that the normal product journey is integrated.

### 8.8 Implementation record (phase 8)

**Entry condition and host wiring.** `lib/activity/opportunity-cost-entry.ts` defines the
deterministic entry predicate from repository state: the session must be in the accepted scope's
learn phase with an existing lesson for a non-optional path node whose concept belongs to the
accepted scope, and both the accepted scope corpus and the node/lesson corpus must carry
opportunity-cost signals (`opportunity cost`, `next best alternative`, `best alternative`,
`forgone`, explicit/implicit cost, or value given up). Unrelated topics, generic trade-off
language, optional nodes, unaccepted scopes, nodes outside the scope strands, and missing
lessons return `null`; a wrong answer alone is never an entry condition. `app/sessions/[id]/page.tsx`
loads `loadOpportunityCostRepair` only for the active learn node and passes it to
`LessonWorkbench`, which renders `components/session/opportunity-cost-repair.tsx` below the
lesson reading and before check/game panels. `/prototype/opportunity-cost` stays a direct
preview route only.

**Runtime, evidence, and boundaries.** The integration reuses `lib/activity/opportunity-cost.ts`
(`opportunityReducer`, the typed versioned envelope, action-key mapping, and branch handoffs)
and `lib/server/opportunity-cost.ts` / `app/sessions/[id]/opportunity-cost-actions.ts`.
Observations are persisted through the existing host `recordActivityObservation` path with
session, adapter, concept/pattern key, branch evidence, consequence, outcome, first response,
correction source, and explicit learner statements. Rebuilding the route replays prior
observations onto the same board; fresh-start sessions replay only client-supplied ephemeral
prior actions and never read or write learner memory. Actions are validated against advertised
envelope actions and reducer state (correction, other-choice, and case moves are no-ops when
their preconditions are absent; no evidence is recorded). Recording never appends session events
or changes gates. Failed envelope verification/build logs `activity.failed` to the existing
failure log and shows the exact `ARTIFACT_FAILURE_COPY` text while leaving lesson checks and
progression available.

**Learner-visible frame and fallback.** `components/session/activity-frame.tsx` renders the
compact, labeled Purpose / Action / Consequence / Handoff description list. The integrated
repair shows the current concept target, relationship, why-next move, live handoff, visible
chosen/forgone consequence, same-board revision with preserved first response, inspectable
evidence/source/correction disclosure, Memory link when stored, and fresh-session non-persistence
copy. `LessonWorkbench` also renders the frame for non-target lessons using the existing
check/game path, with no opportunity-cost metaphor or mismatched claim. Attention at the
boundary defaults to `unknown → continue`; the deterministic D7 fixtures in
`tests/unit/activity-evidence.test.ts` cover strong → quiet bridge, unclear → continue or light
steering, and low → diagnose cause before one relevant invitation/repair/format switch/pause.

**Automated verification.** `tests/unit/activity-opportunity-cost.test.ts` covers the entry
predicate (including unrelated topics, generic trade-off language, mismatched concepts, optional
nodes and unaccepted scopes), reducer guards, action-key/envelope/branch/handoff consistency,
first-answer preservation, and correction. `tests/unit/activity-server.test.ts` covers ordinary
route loading, host observation persistence, replay/resume, fresh-session isolation, rejection
on non-target lessons, exact failure copy plus `activity.failed` logging, and unchanged session
events/gates. `tests/e2e/diagnostic.spec.ts` journeys through the ordinary session route into
the integrated repair (keyboard choice/placement/correction, visible consequence, evidence
inspection, persistence, resume, reduced motion and 375 px reflow) and verifies an unrelated
momentum lesson keeps its existing route with only the compact fallback frame. The existing
slice and Memory accessibility checks remain in `tests/e2e/accessibility.spec.ts`. Verification
used `npx tsc --noEmit --incremental false`, `npm test -- --run`, `npx playwright test`, and
`npx next build --webpack`.

**Still outstanding release gates for this phase.** The manual assistive-technology review of the
changed integrated repair path (see `docs/product/assistive-technology-adapter-review.md`) and the
D8 Round 1 learner review described in §8.5 step 7 have not been performed here. No participant
results or human AT signoff are claimed; both remain required before release.
