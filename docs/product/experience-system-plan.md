# AlphaLearn experience system plan

Status: product design plan · 2026-12-23

This plan develops the product vision into an end-to-end experience system. It uses the
opportunity-cost prototype as an early design probe and records the feedback received so far.
It does not change the accepted phase graph, diagnostic contract, lesson gates, schemas, or
memory rules in `loop.md`. Proposed changes to those contracts are clearly marked for a later
decision.

## 1. Design evidence so far

The first walkthrough reported that the initial choice felt smooth and the presentation worked
well. After choosing **Change my first answer**, the experience returned to explanation-heavy
text and felt less intuitive.

Treat this as a useful signal from one walkthrough, not a universal finding. It identifies a
specific design risk to test: **an adaptive route must keep the concept perceptible when it
changes the teaching move.** A route change must not silently replace an interactive explanation
with a paragraph.

The planned response is to carry the learner’s objects, choice, and current mental task forward
through every branch. Adapt what the learner sees or does; keep the plain-language reason short
and expandable.

## 2. Product promise

AlphaLearn should make each next step feel like a useful move in an exploration:

1. The learner can tell what they are trying to find out.
2. The concept changes what happens on screen or what the learner can do.
3. A response changes the next activity in a way the learner can notice and understand.
4. Learners can steer the format, pace, and explanation depth without losing their place.
5. The platform makes evidence and uncertainty visible without turning people into scores or
   fixed learner types.
6. Novelty comes from new insight, application, or perspective—not decoration or pressure.

The stable part is the learning contract. The varying part is how the learner enters, explores,
practises, and transfers an idea.

## 3. Experience architecture

### 3.1 Stable orientation frame

Every learner-facing phase uses the same small orientation frame:

- **Where am I?** One plain current-step label within Diagnose, Learn, or Prove.
- **What am I exploring?** The current goal or concept, named in the learner’s language.
- **What is this move for?** A small visual link from activity to the idea or evidence being
  checked. A concise sentence is available, but it does not carry the whole explanation.
- **What can I do next?** One clear primary action and visible ways to change format, reveal
  more, go back, or pause where appropriate.

The frame remains recognizable as examples, activity types, and challenge change. The product
does not invent a new navigation scheme for every lesson.

### 3.2 Learning activity contract

Each activity is authored around a relationship, not a page of information. It contains:

1. **Target relationship:** the one idea, distinction, or procedure the learner should notice.
2. **Learner move:** choose, predict, compare, place, adjust, explain, build, or inspect.
3. **Visible consequence:** the scene, model, or result changes because of that move.
4. **Evidence captured:** what the move supports, what remains uncertain, and what response
   would distinguish competing explanations.
5. **Next move:** reinforce, change representation, adjust the example, check transfer, or
   continue.
6. **Orientation cue:** why this activity follows from the previous evidence.
7. **Accessible equivalent:** a keyboard and screen-reader route with equivalent information
   and control, plus text or nonvisual alternatives where needed.

If an activity cannot make the concept consequential, it must identify the best alternative
representation (worked example, structured comparison, or explicit explanation) and disclose
why a simulation is not a good fit. It must not add motion to suggest understanding that the
model does not support.

## 4. Information and attention design

### 4.1 Text is a layer, not the interaction

Use a predictable information ladder:

| Layer | Job | Default presentation |
|---|---|---|
| Prompt | State the immediate task | One short question or instruction |
| Visual/work surface | Carry the idea and let the learner act | Main screen area; labels attached to the objects they describe |
| Immediate feedback | Identify the observed move and next step | One short line plus a visible state change |
| Why this move? | Explain the evidence-to-route connection | Expandable explanation with the learner’s actual response |
| Full explanation | Teach definitions, conditions, examples, and caveats | Learner-opened panel or a chosen text-first format |

For low-text defaults, aim for one task prompt, short object labels, and one feedback sentence
at a time. Do not compress necessary nuance until it becomes cryptic. Offer the full account
through a clear control such as **Explain the full idea** or **Why did this change?**. Avoid
showing several paragraphs beside an activity that is meant to teach through manipulating it.

Visuals need direct labels and a clear reading order. Color, animation, position, or icon alone
cannot carry an important distinction. Use contrast, shape, text, and state together.

### 4.2 Attention through useful discovery

Rotate among pedagogically appropriate invitation types:

- predict an outcome before revealing it;
- make a consequential choice;
- compare two cases and locate the difference;
- manipulate one variable and watch a relationship change;
- spot a pattern or diagnose a plausible mistake;
- apply the concept to a practical situation;
- connect the concept to the learner’s own idea;
- revisit a prior prediction and notice what changed.

Choose the invitation based on the concept and current evidence. Do not force a new format when
it obscures the relationship. Do not equate animation, clicks, speed, streaks, or surprise with
learning. Freshness means the learner encounters a meaningful new context or consequence while
the navigation and learning purpose remain recognizable.

To keep variation from becoming churn:

- avoid repeating the same surface and context in adjacent activities unless repetition is the
  explicit learning move;
- change one meaningful dimension at a time when repairing a misconception;
- reuse familiar controls while varying the situation or visual representation;
- let the learner request another example or keep the current format;
- never auto-advance or create urgency to preserve attention.

## 5. Opportunity-cost interaction: repair the text-heavy branch

### 5.1 What the current branch teaches us

The initial screen uses a tangible “one hour / two uses” choice, which makes the trade-off
legible. The repair route currently adds more explanatory prose after the learner’s first answer.
That creates a mode switch: the learner begins by acting on an idea, then is asked to read an
account of it. This is the observed weakness to resolve.

### 5.2 Redesigned repair sequence

Keep the same hour token, selected option, and alternative visible across all states. Do not
send the learner to a new explanation card.

```text
CHOSEN                         LEFT BEHIND
[Paid task: $30]       ↔       [Meet Maya]

Move the “opportunity cost” marker to the value you gave up.
```

The task prompt above can be shortened further in visual-first mode: two labelled option cards
and one draggable/focusable marker. For keyboard and screen-reader use, provide the equivalent
operation: focus the marker, choose one of two labelled destinations, hear the destination and
the consequence, and confirm or change the placement.

**If the learner places the marker on the chosen option:**

1. Keep the marker and both options in place.
2. Animate or state the marker travelling to the option left behind; reduced-motion mode
   changes the state immediately.
3. Highlight the selected option and the foregone alternative with distinct labels and shapes.
4. Show one sentence: “Opportunity cost points to the best option you gave up.”
5. Ask the learner to place the marker again in a changed but parallel case.
6. On a successful second attempt, try a transfer context. If it remains unclear, offer a
   worked example and a different response mode.

The first response is preserved as evidence. The learner can select **That’s not what I meant**
or change the interpretation. A single response controls the next prototype state but does not
establish a persistent learner pattern.

**If the learner places the marker on the forgone option:**

1. Keep the board visible; do not display a congratulations panel that displaces it.
2. Briefly name the observed move: “You found the option left behind.”
3. Change the option values or context and ask for a fresh placement.
4. If the relation holds in the new context, compress explanation and move to transfer.

**If the learner is unsure or skips:**

1. Do not treat the response as a miss.
2. Offer a low-commitment preview: visually select one use and let the other visibly become
   unavailable.
3. Ask what became impossible after the choice; include **Not sure yet**.
4. Keep the learner in the same interaction and make the next evidence request smaller.

**If the learner changes their first answer:**

1. Keep the original hour choice and both options visible. The learner is revisiting their
   answer about the opportunity cost, not silently changing the scenario.
2. Show where their first answer placed the marker and allow them to move it to another option.
3. Update the marker, contrast, and feedback in place; retain the original answer in the
   session evidence.
4. Show a compact route note: “You moved the cost from the chosen option to the option left
   behind.”
5. Keep **Why this changes** available, with a brief evidence-specific explanation.

Changing the underlying hour choice is a separate action. If offered, show it as **Try the
other choice** and visibly update the selected and forgone options before asking for another
answer. Do not make that change part of **Change my first answer**.

This is the key fix for the reported issue. “Change my first answer” must not turn into a
paragraph about the first answer. It should let the learner see the consequence of changing it.

### 5.3 Example, not a universal template

The limited-hour model is appropriate because opportunity cost depends on mutually exclusive
uses. Other concepts need their own causal representation: a system diagram for feedback,
before/after states for a transformation, or a trace for an algorithm. Reuse the interaction
contract and accessibility behavior; do not reuse the hour metaphor where it is misleading.

## 6. End-to-end loop design

