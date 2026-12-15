import { describe, expect, it } from "vitest";

import { gradingFromProposal, gradingMessages, GradeProposalSchema } from "@/lib/ai/grading";
import { blueprintMessages } from "@/lib/ai/diagnostic";
import {
  BlueprintError,
  BlueprintProposalSchema,
  materializeBlueprint,
  type BlueprintProposal,
} from "@/lib/diagnostic/blueprint";
import { answerProblem } from "@/lib/diagnostic/answers";
import {
  gradeDeterministic,
  ungradedFallback,
} from "@/lib/diagnostic/grading";
import { readDiagnostic, snapshotDiagnostic } from "@/lib/diagnostic/state";
import { publicItemView } from "@/lib/diagnostic/view";
import {
  AssessmentItemSchema,
  ScopeSchema,
  SessionEventSchema,
  type AssessmentItem,
  type Attempt,
  type Scope,
  type SessionEvent,
} from "@/lib/domain/schemas";
import type { IdPrefix } from "@/lib/domain/ids";

const now = "2026-12-15T10:00:00.000Z";

const scope: Scope = ScopeSchema.parse({
  version: 1,
  goal: "be able to implement momentum by hand and explain each term",
  strands: [
    { id: "strand_1", label: "The update rule" },
    { id: "strand_2", label: "Why it helps" },
    { id: "strand_3", label: "Choosing beta" },
  ],
  prerequisites: ["gradients"],
  verdict: "accepted",
  diagnosticBudgetSeconds: 900,
});

function mcq(strandId: string, tier = 2) {
  return {
    strandId,
    capability: "interpret" as const,
    tier,
    type: "mcq" as const,
    prompt: `Which statement is right for ${strandId}?`,
    options: [
      { label: "Right answer", misconception: undefined },
      { label: "Wrong answer", misconception: "Confuses velocity and position." },
      { label: "Another wrong answer", misconception: "Ignores damping." },
    ],
    correctIndex: 0,
    rubric: [],
    expectedSeconds: 60,
  };
}

function proposal(): BlueprintProposal {
  return BlueprintProposalSchema.parse({
    items: [
      mcq("strand_1", 1),
      mcq("strand_1", 2),
      mcq("strand_1", 3),
      mcq("strand_2", 1),
      mcq("strand_2", 2),
      mcq("strand_2", 3),
      {
        strandId: "strand_3",
        capability: "compute",
        tier: 2,
        type: "numeric",
        prompt: "With beta 0.9 and gradient 2, what is the velocity?",
        numericAnswer: 1.8,
        unit: "units per step",
      },
      {
        strandId: "strand_3",
        capability: "explain",
        tier: 3,
        type: "written",
        prompt: "Explain what beta controls.",
        rubric: ["Names damping.", "Connects beta to oscillation."],
      },
    ],
  });
}

function idFactory() {
  let index = 0;
  return (prefix: IdPrefix) => `${prefix}_${++index}`;
}

