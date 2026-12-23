# AlphaLearn — canonical loop specification

Status: accepted · Version: 1.3 · Date: 2026-12-22

This document is the product source of truth. The application prompts, the portable
learning-loop skill and the tests must agree with it. When a decision changes, change this
file first.

## 1. Purpose

AlphaLearn is a local-first learning harness. It diagnoses what a learner can do, forms an
explicit and revisable theory of their understanding, teaches the smallest path to an agreed
goal, and lets the learner correct the theory before it changes the path.

The product is not a chat interface with quiz cards and not an "AI tutor" persona. The
interface is a phase-specific learning workbench. The model proposes content; deterministic
host code owns state, grading gates, persistence and progression.

## 2. Principles

1. **Evidence over self-report.** The learner is never asked to select a confidence level or
   write a reasoning note on every item. Behaviour is observed, and a concrete hypothesis is
   raised only when it is worth testing.
2. **A profile is a working theory, not a verdict.** Every claim is linked to evidence,
   confidence and alternatives. Unknowns stay visible.
3. **One reasoning step at a time.** Teach a small step, check it, repair it if needed, and only
   then build on it.
4. **Consequential practice.** Interactive artifacts and games must make the concept change
   what happens on screen. Decorative animation and points-for-clicks do not count.
5. **Generation is verified, with no static substitute.** A generated artifact is never shown
   until it passes automated probes and geometry checks. If forging fails, the host says
   "We couldn't build an interaction for this lesson. We'll fix this in the next version and
   get back to you." and records the exact verifier failures. It does not fall back to a
   static diagram, and the lesson still clears through its checks.
6. **Curated topics are benchmarks, not a content moat.** The same generation and verification
   pipeline serves arbitrary accepted topics.
7. **The learner can always correct the record.** Refutations and reported mistakes are
   first-class evidence.
8. **No dark patterns.** No streak loss, no shaming, no fake urgency, no coins, marks or badges
   for raw correct answers, no timed practice outside the diagnostic and final review.
   Gamification is mastery-only.
9. **Local first.** Learning records are plain files owned by the learner. Model calls are the
   only required external service.
10. **Progress is visible without reducing understanding to one score.** Path completion may be
    a percentage; understanding is described through evidence-backed capabilities.
11. **Adaptation runs on trial and error.** Difficulty and challenge adjust from how a learner
    recovers after a miss and how cleanly an earlier node held, not from a completion
    percentage. A repair eases the next entry tier; a clean sweep raises it.
12. **Every action returns readable insight.** Practice feedback and diagnostic summaries explain
    what the evidence shows in plain language. Diagnostic and final insights stay behavioural
    (pacing, effort, unanswered items) and never reveal correctness before grading closes.
    Decision games return insight derived deterministically from the played trace: the chosen
    move, its consequence, the same-seed counterfactual from the informed policy and the named
    knowledge rule the trace supports.
13. **The host owns the artifact shell.** A model authors only a JSON module (copy, rules,
    policies, a pure rules expression and a stage renderer). The host owns the card, seeded
    kernel, action bar, HUD, accessibility, sandbox policy and warm-dark theme, so an artifact
    can never add its own controls, scripts or network calls.

## 3. Session phases

```
home
  └─ scope ──► diagnostic ──► profile ──► plan ──► learn ⇄ assumption ⇄ update
                                                        │
                                                        └─► final ──► report ──► explore ──► complete
```

Legal transitions are enforced by the host. The model may propose leaving a phase; it cannot
perform the transition.

The interface groups these eleven internal phases into **three learner stages**:
**Diagnose** (scope, diagnostic), **Learn** (profile, plan, learn, assumption, update) and
**Prove** (final, report, explore, complete). The rail shows only those three stages plus the
plain-language name of the current step. The internal graph below stays as the guard.

