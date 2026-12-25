# AlphaLearn product vision and experience principles

Status: discussion draft · 2026-12-23

This document describes the direction AlphaLearn should grow toward. It is not a replacement
for the accepted loop in `loop.md`; proposed changes to current learning gates belong there
after the direction has been tested.

## Vision

AlphaLearn makes learning feel like guided exploration. Each next move should make sense, invite
the learner to think or try something, and be able to change as the platform learns what helps
that person. The experience stays fresh while its purpose and evidence remain clear.

The learner should be able to feel:

- “I can tell what this activity is helping me discover.”
- “I can engage with the idea in a way that works for me right now.”
- “I can see what I understand better, and correct the platform when it gets me wrong.”
- “The next step is worth taking; it might reveal something useful about the topic or about my
  own understanding.”

The long-term audience is broad. AlphaLearn should not assume a fixed learning style from a
person’s background or a small number of interactions. It should offer useful variety, observe
what people choose and how they respond, and make it easy to steer the experience.

## Experience principles

1. **Make the purpose perceptible.** Show why an activity matters through what the learner sees
   or does: connect a question to a path node, reveal the consequence of a choice, or show how a
   response tests a particular relationship. Keep explanatory text available, but do not make a
   paragraph the only way to understand the step.
2. **Adapt within a trustworthy spine.** Change pace, challenge, format, and route from evidence.
   Compress or skip a step only when the evidence supports it. Show the learner what changed and
   why, preserve correction and override, and keep evidence gates for claims about learning.
3. **Invite thought in different ways.** Rotate among prediction, comparison, manipulation,
   practical scenarios, puzzles, explanation, and reflection where each format suits the idea.
   Text remains available; no one format is treated as the universal best way to learn.
4. **Earn attention with discovery.** Use a surprising result, a meaningful choice, an unexpected
   connection, a useful application, or a newly visible piece of progress. The activity must help
   the learner notice or understand something. Clicks, decorative effects, and novelty by
   themselves are not success.
5. **Keep orientation stable as activities vary.** Preserve a clear sense of where the learner
   is, what they are trying to do, and what can happen next. Vary examples and activity forms
   without making navigation or progression feel arbitrary.
6. **Treat preferences as changeable.** Start with a varied mix. Learn from explicit choices and
   response patterns, but make recommendations reversible and do not turn them into a permanent
   label about the learner.
7. **Make participation accessible.** Support keyboard use, reduced motion, readable contrast,
   text alternatives for visual interactions, and more than one way to respond. Do not equate
   speed, long written answers, or high interaction volume with understanding.
8. **Make progress honest and humane.** Show evidence-backed capability and open questions.
   Avoid shame, fake urgency, streak loss, or rewards for raw clicks and correct answers.
9. **Base learning assumptions on relevant evidence.** Start with the learner’s goal and
   optional preferences, then use topic-specific responses to estimate what they understand.
   Keep those estimates tentative and correctable. Do not use a general IQ score as a proxy for
   topic knowledge, learning potential, or the route someone deserves.
10. **Invite learner-generated connections.** After a lesson, offer an optional chance to extend
    the idea. Treat the response as evidence about that connection and the reasoning used, not
    as proof of a stable trait. A learner can skip, correct the interpretation, or ask to keep
    an idea open for later.

## LearnHarness comparison and adaptation candidates

