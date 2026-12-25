# AlphaLearn vision prototype brief

Status: planning brief · 2026-12-23

## Goal

Make a lightweight storyboard of one full learning journey and prototype one adaptive learning
moment in enough detail to review. Test whether people can understand the purpose of an activity,
notice a meaningful discovery, and follow a route change without needing to read long
instructions.

The prototype is a design probe, not a new lesson engine or a claim that one adaptation works for
everyone.

## Learner situations to include

Use four situations to challenge the design:

- A beginner who is unsure what they already know.
- An experienced learner who wants to reach a goal without unnecessary repetition.
- A project-driven learner who wants to apply the concept to a practical decision.
- A visual-first or low-text learner who benefits from seeing and manipulating relationships.

These are review perspectives, not permanent learner categories. Include keyboard access, reduced
motion, and text alternatives in the prototype review as well.

## End-to-end storyboard

Anchor the storyboard in opportunity cost and an everyday choice. Show these beats:

1. **Choose a goal:** the learner names or accepts a practical outcome, such as comparing what
   they give up when choosing how to spend a limited hour or budget. Offer optional preferences
   about pace, format, and explanation depth; do not ask for or infer an IQ score.
2. **Find a starting point:** a short, approachable, topic-specific probe samples the idea
   without showing correctness before the diagnostic closes. Its first-session beliefs are
   provisional; repeated evidence is needed for cross-session patterns. The storyboard should
   expose the formal test commitment clearly and consider an untimed orientation path for
   someone who is not ready for a timed diagnostic. Any alternate path must still show what its
   evidence can support before it is treated as equivalent placement evidence.
3. **See the route:** make the relationship between the learner’s evidence, the proposed path,
   and the next activity visible.
4. **Learn and try:** show the detailed adaptive moment below.
5. **Extend if they want:** invite one optional learner-generated connection after the lesson.
   Make it clear that skipping is normal and that later lessons can supply more ideas.
6. **Reflect and prove:** summarize what evidence changed, offer a transfer check in a new
   everyday context, and let the learner continue, explore, or stop.

## Detailed moment: choose, see, transfer

Prototype a short decision interaction around two mutually exclusive uses of a limited resource.
The learner chooses, then sees the foregone next-best option and how explicit and implicit costs
shape the opportunity cost. Let them change one condition and observe the consequence. Use the
interaction to make the concept visible rather than relying on a long explanation.

Show two evidence-supported responses to the same moment:

- When the learner identifies the next-best alternative, compress the explanation and try a
  different context to check transfer.
- When the learner confuses the chosen option with the opportunity cost, keep the reasoning step
  and make the foregone option and consequence easier to inspect before trying a parallel case.

In both responses, keep the learner oriented, show why the route changed, and allow them to
choose another format or ask for a fuller explanation. A visual route cue should communicate the
connection; concise text can reinforce it.

After the lesson, show an optional extension invitation such as “Where else might this idea
help explain a choice?” If the learner responds, identify the closest relevant lesson idea, then
show which part is supported, which part may need correction or a condition, and what is new or
unusual. Explain each judgement. Treat an unverified connection as open, not wrong. Let the
learner correct the reading, try a follow-up example, save the idea, or skip. A single response
can be remembered as a linked observation but cannot create a recurring learner pattern; any
pattern must be supported by repeated evidence and remain reviewable by the learner. If the
system cannot ground a judgement in the lesson or a reliable source, it must say that it is
uncertain and offer to test the idea rather than inventing a correction.

Describe concrete reasoning moves, not personality traits. For example, say that comparing the
next-best option helped identify the opportunity cost in this choice; only describe that as a
recurring strategy if later evidence shows it repeatedly helped or got in the way.

## Review questions and acceptance criteria

Use task walkthroughs with the four learner situations. The prototype is ready for the next
design stage if reviewers can:

- tell what the current activity helps them discover without relying on a long block of copy;
- understand the opportunity-cost relationship from the choice and its consequence;
- notice that the route changed and identify the learner evidence that caused the change;
- find a way to change pace or format without losing their place;
- understand that the lesson-extension prompt is optional and can skip it without penalty;
- if they offer an extension, tell what the system considers supported, uncertain, or novel and
  correct that interpretation;
- distinguish evidence of understanding from engagement or click volume.

Record where a route or visual cue is misunderstood, where someone wants another response mode,
and whether the activity feels useful, enjoyable, or tiring. Do not use completion time or
enthusiasm alone as proof of learning.

## Deliverable boundary

Produce the storyboard and a detailed interaction concept for review. The detailed moment may
be implemented as an isolated, non-persistent prototype route for walkthroughs. It must not
change the accepted phase graph, assessment gates, session schemas, prompts, or existing session
UI. If review supports changes to learning behavior, update `loop.md` before implementation so
the specification, application, and tests can move together.