| Phase | Entry guard | Output | Exit guard |
|---|---|---|---|
| Scope | New session | Accepted goal, scope, breadth strands, time budget; a diagnostic game is prefetched in the background | Learner accepts scope; topic passes safety and support checks |
| Diagnostic | Accepted scope | Immutable attempts, behavioural evidence, graded result; at the end one blind, untimed decision game | Timer expires or learner finishes; written grading completes; blind game graded |
| Profile | Completed diagnostic and blind game | Working profile and ranked hypotheses | Profile generated with evidence links |
| Plan | Profile | Goal-conditioned path with critical and optional nodes | Path validates and learner sees it |
| Learn | Plan with a current node | Lesson step (KaTeX reading, prefetched decision game, optional explain instrument), checks, practice attempt, insight | Node evidence recorded; node clears when the game goal is met and every check is right |
| Assumption | Enough evidence or a conflict | One testable hypothesis plus evidence | Learner confirms, partly confirms, refutes, or skips |
| Update | Assumption response or new evidence | Revised beliefs and path diff | Path revalidates |
| Final | All critical nodes cleared | Timed final review: existing item set plus one composite 3-phase decision game spanning the critical nodes | Grader and game complete |
| Report | Final graded | Before/after report and side-quest offer | Learner chooses side quests or ends |
| Explore | Report acknowledged | Optional harder side-quest decision games (deeper/broader/applied/next goal); no chapter gates | Learner starts a linked session or completes |

An incomplete session can be resumed. If its last activity is at least 24 hours old, Home offers
a warm-up pop quiz before resuming (Section 9).

## 4. Scope

The only required input is a topic. The goal is optional.

The scope proposal contains:

- a concrete goal written as "be able to …";
- 3–6 breadth strands;
- candidate prerequisite areas;
- assumptions about intended depth;
- at most one clarifying question;
- a support verdict and, when relevant, a safer or more verifiable nearby topic.

The learner sees one scope card and can accept or edit it before the clock starts.

### 4.1 Topic acceptance and refusal

After a bounded probe for sources and scope, the host may refuse a topic when:

- it is unsafe or requests harmful capability;
- reliable verification is not possible at the requested depth;
- the topic is too obscure for the available sources and artifact verifiers;
- the requested goal would require professional advice or regulated judgement.

Refusal copy is neutral and specific. It explains whether the limit is safety or current
support, and may offer a nearby topic. Refusal is a scope outcome, not a model failure.

## 5. Diagnostic

The first diagnostic is a timed adaptive test. The default sitting is 20 minutes, with 15- and
30-minute options (accepted budget range 5–30 minutes; default 20 minutes). It opens at tier 1
and ramps upward as the learner holds ideas, so an early sitting feels approachable instead of
starting mid-curve.

### 5.1 Item design

Every item is tagged with:

- one or more concept IDs;
- a breadth strand;
- a capability: compute, interpret, predict, debug, explain or transfer;
- a difficulty tier;
- a correct answer or rubric;
- the misconception represented by each distractor.

Prerequisites are tested repeatedly in different contexts and inside extension items. Isolated
recall items are used only in the earliest tiers. Higher tiers combine a concept with its
prerequisite or require transfer to a new representation.

The diagnostic contains MCQ, numeric/math and short written items. Written answers are capped
at 300 words. They are included because deliberation is evidence, not despite the grading delay.
A single sitting is limited to at most **2 written** and **3 numeric** items so the test stays
responsive and writing does not crowd out breadth. Time expectations match the response mode
(about 35–75s for early MCQ, 60–100s for higher-tier MCQ, 120–240s for numeric and 240–420s for
written) and the blueprint limits authored banks to 4–6 items per strand (18–30 total, ≤4 written
and ≤6 numeric) before scheduler caps apply.

### 5.2 Adaptive climb

There is no fixed question count.

- The scheduler starts at **tier 1** with breadth coverage, then ramps upward on hits.
- A correct item raises the tier and combines the concept with a prerequisite or extension.
- A miss selects either a same-tier item in a different context or a lower-tier item that embeds
  the prerequisite in a different problem. It does not simply repeat an isolated prerequisite.
  Equal-distance tier ties climb after a hit and ease down after a miss so a duplicate lower-tier
  item never blocks the ramp.
