import { describe, expect, it } from "vitest";

import type { IdPrefix } from "@/lib/domain/ids";
import {
  RefreshQuizSchema,
  type AttemptAnswer,
  type AssessmentItem,
  type Grading,
  type LearningPath,
  type PathNode,
  type Scope,
  type SessionEvent,
} from "@/lib/domain/schemas";
import { RefreshProposalSchema } from "@/lib/ai/refresh";
import { RefreshQuizError, materializeRefreshQuiz } from "@/lib/refresh/materialize";
import {
  applyRefreshToPath,
  outcomeForNodes,
  readRefresh,
  snapshotRefresh,
  type RefreshAttempt,
} from "@/lib/refresh/state";

const now = "2026-12-16T12:00:00.000Z";

const scope: Scope = {
  version: 1,
  goal: "predict how momentum changes a descent path",
  strands: [
    { id: "strand_1", label: "The update rule" },
    { id: "strand_2", label: "Why it helps" },
    { id: "strand_3", label: "Choosing beta" },
  ],
  prerequisites: [],
  verdict: "accepted",
  diagnosticBudgetSeconds: 900,
} as Scope;

function node(id: string, strandId: string, targetTier: number): PathNode {
  return {
    id,
    conceptId: `cpt_${strandId}`,
    label: scope.strands.find((strand) => strand.id === strandId)!.label,
    kind: "critical",
    status: "cleared",
    targetTier,
    reason: "The goal depends on it.",
    activityTypes: ["mcq"],
    requires: [],
  };
}

const nodes = [node("nod_1", "strand_1", 3), node("nod_2", "strand_2", 2)];

function idFactory() {
  let index = 0;
  return (prefix: IdPrefix) => `${prefix}_${++index}`;
}

function mcq(strandIds: string[], tier: number, prompt = "Pick the statement that holds.") {
  return {
    strandIds,
    capability: "interpret" as const,
    tier,
    type: "mcq" as const,
    prompt,
    options: [
      { label: "Right", misconception: "" },
      { label: "Wrong", misconception: "Confuses velocity with position." },
    ],
    correctIndex: 0,
    expectedSeconds: 60,
  };
}

function numeric(strandIds: string[], tier: number) {
  return {
    strandIds,
    capability: "compute" as const,
    tier,
    type: "numeric" as const,
    prompt: "With beta 0.8 and previous velocity 5, what is carried?",
    options: [],
    numericAnswer: 4,
    tolerance: 0.01,
    expectedSeconds: 90,
  };
}

function materialize(items: unknown[]) {
  return materializeRefreshQuiz(RefreshProposalSchema.parse({ items }), {
    kind: "warm_up",
    scope,
    nodes,
    model: "mock-model",
    createdAt: now,
    generateId: idFactory(),
  });
}