describe("blueprint materialization", () => {
  it("assigns host ids, concept ids and option letters", () => {
    const blueprint = materializeBlueprint(proposal(), {
      sessionId: "ses_test",
      scope,
      createdAt: now,
      generateId: idFactory(),
    });

    expect(blueprint.sessionId).toBe("ses_test");
    expect(blueprint.items).toHaveLength(8);
    expect(blueprint.items[0]!.conceptIds).toEqual(["cpt_strand_1"]);
    expect(blueprint.items[0]!.type).toBe("mcq");
    if (blueprint.items[0]!.type === "mcq") {
      expect(blueprint.items[0]!.options.map((option) => option.id)).toEqual(["a", "b", "c"]);
      expect(blueprint.items[0]!.correctOptionId).toBe("a");
    }
  });

  it("defaults written limits and expected durations", () => {
    const blueprint = materializeBlueprint(proposal(), {
      sessionId: "ses_test",
      scope,
      createdAt: now,
      generateId: idFactory(),
    });
    const written = blueprint.items.find((item) => item.type === "written");
    expect(written).toMatchObject({ wordLimit: 300, expectedSeconds: 240 });
  });

  it("sets a tolerance for numeric answers", () => {
    const blueprint = materializeBlueprint(proposal(), {
      sessionId: "ses_test",
      scope,
      createdAt: now,
      generateId: idFactory(),
    });
    const numeric = blueprint.items.find((item) => item.type === "numeric");
    expect(numeric).toMatchObject({ numericAnswer: 1.8, tolerance: 0.009 });
  });

  it("drops items on unknown strands or with broken keys", () => {
    const broken = proposal();
    broken.items.push(mcq("strand_1"), mcq("strand_2"));
    broken.items[0] = { ...broken.items[0]!, strandId: "strand_unknown" };
    broken.items[1] = { ...broken.items[1]!, correctIndex: 9 } as never;
    const blueprint = materializeBlueprint(broken, {
      sessionId: "ses_test",
      scope,
      createdAt: now,
      generateId: idFactory(),
    });
    expect(blueprint.items).toHaveLength(8);
  });

  it("refuses a blueprint with fewer than eight usable items", () => {
    const short = BlueprintProposalSchema.parse({ items: [mcq("strand_1")] });
    expect(() =>
      materializeBlueprint(short, {
        sessionId: "ses_test",
        scope,
        createdAt: now,
        generateId: idFactory(),
      }),
    ).toThrow(BlueprintError);
  });
});

describe("diagnostic prompt", () => {
  it("names every strand id and the no-hint rule", () => {
    const messages = blueprintMessages(scope);
    const all = messages.map((message) => message.content).join("\n");
    expect(all).toContain("strand_1");
    expect(all).toContain("strand_2");
    expect(all).toContain("strand_3");
    expect(all).toMatch(/no hints/i);
    expect(all).toContain("be able to implement momentum");
  });
});

describe("answer validation", () => {
  const item: AssessmentItem = AssessmentItemSchema.parse({
    version: 1,
    id: "itm_1",
    conceptIds: ["cpt_strand_1"],
    strandId: "strand_1",
    capability: "explain",
    tier: 2,
    type: "written",
    prompt: "Explain.",
    rubric: ["One.", "Two."],
    wordLimit: 5,
  });

  it("rejects a word count over the item limit", () => {
    expect(
      answerProblem(item, { kind: "written", text: "one two three four five six" }),
    ).toMatch(/5 words/);
    expect(answerProblem(item, { kind: "written", text: "one two three" })).toBeNull();
  });

  it("rejects the wrong answer shape for the item", () => {
    expect(answerProblem(item, { kind: "mcq", optionId: "a" })).toMatch(/Write/);
  });
});

