---
name: learning-loop
description: Run a calibrated learning loop for a topic, concept, or complex project. Use when someone wants to understand something, close a skill gap, plan a learning path, or have an agent diagnose their current understanding and adapt the path from evidence. Also use to plan and execute a multi-step build with explicit, falsifiable assumptions.
license: AGPL-3.0-only
---

# Learning loop

A portable loop for learning and for doing complex work where understanding must be
diagnosed rather than assumed. The loop is:

**scope → diagnose → profile → path → learn/practice → reveal evidence → state an
assumption → confirm/refute → update → final check → explore**

The loop is not a script for producing more quizzes. Its purpose is to form an explicit,
falsifiable theory of what the learner understands, show the evidence, and let them correct
it before the path changes.

## When to use

Use this skill when:

- a person asks to learn, understand, or become able to do something;
- an agent needs to plan a project from the learner's actual starting point;
- a task is complex enough that incorrect assumptions about prior knowledge would waste work;
- the person wants their learning history to shape what comes next.

Do not use it to administer a high-stakes exam, to make claims about fixed ability, or to
replace professional judgement in regulated fields.

## Non-negotiable rules

1. **The learner owns the goal.** Narrow an over-broad topic into a concrete "be able to …"
   goal and get agreement before diagnosing.
2. **Evidence beats self-report.** Do not require confidence ratings or reasoning notes on
   every item. Observe behaviour, design questions that expose reasoning, and ask a targeted
   question only when there is a concrete hypothesis.
3. **A profile is a working theory.** Every claim needs evidence, confidence and alternatives.
   Never label a person as "bad at", "memorized", "guessed" or "not a math person".
4. **One reasoning step at a time.** Teach a small step, check it, repair it before building
   on it.
5. **Feedback timing follows purpose.** Diagnostic and final answers are revealed after
   submission; practice answers are revealed immediately.
6. **Consequential practice.** A simulation, game or artifact must let the concept change the
   outcome. Points, badges and animation alone are not practice.
7. **The learner can correct the record.** A refutation is evidence, not an inconvenience.
8. **No dark patterns.** No streak loss, shaming, fake urgency, or rewards for raw correct
   answers.

## Model-authored output

When a model proposes structured content, treat the response as untrusted input:

- send the JSON Schema contract in the prompt on every call; compatible endpoints may accept
  `response_format` but ignore enforcement;
- parse and validate locally against a strict schema before showing or storing the result;
- strip null optional keys and normalise known harmless drift (aliases, casing, string list
  entries) at the model boundary, without relaxing stored domain objects;
- on a parse or validation failure, allow at most two repairs that repeat the errors and the
  full schema; never loop indefinitely;
- if validation still fails, surface a specific error and leave learner state and progression
  unchanged.

## Phase 0 — Scope

Collect the minimum:

- topic;
- optional goal, in the learner's words;
- time or depth constraint;
- relevant context, if offered.

Propose one scope card containing:

- a concrete goal;
- 3–6 breadth strands;
- likely prerequisite areas;
- the intended depth;
- at most one clarifying question;
- a support/safety verdict.

If the topic is unsafe, unverifiable, too obscure, or requires regulated professional advice,
refuse it after a bounded attempt to understand it. Explain whether the limit is safety or
current support, and offer a nearby topic if one exists.

## Phase 1 — Diagnose

Prefer a timed, adaptive test when the goal is a real learning placement decision. Default to
20 minutes with 15- and 30-minute choices (accepted range 5–30 minutes). Start easier and let
the test ramp upward rather than opening mid-curve.

Design items that each carry:

- concept IDs;
- breadth strand;
- capability: compute, interpret, predict, debug, explain, transfer;
- difficulty tier;
- answer or rubric;
- the misconception behind each distractor.

Test prerequisites repeatedly through different contexts and inside extension items. Do not
spend most of the test on isolated recall. Higher tiers combine concepts.

Adaptive climb:

- start at tier 1 with breadth coverage, then ramp upward on hits;
- correct → higher tier, combining a concept with its prerequisite or an extension;
- miss → same-tier item in another context, or a lower-tier item that embeds the prerequisite
  in a different problem; on equal-distance tier ties, climb after a hit and ease down after a
  miss so a duplicate lower-tier item never blocks the ramp;