describe("materializeRefreshQuiz", () => {
  it("keeps only deterministic items and covers every cleared node", () => {
    const quiz = materialize([
      mcq(["strand_1"], 3),
      numeric(["strand_2"], 2),
      mcq(["strand_1"], 2),
      // A written item is outside the proposal schema; a high tier is refused.
      mcq(["strand_2"], 4),
    ]);

    expect(quiz.items).toHaveLength(3);
    expect(quiz.items.every((item) => item.type === "mcq" || item.type === "numeric")).toBe(true);
    expect(quiz.nodeIds).toEqual(["nod_1", "nod_2"]);
    expect(new Set(quiz.items.flatMap((item) => item.conceptIds))).toEqual(
      new Set(["cpt_strand_1", "cpt_strand_2"]),
    );
    expect(quiz.items[0]!.id).toBe("itm_1");
    expect(quiz.items[0]!.correctOptionId).toBe("a");
  });

  it("keeps the covered node labels on a review quiz and marks its kind", () => {
    const quiz = materializeRefreshQuiz(RefreshProposalSchema.parse({ items: [mcq(["strand_1"], 3), numeric(["strand_2"], 2), mcq(["strand_1", "strand_2"], 2)] }), {
      kind: "review",
      scope,
      nodes,
      model: "mock-model",
      createdAt: now,
      generateId: idFactory(),
    });
    expect(quiz.kind).toBe("review");
    expect(quiz.nodes).toEqual([
      { id: "nod_1", conceptId: "cpt_strand_1", label: "The update rule" },
      { id: "nod_2", conceptId: "cpt_strand_2", label: "Why it helps" },
    ]);
  });

  it("lets one item cover more than one cleared node", () => {
    const quiz = materialize([
      mcq(["strand_1", "strand_2"], 2, "A combined item."),
      mcq(["strand_1"], 2),
      mcq(["strand_2"], 2),
    ]);

    expect(quiz.items[0]!.conceptIds).toEqual(["cpt_strand_1", "cpt_strand_2"]);
    expect(quiz.items[0]!.tier).toBe(2);
  });

  it("refuses a set that misses a cleared node and reports the gap", () => {
    expect(() =>
      materialize([
        mcq(["strand_1"], 3),
        mcq(["strand_1"], 2),
        mcq(["strand_1"], 1),
      ]),
    ).toThrowError(RefreshQuizError);
    try {
      materialize([
        mcq(["strand_1"], 3),
        mcq(["strand_1"], 2),
        mcq(["strand_1"], 1),
      ]);
    } catch (error) {
      expect((error as RefreshQuizError).detail).toContain('"Why it helps" has no item');
    }
  });

  it("refuses fewer than three usable items", () => {
    expect(() =>
      materialize([
        mcq(["strand_1"], 3),
        mcq(["strand_2"], 2),
        mcq(["strand_2"], 4),
      ]),
    ).toThrowError(RefreshQuizError);
  });

  it("trims a long proposal to six items while keeping coverage", () => {
    const quiz = materialize([
      mcq(["strand_1"], 3),
      mcq(["strand_1"], 2),
      mcq(["strand_1"], 1),
      numeric(["strand_1"], 2),
      mcq(["strand_2"], 2),
      numeric(["strand_2"], 2),
      mcq(["strand_2"], 1),
    ]);

    expect(quiz.items).toHaveLength(6);
    expect(quiz.items.some((item) => item.conceptIds.includes("cpt_strand_1"))).toBe(true);
    expect(quiz.items.some((item) => item.conceptIds.includes("cpt_strand_2"))).toBe(true);
  });
});

function quizForTest() {
  return RefreshQuizSchema.parse({
    version: 1,
    kind: "warm_up",
    nodeIds: ["nod_1", "nod_2"],
    items: [
      {
        version: 1,
        id: "itm_1",
        conceptIds: ["cpt_strand_1"],
        strandId: "strand_1",
        capability: "interpret",
        tier: 2,
        type: "mcq",
        prompt: "First",
        options: [
          { id: "a", label: "Right" },
          { id: "b", label: "Wrong", misconception: "Confuses velocity." },
        ],
        correctOptionId: "a",
        rubric: [],
        sourceIds: [],
        expectedSeconds: 60,
      },
      {
        version: 1,
        id: "itm_2",
        conceptIds: ["cpt_strand_2"],
        strandId: "strand_2",
        capability: "compute",
        tier: 2,
        type: "numeric",
        prompt: "Second",
        options: [],
        numericAnswer: 4,
        tolerance: 0.01,
        rubric: [],
        sourceIds: [],
        expectedSeconds: 90,
      },
      {
        version: 1,
        id: "itm_3",
        conceptIds: ["cpt_strand_1"],
        strandId: "strand_1",
        capability: "predict",
        tier: 2,
        type: "mcq",
        prompt: "Third",
        options: [
          { id: "a", label: "Right" },
          { id: "b", label: "Wrong", misconception: "Confuses velocity." },
        ],
        correctOptionId: "a",
        rubric: [],
        sourceIds: [],
        expectedSeconds: 60,
      },
    ],
    createdAt: now,
    model: "mock-model",
  });
}