describe("deterministic grading", () => {
  const mcqItem = AssessmentItemSchema.parse({
    version: 1,
    id: "itm_mcq",
    conceptIds: ["cpt_strand_1"],
    strandId: "strand_1",
    capability: "interpret",
    tier: 2,
    type: "mcq",
    prompt: "Pick.",
    options: [
      { id: "a", label: "Right" },
      { id: "b", label: "Wrong" },
    ],
    correctOptionId: "a",
  });

  it("grades MCQ answers", () => {
    expect(gradeDeterministic(mcqItem, { kind: "mcq", optionId: "a" }, now)).toMatchObject({
      status: "correct",
      score: 1,
    });
    expect(gradeDeterministic(mcqItem, { kind: "mcq", optionId: "b" }, now)).toMatchObject({
      status: "incorrect",
      score: 0,
    });
  });

  it("grades numeric answers inside the tolerance only", () => {
    const numeric = AssessmentItemSchema.parse({
      ...mcqItem,
      id: "itm_num",
      type: "numeric",
      options: [],
      correctOptionId: undefined,
      numericAnswer: 10,
      tolerance: 0.5,
    });
    expect(gradeDeterministic(numeric, { kind: "numeric", value: 10.4 }, now)?.status).toBe("correct");
    expect(gradeDeterministic(numeric, { kind: "numeric", value: 10.6 }, now)?.status).toBe("incorrect");
  });

  it("defers a non-empty written answer but marks an empty one unanswered", () => {
    const written = AssessmentItemSchema.parse({
      ...mcqItem,
      id: "itm_written",
      type: "written",
      options: [],
      correctOptionId: undefined,
      rubric: ["Names damping.", "Explains oscillation."],
    });
    expect(gradeDeterministic(written, { kind: "written", text: "Damping." }, now)).toBeNull();
    expect(gradeDeterministic(written, { kind: "written", text: "  " }, now)?.status).toBe(
      "unanswered",
    );
  });

  it("marks an ungraded fallback without inventing a score", () => {
    const fallback = ungradedFallback(now, "Provider failed.");
    expect(fallback).toMatchObject({ status: "ungraded", score: 0, grader: "unavailable" });
    expect(fallback.rationale).toContain("Provider failed.");
  });
});

describe("rubric grading", () => {
  const item = AssessmentItemSchema.parse({
    version: 1,
    id: "itm_1",
    conceptIds: ["cpt_strand_1"],
    strandId: "strand_1",
    capability: "explain",
    tier: 2,
    type: "written",
    prompt: "Explain momentum.",
    rubric: ["Names the velocity term.", "Explains damping."],
  });

  it("averages the rubric and assigns a status", () => {
    const proposal = GradeProposalSchema.parse({
      criterionScores: [
        { criterion: "Names the velocity term.", score: 1 },
        { criterion: "Explains damping.", score: 0.6 },
      ],
      rationale: "Both parts are present, though damping is thin.",
    });
    const grading = gradingFromProposal(proposal, item, now);
    expect(grading.score).toBe(0.8);
    expect(grading.status).toBe("correct");
    expect(grading.criterionScores).toHaveLength(2);
  });

  it("scores missing criteria at zero", () => {
    const proposal = GradeProposalSchema.parse({
      criterionScores: [{ criterion: "Names the velocity term.", score: 1 }],
      rationale: "Only the first part is present.",
    });
    expect(gradingFromProposal(proposal, item, now)).toMatchObject({
      status: "partial",
      score: 0.5,
    });
  });

  it("sends the rubric and the learner's words to the model", () => {
    const content = gradingMessages({ item, answer: "Velocity carries over and beta damps it." })
      .map((message) => message.content)
      .join("\n");
    expect(content).toContain("Names the velocity term.");
    expect(content).toContain("Velocity carries over");
    expect(content).toMatch(/do not give credit/i);
  });
});

function event(seq: number, type: string, payload: unknown): SessionEvent {
  return SessionEventSchema.parse({
    version: 1,
    id: `evt_${seq}`,
    sessionId: "ses_test",
    seq,
    at: new Date(Date.UTC(2026, 11, 15, 10, 0, seq)).toISOString(),
    type,
    payload,
  });
}

function attempt(overrides: Partial<Attempt> = {}): Attempt {
  return {
    version: 1,
    id: "att_1",
    sessionId: "ses_test",
    itemId: "itm_1",
    conceptIds: ["cpt_strand_1"],
    capability: "interpret",
    tier: 2,
    startedAt: now,
    submittedAt: now,
    answer: { kind: "mcq", optionId: "a" },
    telemetry: {
      totalMs: 40_000,
      selectionTrace: [],
      revisionCount: 0,
      rewriteCount: 0,
      skipped: false,
    },
    ...overrides,
  };
}