- The sitting caps written items at 2 and numeric items at 3; remaining selection stays MCQ.
- The scheduler balances breadth coverage, information gain and remaining time.
- The test ends when time expires, when the learner chooses **Finish**, or when the blueprint is
  exhausted. If the learner answers all scheduled items before time, it ends immediately.

### 5.3 Flow constraints

- No answer feedback is shown during the diagnostic.
- **Skip / Not sure** is always available. Three consecutive skips disable Skip for the rest of
  the test and schedule an untimed review within 72 hours. The home page surfaces it; the exact
  overdue enforcement is configurable and defaults to a prominent prompt, not a lockout.
- On timeout, the current selection or written text is submitted. Untouched items are recorded
  as **unanswered**, not wrong.
- A warning appears near the end.
- The learner may end the test early. Confirmation is required.
- Practice, lessons, pop quizzes and reviews are never timed.

### 5.4 Silent behavioural evidence and closing insight

The client records, locally and per item:

- time to first selection or first keystroke;
- time from first interaction to submission;
- total time on item;
- the sequence of selection changes (for example A → C → B), not mouse hover;
- whether the final answer changed away from a correct selection or recovered from a wrong one;
- skip timing;
- for written answers: revision count and structural rewrite count, not a raw key-by-key log.

Raw pointer traces are not stored. Compact derived timing and change summaries are persisted
because later sessions need a personal baseline.

When the sitting closes, the summary shows **What this sitting showed**: plain observations on
time and average pace, which strand took the most time, skipped/unanswered items (counted as
unanswered, not wrong), and written answers graded after the timer. It never labels an item
correct or incorrect and never leaks distractor misconceptions; correctness stays in the
evidence-based profile.

Behavioural signals are weak evidence. They are interpreted relative to the learner's own
baseline for comparable item length, tier and capability. They never determine a grade alone
and are never shown as a "confidence score".

### 5.5 Closing decision game

After the item set closes and closes its grade, the learner plays one short decision game on
the scope's central relationship. It is prefetched when the scope is accepted so the sitting
does not wait.

- **Blind.** Until the host grades the run, the frame shows no win/loss status, no result copy,
  no knowledge tags and no correctness feedback. The shell masks status to `playing` and the
  host verifier fails the game if win/loss copy, state or status leaks before grading.
- **Untimed.** The diagnostic clock never covers the game.
- **Graded by the host.** The frame posts its seed and chosen action ids; the host replays
  them against the cached verified module and derives the outcome and insight on the server.
  Correctness is never decided in the frame. The host records `game.started` once per
  game/seed/context, then `game.finished` and `lesson.insight.presented`, all scoped by
  context and node. In blind mode the frame's end message sets `ready` while status stays
  `playing` and tags stay empty until grading.
- **No static fallback.** If forging fails, the summary shows the exact artifact-failure copy
  and records `game.failed` with its context, key and verifier failures; the learner can still
  build the profile.

## 6. Profile and inference

The profile describes, per concept and capability:

- observed strengths;
- probable gaps;
- fragile or effortful success;
- likely misconceptions;
- explicit unknowns;
- evidence links and confidence.

Inference hypotheses include:

- likely gap;
- fragile success;
- high-confidence error (fast, repeated, consistent distractor);
- possible lucky guess;
- extension/transfer gap;
- inconsistent evidence;
- retention decay.

Each hypothesis carries alternatives and a description of what would disambiguate it. The
system never states that a learner "memorized" or "guessed" as fact.

Contradictory patterns are surfaced as hypotheses, not labels. Example: a wrong prerequisite
with a right extension is reported as "possibly a lucky route, an inconsistent prior model, or a
different valid reading of the item", with a follow-up question.

## 7. Assumption checkpoint

The checkpoint is the product's central calibration step.

It is triggered:

- after the diagnostic profile;
- when evidence is contradictory or high-impact for path decisions;
- when a transfer item and its prerequisite disagree;
- at most once per node unless the learner asks for another check.

