import { describe, expect, it } from "vitest";

import { materializeBlueprint, type BlueprintProposal } from "@/lib/diagnostic/blueprint";
import type { IdPrefix } from "@/lib/domain/ids";
import {
  SessionEventSchema,
  type Attempt,
  type Evidence,
  type Scope,
  type SessionEvent,
} from "@/lib/domain/schemas";
import {
  assumptionFromProfile,
  evidenceFromAssumption,
} from "@/lib/profile/assumption";
import { evidenceFromAttempts, inferProfile } from "@/lib/profile/infer";
import { answeredAssumption, readProfile } from "@/lib/profile/state";

const now = "2026-12-15T12:00:00.000Z";

const scope: Scope = {
  version: 1,
  goal: "predict how momentum changes a descent path",
  strands: [
    { id: "strand_1", label: "The update rule" },
    { id: "strand_2", label: "Choosing beta" },
  ],
  prerequisites: ["gradients"],
  verdict: "accepted",
  diagnosticBudgetSeconds: 900,
} as Scope;

function idFactory() {
  let index = 0;
  return (prefix: IdPrefix) => `${prefix}_${++index}`;
}

function mcq(strandId: string, tier: number, prompt = "Pick one.") {
  return {
    strandId,
    capability: "interpret" as const,
    tier,
    type: "mcq" as const,
    prompt,
    options: [
      { label: "Right" },
      { label: "Wrong", misconception: "Confuses velocity with position." },
      { label: "Other", misconception: "Ignores damping." },
    ],
    correctIndex: 0,
    rubric: [],
    expectedSeconds: 45,
  };
}

function proposal(): BlueprintProposal {
  return {
    items: [
      mcq("strand_1", 1),
      mcq("strand_1", 2),
      mcq("strand_1", 3),
      mcq("strand_1", 4),
      mcq("strand_2", 1),
      mcq("strand_2", 2),
      mcq("strand_2", 3),
      mcq("strand_2", 4),
      mcq("strand_2", 2, "A second tier-two item."),
    ],
  } as BlueprintProposal;
}

const blueprint = materializeBlueprint(proposal(), {
  sessionId: "ses_test",
  scope,
  createdAt: now,
  generateId: idFactory(),
});

function attemptFor(
  itemIndex: number,
  correct: boolean,
  overrides: Partial<Attempt> = {},
): Attempt {
  const item = blueprint.items[itemIndex]!;
  const optionId = correct ? "a" : "b";
  return {
    version: 1,
    id: `att_${itemIndex}`,
    sessionId: "ses_test",
    itemId: item.id,
    conceptIds: item.conceptIds,
    capability: item.capability,
    tier: item.tier,
    startedAt: now,
    submittedAt: now,
    answer: { kind: "mcq", optionId },
    telemetry: {
      totalMs: 30_000,
      selectionTrace: [{ optionId, atMs: 5_000 }],
      revisionCount: 0,
      rewriteCount: 0,
      skipped: false,
    },
    grading: {
      status: correct ? "correct" : "incorrect",
      score: correct ? 1 : 0,
      grader: "deterministic",
      gradedAt: now,
      criterionScores: [],
    },
    ...overrides,
  };
}

describe("evidence from attempts", () => {
  it("records graded answers and skips unanswered or ungraded ones", () => {
    const skipped = attemptFor(2, false, {
      answer: { kind: "unanswered" },
      telemetry: { ...attemptFor(2, false).telemetry, skipped: true },
      grading: undefined,
    });
    const ungraded = attemptFor(3, false, {
      grading: {
        status: "ungraded",
        score: 0,
        grader: "unavailable",
        gradedAt: now,
        criterionScores: [],
      },
    });

    const evidence = evidenceFromAttempts({
      blueprint,
      scope,
      attempts: [attemptFor(0, true), skipped, ungraded],
      existing: [],
      now,
      generateId: idFactory(),
    });

    expect(evidence).toHaveLength(1);
    expect(evidence[0]).toMatchObject({ direction: "supports", kind: "attempt" });
    expect(evidence[0]!.sourceAttemptId).toBe("att_0");
  });

  it("records the misconception named by the chosen distractor", () => {
    const evidence = evidenceFromAttempts({
      blueprint,
      scope,
      attempts: [attemptFor(0, false)],
      existing: [],
      now,
      generateId: idFactory(),
    });
    expect(evidence[0]!.direction).toBe("contradicts");
    expect(evidence[0]!.summary).toContain("Confuses velocity with position");
  });
});