function attemptFor(item: AssessmentItem, correct: boolean): RefreshAttempt {
  const answer: AttemptAnswer =
    item.type === "mcq"
      ? { kind: "mcq", optionId: correct ? item.correctOptionId! : "b" }
      : { kind: "numeric", value: correct ? item.numericAnswer! : 0 };
  const grading: Grading = {
    status: correct ? "correct" : "incorrect",
    score: correct ? 1 : 0,
    criterionScores: [],
    grader: "deterministic",
    gradedAt: now,
  };
  return {
    item,
    attemptId: `att_${item.id}`,
    answer,
    grading,
    submittedAt: now,
  };
}

const path: LearningPath = {
  version: 1,
  sessionId: "ses_test",
  revision: 1,
  createdAt: now,
  updatedAt: now,
  nodes: [
    { ...nodes[0]!, status: "cleared" },
    { ...nodes[1]!, status: "cleared" },
  ],
};

describe("readRefresh and outcomeForNodes", () => {
  it("rebuilds the run, stops when skipped, and scores each node", () => {
    const quiz = quizForTest();
    const events: SessionEvent[] = [
      {
        version: 1,
        id: "evt_1",
        sessionId: "ses_test",
        seq: 0,
        at: now,
        type: "refresh.package",
        payload: { quiz },
      },
      {
        version: 1,
        id: "evt_2",
        sessionId: "ses_test",
        seq: 1,
        at: now,
        type: "refresh.item.answered",
        payload: { kind: "warm_up", item: quiz.items[0]!, attempt: attemptAsAttempt("att_1", quiz.items[0]!, true) },
      },
      {
        version: 1,
        id: "evt_3",
        sessionId: "ses_test",
        seq: 2,
        at: now,
        type: "refresh.item.answered",
        payload: { kind: "warm_up", item: quiz.items[1]!, attempt: attemptAsAttempt("att_2", quiz.items[1]!, false) },
      },
      {
        version: 1,
        id: "evt_4",
        sessionId: "ses_test",
        seq: 3,
        at: now,
        type: "refresh.item.answered",
        payload: { kind: "warm_up", item: quiz.items[2]!, attempt: attemptAsAttempt("att_3", quiz.items[2]!, true) },
      },
    ];

    const record = readRefresh(events);
    const run = record.latest!;
    expect(snapshotRefresh(run).active).toBe(false);

    const attempts = run.attempts.map((entry) => ({
      ...entry,
      grading: entry.grading ?? null,
    }));
    const outcome = outcomeForNodes(quiz, attempts, path);
    expect(outcome.needsRefreshNodeIds).toEqual(["nod_2"]);
    expect(outcome.refreshedNodeIds).toEqual(["nod_1"]);

    const next = applyRefreshToPath(path, outcome, "2026-12-17T00:00:00.000Z");
    expect(next?.nodes.find((entry) => entry.id === "nod_2")?.status).toBe("needs_refresh");
    expect(next?.nodes.find((entry) => entry.id === "nod_1")?.status).toBe("cleared");
    expect(next?.revision).toBe(2);
  });

  it("snapshots an active run item by item", () => {
    const quiz = quizForTest();
    const record = readRefresh([
      {
        version: 1,
        id: "evt_1",
        sessionId: "ses_test",
        seq: 0,
        at: now,
        type: "refresh.package",
        payload: { quiz },
      },
    ]);
    const snap = snapshotRefresh(record.latest);
    expect(snap.active).toBe(true);
    expect(snap.currentItem?.id).toBe("itm_1");
    expect(snap.index).toBe(0);
    expect(snap.total).toBe(3);
  });
});

function attemptAsAttempt(id: string, item: AssessmentItem, correct: boolean) {
  const attempt = attemptFor(item, correct);
  return {
    version: 1 as const,
    id,
    sessionId: "ses_test",
    itemId: item.id,
    conceptIds: item.conceptIds,
    capability: item.capability,
    tier: item.tier,
    startedAt: now,
    submittedAt: now,
    answer: attempt.answer,
    telemetry: {
      totalMs: 1000,
      selectionTrace: [],
      revisionCount: 0,
      rewriteCount: 0,
      skipped: false,
    },
    grading: attempt.grading ?? undefined,
  };
}
