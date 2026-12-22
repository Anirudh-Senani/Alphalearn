import { describe, expect, it } from "vitest";

import {
  LessonProposalSchema,
  materializeLesson,
  type LessonProposal,
} from "@/lib/ai/lesson";
import {
  SessionEventSchema,
  type Attempt,
  type AssessmentItem,
  type LessonPackage,
  type PathNode,
  type Scope,
  type SessionEvent,
} from "@/lib/domain/schemas";
import type { IdPrefix } from "@/lib/domain/ids";
import {
  missSummaries,
  readLesson,
  snapshotLesson,
} from "@/lib/lesson/state";
import { publicLessonCheck, toLessonView } from "@/lib/lesson/view";
import { materializeBlueprint } from "@/lib/diagnostic/blueprint";
import { inferProfile } from "@/lib/profile/infer";

const now = "2026-12-16T11:00:00.000Z";

const node: PathNode = {
  id: "nod_1",
  conceptId: "cpt_strand_1",
  label: "The update rule",
  kind: "critical",
  status: "current",
  targetTier: 3,
  reason: "The goal depends on it.",
  activityTypes: ["mcq", "numeric"],
  requires: [],
};

const scope: Scope = {
  version: 1,
  goal: "be able to predict how momentum changes a descent path",
  strands: [
    { id: "strand_1", label: "The update rule" },
    { id: "strand_2", label: "Choosing beta" },
    { id: "strand_3", label: "Why it helps" },
  ],
  prerequisites: ["gradients"],
  verdict: "accepted",
  diagnosticBudgetSeconds: 900,
} as Scope;

function idFactory() {
  let index = 0;
  return (prefix: IdPrefix) => `${prefix}_${++index}`;
}

function proposal(): LessonProposal {
  return LessonProposalSchema.parse({
    reading: {
      title: "Velocity carries across steps",
      paragraphs: [
        "Momentum keeps a running velocity and adds a fraction of the previous velocity to each update.",
        "The coefficient controls how much of the old direction survives a new gradient.",
      ],
      keyPoints: [
        "Momentum is a running average of past gradients.",
        "A larger coefficient remembers more of the previous direction.",
      ],
      equations: [
        {
          title: "Velocity update",
          expression: "v_t = beta * v_{t-1} + lr * grad",
          latex: "v_t = \\beta v_{t-1} + \\eta \\nabla L",
          steps: [
            {
              expression: "v_t = beta * v_{t-1}",
              latex: "v_t = \\beta v_{t-1}",
              note: "Carry a fraction beta of the previous velocity.",
            },
            {
              expression: "v_t = beta * v_{t-1} + lr * grad",
              latex: "v_t = \\beta v_{t-1} + \\eta \\nabla L",
              note: "Add the new gradient step.",
            },
          ],
          variables: [
            { symbol: "beta", latex: "\\beta", meaning: "How much of the old direction survives." },
            { symbol: "lr", latex: "\\eta", meaning: "Learning rate." },
          ],
        },
      ],
      keyTerms: [
        { term: "velocity", meaning: "A running average of past gradients." },
        { term: "coefficient", meaning: "How much old direction is kept." },
      ],
    },
    checks: [
      {
        type: "mcq",
        capability: "interpret",
        prompt: "Which quantity does momentum carry from one step to the next?",
        options: [
          { label: "The previous velocity" },
          { label: "The previous loss", misconception: "Confuses loss with velocity." },
          { label: "The learning rate", misconception: "Treats a setting as state." },
        ],
        correctIndex: 1,
        explanation: "Momentum adds a fraction of the previous velocity, not the loss.",
      },
      {
        type: "numeric",
        capability: "compute",
        prompt: "With beta 0.9 and a previous velocity of 10, what is the carried term?",
        answer: 9,
        explanation: "The carried term is beta times the previous velocity.",
      },
    ],
    repair: "Separate the state (velocity) from the settings (beta, learning rate).",
  });
}

function lessonPackage(): LessonPackage {
  return materializeLesson(proposal(), {
    node,
    model: "mock",
    now,
    generateId: idFactory(),
  });
}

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

function attemptFor(item: AssessmentItem, correct: boolean, at = now): Attempt {
  return {
    version: 1,
    id: `att_${item.id}`,
    sessionId: "ses_test",
    itemId: item.id,
    conceptIds: item.conceptIds,
    capability: item.capability,
    tier: item.tier,
    startedAt: at,
    submittedAt: at,
    answer:
      item.type === "mcq"
        ? { kind: "mcq", optionId: correct ? item.correctOptionId! : item.options[1]!.id }
        : { kind: "numeric", value: correct ? item.numericAnswer! : item.numericAnswer! + 1 },
    telemetry: {
      totalMs: 20_000,
      selectionTrace: [],
      revisionCount: 0,
      rewriteCount: 0,
      skipped: false,
    },
    grading: {
      status: correct ? "correct" : "incorrect",
      score: correct ? 1 : 0,
      rationale: correct ? "Right." : "Not this one.",
      criterionScores: [],
      grader: "deterministic",
      gradedAt: at,
    },
  };
}