The assumption is one or two plain sentences naming a concept-level explanation, followed by one
metacognitive question. It must not label ability, character or potential. It shows 2–3 evidence
chips with "what we saw", "one explanation" and "other possibilities".

Controls:

- **Right**
- **Partly right**
- **Wrong**
- **Something else** (for a misread item, grader error, or a different explanation)
- optional free text: "What actually happened?"
- skip

If the learner says the assumption is wrong, the app asks what the mistake was. The response is
stored as learner-reported evidence. It never erases the original attempt.

When a timing or selection trace is the reason for the hypothesis, the question can be concrete:
"On Q4 you first selected B, then submitted D. What changed your mind?"

## 8. Path and teaching

### 8.1 Path

The planner computes the smallest goal-conditioned DAG from the current profile to the accepted
goal. Nodes are tagged:

- **critical** — required for the final gate;
- **verify** — claim or evidence needs a short probe;
- **optional / side quest** — enrichment chosen by the learner after the report;
- **cleared**.

Every node explains why it is present. Path updates produce a visible diff and reason, for
example "Added chain rule because the momentum update depends on it."

### 8.2 Lesson step

A lesson step contains:

1. one short reading block with worked equations (2–5 numbered steps, variable glossary) and
   2–5 highlighted key terms;
2. one prefetched **decision game** (three to five decisions, about 60–120 seconds, untimed);
3. an optional **explain instrument** behind the learner's existing opt-in build button;
4. two or three checks ordered from recognition to application/transfer (MCQ or numeric).

**Reading and math.** Lesson reading is the only place learner prose renders math. The model
writes LaTeX in `$...$` (inline) or `$$...$$` (display) and wraps glossary terms in backticks.
The server renders KaTeX to HTML; no KaTeX JavaScript ships to the browser, and the host owns
warm-dark tokens, the `math-block` display panel and CSS-only hover for marked terms. Older
stored lessons without `$` or backticks keep plain prose and glossary matching; an equation
without authored LaTeX renders its plain-text fallback. Raw HTML from the model is never
rendered.

**Decision game.** The model supplies a JSON module (copy, 1–4 knowledge rules `K1..`, two
policies, pure rules expression, stage renderer); the host wraps it in the shared shell with
the seeded kernel, action buttons, HUD, accessibility and CSP. Every game is deterministic for
a seed, offline, untimed and replayed by the host verifier: the informed policy must meet the
goal, the misconception policy must end short of it, and every knowledge rule must appear as
`K:follow` in the informed trace and `K:violate` in the misconception trace. Games are
prefetched per node when the lesson starts. Explain stays opt-in and uses the same host shell
contract (copy, readouts, rules, render) and theme.

**Clearing a node.** The node clears only when **every check in the active package has a
correct attempt** AND the decision game's goal is met. A miss leaves the node open and the next
check or repair follows. If the game fails to verify, or the learner has not met the goal after
three failed runs, the app offers **"let the checks decide"**: the host records `game.decided`
(scoped to context and node) and the node then clears on its checks alone. A failed forge opens
the gate immediately, so no three-run wait is needed. This keeps a broken or stubborn
interaction from blocking learning. Every check still requires a correct attempt, and a fresh
package is required if a package was exhausted with a miss. Previous misses are never erased.

**Game insight.** Every finished run returns a deterministic insight generated from the
actual trace: the chosen move, its consequence, the same-seed counterfactual from the informed
policy, the decisive turn and the named knowledge rule the trace supports. Only ambiguous
traces (tied knowledge rules or an untagged loss) may call a model, constrained to the
deterministic candidate rules; it cannot invent a pattern. The host records the reading as
`lesson.insight.presented` and the learner's confirmation or correction as
`lesson.insight.answered`, both scoped to context, node and game key so diagnostic, lesson,
final and quest readings never mix. A correction feeds the repair note; the node still clears
only under the rule above. Insights do not reveal a fresh game's answer before the learner
plays it.

