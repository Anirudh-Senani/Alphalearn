import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

import { describe, expect, it } from "vitest";

import type {
  AssessmentItem,
  Attempt,
  Belief,
  Evidence,
  Profile,
  Scope,
  SessionEvent,
  SessionManifest,
} from "@/lib/domain/schemas";
import { buildAdvancedAnalysis } from "@/lib/memory/advanced";
import { deriveMemory, type MemorySession } from "@/lib/memory/derive";
import {
  LearnerBeliefRecordSchema,
  LearnerPatternSchema,
  type LearnerBeliefRecord,
  type LearnerPattern,
} from "@/lib/memory/schemas";
import { LearnerStore } from "@/lib/store/learner-store";

const scope: Scope = {
  version: 1,
  goal: "be able to predict how momentum changes a descent path",
  strands: [
    { id: "strand_1", label: "The update rule" },
    { id: "strand_2", label: "Why it helps" },
  ],
  prerequisites: [],
  verdict: "accepted",
  diagnosticBudgetSeconds: 900,
};

const misconception = "Confuses velocity with position.";

function manifest(
  id: string,
  overrides: Partial<SessionManifest> = {},
): SessionManifest {
  return {
    version: 1,
    id,
    title: `Session ${id}`,
    topic: "gradient descent with momentum",
    phase: "learn",
    status: "active",
    createdAt: "2026-12-01T10:00:00.000Z",
    updatedAt: "2026-12-01T11:00:00.000Z",
    lastActivityAt: "2026-12-01T11:00:00.000Z",
    memoryPolicy: { mode: "carry", persistSession: true },
    stats: { attempts: 0, gradedAttempts: 0, criticalNodesCleared: 0, criticalNodesTotal: 0 },
    ...overrides,
  };
}

function event(
  sessionId: string,
  seq: number,
  type: string,
  payload: unknown,
  at = "2026-12-01T11:00:00.000Z",
): SessionEvent {
  return {
    version: 1,
    id: `evt_${sessionId}_${seq}`,
    sessionId,
    seq,
    at,
    type,
    payload,
  } as unknown as SessionEvent;
}

function mcqItem(id: string, strandId: string): AssessmentItem {
  return {
    version: 1,
    id,
    conceptIds: [`cpt_${strandId}`],
    strandId,
    capability: "interpret",
    tier: 2,
    type: "mcq",
    prompt: "Which quantity carries across a step?",
    options: [
      { id: "a", label: "Previous velocity", misconception: "" },
      { id: "b", label: "Previous loss", misconception },
    ],
    correctOptionId: "a",
    rubric: [],
    sourceIds: [],
    expectedSeconds: 60,
  };
}

function wrongAttempt(id: string, item: AssessmentItem, at: string): Attempt {
  return {
    version: 1,
    id,
    sessionId: "ses_placeholder",
    itemId: item.id,
    conceptIds: item.conceptIds,
    capability: item.capability,
    tier: item.tier,
    startedAt: at,
    submittedAt: at,
    answer: { kind: "mcq", optionId: "b" },
    telemetry: { totalMs: 4000, selectionTrace: [], revisionCount: 0, rewriteCount: 0, skipped: false },
    grading: { status: "incorrect", score: 0, criterionScores: [], grader: "deterministic", gradedAt: at },
  };
}

function belief(
  id: string,
  status: Belief["status"],
  confidence: number,
  evidenceIds: string[],
  at: string,
): Belief {
  return {
    version: 1,
    id,
    conceptId: "cpt_strand_1",
    capability: "interpret",
    status,
    confidence,
    evidenceIds,
    updatedAt: at,
  };
}

function evidence(id: string, sessionId: string, attemptId: string, at: string): Evidence {
  return {
    version: 1,
    id,
    sessionId,
    conceptId: "cpt_strand_1",
    capability: "interpret",
    kind: "attempt",
    direction: "contradicts",
    strength: 0.5,
    summary: "Missed the update rule.",
    sourceAttemptId: attemptId,
    observedAt: at,
  };
}

function sessionWithProfile(input: {
  id: string;
  status?: SessionManifest["status"];
  carry?: boolean;
  profileBeliefs: Belief[];
  evidenceIds?: string[];
  attempt?: { item: AssessmentItem; attempt: Attempt; evidenceId: string };
  at?: string;
}): MemorySession {
  const at = input.at ?? "2026-12-01T11:00:00.000Z";
  const events: SessionEvent[] = [];
  let seq = 0;
  events.push(event(input.id, seq++, "scope.accepted", { scope }, at));
  if (input.attempt) {
    events.push(
      event(input.id, seq++, "evidence.recorded", {
        evidence: evidence(input.attempt.evidenceId, input.id, input.attempt.attempt.id, at),
      }, at),
    );
    events.push(
      event(input.id, seq++, "refresh.item.answered", {
        kind: "review",
        item: input.attempt.item,
        attempt: { ...input.attempt.attempt, sessionId: input.id },
      }, at),
    );
  }
  const profile: Profile = {
    version: 1,
    sessionId: input.id,
    generatedAt: at,
    beliefs: input.profileBeliefs,
    hypotheses: [],
    unknowns: [],
  };
  events.push(event(input.id, seq++, "profile.generated", { profile }, at));
  return {
    manifest: manifest(input.id, {
      status: input.status ?? "active",
      memoryPolicy:
        input.carry === false
          ? { mode: "fresh", persistSession: false }
          : { mode: "carry", persistSession: true },
      updatedAt: at,
      lastActivityAt: at,
    }),
    events,
  };
}