| Current stage or moment | Learner question | Main interaction | What the platform can infer | Orientation and recovery |
|---|---|---|---|---|
| Home / goal | What could I learn to do? | Pick or phrase a goal; preview a concrete situation | Goal and optional format preferences, not ability | Edit or accept a suggested goal; no IQ screen |
| Scope | Is this goal supported and what will it cover? | Review a compact goal map and example outcome | Accepted scope; explicit edits | Show coverage visually and disclose time/format before commitment |
| Starting evidence | What do I already understand here? | Topic-specific probe and current diagnostic | Provisional concept evidence, uncertainty, and behavior | “Not sure” is not a character judgement; explain the formal timed commitment |
| Profile | What did my responses suggest? | Evidence map with examples of responses and alternatives | Concept-level working hypotheses | Correct, partly correct, reject, or ask for another check |
| Path | Why these steps? | Connected path with a visible “because this supports…” relation | Learner accepted or edited route | Show additions, removals, and compression with evidence and undo/correction |
| Learn | What can I notice or do? | Consequential interaction, short explanation, practice in varied forms | Response, transfer, repair, and uncertainty | Keep the same object or concept visible across explanation and repair |
| Assumption / update | Did the system read this right? | Review a concrete interpretation and evidence | Learner correction and its provenance | Keep original attempt; show what the correction changes and what it doesn’t |
| Final / prove | Can I use this independently? | New cases and integration task | Mastery evidence against accepted gates | No hints; reveal feedback only under the accepted assessment rules |
| Report | What changed and what is still open? | Before/after evidence map | Demonstrated capabilities and remaining uncertainty | No single ability score; cite the evidence and offer a next choice |
| Extend / explore | Where else might this idea help? | Optional connection, project, or side quest | One lesson-linked observation or deliberate next goal | Skip without penalty; correct an interpretation; save or test a connection |

This plan improves orientation and presentation around the current phases. Any new route,
untimed placement path, extra phase, changed diagnostic feedback, or altered gate requires a
decision in `loop.md` before implementation.

## 7. Adaptive experience model

### 7.1 Adapt what is visible; keep the evidence spine

Adaptation can vary:

- **representation:** visual model, text explanation, worked example, or another verified
  instrument;
- **pace:** smaller step, concise explanation, or time to inspect;
- **example:** familiar, abstract, practical, or personally selected context;
- **challenge:** easier entry, harder application, or transfer;
- **sequence:** supported compression or an extra repair step;
- **interaction mode:** select, sort, manipulate, write, speak if later supported, or inspect.

Adaptation must retain the same concept target and evidence requirement. A modality preference
cannot count as evidence of mastery. A fast response cannot by itself justify skipping a
learning step. An untested optional route cannot be treated as equivalent to the established
diagnostic or assessment gate.

### 7.2 Evidence levels

Keep three kinds of information distinct:

1. **Preference:** “Show me more diagrams.” A learner can change it at any time. It guides
   presentation.
2. **Session evidence:** “In this opportunity-cost choice, the learner named the forgone
   option.” This can shape the next move in the current session and remains provisional.
3. **Repeated reasoning pattern:** “Comparing the best alternative has helped on several
   transfer tasks.” This requires repeated, context-diverse evidence, clear outcome links,
   learner review, and a dismiss/correct control. It cannot be inferred from a single answer,
   format choice, skip, speed, or engagement signal.

Never collapse these into a global intelligence, potential, motivation, or learning-style
label. The optional preference controls are steering controls, not diagnostic questions.

### 7.3 Bounded route changes

For each proposed route change, the system should be able to show:

- the evidence that triggered it;
- the concept target that stays the same;
- what activity or step changed;
- why this next move should resolve uncertainty or check transfer;
- how to inspect, correct, or override the interpretation;
- what completion evidence will still be required.

Compress or skip only where the same supported evidence can be gathered in the revised route.
If that equivalence is not established, adapt the presentation while keeping the gate intact.

## 8. Learner controls and varied needs

Start with a small preference surface rather than a long setup form:

- **Pace:** shorter steps / steady / more room to explore.
- **Presentation:** mix it up / more visual / more worked examples / more text.
- **Explanation:** concise first / fuller first.
- **Access needs:** motion, contrast, keyboard, response mode, and future accommodations.

These controls are optional, reversible, and available during a session. Start with a balanced
variety if the learner does not choose. Ask before making a preference persistent. Offer the
learner an easy “change how this is presented” control near the activity, not only in settings.

Design reviews should include different situations without assigning permanent types:

- a beginner who has not yet formed a vocabulary for the idea;
- a knowledgeable learner who wants a quick check and a real transfer task;
- a learner with an immediate project or decision;
- a learner who prefers visual or low-text exploration;
- a learner using keyboard only or assistive technology;
- a learner who is tired, interrupted, anxious about tests, or unsure what to write;
- a learner for whom the default example is unfamiliar or culturally narrow.

