import { describe, expect, it } from "vitest";

import type { IdPrefix } from "@/lib/domain/ids";
import {
  AssessmentItemSchema,
  SessionEventSchema,
  type AssessmentItem,
  type AttemptAnswer,
  type Grading,
  type LearningPath,
  type SessionEvent,
  type Scope,
} from "@/lib/domain/schemas";
import {
  FinalProposalSchema,
  FinalReviewError,
  materializeFinalReview,
} from "@/lib/final/materialize";
import {
  evaluateFinal,
  finalBudgetSeconds,
  type FinalAttemptView,
} from "@/lib/final/rules";
import { readFinal, snapshotFinal } from "@/lib/final/state";

const now = "2026-12-16T12:00:00.000Z";

const scope: Scope = {
  version: 1,
  goal: "predict how momentum changes a descent path",
  strands: [
    { id: "strand_1", label: "The update rule" },
    { id: "strand_2", label: "Choosing beta" },
    { id: "strand_3", label: "Why it helps" },
  ],
  prerequisites: [],
  verdict: "accepted",
  diagnosticBudgetSeconds: 900,
} as Scope;

const path: LearningPath = {
  version: 1,
  sessionId: "ses_test",
  revision: 4,
  createdAt: now,
  updatedAt: now,
  nodes: [
    {
      id: "nod_1",
      conceptId: "cpt_strand_1",
      label: "The update rule",
      kind: "critical",
      status: "cleared",
      targetTier: 3,
      reason: "The goal depends on it.",
      activityTypes: ["mcq", "transfer"],
      requires: [],
    },
    {
      id: "nod_2",
      conceptId: "cpt_strand_2",
      label: "Choosing beta",
      kind: "critical",
      status: "cleared",
      targetTier: 2,
      reason: "A wrong beta breaks the claim.",
      activityTypes: ["mcq"],
      requires: [],
    },
  ],
} as LearningPath;

function idFactory() {
  let index = 0;
  return (prefix: IdPrefix) => `${prefix}_${++index}`;
}

function mcq(strandId: string, tier: number, capability: "interpret" | "transfer" = "interpret") {
  return {
    strandId,
    capability,
    tier,
    type: "mcq" as const,
    prompt: `${strandId} tier ${tier} ${capability}`,
    options: [
      { label: "Right", misconception: undefined },
      { label: "Wrong", misconception: "Confuses velocity with position." },
    ],
    correctIndex: 0,
    rubric: [],
    expectedSeconds: 60,
  };
}

function written(strandId: string) {
  return {
    strandId,
    capability: "explain" as const,
    tier: 3,
    type: "written" as const,
    prompt: "Explain why the coefficient damps oscillation.",
    options: [],
    rubric: ["Names the velocity term.", "Links the coefficient to damping."],
    wordLimit: 300,
    expectedSeconds: 240,
  };
}

function proposal() {
  return FinalProposalSchema.parse({
    items: [
      mcq("strand_1", 3),
      mcq("strand_1", 3, "transfer"),
      mcq("strand_2", 2),
      mcq("strand_2", 3, "transfer"),
      written("strand_1"),
      mcq("strand_3", 2),
    ],
  });
}

function materialize() {
  return materializeFinalReview(proposal(), {
    sessionId: "ses_test",
    path,
    scope,
    model: "mock",
    createdAt: now,
    generateId: idFactory(),
  });
}

function item(overrides: Partial<AssessmentItem> = {}): AssessmentItem {
  return AssessmentItemSchema.parse({
    version: 1,
    id: "itm_1",
    conceptIds: ["cpt_strand_1"],
    strandId: "strand_1",
    capability: "interpret",
    tier: 3,
    type: "mcq",
    prompt: "Pick one.",
    options: [
      { id: "a", label: "Right" },
      { id: "b", label: "Wrong", misconception: "Confuses velocity with position." },
    ],
    correctOptionId: "a",
    rubric: [],
    sourceIds: [],
    ...overrides,
  });
}

function correct(): Grading {
  return { status: "correct", score: 1, criterionScores: [], grader: "deterministic", gradedAt: now };
}

function wrong(): Grading {
  return { status: "incorrect", score: 0, criterionScores: [], grader: "deterministic", gradedAt: now };
}

function attemptFor(
  entry: AssessmentItem,
  grading: Grading | undefined,
  answer: AttemptAnswer = { kind: "mcq", optionId: "a" },
): FinalAttemptView {
  return { item: entry, answer, grading };
}

describe("final review budget", () => {
  it("scales with the node count inside the five to twenty minute bounds", () => {
    expect(finalBudgetSeconds(1)).toBe(300);
    expect(finalBudgetSeconds(3)).toBe(300);
    expect(finalBudgetSeconds(6)).toBe(540);
    expect(finalBudgetSeconds(20)).toBe(1200);
  });
});