describe("deriveMemory", () => {
  it("derives beliefs only from persisted carry sessions", () => {
    const carried = sessionWithProfile({
      id: "ses_carry",
      status: "complete",
      profileBeliefs: [belief("blf_1", "fragile", 0.5, ["evd_1"], "2026-12-01T11:00:00.000Z")],
    });
    const fresh = sessionWithProfile({
      id: "ses_fresh",
      carry: false,
      profileBeliefs: [belief("blf_2", "gap", 0.3, ["evd_2"], "2026-12-01T11:00:00.000Z")],
    });
    const derived = deriveMemory([carried, fresh], "2026-12-02T00:00:00.000Z");

    expect(derived.memorySessions).toBe(1);
    expect(derived.completedSessions).toBe(1);
    expect(derived.beliefRecords).toHaveLength(1);
    expect(derived.beliefRecords[0]).toMatchObject({
      sessionId: "ses_carry",
      conceptId: "cpt_strand_1",
      conceptLabel: "The update rule",
      capability: "interpret",
      status: "fragile",
      confidence: 0.5,
    });
  });

  it("raises a labelled recurring misconception only after two sessions", () => {
    const build = (id: string, attemptId: string, evidenceId: string) => {
      const item = mcqItem(`itm_${id}`, "strand_1");
      const attempt = wrongAttempt(attemptId, item, "2026-12-01T11:00:00.000Z");
      return sessionWithProfile({
        id,
        profileBeliefs: [belief(`blf_${id}`, "gap", 0.3, [evidenceId], "2026-12-01T11:00:00.000Z")],
        attempt: { item, attempt, evidenceId },
      });
    };

    const one = deriveMemory([build("ses_one", "att_one", "evd_one")]);
    expect(one.patterns).toHaveLength(0);

    const two = deriveMemory([
      build("ses_one", "att_one", "evd_one"),
      build("ses_two", "att_two", "evd_two"),
    ]);
    const pattern = two.patterns.find((entry) => entry.kind === "recurring_misconception");
    expect(pattern).toMatchObject({
      label: "Recurring misconception",
      evidenceCount: 2,
      threshold: "At least 2 sessions and 2 evidence items",
    });
    expect(pattern?.sessionIds).toEqual(["ses_one", "ses_two"]);
    expect(pattern?.summary).toContain("2 sessions");
    expect(pattern?.summary).toContain("Confuses velocity with position");
  });

  it("surfaces a capability watch when the same skill stays weak across sessions", () => {
    const build = (id: string, status: "gap" | "fragile") =>
      sessionWithProfile({
        id,
        profileBeliefs: [
          belief(`blf_${id}`, status, 0.4, [`evd_${id}`], "2026-12-01T11:00:00.000Z"),
        ],
      });
    const derived = deriveMemory([
      build("ses_a", "gap"),
      build("ses_b", "fragile"),
    ]);
    const pattern = derived.patterns.find((entry) => entry.kind === "capability_weakness");
    expect(pattern?.label).toBe("Capability watch");
    expect(pattern?.sessionIds).toEqual(["ses_a", "ses_b"]);
    expect(pattern?.summary).toContain("Interpret");
  });

  it("detects a confidence shift only across three sessions and a 0.20 move", () => {
    const build = (id: string, day: string, status: Belief["status"], confidence: number) =>
      sessionWithProfile({
        id,
        at: day,
        profileBeliefs: [belief(`blf_${id}`, status, confidence, [`evd_${id}`], day)],
      });
    const two = deriveMemory([
      build("ses_1", "2026-12-01T11:00:00.000Z", "gap", 0.3),
      build("ses_2", "2026-12-02T11:00:00.000Z", "held", 0.8),
    ]);
    expect(two.patterns.some((entry) => entry.kind === "confidence_shift")).toBe(false);

    const three = deriveMemory([
      build("ses_1", "2026-12-01T11:00:00.000Z", "gap", 0.3),
      build("ses_2", "2026-12-02T11:00:00.000Z", "fragile", 0.5),
      build("ses_3", "2026-12-03T11:00:00.000Z", "held", 0.8),
    ]);
    const pattern = three.patterns.find((entry) => entry.kind === "confidence_shift");
    expect(pattern?.label).toBe("Confidence shift");
    expect(pattern?.summary).toContain("30%");
    expect(pattern?.summary).toContain("80%");
  });
});

