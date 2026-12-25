# AlphaLearn action-plan decision ledger

Status: agreed decision set · implementation not started

This ledger is the working record for finalizing the AlphaLearn experience action plan. An item
becomes **Agreed** only after the learner/product owner and assistant explicitly agree on its
wording and consequences. Until then, alternatives and unresolved questions stay visible.

No agents or sub-agents should receive implementation work until all plan items are agreed.

## Proposed decision order

1. Core experience rules: how a learner perceives the purpose and concept in each activity.
2. Adaptive branch behavior: how each evidence state changes the activity, especially repair
   and answer revision.
3. Evidence and memory: what can influence a current route, a future preference, or a recurring
   pattern.
4. Full journey: how home, scope, diagnosis, profile, path, lesson, review, extension, and
   exploration connect.
5. Activity variety and freshness: how invitations vary while purpose and orientation stay
   clear.
6. Accessibility and alternate modes: equivalent interaction, feedback, and evidence.
7. Content and verification contract: how each activity is authored, tested, and recovered.
8. Validation and success gates: what reviewers do, what evidence counts, and what blocks
   implementation.
9. Delivery sequence: what is prototyped first, what changes `loop.md`, and how work is split
   after the plan is complete.

The order can change if discussion shows a dependency is misplaced.

## Decision records

### D1 — Core experience rule

**Status:** Agreed

**Refined proposal after discussion:** For each concept, deliberately explore suitable ways to
make the relationship perceptible with an action, contrast, prediction, example, spatial or
visual model, or another non-prose representation. Choose one only when it makes the idea
clearer and remains accessible. Use text as a valid teaching medium when these alternatives
would mislead, add no learning value, or create unnecessary effort. Text should not be the
automatic first resort; creative search should not become a requirement to invent a visual
metaphor for every topic.

**Evidence so far:** The opportunity-cost prototype’s first choice felt smooth; the repair path
felt less intuitive when it returned to explanation-heavy text. This is a useful signal from one
walkthrough and needs broader review.

**Agreed wording:** For each concept, deliberately explore suitable ways to make its
relationship clearer through an action, contrast, prediction, example, spatial/visual model, or
other non-prose form. Use a familiar, accessible form when it already serves the goal. Choose
the simplest form that clarifies the idea. Use text when an alternative would mislead, add no
learning value, or create unnecessary effort. Do not make text the automatic first resort, and
do not invent a visual metaphor just to avoid text.

### D2 — Adaptive branch behavior

**Status:** Agreed; cross-session threshold details remain in D3

**Refined proposal after discussion:** When a route changes, preserve enough of the learner’s
orientation and current concept target for them to understand the transition. Make the change
visible in the activity or its representation, and give a concise, expandable reason anchored in
the learner evidence. The continuity mechanism is concept-specific: it need not preserve the
same visual objects or interaction for every topic. Keep gates and evidence requirements stable
unless the canonical loop is deliberately revised.

**Example-specific note:** In the opportunity-cost prototype, “change my first answer” means
revising the answer about which option is the cost. It must not be confused with changing the
underlying choice between uses of the hour. This is a prototype detail, not a universal
interaction requirement.

**Agreed wording:** Connect the learner’s action to its consequence in the current topic, then
show what the evidence supports about a repeated pattern when there is enough evidence. Give a
useful cue to build on an advantage or examine a drawback while learning the current topic. Make
the trace clear: action → topic consequence → evidence-supported pattern (if applicable) → next
learning move. Distinguish observed actions and outcomes from inferred intent. State intent as
learner-reported when the learner said it; otherwise label it as tentative and invite correction.
Keep cross-session pattern thresholds and future memory behavior governed by D3.

**Agreed core wording:** Preserve enough orientation and the current concept target for the
learner to understand a route change. Show the change in an appropriate topic-specific way and
give a concise, expandable reason grounded in evidence. Keep learning gates stable unless the
canonical loop is deliberately revised.

### D3 — Evidence and memory

**Status:** Agreed

**Current proposal:** Separate stated preferences, current-session concept evidence, and
repeated reasoning-pattern hypotheses. A single response can adjust the immediate next activity
but cannot create a persistent learner trait. Any recurring pattern needs repeated, diverse
evidence, learner review, and correction/dismissal controls.

**Agreed display policy:** Show route-changing evidence inline with its reason. Make every other
observation inspectable in a clear “What AlphaLearn noticed” or evidence view. Do not require
the learner to find a hidden profile to discover that an inference was made, and do not
interrupt the activity after every low-impact observation.