function setup() {
  const attempts = [attemptFor(0, true), attemptFor(1, false)];
  const result = inferProfile({
    sessionId: "ses_test",
    scope,
    blueprint,
    attempts,
    evidence: [],
    now,
    generateId: idFactory(),
  });
  return { attempts, ...result };
}

describe("profile inference", () => {
  it("holds a belief at high tier and reports a clean gap at another", () => {
    const attempts = [
      attemptFor(0, true),
      attemptFor(2, true),
      attemptFor(3, true),
      attemptFor(4, false),
      attemptFor(5, false),
    ];
    const { profile, newEvidence } = inferProfile({
      sessionId: "ses_test",
      scope,
      blueprint,
      attempts,
      evidence: [],
      now,
      generateId: idFactory(),
    });

    expect(newEvidence).toHaveLength(5);
    const update = profile.beliefs.find((belief) => belief.conceptId === "cpt_strand_1");
    const beta = profile.beliefs.find((belief) => belief.conceptId === "cpt_strand_2");
    expect(update?.status).toBe("held");
    expect(beta?.status).toBe("gap");
  });

  it("reports conflicting same-tier evidence as a hypothesis, not a label", () => {
    const attempts = [attemptFor(5, true), attemptFor(8, false)];
    const { profile } = inferProfile({
      sessionId: "ses_test",
      scope,
      blueprint,
      attempts,
      evidence: [],
      now,
      generateId: idFactory(),
    });

    const betaBelief = profile.beliefs.find((belief) => belief.conceptId === "cpt_strand_2");
    expect(betaBelief?.status).toBe("conflict");
    const hypothesis = profile.hypotheses.find(
      (entry) => entry.kind === "inconsistent_evidence",
    );
    expect(hypothesis).toBeDefined();
    expect(hypothesis!.alternatives.length).toBeGreaterThanOrEqual(2);
    expect(hypothesis!.disambiguator).toMatch(/fresh items/i);
  });

  it("lists capabilities that were never probed", () => {
    const { profile } = inferProfile({
      sessionId: "ses_test",
      scope,
      blueprint,
      attempts: [attemptFor(0, true)],
      evidence: [],
      now,
      generateId: idFactory(),
    });
    expect(profile.unknowns.join(" ")).toContain("Not yet probed");
    expect(profile.unknowns.join(" ")).toContain("The update rule");
  });
});

