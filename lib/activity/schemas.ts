import { z } from "zod";

import { ArtifactKindSchema } from "@/lib/artifact/game-spec";
import { SessionPhaseSchema } from "@/lib/domain/schemas";

/**
 * Shared, versioned activity contract.
 *
 * The envelope is declarative data only. Host code owns grading, progression,
 * gates, persistence, security and every route change; an activity may
 * recommend a next move with its supporting evidence and uncertainty, but it
 * can never advance itself or author controls/scripts.
 */
export const ACTIVITY_CONTRACT_VERSION = 1 as const;

export const ActivityRoleSchema = z.enum([
  "orient",
  "diagnose",
  "teach",
  "practice",
  "repair",
  "transfer",
  "extend",
]);
export type ActivityRole = z.infer<typeof ActivityRoleSchema>;

export const InteractionPatternSchema = z.enum([
  "choice_predict_reveal",
  "compare_mark_match",
  "causal_manipulation",
  "decision_simulation",
  "response_check",
  "extension_connection",
]);
export type InteractionPattern = z.infer<typeof InteractionPatternSchema>;

export const ActivityContextSchema = z.enum([
  "orientation",
  "diagnostic",
  "lesson",
  "final",
  "quest",
  "report",
  "extension",
]);
export type ActivityContext = z.infer<typeof ActivityContextSchema>;

export const ActivityGateSchema = z.enum([
  "none",
  "diagnostic_placement",
  "lesson_clear",
  "final_pass",
]);
export type ActivityGate = z.infer<typeof ActivityGateSchema>;

export const EvidenceChannelSchema = z.enum([
  "concept_trace",
  "stated_intent",
  "inferred_intent",
  "preference",
  "engagement",
]);
export type EvidenceChannel = z.infer<typeof EvidenceChannelSchema>;

export const EvidenceInterpretationSchema = z.enum([
  "supports",
  "needs_condition",
  "open",
  "tentative",
  "explicit",
  "unknown",
  "skip_not_evidence",
]);
export type EvidenceInterpretation = z.infer<typeof EvidenceInterpretationSchema>;

export const NextMoveKindSchema = z.enum([
  "continue",
  "reinforce",
  "repair",
  "transfer",
  "practice",
  "orient",
  "inspect",
  "switch_format",
  "pause",
  "finish",
]);
export type NextMoveKind = z.infer<typeof NextMoveKindSchema>;

export const SourceRefSchema = z.object({
  kind: z.enum(["concept", "source", "lesson", "scope", "learner"]),
  id: z.string().trim().min(1).max(200),
});
export type SourceRef = z.infer<typeof SourceRefSchema>;

export const ClaimKindSchema = z.enum(["factual", "corrective", "hypothetical", "open"]);
export const ClaimSchema = z
  .object({
    id: z.string().trim().min(1).max(80),
    text: z.string().trim().min(1).max(1000),
    kind: ClaimKindSchema,
    grounded: z.boolean(),
    sourceRefs: z.array(SourceRefSchema).max(12).default([]),
  })
  .superRefine((claim, ctx) => {
    if (claim.kind === "hypothetical" || claim.kind === "open") return;
    if (!claim.grounded || claim.sourceRefs.length === 0) {
      ctx.addIssue({
        code: "custom",
        path: ["sourceRefs"],
        message: "Factual and corrective claims need accepted source or concept references.",
      });
    }
  });
export type Claim = z.infer<typeof ClaimSchema>;

export const AttentionPlanSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("none") }),
  z.object({
    kind: z.literal("quiet_bridge"),
    note: z.string().trim().min(1).max(400),
  }),
  z.object({
    kind: z.literal("purposeful_invitation"),
    invitation: z.string().trim().min(1).max(80),
    invitationFamily: z.string().trim().min(1).max(80),
    payoff: z.string().trim().min(1).max(400),
    appropriateWhen: z.enum(["unknown", "unclear", "low"]),
  }),
]);
export type AttentionPlan = z.infer<typeof AttentionPlanSchema>;