describe("LearnerStore", () => {
  it("round-trips beliefs, patterns, preferences and advanced reports", async () => {
    const root = await mkdtemp(path.join(tmpdir(), "alphalearn-memory-"));
    try {
      const store = new LearnerStore(root);
      expect(await store.readPreferences()).toMatchObject({
        dismissedPatternIds: [],
        advancedThreshold: { sessions: 5, conceptHistories: 20 },
      });

      const record: LearnerBeliefRecord = LearnerBeliefRecordSchema.parse({
        version: 1,
        id: "lrn_abc",
        sessionId: "ses_test",
        sessionTitle: "Momentum",
        conceptId: "cpt_strand_1",
        conceptLabel: "The update rule",
        capability: "interpret",
        status: "held",
        confidence: 0.8,
        evidenceIds: ["evd_1"],
        recordedAt: "2026-12-01T11:00:00.000Z",
      });
      await store.writeBeliefs([record]);
      expect(await store.readBeliefs()).toEqual([record]);

      const pattern: LearnerPattern = LearnerPatternSchema.parse({
        version: 1,
        id: "pat_abc",
        kind: "capability_weakness",
        label: "Capability watch",
        summary: "Interpret has stayed fragile.",
        confidence: 0.5,
        evidenceCount: 2,
        sessionIds: ["ses_test"],
        evidenceIds: ["evd_1"],
        threshold: "At least 2 sessions and 2 evidence items",
        detectedAt: "2026-12-02T00:00:00.000Z",
      });
      await store.writePatterns([pattern]);
      expect(await store.readPatterns()).toEqual([pattern]);

      const advancedHypothesis = {
        id: "hyp_0123456789abcdef",
        summary: "Momentum appears to have consolidated.",
        confidence: 0.7,
        alternative: "Later questions may have been easier.",
        disambiguator: "Try a delayed transfer item.",
        citations: [{ sessionId: "ses_test", sessionTitle: "Momentum", evidenceIds: ["evd_test"] }],
      };
      await store.writeAdvanced(
        "adv_2026-12-02",
        "# Advanced analysis\n\nHypothesis.",
        [advancedHypothesis],
      );
      const advanced = await store.listAdvanced();
      expect(advanced).toHaveLength(1);
      expect(advanced[0]).toMatchObject({
        id: "adv_2026-12-02",
        markdown: "# Advanced analysis\n\nHypothesis.",
        hypotheses: [advancedHypothesis],
      });

      await store.writePreferences({
        version: 1,
        dismissedPatternIds: ["pat_abc"],
        confirmedAdvancedHypothesisIds: [advancedHypothesis.id],
        dismissedAdvancedHypothesisIds: [],
        advancedThreshold: { sessions: 4, conceptHistories: 12 },
      });
      expect((await store.readPreferences()).dismissedPatternIds).toEqual(["pat_abc"]);

      await store.reset();
      expect(await store.readBeliefs()).toEqual([]);
      expect(await store.listAdvanced()).toEqual([]);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
});

describe("advanced analysis", () => {
  it("builds cited hypotheses from cross-session evidence", () => {
    const sessions: MemorySession[] = [
      sessionWithProfile({
        id: "ses_1",
        status: "complete",
        at: "2026-12-01T11:00:00.000Z",
        profileBeliefs: [belief("blf_1", "gap", 0.3, ["evd_1"], "2026-12-01T11:00:00.000Z")],
      }),
      sessionWithProfile({
        id: "ses_2",
        status: "complete",
        at: "2026-12-10T11:00:00.000Z",
        profileBeliefs: [belief("blf_2", "held", 0.8, ["evd_2"], "2026-12-10T11:00:00.000Z")],
      }),
    ];
    const report = buildAdvancedAnalysis({
      sessions,
      completedSessions: 2,
      conceptHistories: 20,
      threshold: { sessions: 2, conceptHistories: 20 },
      generatedAt: "2026-12-11T00:00:00.000Z",
    });

    expect(report.hypotheses.length).toBeGreaterThan(0);
    const hypothesis = report.hypotheses[0]!;
    expect(hypothesis.id).toMatch(/^hyp_[a-f0-9]{16}$/);
    expect(hypothesis.summary).toContain("consolidated");
    expect(hypothesis.alternative.length).toBeGreaterThan(0);
    expect(hypothesis.disambiguator.length).toBeGreaterThan(0);
    expect(hypothesis.citations.map((citation) => citation.sessionId)).toEqual([
      "ses_1",
      "ses_2",
    ]);
    expect(report.markdown).toContain("# Advanced analysis");
    expect(report.markdown).toContain("Threshold: 2 / 2 completed sessions");
    expect(report.markdown).toContain("ses_1");
    expect(report.markdown).toContain("Alternative:");
  });
});
