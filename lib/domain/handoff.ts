/**
 * Learner-facing handoff copy for each stage transition.
 *
 * The interface used to label transitions with internal phase names ("Profile",
 * "Path", "Update"). Learners clicked through without knowing why. Each handoff
 * now says what just happened, what the next step is for, and why it follows.
 * Internal phase names remain for guards, events and tests.
 */
export const ARTIFACT_FAILURE_COPY =
  "We couldn't build an interaction for this lesson. We'll fix this in the next version and get back to you.";

export const HANDOFF_COPY = {
  diagnostic: {
    stage: "Diagnose",
    heading: "Let's see what's already there",
    body: "You told us what you want to learn. Before teaching any of it, let's find out which fundamentals are already in place and which are not. Answer as well as you can and don't worry about wrong or unanswered questions or the clock: every gap you show here is something we will close together by the end of this track. The sitting closes with one short blind decision game, graded only after the run.",
  },
  profile: {
    stage: "What we noticed",
    heading: "Here's what your answers show",
    body: "A working theory, not a verdict: what you can already do, what is still thin, and what would settle the difference. If any reading is off, correct it and the route adjusts.",
  },
  route: {
    stage: "Your route",
    heading: "Here's the path to your goal",
    body: "The smallest sequence of ideas that takes what you already have to the goal you set. Each step says why it is there, and we revise the route whenever the evidence changes.",
  },
  lesson: {
    stage: "Learn",
    heading: "Let's improve them one by one",
    body: "One idea at a time. You read a short step, try an interaction, play a short decision game, then answer a check built from the idea. If part of it goes wrong, we work out why before the next step.",
  },
  nextLesson: {
    stage: "Learn",
    heading: "The next piece builds on that",
    body: "You cleared the last step. This one extends it, so the check will mix the new idea with what you just showed.",
  },
  final: {
    stage: "Prove",
    heading: "You've finished all the required material",
    body: "Two ways forward: take an optional side quest to expand how you apply this, or see how well you understand the topic now compared with when you began.",
  },
  report: {
    stage: "Your results",
    heading: "Before and after",
    body: "What changed, what stayed uncertain, and what the evidence still cannot tell us.",
  },
  explore: {
    stage: "Side quests",
    heading: "Where to go from here",
    body: "Optional directions that widen or deepen what you can now do. Nothing here is required to finish.",
  },
} as const;