describe("diagnostic state", () => {
  const blueprint = materializeBlueprint(proposal(), {
    sessionId: "ses_test",
    scope,
    createdAt: now,
    generateId: idFactory(),
  });

  it("tracks the served item and clears it when recorded", () => {
    const events = [
      event(0, "scope.accepted", { scope }),
      event(1, "diagnostic.blueprint", { blueprint }),
      event(2, "diagnostic.started", {
        blueprintId: blueprint.id,
        budgetSeconds: 900,
        plannedItemCount: blueprint.items.length,
      }),
      event(3, "diagnostic.item_served", { itemId: blueprint.items[0]!.id }),
    ];

    const record = readDiagnostic(events);
    expect(record.servedItemId).toBe(blueprint.items[0]!.id);

    const recorded = attempt({ itemId: blueprint.items[0]!.id });
    const after = readDiagnostic([
      ...events,
      event(4, "attempt.recorded", { attempt: recorded }),
    ]);
    expect(after.servedItemId).toBeNull();
    expect(after.attempts).toHaveLength(1);
  });

  it("overlays a later grading on its attempt", () => {
    const base = readDiagnostic([
      event(0, "scope.accepted", { scope }),
      event(1, "diagnostic.blueprint", { blueprint }),
      event(2, "diagnostic.started", {
        blueprintId: blueprint.id,
        budgetSeconds: 900,
        plannedItemCount: blueprint.items.length,
      }),
      event(3, "attempt.recorded", { attempt: attempt() }),
      event(4, "attempt.graded", {
        attemptId: "att_1",
        grading: {
          status: "correct",
          score: 1,
          grader: "rubric_model",
          gradedAt: now,
          criterionScores: [],
        },
      }),
    ]);
    expect(base.attempts[0]!.grading?.status).toBe("correct");
  });

  it("expires once the budget is spent", () => {
    const events = [
      event(0, "scope.accepted", { scope }),
      event(1, "diagnostic.blueprint", { blueprint }),
      event(2, "diagnostic.started", {
        blueprintId: blueprint.id,
        budgetSeconds: 900,
        plannedItemCount: blueprint.items.length,
      }),
    ];
    const record = readDiagnostic(events);
    const atStart = snapshotDiagnostic(record, new Date("2026-12-15T10:00:03.000Z"));
    const late = snapshotDiagnostic(record, new Date("2026-12-15T10:20:00.000Z"));
    expect(atStart.remainingSeconds).toBe(899);
    expect(atStart.expired).toBe(false);
    expect(late.remainingSeconds).toBe(0);
    expect(late.expired).toBe(true);
  });

  it("keeps pending written answers in the scheduler without a tier jump", () => {
    const events = [
      event(0, "scope.accepted", { scope }),
      event(1, "diagnostic.blueprint", { blueprint }),
      event(2, "diagnostic.started", {
        blueprintId: blueprint.id,
        budgetSeconds: 900,
        plannedItemCount: blueprint.items.length,
      }),
      event(3, "attempt.recorded", {
        attempt: attempt({
          itemId: blueprint.items[7]!.id,
          tier: 3,
          answer: { kind: "written", text: "Damping term." },
        }),
      }),
    ];
    const record = readDiagnostic(events);
    const snapshot = snapshotDiagnostic(record, new Date("2026-12-15T10:01:00.000Z"));
    expect(snapshot.pendingCount).toBe(1);
    expect(snapshot.answeredCount).toBe(1);
  });
});

describe("public item view", () => {
  it("hides keys and rubrics", () => {
    const blueprint = materializeBlueprint(proposal(), {
      sessionId: "ses_test",
      scope,
      createdAt: now,
      generateId: idFactory(),
    });
    const view = publicItemView(blueprint.items[0]!, scope);
    expect(view).not.toBeNull();
    expect(view!.strandLabel).toBe("The update rule");
    expect(view!.options[0]).toEqual({ id: "a", label: "Right answer" });
    expect(JSON.stringify(view)).not.toContain("correctOptionId");
    expect(JSON.stringify(view)).not.toContain("misconception");
  });
});
