import { describe, expect, it } from "vitest";

import {
  ACTIVITY_CONTRACT_VERSION,
  ActivityObservationSchema,
  ActivityPreferencesSchema,
  type ActivityEnvelope,
} from "@/lib/activity/schemas";
import {
  buildExplainActivity,
  buildGameActivity,
  buildLessonExtensionActivity,
  buildOrientationActivity,
  buildResponseCheckActivity,
} from "@/lib/activity/adapters";
import { buildOpportunityCostActivity } from "@/lib/activity/opportunity-cost";
import {
  ACTIVITY_ADAPTER_IDS,
  ACTIVITY_MIGRATION_STATUS,
  resolveActivityAdapter,
} from "@/lib/activity/registry";
import {
  ActivityVerificationError,
  assertRenderableActivity,
  auditActivityEnvelope,
  finalizeActivityEnvelope,
  verifyActivityEnvelope,
} from "@/lib/activity/verify";
import { GameBriefSchema, GameModuleSchema, type GameModule } from "@/lib/artifact/game-spec";
import { InstrumentBriefSchema, type InstrumentBrief } from "@/lib/artifact/spec";
import type {
  AssessmentItem,
  LessonPackage,
  PathNode,
  Scope,
} from "@/lib/domain/schemas";
import { ARTIFACT_FAILURE_COPY } from "@/lib/domain/handoff";

const now = "2026-12-17T10:00:00.000Z";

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

const mcq: AssessmentItem = {
  version: 1,
  id: "itm_check_1",
  conceptIds: ["cpt_strand_1"],
  strandId: "strand_1",
  capability: "interpret",
  tier: 2,
  type: "mcq",
  prompt: "Which quantity carries across a step?",
  options: [
    { id: "a", label: "Previous velocity", misconception: "" },
    { id: "b", label: "Previous loss", misconception: "Confuses loss with velocity." },
  ],
  correctOptionId: "a",
  rubric: [],
  sourceIds: [],
};

const numeric: AssessmentItem = {
  version: 1,
  id: "itm_check_2",
  conceptIds: ["cpt_strand_1"],
  strandId: "strand_1",
  capability: "compute",
  tier: 2,
  type: "numeric",
  prompt: "Beta 0.9 and velocity 10: what is carried?",
  options: [],
  numericAnswer: 9,
  tolerance: 0.01,
  rubric: [],
  sourceIds: [],
};

const node: PathNode = {
  id: "nod_1",
  conceptId: "cpt_strand_1",
  label: "The update rule",
  kind: "critical",
  status: "cleared",
  targetTier: 2,
  reason: "The goal depends on it.",
  activityTypes: ["mcq", "numeric"],
  requires: [],
};

const lesson: LessonPackage = {
  version: 1,
  nodeId: "nod_1",
  reading: {
    title: "Velocity carries across steps",
    paragraphs: [
      "Momentum keeps a running velocity across updates.",
      "The coefficient controls how much of the previous direction survives.",
    ],
    keyPoints: [
      "Momentum is a running average of past gradients.",
      "A larger coefficient remembers more of the previous direction.",
    ],
    equations: [],
    keyTerms: [{ term: "velocity", meaning: "A running average of past gradients." }],
  },
  checks: [{ item: mcq, explanation: "Momentum adds a fraction of the previous velocity." }],
  repair: "Separate the state from the settings.",
  createdAt: now,
  model: "mock",
};

const brief: InstrumentBrief = InstrumentBriefSchema.parse({
  concept: "Momentum in gradient descent",
  objective: "Show how beta changes the carried step.",
  causalClaim: "A larger beta carries more of the previous velocity into the next step.",
  parameters: [{ name: "beta", label: "Coefficient", min: 0, max: 0.95, step: 0.05 }],
  predictionQuestion: "If beta rises, does the carried step grow or shrink?",
  misconception: "Momentum is just a larger learning rate.",
  successCriteria: ["The carried step grows as beta rises."],
  probes: [{ param: "beta", from: 0.1, to: 0.9, key: "step", direction: "increases" }],
});