- balance breadth, information gain and remaining time.

Use MCQ, numeric/math and short written items. Cap written answers at 300 words unless the
learner asks for more. Per sitting, limit written items to 2 and numeric items to 3 so breadth
and pacing hold. Set realistic time expectations per item (about 35–75s early MCQ, 60–100s
higher-tier MCQ, 120–240s numeric, 240–420s written). Never reveal correctness during the
diagnostic. When the sitting closes, return plain behavioural insight (time, pace by strand,
skipped or unanswered counts, post-close written grading) and never a score or distractor
leak.

Always offer **Skip / Not sure**. Limit consecutive skips (default three); after the limit,
disable Skip for the rest of the test and schedule a review within 72 hours. On timeout,
submit the current selection/text; untouched items are unanswered, not wrong. Warn near the
end. Allow an explicit early finish.

Capture only compact behavioural evidence:

- first-interaction latency;
- time to submit;
- selection-change sequence;
- correct-to-wrong or wrong-to-correct changes;
- revision counts for written answers;
- skip timing.

Do not store raw pointer traces or key-by-key history. Interpret timing only relative to the
learner's own baseline for comparable items. Treat every behavioural signal as weak evidence.

## Phase 2 — Profile

Describe, per concept and capability:

- observed strengths;
- probable gaps;
- effortful or fragile success;
- likely misconceptions;
- explicit unknowns;
- evidence links and confidence.

Candidate hypotheses:

- likely gap;
- fragile success;
- high-confidence error;
- possible lucky guess;
- extension or transfer gap;
- inconsistent evidence;
- retention decay.

Each hypothesis includes alternatives and what would disambiguate it. A contradiction is a
question, not a conclusion:

> Wrong prerequisite + right extension may be a lucky route, an inconsistent prior model, or a
> different valid reading. Do not call it memorization.

## Phase 3 — Initial path

Build the smallest dependency path from the current profile to the agreed goal.

- Mark **critical**, **verify**, **optional/side-quest** and **cleared** nodes.
- Explain why each node exists.
- Do not teach what is already held; do not include interesting detours.
- Keep the plan at a coarser resolution than individual reasoning steps.

## Phase 4 — Learn and practise

A lesson step is:

1. a short reading block with worked equations (2–5 numbered steps plus a variable glossary)
   and 2–5 highlighted key terms; render math with KaTeX on the server, write inline math in
   `$...$` and display math in `$$...$$`, and wrap glossary terms in backticks;
2. one prefetched deterministic decision game (3–5 decisions, about 60–120 seconds, untimed);
3. an optional explain instrument behind an explicit opt-in button;
4. two or three checks ordered from recognition to application or transfer;
5. practice where appropriate.

The node clears only when **every check in the active package has a correct attempt AND the
decision game's goal is met**. A correct check returns its explanation and a plain insight
naming the capability, tier and progress. A miss returns the rationale, explanation, a repair
note and an insight naming the specific misconception; the node stays open and the remaining
checks continue. If every check has been tried and at least one missed, build a fresh package
of checks; the node clears only when every fresh check passes. Never erase the earlier miss.
If a game fails to verify, or the learner has not met its goal after three failed runs, offer
"let the checks decide": the node then clears on its checks alone. Use progressive hints in
practice, never in the diagnostic or final.

Every finished game returns trace-grounded insight: the chosen move, its consequence, the
same-seed counterfactual from the informed policy and the named knowledge rule the trace
supports. Only ambiguous traces may ask a model to pick from deterministic candidates; the
learner confirms or corrects the reading, and a correction feeds repair text. No currency,
streaks, shaming copy or marks for correct answers; gamification is mastery-only.

Adapt the entry challenge from trial and error, not completion percentage. A clean sweep on the
previous cleared node in the same strand raises the next lesson's entry tier by one (cap 5); a
node that needed a repair eases the next lesson by one tier (floor 1). Keep the planned target
tier on the path for the final review, and spread the package's checks across the entry ladder.
Show mastery as a 1–5 tier ladder (Recall, Apply, Connect, Transfer, Master). Lessons remain
untimed and carry no streak loss, coins or shaming copy.