describe("final review materialization", () => {
  it("keeps only required-node items and caps written answers at 300 words", () => {
    const review = materialize();
    expect(review.items.every((entry) => entry.conceptIds[0] !== "cpt_strand_3")).toBe(true);
    expect(review.budgetSeconds).toBe(300);
    expect(review.items.find((entry) => entry.type === "written")?.wordLimit).toBe(300);
    expect(review.items).toHaveLength(5);
  });

  it("refuses a set without a transfer item and names the gap", () => {
    const broken = proposal();
    broken.items = broken.items.filter((entry) => entry.capability !== "transfer");
    let caught: unknown;
    try {
      materializeFinalReview(broken, {
        sessionId: "ses_test",
        path,
        scope,
        model: "mock",
        createdAt: now,
        generateId: idFactory(),
      });
    } catch (error) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(FinalReviewError);
    expect((caught as FinalReviewError).detail).toMatch(/application or transfer/);
  });

  it("refuses a set with no written item", () => {
    const broken = proposal();
    broken.items = broken.items.filter((entry) => entry.type !== "written");
    expect(() =>
      materializeFinalReview(broken, {
        sessionId: "ses_test",
        path,
        scope,
        model: "mock",
        createdAt: now,
        generateId: idFactory(),
      }),
    ).toThrow(FinalReviewError);
  });
});

describe("final review pass rule", () => {
  const atTarget = item({ id: "itm_at" });

  it("passes a node only with a target-tier answer and an application", () => {
    const node = path.nodes[0]!;
    const onlyDirect = evaluateFinal(path, [attemptFor(atTarget, correct())]);
    expect(onlyDirect.outcomes[0]?.atTarget).toBe(true);
    expect(onlyDirect.outcomes[0]?.applied).toBe(false);
    expect(onlyDirect.passed).toBe(false);

    const both = evaluateFinal(path, [
      attemptFor(atTarget, correct()),
      attemptFor(
        item({ id: "itm_transfer", capability: "transfer" }),
        correct(),
      ),
      attemptFor(item({ id: "itm_beta", conceptIds: ["cpt_strand_2"], strandId: "strand_2", tier: 2 }), correct()),
      attemptFor(
        item({
          id: "itm_beta_transfer",
          conceptIds: ["cpt_strand_2"],
          strandId: "strand_2",
          tier: 3,
          capability: "transfer",
        }),
        correct(),
      ),
    ]);
    expect(both.passed).toBe(true);
    expect(both.reopenedNodeIds).toEqual([]);
  });

  it("reopens a node when the only application was wrong and keeps the distractor", () => {
    const result = evaluateFinal(path, [
      attemptFor(atTarget, correct()),
      attemptFor(item({ id: "itm_transfer", capability: "transfer" }), wrong(), {
        kind: "mcq",
        optionId: "b",
      }),
      attemptFor(
        item({ id: "itm_beta", conceptIds: ["cpt_strand_2"], strandId: "strand_2", tier: 2 }),
        correct(),
      ),
      attemptFor(
        item({
          id: "itm_beta_transfer",
          conceptIds: ["cpt_strand_2"],
          strandId: "strand_2",
          tier: 3,
          capability: "transfer",
        }),
        correct(),
      ),
    ]);
    expect(result.passed).toBe(false);
    expect(result.reopenedNodeIds).toEqual(["nod_1"]);
    expect(result.outcomes[0]?.misconceptions).toEqual(["Confuses velocity with position."]);
  });

  it("fails a node that has no items at all", () => {
    const result = evaluateFinal(path, []);
    expect(result.passed).toBe(false);
    expect(result.reopenedNodeIds).toEqual(["nod_1", "nod_2"]);
  });
});

describe("final review state", () => {
  function event(seq: number, type: string, payload: unknown, at = now): SessionEvent {
    return SessionEventSchema.parse({
      version: 1,
      id: `evt_${seq}`,
      sessionId: "ses_test",
      seq,
      at,
      type,
      payload,
    });
  }

  it("scopes the sequence to the latest package and applies written gradings", () => {
    const review = materialize();
    const first = review.items[0]!;
    const second = review.items[1]!;
    const events = [
      event(0, "final.package", { review }),
      event(1, "final.started", { budgetSeconds: review.budgetSeconds, plannedItemCount: 5 }),
      event(2, "final.item.answered", {
        item: first,
        attempt: {
          version: 1,
          id: "att_1",
          sessionId: "ses_test",
          itemId: first.id,
          conceptIds: first.conceptIds,
          capability: first.capability,
          tier: first.tier,
          startedAt: now,
          submittedAt: now,
          answer: { kind: "mcq", optionId: "a" },
          telemetry: {
            totalMs: 1000,
            selectionTrace: [],
            revisionCount: 0,
            rewriteCount: 0,
            skipped: false,
          },
        },
      }),
      event(3, "final.attempt.graded", { attemptId: "att_1", grading: correct() }),
    ];

    const record = readFinal(events);
    expect(record.attempts).toHaveLength(1);
    expect(record.attempts[0]?.grading?.status).toBe("correct");
    const snapshot = snapshotFinal(record, new Date(new Date(now).getTime() + 30_000));
    expect(snapshot.currentItem?.id).toBe(second.id);
    expect(snapshot.remainingSeconds).toBe(review.budgetSeconds - 30);
    expect(snapshot.finished).toBe(false);
  });

  it("starts a clean sequence when a new package is built", () => {
    const review = materialize();
    const events = [
      event(0, "final.package", { review }),
      event(1, "final.started", { budgetSeconds: review.budgetSeconds, plannedItemCount: 5 }),
      event(2, "final.completed", { passed: false, clearedNodeIds: [], reopenedNodeIds: ["nod_1"] }),
      event(3, "final.package", { review }),
    ];
    const record = readFinal(events);
    expect(record.completed).toBeNull();
    expect(record.attempts).toHaveLength(0);
    expect(record.startedAt).toBeNull();
  });
});