export const EngagementStateSchema = z.enum(["unknown", "strong", "unclear", "low"]);
export type EngagementState = z.infer<typeof EngagementStateSchema>;

export const TriggerStateSchema = z.object({
  engagement: EngagementStateSchema.default("unknown"),
  /** Explicit learner signals or a stated cause only, never clicks/time alone. */
  basis: z.array(z.string().trim().min(1).max(240)).max(8).default([]),
});
export type TriggerState = z.infer<typeof TriggerStateSchema>;

export const ActivityActionSchema = z.object({
  id: z.string().trim().min(1).max(80),
  label: z.string().trim().min(1).max(160),
  kind: z.enum(["choose", "predict", "mark", "adjust", "compare", "reveal", "respond", "skip", "correct", "back", "reset"]),
  accessibleName: z.string().trim().min(1).max(200).optional(),
});
export type ActivityAction = z.infer<typeof ActivityActionSchema>;

export const ExpectedConsequenceSchema = z.object({
  actionId: z.string().trim().min(1).max(80),
  consequence: z.string().trim().min(1).max(400),
});
export type ExpectedConsequence = z.infer<typeof ExpectedConsequenceSchema>;

export const ActivityResponseModelSchema = z.object({
  mode: z.enum([
    "single_choice",
    "multiple_choice",
    "numeric",
    "written",
    "matching",
    "marker_placement",
    "parameter_adjust",
    "decision_sequence",
    "connection_text",
  ]),
  actions: z.array(ActivityActionSchema).min(1).max(16),
  expectedConsequences: z.array(ExpectedConsequenceSchema).min(1).max(16),
});
export type ActivityResponseModel = z.infer<typeof ActivityResponseModelSchema>;

export const BranchEvidenceSchema = z.object({
  channel: EvidenceChannelSchema,
  interpretation: EvidenceInterpretationSchema,
  summary: z.string().trim().min(1).max(500),
  conceptIds: z.array(z.string().trim().min(1).max(200)).default([]),
  sourceRefs: z.array(SourceRefSchema).default([]),
  /** A single response may shape the immediate next activity, never a trait. */
  persistent: z.literal(false).default(false),
});
export type BranchEvidence = z.infer<typeof BranchEvidenceSchema>;

export const NextMoveSchema = z.object({
  kind: NextMoveKindSchema,
  label: z.string().trim().min(1).max(200),
  /** Host code decides whether a recommendation becomes a route change. */
  recommendationOnly: z.literal(true).default(true),
  changesRequiredGate: z.literal(false).default(false),
});
export type NextMove = z.infer<typeof NextMoveSchema>;

export const ActivityBranchSchema = z.object({
  id: z.string().trim().min(1).max(80),
  /** Action ids or response outcomes that select this branch. */
  when: z.object({
    actionIds: z.array(z.string().trim().min(1).max(80)).default([]),
    outcome: z.enum(["correct", "partial", "incorrect", "unanswered", "skipped", "any"]).default("any"),
  }),
  consequence: z.string().trim().min(1).max(600),
  feedback: z.string().trim().min(1).max(600).optional(),
  evidence: z.array(BranchEvidenceSchema).min(1).max(8),
  nextMove: NextMoveSchema,
  routeReason: z.string().trim().min(1).max(500),
  /** Feedback shown before grading is forbidden in blind activities. */
  leaksFeedback: z.boolean().default(false),
});
export type ActivityBranch = z.infer<typeof ActivityBranchSchema>;

export const EvidencePurposeSchema = z
  .object({
    purpose: z.string().trim().min(1).max(500),
    channels: z.array(EvidenceChannelSchema).min(1).max(5),
    outputs: z.array(
      z.object({
        channel: EvidenceChannelSchema,
        description: z.string().trim().min(1).max(300),
      }),
    ).min(1).max(8),
  })
  .superRefine((value, ctx) => {
    const declared = new Set(value.channels);
    for (const output of value.outputs) {
      if (!declared.has(output.channel)) {
        ctx.addIssue({
          code: "custom",
          path: ["outputs"],
          message: `Output channel "${output.channel}" must be declared in evidence.channels.`,
        });
      }
    }
  });