**Failure policy.** There is no static fallback. When forging fails, the artifact slot shows
exactly "We couldn't build an interaction for this lesson. We'll fix this in the next version
and get back to you." and the host appends `game.failed` (or `artifact.failed` for explain)
with the exact verifier failures, context, node, model and prompt version. The checks still
clear the node normally.

**Adaptive challenge.** The earlier node in the same strand sets this lesson's entry tier:

- a clean sweep (all checks right on the first pass) opens the next lesson **one tier harder**
  (cap tier 5);
- a node that needed a repair eases the next lesson **one tier lower** (floor tier 1) so the
  learner can rebuild momentum;
- the planned target tier stays on the path for the final review;
- checks in the package spread across the entry tier ladder (with three checks, the first sits
  one tier below the entry tier and the last one tier above).

The mastery ladder visualizes tier 1–5 as Recall, Apply, Connect, Transfer and Master. Lessons
are untimed and carry no streak loss, coins or shaming copy. Practice may use progressive hints;
the diagnostic and final review do not.

Question and practice types in scope:

- multiple choice;
- short written;
- numeric/math;
- matching;
- code completion;
- code writing;
- generated consequential mini-game.

Project-from-boilerplate is deferred.

### 8.3 Artifact forge

Two artifact kinds share one host-owned shell contract: `explain` and `game`.

1. **Briefs.** For explain, the planner writes an instrument brief (`brief-2`): objective,
   causal relationship, parameters, controls, prediction moment, misconception, success
   criteria and probes. For games, the host builds a node brief from the node and its lesson
   package (concept, objective, why the node is on the path, capability, target tier, key
   points and checks); raw learner history never enters the brief.
2. **Modules, not documents.** The model returns JSON validated by a strict Zod schema.
   - `explain`: `copy`, `readouts`, pure `rules` expression (`init`, `setParam`, `step`,
     `getState`, optional `describe`) and `render`.
   - `game`: `copy`, `knowledge` (`K1..K4`), `policies` (informed and misconception action
     sequences), pure `rules` expression (`init`, `actions`, `apply`, `status`, `tags`,
     optional `progress`, `phase`, `describe`) and `render`.
   The host wraps either module in a versioned shell (`explain-shell-1`, `game-shell-1`) that
   supplies the card, warm-dark theme, seeded kernel, action buttons or controls, HUD,
   prediction card, readout tiles, accessibility and CSP.
3. **Stage layout contract.** Both render functions draw one responsive inline SVG
   (`viewBox="0 0 640 380"`, `width="100%"`) with one scene group
   (`data-alphalearn-role="scene"`) containing its background panel and every scene mark, and
   one separate readout band (`data-alphalearn-role="readouts"`) that never overlaps the scene.
   The verifier checks the geometry in Chromium at desktop and narrow widths.
4. **Audits and browser probes.** Modules are audited statically for forbidden APIs (timers,
   randomness, wall-clock state, storage, network, dynamic evaluation, host access), external
   URLs, model-drawn controls and `</script>`. Then a Playwright verifier drives the wrapped
   document: explain runs generic and concept-specific causal probes (deterministic reset,
   setParam direction, step budget, state readouts); game replays both policies from seed 1,
   checks statuses and knowledge tags, tests determinism on several seeds, checks the blind
   leak rules when blind, and checks layout, overflow, console errors, network requests and
   reduced motion.
5. **Repair.** Failures return exact evidence to the builder for repair, up to a fixed attempt
   cap. Failed attempts never become documents.
6. **Cache.** Verified artifacts are cached by a content key over the brief, model, prompt
   version, kind and shell version (and `blind` for games), storing the document, module, brief,
   probe results, attempts and metadata. Game runs are replayed on the server against the
   cached module using `lib/artifact/replay.ts` in a restricted VM context; the client never
   supplies grades, statuses or tags.
7. **Failure.** There is no static fallback. After the cap the UI shows the exact failure copy
   from Section 8.2 and logs `game.failed` (games) or `artifact.failed` (explain) with `key`,
   `nodeId` when applicable, `context`, `failures`, attempts, model and prompt version.
   Untested artifacts are never shown.