This comparison uses LearnHarness’s current [product overview](https://learnharness.ai/),
[repository README](https://github.com/amosblomqvist/learnharness), and
[getting-started guide](https://github.com/amosblomqvist/learnharness). It compares the products’
described approaches; it does not claim a usability study of either product.

| Area | AlphaLearn direction and strength | LearnHarness direction and strength | Tradeoff and possible response |
|---|---|---|---|
| Guidance | Explicit stages, host-enforced transitions, evidence-linked profile and path | Learner-steered teaching and separate practice, with a persistent graph of propositions and reasoning chains | AlphaLearn can feel more bounded; LearnHarness can feel more open-ended. Keep AlphaLearn’s evidence contract while making the reason for each step easier to perceive. |
| Evidence | Deterministic checks, replayed game outcomes, and learner correction before a belief changes the path | Learner answers, thinking, and self-reported confidence inform the agent’s picture | AlphaLearn’s gates support more consistent progression; LearnHarness captures richer self-described reasoning. Explore optional reflection or think-aloud input without requiring it on every item. |
| Activities | Generated decision games are host-wrapped and must pass verification; lessons combine readings, checks, and interaction | Describes generated demos, visual explanations, annotation of learner material, dictation, and optional plugins | AlphaLearn’s supported interactions are more constrained; LearnHarness describes more modes and tools. Add varied, verified interaction formats incrementally. |
| Starting material | Topic and goal lead into a generated scope, diagnostic, and path | Learners can bring files and notes, and future sessions can draw on the graph | AlphaLearn is easier to start without prepared material; LearnHarness is useful when a learner already has sources. Explore optional learner-provided material with clear provenance and privacy behavior. |
| Setup and flow | Local-first web workbench with a specific learning route | Desktop harness with configurable model connections and a broader tool/plugin ecosystem | AlphaLearn can offer a more direct route; LearnHarness can offer more control at a setup cost. Do not import the desktop, provider, or plugin architecture unless a tested learner need justifies it. |

### What to explore first

- **Explore now:** visible links between an activity, the understanding it probes, and the next
  path step; varied prompts and scenarios; and evidence-based route compression with an
  understandable explanation.
- **Prototype before committing:** optional think-aloud input, learner-provided material, and
  distinct practice formats. Test whether these help across learner situations and keep them
  optional.
- **Defer:** a general plugin ecosystem, broad provider customization, and wholesale changes to
  the phase graph. They add substantial surface area before the core experience is understood.

### Starting assumptions: use topic evidence, not an IQ score

A general IQ test is not a good default onboarding step for AlphaLearn. The product needs to
estimate understanding of a chosen topic and decide what to teach next; a general cognitive
score does not directly answer either question. A score can also become a sticky label or
overconfident prior, even though language, age norms, testing conditions, and the intended use
matter to interpretation. The AERA/APA/NCME testing standards call for validity evidence for
the specific interpretation and use of a score, and APA assessment guidance emphasizes
appropriate norms and standardized conditions ([Testing Standards](https://www.testingstandards.net/uploads/7/6/6/4/76643089/9780935302356.pdf),
[APA assessment guidelines](https://www.apa.org/about/policy/guidelines-psychological-assessment-evaluation.pdf)).

Instead, separate three inputs:

- **Learner-stated preferences:** optional choices about pace, explanation depth, response
  formats, accessibility, and examples. These guide presentation, not a claim about ability.
- **Topic-specific evidence:** diagnostic and practice responses support tentative concept-level
  beliefs, with uncertainty and alternatives visible.
- **Learner correction:** confirmations, corrections, and refusals can update an assumption; a
  global score never overrides the learner’s topic evidence.

The first topic diagnostic can support provisional, concept-specific assumptions from the first
session. Keep them visibly tentative. The existing multi-session threshold is for stronger
cross-session pattern claims, not a reason to withhold all useful personalization until the
learner has completed many sessions.

If a future product has a legitimate reason to offer a standardized cognitive assessment, it
needs a separate purpose, consent, validated instrument and norms for the intended population,
appropriate administration and interpretation, and an explanation of limitations. It should
not silently feed an IQ-based learner profile. That work is outside the current vision prototype.

### Optional lesson extensions and pattern memory

After a lesson clears, invite the learner to extend the idea in any direction. Make passing
explicitly normal: “No idea yet? That’s fine; the next lessons will give you more to build on.”
The learner can also answer with a sketch, selection, or short example where the activity
supports it; a long written response is never required. Skipping is one tap, carries no penalty,
and is not treated as evidence that the learner lacks interest or understanding.

When they do offer an extension, show the closest relevant lesson connection and separate the
response into:

- the part supported by the lesson or a sound intuition;
- the part that needs a condition, correction, or further test;
- the part that is a new or unusual connection.

Give a reason and evidence for each interpretation. Label an unverified idea as open rather than
wrong. Offer a next action such as inspect an example, revise the connection, or save it to
revisit. Store the response as a learner-originated, lesson-linked observation. Do not infer a
recurring pattern from one response; promote a pattern only when repeated evidence supports it,
and keep the resulting hypothesis visible and correctable under the existing memory principles.
Describe specific reasoning moves and their observed outcomes, not personality traits. For
example, say that comparing the next-best option helped on this choice; do not call it the
learner’s usual strategy without repeated evidence across contexts.

LearnHarness and AlphaLearn are both AGPL-3.0 projects according to their project materials.
Any code reuse still needs the provenance and license review recorded in
`../adr/0003-licensing-and-reuse.md`; this document recommends studying product patterns first.