describe("lesson materialization", () => {
  it("assigns ids, keeps the answer key and maps the strand from the concept", () => {
    const lesson = lessonPackage();
    expect(lesson.checks).toHaveLength(2);
    const mcq = lesson.checks[0]!.item;
    expect(mcq.id).toMatch(/^itm_/);
    expect(mcq.strandId).toBe("strand_1");
    expect(mcq.conceptIds).toEqual(["cpt_strand_1"]);
    expect(mcq.tier).toBe(3);
    expect(mcq.correctOptionId).toBe("opt_2");
    expect(mcq.options[1]!.misconception).toBe("Confuses loss with velocity.");

    const numeric = lesson.checks[1]!.item;
    expect(numeric.type).toBe("numeric");
    expect(numeric.tier).toBe(4);
    expect(numeric.numericAnswer).toBe(9);
    expect(numeric.tolerance).toBeGreaterThan(0);
    expect(lesson.challenge).toEqual({ tier: 3, baseTier: 3, reason: null });
    expect(lesson.reading.equations).toHaveLength(1);
    expect(lesson.reading.keyTerms[0]!.term).toBe("velocity");
  });

  it("refuses a correct index that names no option", () => {
    const broken = proposal();
    broken.checks[0] = { ...broken.checks[0]!, correctIndex: 9 } as never;
    expect(() =>
      materializeLesson(broken, { node, model: "mock", now, generateId: idFactory() }),
    ).toThrow(/does not exist/);
  });

  it("strips answer keys and explanations from the public check", () => {
    const view = publicLessonCheck(lessonPackage().checks[0]!.item);
    expect(view?.options).toEqual([
      { id: "opt_1", label: "The previous velocity" },
      { id: "opt_2", label: "The previous loss" },
      { id: "opt_3", label: "The learning rate" },
    ]);
    expect(JSON.stringify(view)).not.toContain("correctOptionId");
    expect(JSON.stringify(view)).not.toContain("explanation");
  });
});