**Current AlphaLearn thresholds:** The canonical loop currently emits recurring misconception
and capability patterns after at least 2 sessions and 2 evidence items, confidence shifts after
at least 3 sessions and a 0.20 change, and gates Advanced analysis at 5 completed sessions and
20 concept histories. These rules describe different kinds of existing evidence and should not
automatically be reused for a broader action/intent/outcome pattern.

**Proposal for broader cross-topic reasoning patterns:** Keep a single observation session-local.
Surface an early, tentative candidate after at least 3 independent evidence traces across at
least 2 sessions and 2 distinct topics or contexts. Each trace must link an observable action
to an outcome; claims that a strategy helped or hindered need outcome evidence. Show the linked
examples and invite the learner to confirm, correct, or dismiss the reading. Do not infer intent
as fact from actions. Until confirmed, the candidate can be offered as a question or optional
practice cue, but should not silently change a future route. The current topic still needs to
provide relevant evidence before the pattern guides its next move.

The existing 5 sessions / 20 concept histories threshold can remain a stronger threshold for
broader Advanced analysis. A single event can guide a current-session follow-up without being
promoted to a pattern.

**Agreed threshold and use:** Surface a tentative pattern after 3 independent traces across 2
sessions and 2 contexts. Require learner review before it softly informs future recommendations.
Current-topic evidence must still show that the pattern is relevant.

**Agreed data-lifetime wording:** Keep session evidence under the existing local-first policy until
the learner deletes the session or resets data; do not add automatic expiry in this release.
Derive pattern hypotheses from their source evidence instead of keeping orphaned copies. When
the learner deletes a supporting session, recompute affected patterns; remove a hypothesis that
no longer meets its threshold and clear its confirmation/dismissal state if the evidence it
referred to no longer exists. Keep export, per-session deletion, and full reset visible.

**Agreed wording:** Keep preference, current-session concept evidence, and recurring-pattern
hypotheses distinct. A single response may shape the immediate next activity but cannot become a
persistent learner trait. Recurring-pattern hypotheses require repeated, diverse evidence and
learner review/correction controls.

### D4 — Full journey

**Status:** Agreed

**Current proposal:** Keep the accepted Diagnose → Learn → Prove spine and add clearer purpose,
evidence, and recovery cues within each phase. Any change to phase transitions, diagnostic
placement, assessment feedback, or learning gates must be agreed in `loop.md` before
implementation.

**Agreed orientation details:** Make the orientation skippable with no penalty; skipping is not
evidence about ability or interest. Let its provisional response influence only example or
presentation choices, never scoring, placement, or route compression. If the learner leaves
before the timed diagnostic, resume at the diagnostic entry and retain the orientation
observation under the agreed D3 deletion policy. The default 20-minute diagnostic and current
placement gate remain in force unless `loop.md` is deliberately changed.

**Agreed orientation entry:** Offer a short untimed orientation before the timed diagnostic
starts. Preserve it as provisional topic evidence, disclose the diagnostic commitment before
the timer starts, and require the diagnostic for placement-based route compression. Fit it into
the existing Scope/Diagnostic boundary without adding a new phase or silently replacing the
diagnostic.

**Agreed orientation behavior:** Short and untimed; skippable; provisional evidence can tailor
examples and presentation only; the timed diagnostic remains required for placement-based route
compression; resumption starts at the diagnostic and retains the orientation observation.

**Agreed provisional size:** One topic-relevant interaction and one response, with an
approximate 1–2 minute expectation and no timer. Give the learner a clear skip directly to the
diagnostic. Review this size after the first experiment and change it if the evidence supports a
different length.

**Agreed wording:** Keep the accepted Diagnose → Learn → Prove spine while improving purpose,
evidence, and recovery cues inside its phases. Any change to transitions, diagnostic placement,
assessment feedback, or learning gates must be separately agreed in `loop.md` before
implementation.

### D5 — Activity variety and freshness

**Status:** Agreed

**Current proposal:** Vary pedagogically useful invitations—predict, compare, manipulate,
diagnose, apply, connect, and revisit—while reusing a stable orientation and control system.
Novelty should come from a useful new relationship, consequence, or context rather than
decorative effects or pressure.