8. **Placement.** Games are prefetched per lesson node, one blind game is prefetched when the
   scope is accepted for the diagnostic, one composite 3-phase game is forged for the final
   review, and side quests reuse the optional nodes after the required path with a harder
   game. Explain remains opt-in per lesson node. Game events carry `context`
   (`lesson | diagnostic | final | quest`) and `nodeId`, so gates, runs, decisions and insights
   stay isolated per context and node.

## 9. Home, review and pop quizzes

Home is the default main screen when no session is active. It shows:

- **Continue** for the current session;
- **Resume with warm-up** when an incomplete session has been idle for at least 24 hours;
- **Review due** for completed topics, with a default 7-day interval;
- **Overdue review** for a skip-triggered review;
- **Start a new topic**.

Only in-app notifications are used. There are no OS push notifications.

### 9.1 Warm-up pop quiz

An incomplete session idle for 24 hours or more opens with an untimed pop quiz covering every
node already cleared in that session.

- Default 3–6 items; multi-concept items may cover more than one cleared node.
- One or more items cover every cleared node.
- A missed node is marked **needs refresh** and a short refresher is offered.
- The session is not locked.
- The learner can resume without the quiz; the choice is recorded.
- Results update memory and produce a mini report.

Skip-triggered reviews follow the same format and are surfaced as overdue after 72 hours.

### 9.2 Completed-topic review

Review is untimed and mixed rather than a repetition of the final. It updates retention evidence
and can mark nodes as shaky. Reviews never pay coins for correct answers.

## 10. Final review and exploration

The final review is timed and adapts to the number of critical nodes: approximately 90 seconds per
critical node, with a 5-minute minimum and a 20-minute maximum. It includes unseen MCQ, numeric and
short written items, integration/transfer items, and no hints. It also includes one composite
three-phase decision game (a `phase(state)` label per stage) spanning the critical nodes. The
existing item set and the game together make up the final; both are required.

Pass rule:

- every critical node is cleared at its target tier;
- each includes at least one successful application or transfer demonstration;
- no unresolved critical misconception remains;
- the composite final game's informed line meets its goal (its misconception line ends short),
  or after three failed runs the learner chooses "let the checks decide" and the item set
  alone decides;
- failed nodes reopen with fresh items, never by resetting the whole path;
- if the final item set closes while a forged game is still pending, completion waits for the
  game; a timeout or early finish in that state closes the final as failed and reopens the
  required nodes. A failed forge counts as open, so the item set alone can pass.

Immediately after grading, the report shows the before/after profile, per-node evidence,
remaining uncertainty and the side-quest offer. The learner decides whether to take optional
nodes. The Explore phase is reused as the optional **harder side-quest decision game** after the
required path is done; side quests never gate the chapter and never reopen the final. Exploration
offers: deeper, broader, applied mini-project and a related goal. A related goal starts a linked
new session under the chosen memory policy. Every game is mastery-only: no currency, streaks,
timers, shaming copy or marks for raw correct answers.

## 11. Memory

Canonical files live under the configured data directory, by default `./data/`:

```text
settings.json
knowledge/concepts.jsonl
knowledge/edges.jsonl
knowledge/sources.jsonl
learner/beliefs.jsonl
learner/preferences.json
learner/patterns.jsonl
learner/advanced/<id>.md
sessions/<id>/session.json
sessions/<id>/events.jsonl
sessions/<id>/report.md
artifacts/<hash>/artifact.html
artifacts/<hash>/spec.json
artifacts/<hash>/verification.json
```

Rules:

- Session events are append-only; current state is derived and checkpointed.
- Beliefs require provenance and confidence.
- Concept knowledge is separate from learner beliefs.
- Automatic patterns require minimum evidence, are labelled and are dismissable.
- **Advanced analysis** becomes available only after enough longitudinal evidence. Default
  threshold: 5 completed sessions and 20 concept histories, configurable. Results are
  evidence-cited hypotheses, never automatic facts. Each hypothesis can be confirmed or
  dismissed; confirmation is an explicit learner preference and never changes a path silently.