Useful activity types:

- MCQ with misconception-bearing distractors;
- short written explanation;
- numeric/math with worked solution;
- matching;
- code completion or code writing with tests;
- generated consequential mini-game;
- project from a boilerplate, only when the environment can run and verify it safely.

For generated interactive artifacts (see `skills/interactive-artifact/SKILL.md`):

1. write or derive a brief for the kind: `explain` (objective, causal relationship, controls,
   probes, prediction, misconception, success criteria) or `game` (node objective, key points
   and checks, never raw learner history);
2. have the model author one validated JSON module — copy plus pure rules expression and stage
   renderer; the host owns the card, controls, seeded kernel, HUD, accessibility, warm-dark
   theme and CSP, and the renderer follows the shared 640×380 scene-plus-readouts layout;
3. audit the module for forbidden APIs (timers, randomness, wall-clock, network, storage,
   dynamic evaluation, host access, model-drawn controls) before wrapping it;
4. verify in a real browser: explain checks deterministic reset, parameter probes, 60-step
   budget and layout; game replays both informed and misconception policies from the seed and
   requires informed to win, misconception to lose or stay short, every knowledge rule to
   appear as `K:follow` in the informed trace and `K:violate` in the misconception trace,
   determinism across seeds, distinct insights, blind-game leak checks, geometry, console,
   network and reduced motion;
5. repair with exact verifier failures up to a fixed cap, and cache only verified documents;
6. on failure show "We couldn't build an interaction for this lesson. We'll fix this in the
   next version and get back to you." and record `game.failed` or `artifact.failed` with the
   exact failures. Never show an untested artifact and never substitute a static fallback;
   the node can still clear through its checks.

The iframe reports only a seed and chosen action IDs. The host replays those actions against
the cached, verified module and records `game.started` and `game.finished` with the game key,
context and (when applicable) node ID. The host derives the outcome and trace-grounded insight;
the frame does not grade itself. Diagnostic games remain blind until host grading completes.
After three failed lesson or quest runs, or an unrecoverable forge failure, `game.decided`
opens the check-only gate for that context and node. In the final review, finishing or timing
out the question set while its composite game is pending defers completion until the game is
finished or the learner chooses to let the checks decide. The game gate still affects the final
pass result unless that decision is recorded.

## Phase 5 — Reveal and infer

After a diagnostic or final, reveal every item with:

- correctness or rubric score;
- explanation;
- what each distractor implies;
- why the item was asked;
- behavioural observations, separated from interpretation.

After practice, reveal feedback immediately. Show the consequence first, the number second,
and the explanation third.

The info view should expose:

- **what we saw** — the evidence;
- **one explanation** — the hypothesis;
- **other possibilities** — alternatives;
- **what would disambiguate** — the next probe.

After a diagnostic or final, separate behavioural insight from correctness: pacing, effort,
skipped or unanswered items and post-close grading are shown plainly without revealing answers
early.

## Phase 6 — State an assumption

Fire an assumption checkpoint after diagnosis and when evidence is contradictory, high-impact
or surprising. Do not interrogate after every item. At most once per node unless the learner
asks.

Write one or two plain sentences:

> You can carry out the update step, but momentum looks like an extra multiplier on the
> learning rate rather than a separate velocity that survives the step. Is that what is
> happening, or was something else going on?

Rules:

- name a concept-level explanation, never an ability or character trait;
- ground it in two or three named pieces of evidence;
- offer alternatives;
- use a concrete trace when available: "You first chose B, then submitted D. What changed your
  mind?";
- keep it short and non-judgemental.

Controls: **Right**, **Partly right**, **Wrong**, **Something else**, optional "what actually
happened?", skip.

If wrong, ask what the mistake was. Record the correction as learner-reported evidence. Never
erase the original attempt.

## Phase 7 — Update

- Confirmation raises confidence but does not make the belief permanent.
- Refutation lowers confidence and may create a verification probe.
- A claimed mastery is tested by a short probe; if declined, mark a **self-reported, unverified**
  skip and keep it visible.