**Discussion proposal:** Separate **format control** from **invitation choice**. Keep equivalent
format controls available as steering options. Avoid presenting a chooser at every activity.
When several invitations test the same target and satisfy the same evidence gate, the platform
can recommend one and offer the learner a small choice or a switch. When evidence points to a
specific uncertainty, the platform should choose the most useful next probe by default, while
still explaining the recommendation and allowing a switch when another valid route exists.
“Evidence-based confidence” should mean confidence that the options are pedagogically
equivalent for this learner’s current need—not a confidence score or gate on the learner’s
right to steer.

**Agreed wording:** Keep equivalent format controls available as steering options. Do not ask
the learner to choose an invitation at every step. When several invitations test the same
target and satisfy the same gate, recommend one and allow a small choice or switch. When
evidence points to a specific uncertainty, recommend the most useful probe, explain why, and
allow a switch where another valid route exists. Confidence refers to the platform’s evidence
that options are pedagogically equivalent for the current need; it is not a score or a
prerequisite for learner agency.

### D6 — Accessibility and alternate modes

**Status:** Agreed

**Current proposal:** Every core interaction needs equivalent access to its information and
feedback through keyboard and assistive technology. Support reduced motion and alternate
representations without treating a mode preference as evidence of ability. For a visual
interaction, a text/semantic path should preserve the same information and decision; it should
not reduce the learner to reading a long explanation instead of performing an equivalent
operation.

**Clarification:** This is not a requirement to build voice, drawing, or every possible modality
before the first release. It is a requirement that each implemented activity be usable through
the supported accessibility paths and that later modalities not become ability proxies.

**Agreed wording:** The first gate includes keyboard access, screen-reader-readable state,
reduced motion, and an equivalent semantic interaction for each visual activity. Voice and
drawing input are not required in that first gate.

### D7 — Content and verification

**Status:** Agreed

**Current proposal:** Define concept-specific activity contracts. The host owns orientation,
accessibility, controls, and progression; generated content describes the domain model and
consequential interaction. Reject or replace an interaction format when its causal behavior
cannot be verified.

**Agreed fallback:** For now, show the existing apology message and record the verifier/error
log, including the reason the interaction failed. Keep the learner-facing response simple while
making the failure inspectable through the appropriate error surface.

**Agreed wording:** Use concept-specific activity contracts; keep host ownership of orientation,
accessibility, controls, and progression; verify consequential generated behavior; do not use a
format whose causal behavior cannot be checked.

**Agreed engine requirement:** The activity engine is a core component in this release. It
bridges current phase workbenches, diagnostic/lesson/final checks, and `explain` / `game`
artifacts through one lifecycle, evidence contract, handoff, and route explanation. It is
responsible for making the loop coherent, intuitive, and engaging.

**Agreed evidence requirement:** Every activity declares its evidence purpose. Learning traces
capture meaningful action and consequence. Preference signals come from explicit or repeated
choices. Ambiguous behavior remains tentative instead of being forced into an inference.

**Detailed activity-engine proposal:**

- The engine owns an activity registry and runtime adapters. Existing `explain` and `game`
  modules and current check formats become adapters. A new typed activity can be added in this
  release when it is needed for the experience; each type must declare its behavior and pass
  its own verification. The engine does not permit arbitrary model-authored UI or controls.
- Common lifecycle: **orient → make the purpose perceptible → invite an action → show its
  consequence → capture the appropriate evidence → select or adapt the next move → explain the
  handoff**. The target, phase gates, progression, persistence, and grading remain owned by
  deterministic host code.
- A learning activity records meaningful actions, outcomes, concept evidence, and plausible
  interpretations of the learner’s reasoning. An attention or bridge activity records explicit
  choices and repeated preference signals about invitation, example, or presentation. A bridge
  activity can produce both kinds of evidence, but the channels remain separate. Clicks, speed,
  or completion alone do not establish a preference or intent. If the response is ambiguous,
  retain uncertainty rather than forcing an inference.
- Represent an intent as learner-stated when the learner stated it. Otherwise describe an
  inferred intent as tentative, cite the observed action and consequence, and let the learner
  correct it. Preferences remain changeable presentation/activity preferences, not fixed
  learning-style labels.
- Each activity contract names the goal and concept, relationship, invitation, response/action
  model, expected consequences, evidence by response, alternate valid interpretations, next-step
  branches, recovery/reset/skip behavior, concise and expanded explanation, accessible
  equivalents, and source/provenance for factual or corrective claims.
- Verification includes schema/security audits; causal probes for explain instruments;
  deterministic informed/misconception policy replays for games; branch-to-evidence consistency;
  responsive layout; keyboard, accessible names/state, and reduced-motion checks; plus source
  review for factual or corrective claims. Automated behavior checks do not prove that a
  teaching claim is true.