describe("lesson state", () => {
  it("moves to the next check after a miss and exposes the repair", () => {
    const lesson = lessonPackage();
    const events = [
      event(0, "lesson.step.started", { nodeId: node.id }),
      event(1, "lesson.package", { nodeId: node.id, lesson }),
      event(2, "lesson.check.answered", {
        nodeId: node.id,
        check: lesson.checks[0],
        attempt: attemptFor(lesson.checks[0]!.item, false),
      }),
    ];

    const snapshot = snapshotLesson(readLesson(events, node.id));
    expect(snapshot.currentIndex).toBe(1);
    expect(snapshot.currentCheck?.id).toBe(lesson.checks[1]!.item.id);
    expect(snapshot.needsFreshChecks).toBe(false);
    expect(snapshot.misses).toBe(1);
    expect(snapshot.lastFeedback?.correct).toBe(false);
    expect(snapshot.lastFeedback?.explanation).toContain("previous velocity");
  });

  it("does not mark the node solved after one correct check", () => {
    const lesson = lessonPackage();
    const events = [
      event(0, "lesson.package", { nodeId: node.id, lesson }),
      event(1, "lesson.check.answered", {
        nodeId: node.id,
        check: lesson.checks[0],
        attempt: attemptFor(lesson.checks[0]!.item, true),
      }),
    ];
    const snapshot = snapshotLesson(readLesson(events, node.id));
    expect(snapshot.solved).toBe(false);
    expect(snapshot.correctCount).toBe(1);
    expect(snapshot.answeredCount).toBe(1);
    expect(snapshot.currentCheck?.id).toBe(lesson.checks[1]!.item.id);
    expect(snapshot.lastFeedback?.correct).toBe(true);
  });

  it("marks the node solved only when every check is right", () => {
    const lesson = lessonPackage();
    const events = [
      event(0, "lesson.package", { nodeId: node.id, lesson }),
      event(1, "lesson.check.answered", {
        nodeId: node.id,
        check: lesson.checks[0],
        attempt: attemptFor(lesson.checks[0]!.item, true),
      }),
      event(2, "lesson.check.answered", {
        nodeId: node.id,
        check: lesson.checks[1],
        attempt: attemptFor(lesson.checks[1]!.item, true),
      }),
    ];
    const snapshot = snapshotLesson(readLesson(events, node.id));
    expect(snapshot.solved).toBe(true);
    expect(snapshot.packageMisses).toBe(0);
    expect(snapshot.currentCheck).toBeNull();
  });

  it("still asks for fresh checks when one check was right and one missed", () => {
    const lesson = lessonPackage();
    const events = [
      event(0, "lesson.package", { nodeId: node.id, lesson }),
      event(1, "lesson.check.answered", {
        nodeId: node.id,
        check: lesson.checks[0],
        attempt: attemptFor(lesson.checks[0]!.item, true),
      }),
      event(2, "lesson.check.answered", {
        nodeId: node.id,
        check: lesson.checks[1],
        attempt: attemptFor(lesson.checks[1]!.item, false),
      }),
    ];
    const snapshot = snapshotLesson(readLesson(events, node.id));
    expect(snapshot.solved).toBe(false);
    expect(snapshot.packageMisses).toBe(1);
    expect(snapshot.needsFreshChecks).toBe(true);
    expect(snapshot.currentCheck).toBeNull();
  });

  it("asks for fresh checks once every check in the package is used", () => {
    const lesson = lessonPackage();
    const events = [
      event(0, "lesson.package", { nodeId: node.id, lesson }),
      event(1, "lesson.check.answered", {
        nodeId: node.id,
        check: lesson.checks[0],
        attempt: attemptFor(lesson.checks[0]!.item, false),
      }),
      event(2, "lesson.check.answered", {
        nodeId: node.id,
        check: lesson.checks[1],
        attempt: attemptFor(lesson.checks[1]!.item, false),
      }),
    ];
    const snapshot = snapshotLesson(readLesson(events, node.id));
    expect(snapshot.needsFreshChecks).toBe(true);
    expect(snapshot.currentCheck).toBeNull();
    expect(snapshot.misses).toBe(2);
  });

  it("counts a rebuilt package from its own start", () => {
    const first = lessonPackage();
    const later = "2026-12-16T11:30:00.000Z";
    const second = materializeLesson(proposal(), {
      node,
      model: "mock",
      now: later,
      generateId: idFactory(),
    });
    const events = [
      event(0, "lesson.package", { nodeId: node.id, lesson: first }),
      event(1, "lesson.check.answered", {
        nodeId: node.id,
        check: first.checks[0],
        attempt: attemptFor(first.checks[0]!.item, false),
      }),
      event(2, "lesson.package", { nodeId: node.id, lesson: second }, later),
      event(3, "lesson.check.answered", {
        nodeId: node.id,
        check: second.checks[0],
        attempt: attemptFor(second.checks[0]!.item, false, later),
      }),
    ];
    const snapshot = snapshotLesson(readLesson(events, node.id));
    expect(snapshot.currentIndex).toBe(1);
    expect(snapshot.needsFreshChecks).toBe(false);
    expect(snapshot.misses).toBe(2);
  });

  it("summarizes misses for a rebuilt package", () => {
    const lesson = lessonPackage();
    const events = [
      event(0, "lesson.package", { nodeId: node.id, lesson }),
      event(1, "lesson.check.answered", {
        nodeId: node.id,
        check: lesson.checks[0],
        attempt: attemptFor(lesson.checks[0]!.item, false),
      }),
    ];
    const summaries = missSummaries(readLesson(events, node.id));
    expect(summaries).toHaveLength(1);
    expect(summaries[0]).toContain("momentum carry");
  });

  it("builds a view without the answer key", () => {
    const lesson = lessonPackage();
    const snapshot = snapshotLesson(
      readLesson([event(0, "lesson.package", { nodeId: node.id, lesson })], node.id),
    );
    const view = toLessonView(snapshot);
    expect(view?.check?.id).toBe(lesson.checks[0]!.item.id);
    expect(view?.checkTotal).toBe(2);
    expect(view?.packageAt).toBe(lesson.createdAt);
    expect(JSON.stringify(view)).not.toContain("correctOptionId");
    expect(JSON.stringify(view)).not.toContain("numericAnswer");
  });
});

describe("profile with lesson evidence", () => {
  it("folds lesson checks into the same beliefs as the diagnostic", () => {
    const blueprint = materializeBlueprint(
      {
        items: Array.from({ length: 8 }, (_, index) => ({
          strandId: "strand_1",
          capability: "interpret" as const,
          tier: 2,
          type: "mcq" as const,
          prompt: `Diagnostic ${index}`,
          options: [
            { label: "Right" },
            { label: "Wrong", misconception: "Confuses velocity with position." },
          ],
          correctIndex: 0,
          rubric: [],
          expectedSeconds: 45,
        })),
      },
      { sessionId: "ses_test", scope, createdAt: now, generateId: idFactory() },
    );
    const diagnosticAttempt = attemptFor(blueprint.items[0]!, true);
    const lesson = lessonPackage();
    const lessonAttempt = attemptFor(lesson.checks[0]!.item, true);

    const result = inferProfile({
      sessionId: "ses_test",
      scope,
      blueprint,
      attempts: [diagnosticAttempt],
      evidence: [],
      extraItems: [lesson.checks[0]!.item],
      extraAttempts: [lessonAttempt],
      now,
      generateId: idFactory(),
    });

    const sources = new Set(result.newEvidence.map((entry) => entry.sourceAttemptId));
    expect(sources.has(diagnosticAttempt.id)).toBe(true);
    expect(sources.has(lessonAttempt.id)).toBe(true);
    const belief = result.profile.beliefs.find(
      (entry) => entry.conceptId === "cpt_strand_1" && entry.capability === "interpret",
    );
    expect(belief).toBeDefined();
    expect(belief!.evidenceIds.length).toBeGreaterThanOrEqual(2);
  });
});


