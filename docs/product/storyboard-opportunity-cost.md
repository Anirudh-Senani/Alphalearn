# Opportunity cost: vision storyboard

Status: prototype storyboard · 2026-12-23

This storyboard turns the vision and prototype brief into a reviewable learner journey. It is
for product discussion and usability walkthroughs; it does not change `loop.md`, session
behavior, or assessment gates.

The detailed interaction now has a lightweight [clickable prototype](/prototype/opportunity-cost).
It is isolated from sessions and stores no learner data.

## Story in one line

**Make a choice → notice what the choice displaced → use that relationship somewhere new.**

The recurring visual is a limited resource with two possible uses. The learner sees a choice
move time or money toward one option while the other becomes unavailable. It is a working model
of the idea, not decoration.

## Journey storyboard

### 1. Start with a decision, not a test

**On screen**

```text
What would you like to get better at?

[ Understand opportunity cost ]

By the end, you could compare what you give up when choosing how to spend
a limited hour or budget.

Pace       [Steady ▾]   Format [Mix it up ▾]   Explanations [Short ▾]
                             [Start with a quick challenge →]
```

The learner can edit the goal and preferences, or leave the defaults. A small paired-choice
illustration previews the sort of thinking ahead: “one hour / two possible uses.” It does not
show a score, level, IQ question, or ability label. Preferences affect presentation only.

**Purpose carried by the interaction:** choose a real goal; the preview makes the topic feel
like a decision the learner may already recognize.

**Low-text alternative:** large “one hour” token between two illustrated options, with labels
and screen-reader descriptions. No meaning depends on color alone.

### 2. Find a starting point with one small choice

**On screen**

```text
You have one free hour before dinner.

[Finish a paid design task: earn $30]
[Meet a friend you have not seen in months]

What could you be giving up by choosing one?
```

The learner chooses and gives a short response, selects a prepared explanation, or says “not
sure yet.” Before the probe closes, the interface does not mark the answer right or wrong. A
compact “why this?” control shows that the choice samples how they think about alternatives;
it is not a general intelligence test.

**Starting paths:** the current formal diagnostic remains the defined route. A proposed
“orient me first” route can be shown in usability sessions as a design question, but must not be
represented as equivalent placement evidence until the loop specification says what it can
support. The prototype should make time commitment and response options legible before a
learner starts.

**System record:** a first-session, topic-specific observation with uncertainty. It can guide
the next activity immediately; it cannot by itself establish a recurring personal pattern.

### 3. Show the learner a provisional map

**On screen**

```text
Your route

 [Choice] ─── [Next-best alternative] ─── [What you give up]
     ●                  ◌                       ◌

We’ll start by comparing alternatives. Your answer points to a useful
starting question; we’ll check the idea in another situation before
assuming you’ve got it.

[Looks right] [Change this] [Show the full route]
```

The map uses the response’s actual concept link; it is not a generic progress bar. Completed,
current, and later ideas use shape and text as well as color. The learner can correct the
summary or open the full path. If evidence supports skipping a step later, the route visibly
contracts and names the evidence that allowed it.

### 4. Detailed adaptive moment: move the hour

The detailed screen uses one choice and one consequential change to make the concept visible.

**Initial state**

```text
ONE FREE HOUR

                 ┌── Paid design task ── $30 earned
       YOU ──────┤
                 └── See Maya ────────── time together

Pick the use you want most right now.
[Paid task]  [See Maya]
```

After selection, the hour token moves into the chosen use. The other option dims and remains
visible with a label such as “left behind.” A small consequence appears: “You chose the task;
you also gave up the visit.” The animation is brief, keyboard-triggerable, and replaced by an
instant state change under reduced motion.

The learner then chooses which of these is the opportunity cost:

- the money or enjoyment from the option they chose;
- the value of the best option they did not choose;
- every possible thing they could have done.

This is not a click-for-points question. The learner’s selection determines the next view.

**Branch A — learner identifies the next-best option**

The interface compresses the explanation and carries the idea into a changed context:

```text
You kept the option you gave up in view.

Now compare two paid uses of the same hour: one task pays $30, the other
pays $8. If you choose the $30 task, what is the opportunity cost?

[Try it]  [Use a picture]  [Explain the full idea]
```

The route cue shows **same relationship → new context**. “Why this next?” opens: “You named
the best forgone option, so we’re checking whether that idea still works when both options have
a clear money value.” The expected opportunity cost is the $8 option that was given up. A
correct response here supports transfer in this example; it does not automatically establish a
stable learner trait.

**Branch B — learner names the chosen option as its own opportunity cost**

Keep the reasoning step. Make the alternatives and consequence easier to inspect:

```text
Let’s keep both options visible.

CHOSEN: paid task ─────────── $30 earned
GIVEN UP: see Maya ────────── time together

Opportunity cost points to the value of the best option left behind.
Here, that is the visit—not the task you chose.

[Change one condition]  [Show a worked example]  [Try another choice]
```

For a condition change, the learner can add a $12 rush fee to the task. The task’s net value
changes, but the identity of the forgone alternative stays inspectable. Then a parallel prompt
uses a limited $20 lunch budget. The route cue reads **same step → clearer view**, and the
reason is explicit: “Your answer treated the chosen option as the cost, so we’re separating
‘what I picked’ from ‘the best thing I gave up’ before changing contexts.”

The learner can switch format or request a fuller explanation in either branch. The branch is
based on the response to this concept, not on speed, writing length, or an inferred ability
score.

### 5. Invite an extension without making it homework

After the required lesson evidence is collected, the learner sees:

```text
Where else could this idea help explain a choice?

[Write a thought…]
[Sketch or choose an example]

No idea yet? That’s fine. The next lessons will give you more to build on.
[Skip for now]
```

Skip is a normal, one-tap route. It does not reduce progress or imply disinterest. The learner
can answer briefly; no long reflection is expected.

**Example response:** “Taking a lower-paying job could still be the better choice if it gives
me time to care for someone.”

**Feedback state:**

```text
Your connection, unpacked

SUPPORTED     You’re comparing the chosen job with the best alternative.
              Opportunity cost depends on what that alternative is worth.

NEEDS A CONDITION  “Better” depends on which outcomes matter in this decision.
                   Pay and care time can both matter; the framework doesn’t
                   assign everyone the same values.

NEW CONNECTION  You brought caregiving into the comparison. That example goes
                beyond today’s lesson; we can keep it open or test it together.

[That’s what I meant] [Correct the reading] [Try an example] [Save to revisit]
```

The system attaches the response to this lesson as a learner-originated observation. It may
describe the concrete move—comparing an alternative and naming a relevant condition—but must
not claim “you usually reason this way” from one response. If the source or lesson cannot
support a judgement, the corresponding part is marked **open** and the learner can test it.

### 6. Reflect, transfer, choose what is next

**On screen**

```text
What changed

You identified the best alternative left behind in the hour choice.
You then used the same comparison in a budget example.

Still open: how to compare options when their benefits are very different.

Choose what sounds useful next:
[Try a new transfer case] [See the next lesson] [Stop here]
```

The summary names evidence, not a single ability score. A new case asks the learner to apply
the idea in a context that was not used in the explanation. If they stop, the route and open
question remain available on return.

## Four walkthrough lenses

| Learner situation | What should feel natural | What to watch for |
|---|---|---|
| Beginner unsure what they know | “Not sure yet” is safe; the first map is provisional; the concrete choice gives an entry point | Does any label or route state feel like a verdict? Can they see the next useful step without understanding all terminology? |
| Experienced learner with a goal | Quick evidence can lead to a compressed explanation and a transfer case; full explanation stays available | Does compression feel earned and reversible? Is there unnecessary repetition before a meaningful transfer check? |
| Applied/project learner | They can swap in a personal decision and test the model against it | Does the scenario connect to a real choice while keeping personal values and facts distinct? |
| Visual-first or low-text learner | Resource tokens, visible alternatives, and consequences carry the main relationship; labels and text alternatives remain available | Can they understand the interaction without reading a paragraph? Does keyboard use provide the same information and control? |

These are review lenses, not learner categories or fixed adaptations. A person can move between
them by topic, day, or preference.

## Prototype review tasks

Ask each reviewer to think aloud while doing these tasks; offer an equivalent nonverbal route
for people who do not want to narrate.

1. Start the topic and explain what the first challenge is trying to find out.
2. Make a choice in the hour interaction and show what you think the foregone option means.
3. Follow the route after either an understood or confused response; point to what changed and
   why.
4. Change pace or format without losing your place.
5. Skip the extension, then review the alternative extension-feedback state.
6. Correct the system’s interpretation of an extension and identify what will be remembered.

Record: purpose understood without reading a long block; concept understood from the
consequence; adaptation understood and correctable; preference control found; optionality
understood; feedback grounded and fair; accessibility barriers; and whether the activity felt
useful, enjoyable, or tiring. Do not treat speed, completion, clicks, or enthusiasm as proof of
learning.

## Decisions to resolve after walkthroughs

- Whether the current timed diagnostic should offer an explicitly non-placement orientation
  path, and what evidence that path can support. Any product change belongs in `loop.md` first.
- Which activity formats improve understanding or transfer for this concept, rather than merely
  attracting more interaction.
- How to keep an extension’s “supported / needs a condition / new” feedback concise and
  trustworthy across topics.
- What repeated evidence and learner controls should be required before a reasoning move is
  shown as a recurring pattern.