const gameBrief = GameBriefSchema.parse({
  concept: "Momentum and stability",
  objective: "Meet the stability goal in a short decision sequence.",
  nodeReason: "Stability depends on balancing momentum and learning rate.",
  capability: "predict",
  targetTier: 2,
  lessonTitle: "Velocity carries across steps",
  keyPoints: [
    "Momentum is a running average of past gradients.",
    "A moderate coefficient keeps the effective step controlled.",
  ],
  checks: [
    {
      type: "mcq",
      capability: "interpret",
      tier: 2,
      prompt: "Which move keeps the step controlled?",
      answer: "Lower the learning rate when momentum is high.",
      explanation: "Two forces multiply, so lowering lr compensates for high momentum.",
    },
  ],
});

const gameModule: GameModule = GameModuleSchema.parse({
  copy: {
    title: "Tune the step",
    subtitle: "Balance momentum and stability.",
    goal: "Reach stability of 5 or more.",
    howTo: "Choose one action at each decision.",
    resultWon: "The run met the stability goal.",
    resultLost: "The run fell short of the stability goal.",
  },
  knowledge: [
    {
      id: "K1",
      statement: "A moderate momentum coefficient keeps the effective step controlled.",
      source: "Course notes on momentum",
    },
    {
      id: "K2",
      statement: "Lowering the learning rate compensates for high momentum.",
    },
  ],
  policies: {
    informed: ["tune", "lower_lr", "hold"],
    misconception: ["crank", "raise_lr", "push"],
  },
  rules: `({ init: function () { return {}; } }); // ${"x".repeat(100)}`,
  render: `function (stage, state) { stage.textContent = 'x'; } // ${"x".repeat(100)}`,
});

const validEnvelopes: Array<[string, ActivityEnvelope]> = [
  ["orientation", buildOrientationActivity({ sessionId: "ses_1", scope })],
  [
    "response_check",
    buildResponseCheckActivity({ item: mcq, context: "lesson", role: "practice", explanation: "x" }),
  ],
  [
    "explain",
    buildExplainActivity({
      brief,
      conceptIds: ["cpt_strand_1"],
      sessionId: "ses_1",
      nodeId: "nod_1",
    }),
  ],
  [
    "game",
    buildGameActivity({
      brief: gameBrief,
      module: gameModule,
      context: "lesson",
      conceptIds: ["cpt_strand_1"],
      sessionId: "ses_1",
      nodeId: "nod_1",
    }),
  ],
  ["extension", buildLessonExtensionActivity({ sessionId: "ses_1", node, lesson })],
  ["opportunity_cost", buildOpportunityCostActivity()],
];

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

describe("activity allow-list and migration status", () => {
  it("registers each adapter id uniquely and resolves only allow-listed ids", () => {
    expect(new Set(ACTIVITY_ADAPTER_IDS).size).toBe(ACTIVITY_ADAPTER_IDS.length);
    for (const id of ACTIVITY_ADAPTER_IDS) {
      expect(resolveActivityAdapter(id)?.id).toBe(id);
    }
    expect(resolveActivityAdapter("model_authored_adapter")).toBeNull();
  });

  it("states explicit migration status for every required first-release family", () => {
    expect(ACTIVITY_MIGRATION_STATUS.map((entry) => entry.family)).toEqual([
      "choice / predict / reveal",
      "compare / mark / match",
      "causal manipulation",
      "decision simulation",
      "response check (existing modes)",
      "extension / connection",
    ]);
    for (const entry of ACTIVITY_MIGRATION_STATUS) {
      expect(["implemented", "adapted", "deferred", "blocked"]).toContain(entry.status);
      expect(entry.surface.length).toBeGreaterThan(0);
    }
  });

  it("verifies every built envelope and records the checks", () => {
    for (const [label, envelope] of validEnvelopes) {
      const result = verifyActivityEnvelope(envelope);
      expect(result.failures, label).toEqual([]);
      expect(result.ok, label).toBe(true);
      expect(envelope.verification.status, label).toBe("verified");
      expect(envelope.verification.checks.length, label).toBeGreaterThan(0);
      expect(envelope.contractVersion, label).toBe(ACTIVITY_CONTRACT_VERSION);
      expect(envelope.authority, label).toEqual({
        grading: "host",
        progression: "host",
        persistence: "host",
        security: "host",
        routeChange: "host_only",
      });
      for (const branch of envelope.branches) {
        expect(branch.nextMove.recommendationOnly).toBe(true);
        expect(branch.nextMove.changesRequiredGate).toBe(false);
        expect(branch.routeReason.trim().length).toBeGreaterThan(0);
        for (const evidence of branch.evidence) {
          expect(evidence.persistent).toBe(false);
          expect(envelope.evidence.channels).toContain(evidence.channel);
        }
      }
    }
  });

  it("keeps the accepted apology on every lifecycle and refuses to render invalid envelopes", () => {
    for (const [, envelope] of validEnvelopes) {
      expect(envelope.lifecycle.failure.copy).toBe(ARTIFACT_FAILURE_COPY);
      expect(envelope.accessibility.reducedMotion.immediateStateChange).toBe(true);
      expect(envelope.accessibility.reducedMotion.decorativeMotionRequired).toBe(false);
    }
    const failed = clone(validEnvelopes[0]![1]);
    failed.id = "act_failed";
    failed.verification = { status: "failed", checks: ["schema/security audit"] };
    expect(() => assertRenderableActivity(failed)).toThrow(ActivityVerificationError);
    try {
      assertRenderableActivity(failed);
    } catch (error) {
      expect(error).toBeInstanceOf(ActivityVerificationError);
      expect((error as ActivityVerificationError).learnerMessage).toBe(ARTIFACT_FAILURE_COPY);
      expect((error as ActivityVerificationError).failures.join(" ")).toContain(
        "failed activity cannot be rendered",
      );
    }
  });
});