- Tie lesson claims and corrections to the lesson’s knowledge/source record. For an extension
  or novel claim that cannot be grounded, label it open and offer to test it rather than
  inventing a correction. Human-review curated benchmark topics; refuse or narrow unsupported
  scopes when reliable verification is unavailable.
- If an activity build fails, show the current apology and persist the exact verifier/error
  log. Do not show an unverified artifact or substitute a static version; existing learning
  checks retain their accepted progression behavior.

**Proposed activity taxonomy:** Keep **role** (why the activity exists: orient, diagnose, teach,
practice, repair, transfer, extend) separate from **interaction pattern** (how the learner
engages: predict, choose, compare, manipulate, inspect, explain, reflect). An attention-grabbing
invitation is a way to open or frame a purposeful activity, not a separate engagement-only
activity. A bridge can serve both a learning purpose and preference discovery, with separate
evidence outputs. This lets the engine vary the invitation without inventing a new runtime type
for every hook.

**Agreed attention constraint:** Preserve the attention-grabbing quality of activities, but
vary the intensity and frequency inversely to evidence that the learner is already engaged.
When engagement is strong, continue the learning activity, use a natural bridge, or move on
quietly rather than adding another stimulus. When engagement is weak, an appropriate invitation
may help, but first distinguish possible confusion, fatigue, unfamiliar context, and format or
access mismatch. Do not simply escalate novelty. Learning support and practice remain governed
by learning evidence, not by engagement.

**Agreed attention policy:** Treat engagement as a contextual, uncertain state rather than a
score or stable learner trait. Use explicit learner signals and meaningful task responses; do
not infer engagement from click volume, speed, or time alone. Default to **unknown** rather
than interpreting quiet participation as disengagement. At a natural boundary, select among
continue, a subtle bridge, one relevant attention invitation, a format change, repair, or pause.
If an invitation does not help, switch strategy or ask a low-effort steering question rather
than escalating stimulation. Track the recent invitation family to preserve freshness without
repeating a pattern mechanically.

**Agreed wording:** Strong engagement evidence means no extra invitation or only a quiet bridge.
Unclear engagement means continue the current flow or offer a light steering choice. Low
engagement means identify a likely cause before one invitation, repair, format switch, or pause.
Do not scale stimulation automatically.

**Agreed attention-invitation field:** Each activity brief declares its attention plan separately
from its learning role, interaction pattern, and evidence purpose. The plan may be **none**, a
quiet bridge, or a purposeful attention invitation. When it includes an invitation, the brief
names what could draw the learner in, what meaningful discovery pays it off, and which
engagement state makes it appropriate. Recent invitations inform freshness so the engine can
vary a suitable pattern without inserting one into every activity.

**Proposed minimum first-release patterns:**

1. **Choice / predict / reveal** — supports the untimed orientation and low-commitment probes.
2. **Compare / mark / match** — makes relations and alternatives inspectable for repair and
   low-text interaction.
3. **Causal manipulation** — adjusts an input and shows the consequence through the existing
   `explain` adapter.
4. **Decision simulation** — makes the concept consequential in play through the existing
   `game` adapter.
5. **Response check** — uses the existing multiple-choice, numeric, written, matching, and code
   response modes when the target needs them.
6. **Extension / connection** — lets the learner offer a short example or connection and
   receives grounded, optional feedback without a progress penalty.

Roles such as diagnose, teach, repair, transfer, bridge, and extend describe why the engine
uses an activity. They are not necessarily separate runtime types. A new pattern or adapter
must have its own response/evidence contract and verifier.

**Agreed first-release roster:** Choice/predict/reveal; compare/mark/match; causal manipulation;
decision simulation; response checks in existing modes; and extension/connection. Repair,
transfer, and bridge are roles over the shared engine, not separate runtime types.

**Agreed source-grounding rule:** Every factual teaching claim and corrective claim in an
activity must trace to a concept record or reliable source for the accepted topic. Learners can
inspect the evidence behind feedback. If an extension or novel claim cannot be grounded, mark
it **open** and offer an example or test rather than inventing a correction. Clearly hypothetical
scenarios can be labelled as scenarios and do not need citations for their invented details.
Learner intent is grounded in the learner’s own statement or shown as an inference from the
linked action trace, not attributed to an external source.

**Agreed verification policy:**

