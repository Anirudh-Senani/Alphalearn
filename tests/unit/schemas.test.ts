import { describe, expect, it } from "vitest";
import {
  AssessmentItemSchema,
  AssumptionSchema,
  AttemptSchema,
  ConceptEdgeSchema,
  ConceptSchema,
  LearningPathSchema,
  ScopeSchema,
  SessionEventSchema,
  SessionManifestSchema,
} from "@/lib/domain/schemas";

const now = "2026-12-15T10:00:00.000Z";

const manifest = {
  version: 1,
  id: "ses_momentum",
  title: "Gradient descent with momentum",
  topic: "gradient descent with momentum",
  phase: "scope",
  status: "active",
  createdAt: now,
  updatedAt: now,
  lastActivityAt: now,
  memoryPolicy: { mode: "carry", persistSession: true },
};

describe("session manifest", () => {
  it("accepts a new session and fills default stats", () => {
    const parsed = SessionManifestSchema.parse(manifest);
    expect(parsed.stats).toEqual({
      attempts: 0,
      gradedAttempts: 0,
      criticalNodesCleared: 0,
      criticalNodesTotal: 0,
    });
  });

  it("rejects an unknown phase", () => {
    const result = SessionManifestSchema.safeParse({ ...manifest, phase: "chat" });
    expect(result.success).toBe(false);
  });

  it("rejects ids with the wrong prefix", () => {
    const result = SessionManifestSchema.safeParse({ ...manifest, id: "cpt_x" });
    expect(result.success).toBe(false);
  });
});

describe("scope", () => {
  const scope = {
    version: 1,
    goal: "be able to implement momentum by hand and explain each term",
    strands: [{ id: "update", label: "The update rule" }],
    verdict: "accepted",
  };

  it("defaults the diagnostic budget to twenty minutes", () => {
    expect(ScopeSchema.parse(scope).diagnosticBudgetSeconds).toBe(1200);
  });

  it("clamps the diagnostic budget between five and thirty minutes", () => {
    expect(ScopeSchema.safeParse({ ...scope, diagnosticBudgetSeconds: 1800 }).success).toBe(true);
    expect(ScopeSchema.safeParse({ ...scope, diagnosticBudgetSeconds: 2400 }).success).toBe(false);
    expect(ScopeSchema.safeParse({ ...scope, diagnosticBudgetSeconds: 60 }).success).toBe(false);
  });

  it("requires at least one strand", () => {
    expect(ScopeSchema.safeParse({ ...scope, strands: [] }).success).toBe(false);
  });
});

describe("assessment", () => {
  const item = {
    version: 1,
    id: "itm_q1",
    conceptIds: ["cpt_momentum"],
    strandId: "update",
    capability: "predict",
    tier: 3,
    type: "mcq",
    prompt: "Which direction does velocity move when the gradient flips sign?",
    options: [
      { id: "a", label: "Opposite to the gradient" },
      { id: "b", label: "Always downward" },
    ],
    correctOptionId: "a",
  };

  it("accepts an item with misconception-free distractors", () => {
    expect(AssessmentItemSchema.parse(item).tier).toBe(3);
  });

  it("rejects a tier outside the supported ladder", () => {
    expect(AssessmentItemSchema.safeParse({ ...item, tier: 0 }).success).toBe(false);
    expect(AssessmentItemSchema.safeParse({ ...item, tier: 7 }).success).toBe(false);
  });

  it("records unanswered attempts with a grading status", () => {
    const attempt = AttemptSchema.parse({
      version: 1,
      id: "att_q1",
      sessionId: "ses_momentum",
      itemId: "itm_q1",
      conceptIds: ["cpt_momentum"],
      capability: "predict",
      tier: 3,
      startedAt: now,
      answer: { kind: "unanswered" },
      telemetry: { totalMs: 9000, skipped: true },
      grading: { status: "unanswered", score: 0, grader: "deterministic", gradedAt: now },
    });
    expect(attempt.telemetry.selectionTrace).toEqual([]);
    expect(attempt.grading?.status).toBe("unanswered");
  });

  it("rejects a score above one", () => {
    expect(
      AttemptSchema.safeParse({
        version: 1,
        id: "att_q1",
        sessionId: "ses_momentum",
        itemId: "itm_q1",
        conceptIds: ["cpt_momentum"],
        capability: "predict",
        tier: 3,
        startedAt: now,
        answer: { kind: "written", text: "because" },
        telemetry: { totalMs: 1000 },
        grading: { status: "correct", score: 1.5, grader: "human", gradedAt: now },
      }).success,
    ).toBe(false);
  });
});

describe("assumptions", () => {
  it("requires at least two evidence chips", () => {
    const base = {
      version: 1,
      id: "asm_1",
      sessionId: "ses_momentum",
      statement: "Momentum looks like an extra learning-rate multiplier.",
      metacognitiveQuestion: "Is that what is happening?",
      evidenceIds: ["evd_1"],
      alternatives: ["A different valid reading of the item."],
      createdAt: now,
    };
    expect(AssumptionSchema.safeParse(base).success).toBe(false);
    expect(
      AssumptionSchema.safeParse({ ...base, evidenceIds: ["evd_1", "evd_2"] }).success,
    ).toBe(true);
  });
});

describe("path", () => {
  it("keeps critical and optional nodes in one validated list", () => {
    const path = LearningPathSchema.parse({
      version: 1,
      sessionId: "ses_momentum",
      revision: 0,
      createdAt: now,
      updatedAt: now,
      nodes: [
        {
          id: "nod_update",
          conceptId: "cpt_momentum",
          label: "Momentum update",
          kind: "critical",
          status: "current",
          targetTier: 4,
          reason: "The goal is to implement the update by hand.",
        },
        {
          id: "nod_nag",
          conceptId: "cpt_nesterov",
          label: "Nesterov momentum",
          kind: "optional",
          status: "locked",
          targetTier: 3,
          reason: "Enrichment only.",
        },
      ],
    });
    expect(path.nodes.map((node) => node.kind)).toEqual(["critical", "optional"]);
  });
});

describe("knowledge", () => {
  it("records concept provenance and edge kinds", () => {
    const concept = ConceptSchema.parse({
      version: 1,
      id: "cpt_momentum",
      name: "Momentum",
      statement: "A velocity term that persists across steps.",
      createdAt: now,
    });
    expect(concept.aliases).toEqual([]);

    const edge = ConceptEdgeSchema.parse({
      version: 1,
      id: "edg_chain",
      from: "cpt_chain_rule",
      to: "cpt_momentum",
      kind: "prerequisite",
    });
    expect(edge.kind).toBe("prerequisite");
  });
});

describe("events", () => {
  const base = {
    version: 1,
    id: "evt_1",
    sessionId: "ses_momentum",
    seq: 0,
    at: now,
  };

  it("discriminates event payloads by type", () => {
    const event = SessionEventSchema.parse({
      ...base,
      type: "diagnostic.started",
      payload: { blueprintId: "bp_1", budgetSeconds: 900, plannedItemCount: 18 },
    });
    if (event.type !== "diagnostic.started") throw new Error("unexpected event type");
    expect(event.payload.budgetSeconds).toBe(900);
  });

  it("rejects a mismatched payload", () => {
    expect(
      SessionEventSchema.safeParse({
        ...base,
        type: "diagnostic.started",
        payload: { blueprintId: "bp_1" },
      }).success,
    ).toBe(false);
  });

  it("requires an assumption answer to reference its id", () => {
    expect(
      SessionEventSchema.safeParse({
        ...base,
        type: "assumption.answered",
        payload: { response: "right" },
      }).success,
    ).toBe(false);
  });
});