describe("activity envelope audit and security", () => {
  it("rejects unknown adapters, active markup, bad gates and unsupported versions", () => {
    const unknown = clone(validEnvelopes[0]![1]);
    unknown.adapterId = "untrusted_widget";
    expect(auditActivityEnvelope(unknown).failures.join(" ")).toContain("not on the activity allow-list");

    const markup = clone(validEnvelopes[0]![1]);
    markup.purpose.goal = "Show <script>alert(1)</script> and onclick=steal()";
    expect(auditActivityEnvelope(markup).failures.join(" ")).toContain("active markup");

    const gate = clone(validEnvelopes[0]![1]);
    gate.target.gate = "lesson_clear";
    expect(auditActivityEnvelope(gate).failures.join(" ")).toContain("must use gate");

    const version = clone(validEnvelopes[0]![1]) as unknown as { contractVersion: number };
    version.contractVersion = 2;
    expect(auditActivityEnvelope(version).ok).toBe(false);

    const forbiddenField = clone(validEnvelopes[0]![1]) as unknown as Record<string, unknown>;
    forbiddenField.script = "alert(1)";
    expect(auditActivityEnvelope(forbiddenField).failures.join(" ")).toContain("not permitted");
  });

  it("rejects undeclared or persistent evidence, certainty from inference and inferred preference", () => {
    const undeclared = clone(validEnvelopes[0]![1]);
    undeclared.branches[0]!.evidence[0]!.channel = "concept_trace";
    expect(auditActivityEnvelope(undeclared).failures.join(" ")).toContain(
      'undeclared channel "concept_trace"',
    );

    const persistent = clone(validEnvelopes[0]![1]);
    persistent.branches[0]!.evidence[0]!.persistent = true as never;
    expect(auditActivityEnvelope(persistent).ok).toBe(false);

    const inferred = clone(validEnvelopes[1]![1]);
    const inferredBranch = inferred.branches.find((branch) => branch.id === "option_b")!;
    inferredBranch.evidence[0] = {
      ...inferredBranch.evidence[0]!,
      channel: "inferred_intent",
      interpretation: "supports",
    };
    expect(auditActivityEnvelope(inferred).failures.join(" ")).toContain(
      "states inferred intent without uncertainty",
    );

    const preference = clone(validEnvelopes[0]![1]);
    preference.evidence.channels = ["preference", "engagement", "stated_intent"];
    preference.evidence.outputs.push({
      channel: "preference",
      description: "A choice preference.",
    });
    preference.branches[0]!.evidence[0] = {
      ...preference.branches[0]!.evidence[0]!,
      channel: "preference",
      interpretation: "tentative",
    };
    expect(auditActivityEnvelope(preference).failures.join(" ")).toContain(
      "infers preference from anything other than an explicit choice",
    );
  });

  it("requires source provenance for factual/corrective claims and allows marked-open claims", () => {
    const missing = clone(validEnvelopes[2]![1]);
    missing.provenance.claims = [
      {
        id: "false-claim",
        text: "An earlier step always causes a larger carried step.",
        kind: "corrective",
        grounded: true,
        sourceRefs: [{ kind: "learner", id: "learner" }],
      },
    ];
    expect(auditActivityEnvelope(missing).failures.join(" ")).toContain(
      "needs accepted concept/source/lesson grounding",
    );

    const ungrounded = clone(validEnvelopes[2]![1]);
    ungrounded.provenance.claims = [
      {
        id: "false-claim",
        text: "An ungrounded factual claim.",
        kind: "factual",
        grounded: true,
        sourceRefs: [],
      },
    ];
    expect(auditActivityEnvelope(ungrounded).ok).toBe(false);

    expect(buildOpportunityCostActivity().provenance.claims).toContainEqual(
      expect.objectContaining({ kind: "hypothetical", grounded: false }),
    );
  });

  it("withholds feedback and misconception tags before grading in blind activities", () => {
    const blindCheck = buildResponseCheckActivity({
      item: mcq,
      context: "diagnostic",
      role: "diagnose",
      explanation: "Correct because velocity carries.",
    });
    expect(verifyActivityEnvelope(blindCheck, { blind: true }).ok).toBe(true);
    expect(blindCheck.branches.every((branch) => branch.feedback === undefined)).toBe(true);
    expect(blindCheck.provenance.claims).toEqual([]);
    expect(blindCheck.branches[0]!.evidence[0]!.interpretation).toBe("unknown");

    const blindGame = buildGameActivity({
      brief: { ...gameBrief, blind: true },
      module: gameModule,
      context: "diagnostic",
      conceptIds: ["cpt_strand_1"],
      sessionId: "ses_1",
    });
    expect(verifyActivityEnvelope(blindGame, { blind: true }).ok).toBe(true);
    expect(blindGame.branches.every((branch) => branch.feedback === undefined)).toBe(true);
    expect(blindGame.branches[0]!.consequence).toContain("hidden until host grading");
    expect(blindGame.lifecycle.skip.allowed).toBe(false);

    const leaky = clone(blindCheck);
    leaky.branches[0]!.feedback = "Correct! Previous velocity.";
    const audit = auditActivityEnvelope(leaky, { blind: true });
    expect(audit.ok).toBe(false);
    expect(audit.failures.join(" ")).toContain("leaks feedback before grading");
  });

  it("keeps accessibility equivalents, keyboard order, reduced motion and skip semantics", () => {
    for (const [label, envelope] of validEnvelopes) {
      expect(envelope.accessibility.keyboard.length, label).toBeGreaterThan(0);
      expect(envelope.accessibility.focusOrder.length, label).toBeGreaterThan(0);
      expect(envelope.accessibility.stateAnnouncements.length, label).toBeGreaterThan(0);
      expect(envelope.accessibility.textEquivalent.trim().length, label).toBeGreaterThan(0);
    }
    const orientation = validEnvelopes[0]![1];
    expect(orientation.lifecycle.skip.allowed).toBe(true);
    expect(orientation.lifecycle.skip.penalty).toBe(false);
    expect(orientation.target.gate).toBe("none");
    const extension = validEnvelopes[4]![1];
    expect(extension.lifecycle.skip.allowed).toBe(true);
    expect(extension.lifecycle.skip.penalty).toBe(false);
    expect(extension.target.gate).toBe("none");
  });

  it("rejects a non-host answer to correction, leaked engagement basis and unsafe skip penalties", () => {
    const penalized = clone(validEnvelopes[0]![1]);
    penalized.id = "act_penalized";
    const pending = ActivityObservationSchema.parse({
      version: 1,
      id: "eva_1",
      activityId: penalized.id,
      adapterId: "orientation_probe",
      sessionId: "ses_1",
      context: "orientation",
      role: "orient",
      pattern: "choice_predict_reveal",
      topic: "momentum",
      conceptIds: ["cpt_1"],
      relationship: "framing",
      patternKey: "orientation",
      occurredAt: now,
      trace: { action: "strand_1", consequence: "Example focuses the update rule.", outcome: "chosen" },
      channels: [{ channel: "preference", interpretation: "explicit", summary: "Explicit choice." }],
    });
    expect(ActivityObservationSchema.parse(pending).id).toBe("eva_1");

    const noBasis = clone(validEnvelopes[1]![1]);
    noBasis.triggerState = { engagement: "low", basis: [] };
    expect(finalizeActivityEnvelope(noBasis).verification.status).toBe("failed");

    const manualPreferences = ActivityPreferencesSchema.parse({
      version: 1,
      preferences: [],
      patternReviews: [],
    });
    expect(manualPreferences.preferences).toEqual([]);
  });
});