- The JSON export includes settings without secrets, session manifests/events/reports, learner
  memory, knowledge JSONL records and the verified or failed artifact cache. Reset removes
  sessions, artifact cache and learner memory; deleting one session preserves shared artifacts.
- A fresh-start session neither reads nor writes learner memory; it is not saved unless the
  learner chooses to keep it.
- The learner can export, delete a session, and reset learner data.

## 12. Model and provider settings

The app supports OpenAI-compatible endpoints configured in Settings:

- base URL;
- API key;
- authoring/grading model;
- optional vision model for artifact review;
- optional search API key.

The key is stored server-side in the OS keychain where available, with a restricted local file
fallback. It is masked after saving, never stored in browser storage and never logged.

Budgets are configurable per session, per day and per month. Defaults are unlimited. At 80% the
app warns; at 100% it pauses with an explicit override. If the provider does not report cost, the
learner can configure token budgets or per-million-token prices.

Model output is treated as untrusted provider data:

- every structured request carries its JSON Schema contract in the prompt, even when
  `response_format` is requested;
- responses are parsed and validated locally against pure Zod schemas before any host state
  changes;
- null optional keys are stripped and known provider drift (aliases, string lists, casing) is
  normalised at the generator boundary without loosening stored domain schemas;
- parse or validation failures get at most two repair attempts that repeat the errors and schema;
  after that the action fails with a specific message and changes nothing.

There is no user-facing fake-provider mode. Automated tests use recorded fixtures and stubs, plus
an opt-in live-provider smoke test gated by `ALPHALEARN_LIVE_PROVIDER=1`.

## 13. Card Dungeon (future meta-layer)

The long-term engagement layer is a deterministic collectible-card auto-battler, inspired by the
economy and static play-off feel of Gacha Heroes on lunarx.cz without copying its assets or code.

- Cards have HP/ATK/DEF and abilities that interact with opposing cards.
- The learner builds a deck; a seeded battle resolves against a monster or boss deck with minimal
  playback and an event log.
- Opponents are generated, level-scaled dungeon/tower encounters. No PvP infrastructure.
- Cards unlock deterministically from concepts and milestones. Coins come from milestones,
  reviews, daily claims and battle wins. Coins never come from raw correct answers.
- Daily rewards can include a streak bonus but never a loss for missing a day.
- Dungeon level locks are tied to learning progress. Battles are otherwise optional and never
  count as evidence of understanding or gate learning content.

R1 lays down only an idempotent reward ledger and milestone events. The full game is R3.

## 14. In-scope for the first usable release (R1)

- Local web app, two-pane LearnHarness-inspired shell.
- Provider gateway and secure settings.
- Topic scope with safety/support refusal.
- Timed adaptive diagnostic with behavioural evidence.
- Working profile and assumption checkpoint.
- Adaptive path and generated artifacts.
- One full fixture topic (gradient descent with momentum) and two curated seed topics
  (opportunity cost; supply and demand) with generated outputs reviewed as benchmarks.
- Final timed review, report and optional side quests.
- Home, 24-hour warm-up, review due.
- Persistent local memory and fresh-start mode.
- Portable `skills/learning-loop/SKILL.md`.

## 15. Explicit non-goals for R1

- Project-from-boilerplate studio.
- Multiple learner profiles or multi-user hosting.
- Notes/PDF import.
- Voice input.
- OS push notifications.
- Custom theme editor.
- Manim video generation and OpenUI.
- PvP.
- Card Dungeon UI beyond reward-ledger hooks.

## 16. Open defaults to tune after real sessions

- Exact timeout-enforcement policy after an overdue mandatory review.
- Final timer formula after the first real final reviews.
- Baseline windows for behavioural timing and the minimum evidence for timing hypotheses.
- How much of a curated topic's review can be reused as regression data.
- Advanced-analysis evidence thresholds beyond the initial 5 sessions / 20 histories.