No single screen needs to anticipate every circumstance. It must make switching, pausing, and
requesting a clearer route straightforward.

## 9. Optional lesson extension and learner memory

### 9.1 Invitation

After lesson evidence is complete, invite a brief connection:

> Where else could this idea help explain a choice?

Offer a short text answer, a supported visual/example response, and **No idea yet—continue**.
Say clearly that future lessons add more material. Skipping is normal and has no progress or
memory penalty. Do not put the invitation in front of a mandatory check.

### 9.2 Feedback should show a structured reading

For a learner response, make three categories available where they genuinely apply:

- **Supported:** the part that follows from the lesson, with the connected concept visibly
  highlighted;
- **Needs a condition or a check:** a part whose truth depends on a stated value, scope, or
  missing case;
- **New connection:** an idea beyond the current lesson that may be useful but is not yet
  verified.

Use a visual trace from the learner’s phrase to the related concept, condition, or open
question. Keep the first response concise; reveal the full reasoning and sources on request.
Do not call an idea wrong unless the lesson or reliable evidence directly supports that
correction. Otherwise mark it open and offer an example, test, or save-for-later option.

### 9.3 Memory progression

Store a single extension as a lesson-linked learner observation with the learner’s words,
interpreted concept links, confidence/uncertainty, evidence references, date, and correction
status under the memory policy. A recurring-pattern hypothesis is a separate derived record
with links to multiple observations and outcomes. Show the learner the supporting examples and
let them correct or dismiss the hypothesis. Do not treat participation in the extension as
proof of a stable preference or reasoning trait.

## 10. Content and interaction authoring system

To scale beyond one topic without turning every screen into custom prose, define an authoring
contract for each concept activity:

- target relationship and learner goal;
- prior knowledge assumptions and alternate valid interpretations;
- misconception-to-response map;
- parameterized examples and transfer contexts;
- interaction representation and the causal relationship it exposes;
- required actions and evidence emitted by each action;
- visual state labels and accessible equivalent descriptions;
- supported adaptation branches and what evidence selects each branch;
- concise default copy, expanded explanation, source/evidence for claims;
- reset, skip, back, and recovery behavior;
- probe plan for correctness, determinism, responsive geometry, and accessibility.

The host owns common controls, focus management, layout, orientation, reduced motion,
accessibility hooks, and route explanation. Generated content supplies the domain model and
scene within that contract. A format should not be generated if its causal behavior cannot be
verified. If the chosen concept has no good simulation, use the clearest supported format and
state its limits.

## 11. Failure modes and safeguards

| Failure mode | Early sign | Design safeguard |
|---|---|---|
| Text returns after an error or route change | Learner reads a wall of copy after interacting | Keep the scene visible; show one short response; require every branch to specify an interaction or explicit reason for text-first delivery |
| Visual is attractive but ambiguous | Learners can’t explain what changed or why | Test causal reading; use labels, contrast, state changes, and a text equivalent; remove misleading motion |
| Adaptation feels arbitrary | Learner cannot connect their response to the next activity | Show trigger evidence, target continuity, and route reason; allow inspect/correct/override |
| One click is over-interpreted | A single answer becomes a learner label | Separate session evidence from repeated pattern memory; require diverse repeated evidence and learner review |
| Formats become a fixed “learning style” | The platform keeps offering one mode after a single choice | Treat choices as local preference evidence; periodically offer variety and easy controls |
| Novelty obscures learning | The learner follows effects but cannot state/apply the relationship | Require meaningful concept consequence and transfer evidence; measure learning separately from engagement |
| Repair changes too many things | Learner cannot tell what caused a different outcome | Change one variable or representation at a time; preserve the current choice and comparison |
| Optional extension feels like an exam | Learner thinks skipping is graded or required | Put it after required evidence, state skip is normal, and ensure no gate or memory penalty |
| Feedback invents a correction | The platform confidently judges a novel idea without support | Cite the lesson/source behind a correction; otherwise mark open and invite a test |
| Visual-first route blocks access | Keyboard/screen-reader user lacks equivalent operation or evidence | Build semantic state and equivalent operations into the authoring contract and review each route |
| Personalization overfits the first session | Example preference or guess dictates future lessons | Keep first-session beliefs provisional; collect concept evidence; expose and revise assumptions |
| The diagnostic start excludes learners | Time pressure is the first thing they encounter | Disclose the commitment; assess an untimed orientation option separately before changing placement rules |