export type EvidencePurpose = z.infer<typeof EvidencePurposeSchema>;

export const TargetSchema = z.object({
  topic: z.string().trim().min(1).max(500),
  conceptIds: z.array(z.string().trim().min(1).max(200)).min(1).max(12),
  conceptLabel: z.string().trim().min(1).max(240),
  relationship: z.string().trim().min(1).max(500),
  context: ActivityContextSchema,
  acceptedPhase: SessionPhaseSchema.nullable(),
  gate: ActivityGateSchema,
});
export type ActivityTarget = z.infer<typeof TargetSchema>;

export const PurposeSchema = z.object({
  goal: z.string().trim().min(1).max(500),
  move: z.string().trim().min(1).max(300),
  whyThisMove: z.string().trim().min(1).max(500),
});
export type ActivityPurpose = z.infer<typeof PurposeSchema>;

export const AccessibilitySchema = z.object({
  keyboard: z.array(z.string().trim().min(1).max(300)).min(1).max(12),
  focusOrder: z.array(z.string().trim().min(1).max(160)).min(1).max(16),
  stateAnnouncements: z.array(z.string().trim().min(1).max(300)).min(1).max(12),
  textEquivalent: z.string().trim().min(1).max(1200),
  reducedMotion: z.object({
    behavior: z.string().trim().min(1).max(400),
    immediateStateChange: z.literal(true),
    decorativeMotionRequired: z.literal(false),
  }),
});
export type ActivityAccessibility = z.infer<typeof AccessibilitySchema>;

export const LifecycleBehaviorSchema = z.object({
  reset: z.string().trim().min(1).max(400),
  back: z.string().trim().min(1).max(400),
  skip: z.object({
    allowed: z.boolean(),
    penalty: z.boolean(),
    behavior: z.string().trim().min(1).max(400),
  }),
  resume: z.string().trim().min(1).max(400),
  correction: z.object({
    allowed: z.boolean(),
    preservesFirstResponse: z.boolean(),
    behavior: z.string().trim().min(1).max(400),
  }),
  failure: z.object({
    copy: z.literal(
      "We couldn't build an interaction for this lesson. We'll fix this in the next version and get back to you.",
    ),
    logEvent: z.enum(["artifact.failed", "game.failed", "activity.failed"]),
    fallback: z.string().trim().min(1).max(500),
  }),
});
export type LifecycleBehavior = z.infer<typeof LifecycleBehaviorSchema>;

export const ActivityAuthoritySchema = z.object({
  grading: z.literal("host"),
  progression: z.literal("host"),
  persistence: z.literal("host"),
  security: z.literal("host"),
  routeChange: z.literal("host_only"),
});