- Every generated activity is schema-checked and security-audited before it is rendered.
- Every explain activity receives deterministic causal probes for the relationship it claims to
  show. Every decision game is replayed against its expected informed and misconception
  policies. The engine verifies branch-to-evidence mapping, target/gate continuity, deterministic
  host progression, resume/back/skip states, and that no incorrect feedback leaks into a blind
  diagnostic/final activity.
- Visual/rendered states are checked at desktop and narrow widths for clipping/overlap, and for
  keyboard operation, accessible names/state, and reduced-motion behavior. A manual assistive
  technology review is required for each new adapter before release.
- Every factual/corrective claim carries a source or lesson-concept reference. The pipeline
  checks that references exist within the accepted scope. If claim-to-source support cannot be
  validated reliably, do not state it as fact; show it as open or ask the learner to test it.
  Source links support review but are not by themselves proof of correctness.
- Human-review each new activity adapter and curated benchmark content. Generated session
  activities receive automated checks and source-bounded generation; do not require a human to
  approve every learner’s generated session.
- A failed activity is not shown. Show the existing apology and store the exact verifier log;
  accepted checks remain the progression fallback already specified in `loop.md`.

**Agreed wording:** Run automated checks on each generated activity. Human-review every new
activity adapter and curated benchmark. Use schema/security, behavior/evidence, accessibility,
layout, and source-grounding checks. Never show an unverified artifact; on failure, show the
existing apology and persist the exact verifier log.

### D8 — Validation and success gates

**Status:** Agreed on initial release experiment and provisional values

**Current proposal:** Validate the repair branch first, then the complete journey, across
beginner, experienced, project-oriented, visual/low-text, and accessibility situations. Measure
purpose, concept understanding, transfer, route understanding, control, accessibility, and
experience separately. Clicks, speed, enthusiasm, and completion alone do not prove learning.

**Proposed first-release experiment:** Use Round 1 with 6–8 varied participants to expose
confusion and set a baseline; do not treat it as a pass/fail sample. Revise the prototype, then
run Round 2 with 8–12 varied participants. Use provisional targets of at least 80% success
(rounded up) on each core task: identify what the activity is for; demonstrate the concept on a
fresh case; explain what changed in an adapted route and what evidence caused it; and find the
relevant format/skip/correction control. Any keyboard, screen-reader, or reduced-motion blocker
is a release blocker regardless of the percentage. If two or more people independently hit the
same confusion, revise that part even when the aggregate target passes. Record clarity,
usefulness, interest, fatigue, and pressure separately; do not turn those reactions into a
single score. These are provisional usability gates, not statistical claims about all learners;
review them after Round 1 and adjust only before Round 2 begins.

**Agreed wording:** Round 1 uses 6–8 varied participants to expose confusion and set a baseline,
without pass/fail claims. After revision, Round 2 uses 8–12 varied participants. Each core task
has a provisional success target of at least 80%, rounded up. Any keyboard, screen-reader, or
reduced-motion blocker blocks release. If two or more participants independently hit the same
confusion, revise it even if the aggregate target passes. These are usability gates, not
statistical claims about all learners; review the values after Round 1 and before Round 2.

**Agreed wording:** Validate repair before the whole journey. Measure purpose, concept
understanding, transfer, route understanding, control, accessibility, and experience separately.
Clicks, speed, enthusiasm, and completion alone do not establish learning.

### D9 — Delivery sequence and delegation

**Status:** Agreed; implementation plan recorded, implementation not started

**Current proposal:** Finalize this ledger and the experience system plan together before
breaking work into agent-sized packages. Keep design, loop-specification changes, implementation,
and validation in dependency order; do not delegate implementation before the plan is agreed.

**Agreed ownership:** One implementation owner takes the activity-engine feature as an
end-to-end vertical slice: shared contract, runtime adapters, host integration, learner-facing
states, evidence review/correction, accessibility, persistence integration, and verification.
The owner is responsible for the coherent working result, not only the engine core. Internal
stages and reviews are fine; parallel ownership of shared engine/API/UI files is not the default.

**Agreed sequence:** First finish and freeze the product/spec plan. Then the implementation
owner maps the repository, freezes a codebase-fit shared contract, implements the engine and a
complete first slice, adapts the remaining agreed activity families, and completes orientation,
extension, evidence, accessibility, and validation work under the gates in
`implementation-plan.md`. Any required phase, gate, grading, or persistence change must be
proposed in `loop.md` and accepted before implementation.

**Agreed wording:** Do not delegate or start implementation until the full action plan is
agreed. Once authorized, keep one feature owner accountable for the engine-to-UI vertical slice,
with explicit review and validation responsibility.