describe("assumption checkpoint", () => {
  it("builds a checkpoint from the strongest hypothesis and its evidence", () => {
    const { attempts, profile, newEvidence } = setup();
    const assumption = assumptionFromProfile({
      sessionId: "ses_test",
      scope,
      profile,
      evidence: newEvidence,
      attempts,
      blueprint,
      now,
      generateId: idFactory(),
    });

    expect(assumption).not.toBeNull();
    expect(assumption!.statement).toContain("The update rule");
    expect(assumption!.evidenceIds.length).toBeGreaterThanOrEqual(2);
    expect(assumption!.alternatives.length).toBeGreaterThanOrEqual(1);
    expect(assumption!.metacognitiveQuestion.length).toBeGreaterThan(10);
  });

  it("asks about a changed selection when a trace shows one", () => {
    const changed = attemptFor(1, false, {
      telemetry: {
        totalMs: 44_000,
        selectionTrace: [
          { optionId: "a", atMs: 4_000 },
          { optionId: "b", atMs: 12_000 },
        ],
        revisionCount: 1,
        rewriteCount: 0,
        skipped: false,
      },
    });
    const result = inferProfile({
      sessionId: "ses_test",
      scope,
      blueprint,
      attempts: [attemptFor(0, true), changed],
      evidence: [],
      now,
      generateId: idFactory(),
    });
    const assumption = assumptionFromProfile({
      sessionId: "ses_test",
      scope,
      profile: result.profile,
      evidence: result.newEvidence,
      attempts: [attemptFor(0, true), changed],
      blueprint,
      now,
      generateId: idFactory(),
    });
    expect(assumption!.metacognitiveQuestion).toContain("What changed your mind?");
    expect(assumption!.metacognitiveQuestion).toContain("Right");
  });

  it("turns a correction into learner-reported evidence once", () => {
    const { attempts, profile, newEvidence } = setup();
    const assumption = assumptionFromProfile({
      sessionId: "ses_test",
      scope,
      profile,
      evidence: newEvidence,
      attempts,
      blueprint,
      now,
      generateId: idFactory(),
    })!;

    const evidence = evidenceFromAssumption({
      assumption,
      response: "wrong",
      responseText: "I was thinking about the gradient, not the velocity.",
      conceptId: "cpt_strand_1",
      capability: "interpret",
      existing: newEvidence,
      now,
      generateId: idFactory(),
    });

    expect(evidence).toMatchObject({
      kind: "assumption_correction",
      direction: "contradicts",
      sourceAssumptionId: assumption.id,
    });
    expect(evidence!.summary).toContain("velocity");

    const again = evidenceFromAssumption({
      assumption,
      response: "wrong",
      conceptId: "cpt_strand_1",
      capability: "interpret",
      existing: [...newEvidence, evidence!],
      now,
      generateId: idFactory(),
    });
    expect(again).toBeNull();
  });

  it("records a skip without producing evidence", () => {
    const { attempts, profile, newEvidence } = setup();
    const assumption = assumptionFromProfile({
      sessionId: "ses_test",
      scope,
      profile,
      evidence: newEvidence,
      attempts,
      blueprint,
      now,
      generateId: idFactory(),
    })!;
    expect(
      evidenceFromAssumption({
        assumption,
        response: "skipped",
        conceptId: "cpt_strand_1",
        capability: "interpret",
        existing: newEvidence,
        now,
        generateId: idFactory(),
      }),
    ).toBeNull();
  });
});

function event(seq: number, type: string, payload: unknown): SessionEvent {
  return SessionEventSchema.parse({
    version: 1,
    id: `evt_${seq}`,
    sessionId: "ses_test",
    seq,
    at: new Date(Date.UTC(2026, 11, 15, 12, 0, seq)).toISOString(),
    type,
    payload,
  });
}

describe("profile state", () => {
  it("reconstructs the latest profile and settles an assumption", () => {
    const { attempts, profile, newEvidence } = setup();
    const assumption = assumptionFromProfile({
      sessionId: "ses_test",
      scope,
      profile,
      evidence: newEvidence,
      attempts,
      blueprint,
      now,
      generateId: idFactory(),
    })!;

    const events: SessionEvent[] = [
      ...newEvidence.map((evidence: Evidence, index) =>
        event(index, "evidence.recorded", { evidence }),
      ),
      event(20, "profile.generated", { profile }),
      event(21, "assumption.presented", { assumption }),
    ];

    const before = readProfile(events);
    expect(before.openAssumption?.id).toBe(assumption.id);
    expect(answeredAssumption(before)).toBeNull();

    const after = readProfile([
      ...events,
      event(22, "assumption.answered", {
        assumptionId: assumption.id,
        response: "partly",
        responseText: "Close, but beta matters more than I said.",
      }),
    ]);
    expect(after.openAssumption).toBeNull();
    expect(answeredAssumption(after)?.response).toBe("partly");
    expect(answeredAssumption(after)?.responseText).toContain("beta");
  });
});