export const ActivityEnvelopeSchema = z
  .object({
    contractVersion: z.literal(ACTIVITY_CONTRACT_VERSION),
    id: z.string().regex(/^act_[a-zA-Z0-9_-]+$/),
    adapterId: z.string().trim().min(1).max(80),
    role: ActivityRoleSchema,
    pattern: InteractionPatternSchema,
    target: TargetSchema,
    purpose: PurposeSchema,
    attention: AttentionPlanSchema,
    triggerState: TriggerStateSchema,
    response: ActivityResponseModelSchema,
    branches: z.array(ActivityBranchSchema).min(1).max(16),
    evidence: EvidencePurposeSchema,
    provenance: z.object({
      sourceRefs: z.array(SourceRefSchema).default([]),
      claims: z.array(ClaimSchema).max(24).default([]),
    }),
    accessibility: AccessibilitySchema,
    lifecycle: LifecycleBehaviorSchema,
    authority: ActivityAuthoritySchema,
    /** Optional host-owned reference; no model-authored UI or scripts live here. */
    artifactKind: ArtifactKindSchema.optional(),
    runtimeRef: z.object({
      kind: z.enum(["module", "game", "slice", "host_check", "host_form"]),
      key: z.string().trim().min(1).max(200),
    }),
    verification: z.object({
      status: z.enum(["pending", "verified", "failed"]),
      checks: z.array(z.string().trim().min(1).max(200)).default([]),
    }),
  })
  .strict()
  .superRefine((activity, ctx) => {
    const actionIds = new Set(activity.response.actions.map((action) => action.id));
    if (actionIds.size !== activity.response.actions.length) {
      ctx.addIssue({ code: "custom", path: ["response", "actions"], message: "Action ids must be unique." });
    }
    const consequenceActions = new Set(
      activity.response.expectedConsequences.map((entry) => entry.actionId),
    );
    for (const action of activity.response.actions) {
      if (!consequenceActions.has(action.id)) {
        ctx.addIssue({
          code: "custom",
          path: ["response", "expectedConsequences"],
          message: `Action "${action.id}" needs an expected state consequence.`,
        });
      }
    }
    const branchIds = new Set<string>();
    for (const branch of activity.branches) {
      if (branchIds.has(branch.id)) {
        ctx.addIssue({ code: "custom", path: ["branches"], message: `Duplicate branch id ${branch.id}.` });
      }
      branchIds.add(branch.id);
      for (const actionId of branch.when.actionIds) {
        if (!actionIds.has(actionId) && actionId !== "*") {
          ctx.addIssue({
            code: "custom",
            path: ["branches"],
            message: `Branch "${branch.id}" names unknown action "${actionId}".`,
          });
        }
      }
    }
  });
export type ActivityEnvelope = z.infer<typeof ActivityEnvelopeSchema>;

// ---------------------------------------------------------------------------
// Activity evidence records (persisted only for carry sessions)
// ---------------------------------------------------------------------------

export const ACTIVITY_EVIDENCE_VERSION = 1 as const;

export const ActivityTraceSchema = z.object({
  action: z.string().trim().min(1).max(240),
  consequence: z.string().trim().min(1).max(400),
  outcome: z.string().trim().min(1).max(80),
});
export type ActivityTrace = z.infer<typeof ActivityTraceSchema>;

export const ActivityObservationChannelSchema = z.object({
  channel: EvidenceChannelSchema,
  interpretation: EvidenceInterpretationSchema,
  summary: z.string().trim().min(1).max(600),
  conceptIds: z.array(z.string().trim().min(1).max(200)).default([]),
  sourceRefs: z.array(SourceRefSchema).default([]),
  confidence: z.number().min(0).max(1).optional(),
});
export type ActivityObservationChannel = z.infer<typeof ActivityObservationChannelSchema>;

export const ActivityObservationSchema = z.object({
  version: z.literal(ACTIVITY_EVIDENCE_VERSION),
  id: z.string().regex(/^eva_[a-zA-Z0-9_-]+$/),
  activityId: z.string().regex(/^act_[a-zA-Z0-9_-]+$/),
  adapterId: z.string().trim().min(1).max(80),
  sessionId: z.string().regex(/^ses_[a-zA-Z0-9_-]+$/),
  context: ActivityContextSchema,
  role: ActivityRoleSchema,
  pattern: InteractionPatternSchema,
  topic: z.string().trim().min(1).max(500),
  conceptIds: z.array(z.string().trim().min(1).max(200)).min(1).max(12),
  relationship: z.string().trim().min(1).max(500),
  /** Stable family used to derive cross-session reasoning-pattern candidates. */
  patternKey: z.string().trim().min(1).max(120),
  occurredAt: z.string().datetime(),
  trace: ActivityTraceSchema,
  channels: z.array(ActivityObservationChannelSchema).min(1).max(8),
  sourceRefs: z.array(SourceRefSchema).default([]),
  firstResponse: z.string().trim().max(600).optional(),
  correctedFrom: z.string().trim().max(600).optional(),
  learnerCorrection: z
    .object({
      note: z.string().trim().min(1).max(600),
      at: z.string().datetime(),
    })
    .optional(),
  /** Learner-stated intent only; inferred intent is a separate channel. */
  statedIntent: z.string().trim().min(1).max(500).optional(),
  /** Explicit learner choice; never inferred from clicks, speed or time. */
  preference: z
    .object({
      key: z.enum(["presentation", "pace", "explanation", "response_mode"]),
      value: z.string().trim().min(1).max(80),
    })
    .optional(),
  /** Optional lesson extension observation under the memory policy. */
  extension: z
    .object({
      lessonNodeId: z.string().min(1).max(200),
      learnerWords: z.string().trim().max(1200),
      interpretedConceptLinks: z.array(SourceRefSchema).max(8).default([]),
      confidence: z.enum(["provisional", "low", "medium"]).default("provisional"),
      correctionStatus: z.enum(["unreviewed", "confirmed", "corrected"]).default("unreviewed"),
      groundedIn: z.array(SourceRefSchema).default([]),
    })
    .optional(),
});
export type ActivityObservation = z.infer<typeof ActivityObservationSchema>;