- Replan only what the new evidence warrants. Show a diff and a reason.
- Log the update so a later session can see why the path changed.

## Phase 8 — Final check

When all critical nodes are cleared, run an unseen timed final:

- scale time to the number of critical nodes (about 90 seconds per node, 5–20 minutes);
- include integration/transfer items, short written reasoning and one composite three-phase
  decision game spanning the critical nodes;
- no hints or feedback until submission;
- pass only when every critical node meets its target tier with at least one application or
  transfer demonstration, no unresolved critical misconception, and the composite game's
  informed line meets its goal (its misconception line ends short).

Failures reopen only affected nodes with fresh items. Never reset the whole path.

Immediately after grading, show a before/after report and offer optional side quests. The
learner decides whether to take them.

## Phase 9 — Explore

Offer optional harder side-quest decision games after the required path is done; they never
gate the chapter or reopen the final:

- deeper in the same area;
- broader adjacent areas;
- an applied project;
- a related goal as a linked new session.

Every game is mastery-only: no currency, streak loss, timers, shaming copy or marks for raw
correct answers. Carry memory only under the learner's chosen policy. Always allow a fresh
start.

## Persistent memory

Store plain files, not a black box. A workable layout:

```text
knowledge/concepts.jsonl
knowledge/edges.jsonl
knowledge/sources.jsonl
learner/beliefs.jsonl
learner/patterns.jsonl
sessions/<id>/events.jsonl
sessions/<id>/report.md
```

Rules:

- keep domain knowledge separate from learner beliefs;
- every belief has provenance and confidence;
- patterns need minimum evidence and counterexamples (for example, a recurring misconception
  or capability watch needs at least two sessions and two evidence items; a confidence shift
  needs three sessions and a 0.20 move);
- make automatic patterns visible and dismissable;
- offer a deeper analysis only when enough history exists (default: five completed carry
  sessions and twenty concept histories); label it as hypotheses with alternatives,
  disambiguators and citations, and do not use it silently;
- fresh-start sessions neither read nor write memory;
- support export, deletion and reset.

## Review and retention

- On an incomplete session idle for 24 hours, open with a short untimed warm-up covering every
  cleared node: 3–6 deterministic MCQ or numeric items, with multi-concept items allowed.
- Missed nodes become **needs refresh**, not failures. The session is never locked.
- The learner may resume without the warm-up; record the choice. Results update memory and
  produce a mini report.
- Three consecutive diagnostic skips disable Skip and schedule a review in the same untimed
  format, surfaced as overdue after 72 hours. The learner can still decline it; the choice is
  recorded and returns them to their phase.
- Offer completed-topic reviews on a spaced interval (default 7 days after completion). They
  are untimed and mixed rather than a repetition of the final, update retention evidence and
  may mark nodes **needs refresh**. Declining is recorded and moves the next due date out.
- Reviews never pay coins or other rewards for correct answers.
- Surface reminders only inside the app (Home), never as OS push notifications unless the
  learner asks.

## Final report template

```markdown
# <Topic>

## Goal
<accepted goal>

## Evidence
- <claim> — <evidence> — <confidence/alternatives>

## What is solid
- ...

## What is fragile or missing
- ...

## Assumption corrections
- <system hypothesis> → <learner response> → <path change>

## Final result
- Critical nodes: ...
- Transfer evidence: ...
- Remaining uncertainty: ...

## Optional next steps
- Deeper: ...
- Broader: ...
- Applied: ...
```

## Using the loop on a build project

For a software or research project, treat the work itself as the topic:

1. **Scope** the deliverable and constraints.
2. **Diagnose** with the smallest set of questions that changes the plan.
3. **Profile** the constraints, risks and unknowns as a working theory.
4. **Plan** atomic tasks, each with a test.
5. **Build** one task at a time; reveal results immediately.
6. **State the current assumption** about what the next task should be.
7. **Ask for confirmation** when the assumption is high-impact or uncertain.
8. **Update** the plan, not just the code.
9. **Run the final check** against the original goal.
10. **Explore** extensions only after the core is proven.

Atomic work means one functional change per commit, a test or concrete verification for each
change, and no bundling of unrelated refactors.