describe("lesson reading highlights", () => {
  it("highlights key terms case-insensitively without touching the rest", async () => {
    const { highlightSegments, keyTermFor } = await import("@/lib/lesson/reading");
    const segments = highlightSegments(
      "Momentum keeps a running Velocity. velocity carries direction.",
      ["velocity", "momentum"],
    );
    expect(segments.map((segment) => segment.text).join("")).toBe(
      "Momentum keeps a running Velocity. velocity carries direction.",
    );
    expect(segments.filter((segment) => segment.highlight).map((segment) => segment.text)).toEqual([
      "Momentum",
      "Velocity",
      "velocity",
    ]);
    expect(
      keyTermFor("velocity", [{ term: "Velocity", meaning: "Running average." }])?.meaning,
    ).toBe("Running average.");
  });
});

describe("adaptive lesson challenge", () => {
  it("raises the next lesson after a clean sweep and eases it after a repair", async () => {
    const { challengeForNode } = await import("@/lib/lesson/adaptive");
    const { lessonCheckTier } = await import("@/lib/ai/lesson");
    const lesson = lessonPackage();
    const otherNode: PathNode = { ...node, id: "nod_2", label: "Why it helps" };
    const path = {
      version: 1 as const,
      id: "pth_1",
      sessionId: "ses_test",
      scopeId: "scope",
      revision: 1,
      goal: "be able to predict momentum",
      nodes: [{ ...node, status: "cleared" as const }, otherNode],
      edges: [],
      createdAt: now,
      updatedAt: now,
    };
    const cleanEvents = [
      event(0, "lesson.package", { nodeId: node.id, lesson }),
      event(1, "lesson.check.answered", {
        nodeId: node.id,
        check: lesson.checks[0],
        attempt: attemptFor(lesson.checks[0]!.item, true),
      }),
      event(2, "lesson.check.answered", {
        nodeId: node.id,
        check: lesson.checks[1],
        attempt: attemptFor(lesson.checks[1]!.item, true),
      }),
      event(3, "lesson.step.completed", { nodeId: node.id, evidenceIds: [] }),
    ];
    const raised = challengeForNode(otherNode, path, cleanEvents);
    expect(raised.tier).toBe(4);
    expect(raised.reason).toContain("Clean sweep");

    const repairedAt = "2026-12-16T11:30:00.000Z";
    const fresh = materializeLesson(proposal(), {
      node: { ...node, status: "cleared" },
      model: "mock",
      now: repairedAt,
      generateId: idFactory(),
    });
    const repairedEvents = [
      event(0, "lesson.package", { nodeId: node.id, lesson }),
      event(1, "lesson.check.answered", {
        nodeId: node.id,
        check: lesson.checks[0],
        attempt: attemptFor(lesson.checks[0]!.item, true),
      }),
      event(2, "lesson.check.answered", {
        nodeId: node.id,
        check: lesson.checks[1],
        attempt: attemptFor(lesson.checks[1]!.item, false),
      }),
      event(3, "lesson.package", { nodeId: node.id, lesson: fresh }, repairedAt),
      event(4, "lesson.check.answered", {
        nodeId: node.id,
        check: fresh.checks[0],
        attempt: attemptFor(fresh.checks[0]!.item, true, "2026-12-16T11:31:00.000Z"),
      }, "2026-12-16T11:31:00.000Z"),
      event(5, "lesson.check.answered", {
        nodeId: node.id,
        check: fresh.checks[1],
        attempt: attemptFor(fresh.checks[1]!.item, true, "2026-12-16T11:32:00.000Z"),
      }, "2026-12-16T11:32:00.000Z"),
      event(6, "lesson.step.completed", { nodeId: node.id, evidenceIds: [] }),
    ];
    const eased = challengeForNode(otherNode, path, repairedEvents);
    expect(eased.tier).toBe(2);
    expect(eased.reason).toContain("needed a repair");

    expect(lessonCheckTier(0, 3, 3)).toBe(2);
    expect(lessonCheckTier(1, 3, 3)).toBe(3);
    expect(lessonCheckTier(2, 3, 3)).toBe(4);
  });
});