export const RepeatedPatternHypothesisSchema = z.object({
  version: z.literal(ACTIVITY_EVIDENCE_VERSION),
  id: z.string().regex(/^arp_[a-z0-9]+$/),
  kind: z.literal("repeated_reasoning_pattern"),
  patternKey: z.string().trim().min(1).max(120),
  summary: z.string().trim().min(1).max(600),
  confidence: z.number().min(0).max(1),
  traceIds: z.array(z.string().regex(/^eva_[a-zA-Z0-9_-]+$/)).min(3),
  sessionIds: z.array(z.string().regex(/^ses_[a-zA-Z0-9_-]+$/)).min(2),
  contexts: z.array(ActivityContextSchema).min(2),
  conceptIds: z.array(z.string().trim().min(1).max(200)).min(1),
  threshold: z.literal("3 independent traces across 2 sessions and 2 contexts"),
  /** Until reviewed, a pattern is only a question/optional cue, never a route input. */
  review: z.enum(["unreviewed", "confirmed", "corrected", "dismissed"]).default("unreviewed"),
  reviewNote: z.string().trim().max(600).optional(),
  derivedAt: z.string().datetime(),
});
export type RepeatedPatternHypothesis = z.infer<typeof RepeatedPatternHypothesisSchema>;

export const ActivityPreferenceRecordSchema = z.object({
  key: z.enum(["presentation", "pace", "explanation", "response_mode"]),
  value: z.string().trim().min(1).max(80),
  source: z.enum(["explicit_choice", "repeated_choice"]),
  choiceCount: z.number().int().min(1).max(50),
  lastChosenAt: z.string().datetime(),
  traceIds: z.array(z.string().regex(/^eva_[a-zA-Z0-9_-]+$/)).default([]),
});
export type ActivityPreferenceRecord = z.infer<typeof ActivityPreferenceRecordSchema>;

export const ActivityPatternReviewSchema = z.object({
  patternId: z.string().regex(/^arp_[a-z0-9]+$/),
  review: z.enum(["unreviewed", "confirmed", "corrected", "dismissed"]),
  note: z.string().trim().max(600).optional(),
  reviewedAt: z.string().datetime(),
});
export type ActivityPatternReview = z.infer<typeof ActivityPatternReviewSchema>;

export const ActivityPreferencesSchema = z.object({
  version: z.literal(ACTIVITY_EVIDENCE_VERSION),
  preferences: z.array(ActivityPreferenceRecordSchema).default([]),
  patternReviews: z.array(ActivityPatternReviewSchema).default([]),
  updatedAt: z.string().datetime().optional(),
});
export type ActivityPreferences = z.infer<typeof ActivityPreferencesSchema>;

export function defaultActivityPreferences(): ActivityPreferences {
  return { version: ACTIVITY_EVIDENCE_VERSION, preferences: [], patternReviews: [] };
}