## 12. Validation plan

### Round A: repair branch

Test the updated opportunity-cost interaction before broadening the interface. Include the
original change-answer route and let reviewers try both response branches. Ask them to:

1. choose either use of the hour;
2. identify the value left behind;
3. make an incorrect first placement and recover;
4. change the first choice and notice what changes;
5. use a second example in another format;
6. explain why the route changed and what the system remembers.

Observe whether they can continue from the visual state without reading a long explanation,
whether the visual makes the foregone alternative clear, whether the correction feels
respectful, and whether the route reason is understandable. Include keyboard and reduced-motion
walkthroughs.

### Round B: full journey

Once the central interaction holds up, prototype the whole journey from goal to report using
the same orientation and interaction contract. Include a beginner, an experienced learner, a
project-oriented learner, and a visual/low-text learner in each review round where feasible;
include accessibility needs as real use conditions, not a final checklist.

Test: scope/time expectations, diagnostic purpose, evidence map, route explanation, lesson
interaction, correction of assumptions, final review orientation, extension optionality,
feedback grounding, and memory correction. Use both think-aloud and quiet task completion so
the method itself does not privilege verbal processing.

### Success measures

Measure learning and experience separately:

- **Purpose:** can the learner show what the current activity is helping them discover?
- **Concept:** can they explain or demonstrate the relationship after the activity?
- **Transfer:** can they use the relationship in a new context without the same cue?
- **Adaptation:** can they notice what changed, point to the evidence, and correct the reading?
- **Control:** can they switch format, request more detail, go back, or skip an optional prompt?
- **Accessibility:** can supported response modes reach equivalent information and state?
- **Experience:** did the activity feel clear, interesting, useful, tiring, or pressured, and
  what specifically produced that reaction?

Clicks, animation completion, time spent, enthusiasm, and lesson completion are diagnostic
signals only. None is standalone evidence of understanding or successful engagement.

## 13. Delivery sequence and decision gates

### Step 1 — redesign the repair interaction

Replace the paragraph-heavy “change my first answer” path with the same-board, movable-marker
comparison. Include visual and text views, keyboard equivalence, correction control, one concise
route reason, and a parallel case. Keep the prototype isolated and non-persistent.

**Gate:** reviewers understand the chosen/forgone distinction and why the route changed without
depending on the full explanation; they can still open it when wanted.

### Step 2 — validate the central experience

Walk through both evidence branches and change-answer recovery. Record specific confusion,
misread metaphors, and desired controls. Revise the interaction contract rather than adding
more copy to patch each issue.

**Gate:** the interaction demonstrates the relationship and supports successful recovery for
the reviewed response modes.

### Step 3 — make a full low-fidelity journey

Prototype goal, scope, diagnostic opening, profile, route, lesson, assumption/update, final,
report, and optional extension. Reuse the same orientation frame, visible evidence links, and
adaptation explanation.

**Gate:** reviewers can state the purpose of each activity, find the next step, and distinguish
learning evidence from preferences and engagement.

### Step 4 — establish content and interaction contracts

Define reusable authoring schemas and host-owned behavior for visual, text, worked-example,
matching, and decision-game activities. Add probes for branch parity, text density, accessible
equivalence, and route explanation.

**Gate:** a second concept can be authored without copying the opportunity-cost metaphor and
without losing the low-text and evidence requirements.

### Step 5 — integrate accepted changes deliberately

After user walkthroughs, decide which recommendations only affect presentation and which alter
learning evidence or progression. For the latter, update `loop.md`, schemas, prompts, and tests
as one change. Re-evaluate diagnostic alternatives separately; do not make an untimed orientation
path count as diagnostic placement by assumption.

**Gate:** specification, application behavior, and evidence rules agree, and the learner can
inspect/correct the changes.

## 14. Immediate next artifact

Update the opportunity-cost prototype’s repair path first. The specific change is: **keep the
selected and forgone options on screen, let the learner move an opportunity-cost marker, and
show the route correction by updating that model in place.** Keep prose to the immediate task
and one sentence of feedback, with fuller explanation available on demand. Then re-run the same
change-answer walkthrough and compare it with the feedback that prompted this plan.

This is the smallest next build that directly responds to the observed weakness while testing a
design rule that can later guide the rest of AlphaLearn.
