import { z } from "zod";

import {
  ArtifactKindSchema,
  GameOutcomeSchema,
  GameTraceEntrySchema,
} from "@/lib/artifact/game-spec";

export const CONTRACT_VERSION = 1 as const;
export const contractVersion = z.literal(CONTRACT_VERSION);

const id = (prefix: string) =>
  z.string().regex(new RegExp(`^${prefix}_[a-zA-Z0-9_-]+$`), `Expected a ${prefix}_ id`);

export const SessionIdSchema = id("ses");
export const EventIdSchema = id("evt");
export const ConceptIdSchema = id("cpt");
export const EdgeIdSchema = id("edg");
export const EvidenceIdSchema = id("evd");
export const BeliefIdSchema = id("blf");
export const HypothesisIdSchema = id("hyp");
export const AttemptIdSchema = id("att");
export const ItemIdSchema = id("itm");
export const NodeIdSchema = id("nod");
export const AssumptionIdSchema = id("asm");
export const ArtifactIdSchema = id("art");
export const SourceIdSchema = id("src");

export const IsoDateTimeSchema = z.iso.datetime();

export type JsonValue =
  | null
  | boolean
  | number
  | string
  | JsonValue[]
  | { [key: string]: JsonValue };

export const JsonValueSchema: z.ZodType<JsonValue> = z.lazy(() =>
  z.union([
    z.null(),
    z.boolean(),
    z.number().finite(),
    z.string(),
    z.array(JsonValueSchema),
    z.record(z.string(), JsonValueSchema),
  ]),
);

// ---------------------------------------------------------------------------
// Sessions
// ---------------------------------------------------------------------------

export const SessionPhaseSchema = z.enum([
  "scope",
  "diagnostic",
  "profile",
  "plan",
  "learn",
  "assumption",
  "update",
  "final",
  "report",
  "explore",
  "complete",
]);

export type SessionPhase = z.infer<typeof SessionPhaseSchema>;

export const SessionStatusSchema = z.enum(["active", "complete", "abandoned"]);

export const MemoryModeSchema = z.enum(["carry", "fresh"]);

export const MemoryPolicySchema = z.object({
  mode: MemoryModeSchema,
  persistSession: z.boolean().default(true),
});

export const SessionStatsSchema = z.object({
  attempts: z.number().int().nonnegative().default(0),
  gradedAttempts: z.number().int().nonnegative().default(0),
  criticalNodesCleared: z.number().int().nonnegative().default(0),
  criticalNodesTotal: z.number().int().nonnegative().default(0),
});

export const SessionManifestSchema = z.object({
  version: contractVersion,
  id: SessionIdSchema,
  title: z.string().trim().min(1).max(200),
  topic: z.string().trim().min(1).max(500),
  phase: SessionPhaseSchema,
  status: SessionStatusSchema,
  createdAt: IsoDateTimeSchema,
  updatedAt: IsoDateTimeSchema,
  lastActivityAt: IsoDateTimeSchema,
  memoryPolicy: MemoryPolicySchema,
  goal: z.string().trim().min(1).max(500).optional(),
  stats: SessionStatsSchema.default({
    attempts: 0,
    gradedAttempts: 0,
    criticalNodesCleared: 0,
    criticalNodesTotal: 0,
  }),
});

export type SessionManifest = z.infer<typeof SessionManifestSchema>;

// ---------------------------------------------------------------------------
// Scope
// ---------------------------------------------------------------------------

export const TopicVerdictSchema = z.enum(["accepted", "refused_unsafe", "refused_unsupported"]);

export const ScopeSchema = z.object({
  version: contractVersion,
  goal: z.string().trim().min(1).max(500),
  strands: z
    .array(
      z.object({
        id: z.string().min(1),
        label: z.string().trim().min(1).max(160),
        description: z.string().trim().max(600).optional(),
      }),
    )
    .max(8),
  prerequisites: z.array(z.string().trim().min(1).max(300)).max(12).default([]),
  depth: z.string().trim().max(400).optional(),
  clarification: z
    .object({
      question: z.string().trim().min(1).max(400),
      answer: z.string().trim().max(1000).optional(),
    })
    .optional(),
  verdict: TopicVerdictSchema,
  refusalReason: z.enum(["safety", "support", "regulated_advice"]).optional(),
  refusalMessage: z.string().trim().max(800).optional(),
  diagnosticBudgetSeconds: z.number().int().min(300).max(1800).default(1200),
}).superRefine((scope, ctx) => {
  if (scope.verdict !== "accepted") return;
  if (scope.strands.length === 0) {
    ctx.addIssue({
      code: "custom",
      path: ["strands"],
      message: "An accepted scope needs at least one strand.",
    });
  }
  if (scope.goal.trim() === "") {
    ctx.addIssue({ code: "custom", path: ["goal"], message: "An accepted scope needs a goal." });
  }
});

export type Scope = z.infer<typeof ScopeSchema>;

// ---------------------------------------------------------------------------
// Concepts and sources
// ---------------------------------------------------------------------------

export const SourceSchema = z.object({
  version: contractVersion,
  id: SourceIdSchema,
  title: z.string().trim().min(1).max(300),
  url: z.url().optional(),
  publisher: z.string().trim().max(200).optional(),
  publishedAt: IsoDateTimeSchema.optional(),
  retrievedAt: IsoDateTimeSchema,
  scope: z.enum(["public", "private"]).default("public"),
  summary: z.string().trim().max(1000).optional(),
});

export type Source = z.infer<typeof SourceSchema>;

export const ConceptSchema = z.object({
  version: contractVersion,
  id: ConceptIdSchema,
  name: z.string().trim().min(1).max(200),
  statement: z.string().trim().min(1).max(1200),
  aliases: z.array(z.string().trim().min(1).max(160)).max(20).default([]),
  sourceIds: z.array(SourceIdSchema).default([]),
  createdAt: IsoDateTimeSchema,
});

export type Concept = z.infer<typeof ConceptSchema>;

export const EdgeKindSchema = z.enum([
  "prerequisite",
  "part_of",
  "extension",
  "contrast",
  "application",
]);

export const ConceptEdgeSchema = z.object({
  version: contractVersion,
  id: EdgeIdSchema,
  from: ConceptIdSchema,
  to: ConceptIdSchema,
  kind: EdgeKindSchema,
  rationale: z.string().trim().max(600).optional(),
  sourceIds: z.array(SourceIdSchema).default([]),
});

export type ConceptEdge = z.infer<typeof ConceptEdgeSchema>;

// ---------------------------------------------------------------------------
// Assessment
// ---------------------------------------------------------------------------

export const CapabilitySchema = z.enum([
  "compute",
  "interpret",
  "predict",
  "debug",
  "explain",
  "transfer",
]);

export type Capability = z.infer<typeof CapabilitySchema>;

export const AttemptAnswerSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("mcq"),
    optionId: z.string().min(1),
  }),
  z.object({
    kind: z.literal("written"),
    text: z.string().max(20_000),
  }),
  z.object({
    kind: z.literal("numeric"),
    value: z.number().finite(),
    unit: z.string().trim().max(60).optional(),
  }),
  z.object({
    kind: z.literal("matching"),
    pairs: z.array(
      z.object({
        leftId: z.string().min(1),
        rightId: z.string().min(1),
      }),
    ),
  }),
  z.object({
    kind: z.literal("unanswered"),
  }),
]);

export type AttemptAnswer = z.infer<typeof AttemptAnswerSchema>;

export const SelectionChangeSchema = z.object({
  optionId: z.string().min(1),
  atMs: z.number().int().nonnegative(),
});

export const AttemptTelemetrySchema = z.object({
  firstInteractionMs: z.number().int().nonnegative().optional(),
  decisionMs: z.number().int().nonnegative().optional(),
  totalMs: z.number().int().nonnegative(),
  selectionTrace: z.array(SelectionChangeSchema).max(100).default([]),
  revisionCount: z.number().int().nonnegative().default(0),
  rewriteCount: z.number().int().nonnegative().default(0),
  skipped: z.boolean().default(false),
});

export type AttemptTelemetry = z.infer<typeof AttemptTelemetrySchema>;

export const GradingStatusSchema = z.enum([
  "correct",
  "partial",
  "incorrect",
  "unanswered",
  "ungraded",
]);

export const GradingSchema = z.object({
  status: GradingStatusSchema,
  score: z.number().min(0).max(1),
  rationale: z.string().trim().max(3000).optional(),
  criterionScores: z
    .array(
      z.object({
        criterion: z.string().trim().min(1).max(300),
        score: z.number().min(0).max(1),
        note: z.string().trim().max(600).optional(),
      }),
    )
    .max(20)
    .default([]),
  grader: z.enum(["deterministic", "rubric_model", "human", "unavailable"]),
  gradedAt: IsoDateTimeSchema,
});

export type Grading = z.infer<typeof GradingSchema>;

export const AttemptSchema = z.object({
  version: contractVersion,
  id: AttemptIdSchema,
  sessionId: SessionIdSchema,
  itemId: ItemIdSchema,
  conceptIds: z.array(ConceptIdSchema).min(1),
  capability: CapabilitySchema,
  tier: z.number().int().min(1).max(6),
  startedAt: IsoDateTimeSchema,
  submittedAt: IsoDateTimeSchema.optional(),
  answer: AttemptAnswerSchema,
  telemetry: AttemptTelemetrySchema,
  grading: GradingSchema.optional(),
});

export type Attempt = z.infer<typeof AttemptSchema>;

export const ItemTypeSchema = z.enum(["mcq", "written", "numeric", "matching", "code_completion"]);
export type ItemType = z.infer<typeof ItemTypeSchema>;

export const ItemOptionSchema = z.object({
  id: z.string().min(1),
  label: z.string().trim().min(1).max(2000),
  misconception: z.string().trim().max(400).optional(),
});

export const AssessmentItemSchema = z
  .object({
    version: contractVersion,
    id: ItemIdSchema,
    conceptIds: z.array(ConceptIdSchema).min(1),
    strandId: z.string().min(1),
    capability: CapabilitySchema,
    tier: z.number().int().min(1).max(6),
    type: ItemTypeSchema,
    prompt: z.string().trim().min(1).max(8000),
    options: z.array(ItemOptionSchema).max(12).default([]),
    correctOptionId: z.string().optional(),
    numericAnswer: z.number().finite().optional(),
    tolerance: z.number().nonnegative().optional(),
    rubric: z.array(z.string().trim().min(1).max(600)).max(20).default([]),
    wordLimit: z.number().int().min(1).max(1000).optional(),
    expectedSeconds: z.number().int().min(10).max(1200).optional(),
    sourceIds: z.array(SourceIdSchema).default([]),
  })
  .superRefine((item, ctx) => {
    if (item.type === "mcq") {
      if (item.options.length < 2) {
        ctx.addIssue({ code: "custom", path: ["options"], message: "An MCQ needs at least two options." });
      }
      if (!item.correctOptionId) {
        ctx.addIssue({
          code: "custom",
          path: ["correctOptionId"],
          message: "An MCQ needs a correct option.",
        });
      } else if (!item.options.some((option) => option.id === item.correctOptionId)) {
        ctx.addIssue({
          code: "custom",
          path: ["correctOptionId"],
          message: "The correct option must exist in the option list.",
        });
      }
    }
    if (item.type === "numeric" && item.numericAnswer === undefined) {
      ctx.addIssue({
        code: "custom",
        path: ["numericAnswer"],
        message: "A numeric item needs an answer.",
      });
    }
    if (item.type === "written" && item.rubric.length < 2) {
      ctx.addIssue({
        code: "custom",
        path: ["rubric"],
        message: "A written item needs at least two rubric criteria.",
      });
    }
  });

export type AssessmentItem = z.infer<typeof AssessmentItemSchema>;

export const DiagnosticBlueprintSchema = z.object({
  version: contractVersion,
  id: z.string().regex(/^bp_[a-zA-Z0-9_-]+$/),
  sessionId: SessionIdSchema,
  createdAt: IsoDateTimeSchema,
  items: z.array(AssessmentItemSchema).min(8).max(60),
}).superRefine((blueprint, ctx) => {
  const seen = new Set<string>();
  for (const item of blueprint.items) {
    if (seen.has(item.id)) {
      ctx.addIssue({ code: "custom", path: ["items"], message: `Duplicate item id ${item.id}.` });
    }
    seen.add(item.id);
  }
});

export type DiagnosticBlueprint = z.infer<typeof DiagnosticBlueprintSchema>;

// ---------------------------------------------------------------------------
// Evidence, beliefs and profile
// ---------------------------------------------------------------------------

export const EvidenceKindSchema = z.enum([
  "attempt",
  "assumption_correction",
  "verification_probe",
  "review",
  "learner_report",
]);

export const EvidenceDirectionSchema = z.enum(["supports", "contradicts", "mixed", "neutral"]);

export type EvidenceDirection = z.infer<typeof EvidenceDirectionSchema>;

export const EvidenceSchema = z.object({
  version: contractVersion,
  id: EvidenceIdSchema,
  sessionId: SessionIdSchema,
  conceptId: ConceptIdSchema,
  capability: CapabilitySchema,
  kind: EvidenceKindSchema,
  direction: EvidenceDirectionSchema,
  strength: z.number().min(0).max(1),
  summary: z.string().trim().min(1).max(1000),
  sourceAttemptId: AttemptIdSchema.optional(),
  sourceAssumptionId: AssumptionIdSchema.optional(),
  observedAt: IsoDateTimeSchema,
});

export type Evidence = z.infer<typeof EvidenceSchema>;

export const BeliefStatusSchema = z.enum([
  "held",
  "likely",
  "fragile",
  "gap",
  "conflict",
  "unknown",
]);

export type BeliefStatus = z.infer<typeof BeliefStatusSchema>;

export const BeliefSchema = z.object({
  version: contractVersion,
  id: BeliefIdSchema,
  conceptId: ConceptIdSchema,
  capability: CapabilitySchema,
  status: BeliefStatusSchema,
  confidence: z.number().min(0).max(1),
  evidenceIds: z.array(EvidenceIdSchema).default([]),
  updatedAt: IsoDateTimeSchema,
  note: z.string().trim().max(1000).optional(),
});

export type Belief = z.infer<typeof BeliefSchema>;

export const HypothesisKindSchema = z.enum([
  "likely_gap",
  "fragile_success",
  "high_confidence_error",
  "possible_lucky_guess",
  "extension_gap",
  "inconsistent_evidence",
  "retention_decay",
]);

export type HypothesisKind = z.infer<typeof HypothesisKindSchema>;

export const HypothesisSchema = z.object({
  version: contractVersion,
  id: HypothesisIdSchema,
  sessionId: SessionIdSchema,
  conceptId: ConceptIdSchema,
  capability: CapabilitySchema.optional(),
  kind: HypothesisKindSchema,
  summary: z.string().trim().min(1).max(800),
  confidence: z.number().min(0).max(1),
  evidenceIds: z.array(EvidenceIdSchema).min(1),
  alternatives: z.array(z.string().trim().min(1).max(600)).min(1).max(6),
  disambiguator: z.string().trim().min(1).max(600),
  createdAt: IsoDateTimeSchema,
});

export type Hypothesis = z.infer<typeof HypothesisSchema>;

export const ProfileSchema = z.object({
  version: contractVersion,
  sessionId: SessionIdSchema,
  generatedAt: IsoDateTimeSchema,
  beliefs: z.array(BeliefSchema),
  hypotheses: z.array(HypothesisSchema),
  unknowns: z.array(z.string().trim().min(1).max(400)).default([]),
});

export type Profile = z.infer<typeof ProfileSchema>;

// ---------------------------------------------------------------------------
// Assumptions
// ---------------------------------------------------------------------------

export const AssumptionResponseSchema = z.enum([
  "right",
  "partly",
  "wrong",
  "something_else",
  "skipped",
]);

export type AssumptionResponse = z.infer<typeof AssumptionResponseSchema>;

export const AssumptionSchema = z.object({
  version: contractVersion,
  id: AssumptionIdSchema,
  sessionId: SessionIdSchema,
  statement: z.string().trim().min(1).max(1200),
  metacognitiveQuestion: z.string().trim().min(1).max(600),
  evidenceIds: z.array(EvidenceIdSchema).min(2).max(6),
  alternatives: z.array(z.string().trim().min(1).max(600)).min(1).max(6),
  response: AssumptionResponseSchema.optional(),
  responseText: z.string().trim().max(2000).optional(),
  responseAt: IsoDateTimeSchema.optional(),
  createdAt: IsoDateTimeSchema,
});

export type Assumption = z.infer<typeof AssumptionSchema>;

// ---------------------------------------------------------------------------
// Path
// ---------------------------------------------------------------------------

export const PathNodeKindSchema = z.enum(["critical", "verify", "optional"]);
export type PathNodeKind = z.infer<typeof PathNodeKindSchema>;

export const PathNodeStatusSchema = z.enum([
  "locked",
  "pending",
  "current",
  "cleared",
  "needs_refresh",
  "skipped_unverified",
]);
export type PathNodeStatus = z.infer<typeof PathNodeStatusSchema>;

export const PathNodeSchema = z.object({
  id: NodeIdSchema,
  conceptId: ConceptIdSchema,
  label: z.string().trim().min(1).max(200),
  kind: PathNodeKindSchema,
  status: PathNodeStatusSchema,
  targetTier: z.number().int().min(1).max(6),
  reason: z.string().trim().min(1).max(800),
  activityTypes: z.array(ItemTypeSchema).default([]),
  /** Node ids that must be cleared before this one. */
  requires: z.array(NodeIdSchema).default([]),
});

export type PathNode = z.infer<typeof PathNodeSchema>;

export const LearningPathSchema = z
  .object({
    version: contractVersion,
    sessionId: SessionIdSchema,
    revision: z.number().int().nonnegative(),
    createdAt: IsoDateTimeSchema,
    updatedAt: IsoDateTimeSchema,
    nodes: z.array(PathNodeSchema).min(1),
    rationale: z.string().trim().max(2000).optional(),
  })
  .superRefine((path, ctx) => {
    const ids = new Set(path.nodes.map((node) => node.id));
    for (const node of path.nodes) {
      for (const required of node.requires) {
        if (required === node.id) {
          ctx.addIssue({
            code: "custom",
            path: ["nodes"],
            message: `Node ${node.id} requires itself.`,
          });
        } else if (!ids.has(required)) {
          ctx.addIssue({
            code: "custom",
            path: ["nodes"],
            message: `Node ${node.id} requires unknown node ${required}.`,
          });
        }
      }
    }

    const visiting = new Set<string>();
    const done = new Set<string>();
    const byId = new Map(path.nodes.map((node) => [node.id, node]));
    const visit = (id: string): boolean => {
      if (done.has(id)) return false;
      if (visiting.has(id)) return true;
      visiting.add(id);
      const node = byId.get(id);
      const cyclic = (node?.requires ?? []).some((required) => visit(required));
      visiting.delete(id);
      done.add(id);
      return cyclic;
    };
    if (path.nodes.some((node) => visit(node.id))) {
      ctx.addIssue({ code: "custom", path: ["nodes"], message: "The path contains a cycle." });
    }
  });

export type LearningPath = z.infer<typeof LearningPathSchema>;

// ---------------------------------------------------------------------------
// Artifacts
// ---------------------------------------------------------------------------

export const ArtifactStatusSchema = z.enum(["candidate", "verified", "failed", "fallback"]);

export const ArtifactSpecSchema = z.object({
  version: contractVersion,
  id: ArtifactIdSchema,
  kind: ArtifactKindSchema.default("explain"),
  conceptIds: z.array(ConceptIdSchema).min(1),
  title: z.string().trim().min(1).max(200),
  brief: z.string().trim().min(1).max(12_000),
  controls: z.array(
    z.object({
      name: z.string().min(1),
      label: z.string().min(1),
      kind: z.enum(["range", "toggle", "select", "button"]),
    }),
  ),
  successCriteria: z.array(z.string().trim().min(1).max(600)).min(1),
  status: ArtifactStatusSchema,
  htmlHash: z.string().regex(/^[a-f0-9]{64}$/).optional(),
  createdAt: IsoDateTimeSchema,
});

export type ArtifactSpec = z.infer<typeof ArtifactSpecSchema>;

// ---------------------------------------------------------------------------
// Lessons
// ---------------------------------------------------------------------------

export const LessonVariableSchema = z.object({
  symbol: z.string().trim().min(1).max(40),
  /** Optional LaTeX for the symbol, so it renders with real notation. */
  latex: z.string().trim().min(1).max(160).optional(),
  meaning: z.string().trim().min(1).max(200),
});

export type LessonVariable = z.infer<typeof LessonVariableSchema>;

export const LessonEquationStepSchema = z.object({
  /** Plain-text form, kept as the fallback when no LaTeX was authored. */
  expression: z.string().trim().min(1).max(300),
  /** LaTeX for the step expression (no surrounding delimiters). */
  latex: z.string().trim().min(1).max(600).optional(),
  note: z.string().trim().min(1).max(400),
});

export type LessonEquationStep = z.infer<typeof LessonEquationStepSchema>;

export const LessonEquationSchema = z.object({
  title: z.string().trim().min(1).max(160),
  expression: z.string().trim().min(1).max(300),
  /** LaTeX for the main expression (no surrounding delimiters). */
  latex: z.string().trim().min(1).max(900).optional(),
  steps: z.array(LessonEquationStepSchema).min(1).max(6),
  variables: z.array(LessonVariableSchema).min(1).max(8),
});

export type LessonEquation = z.infer<typeof LessonEquationSchema>;

export const LessonKeyTermSchema = z.object({
  term: z.string().trim().min(1).max(80),
  meaning: z.string().trim().min(1).max(300),
});

export type LessonKeyTerm = z.infer<typeof LessonKeyTermSchema>;

export const LessonReadingSchema = z.object({
  title: z.string().trim().min(1).max(200),
  paragraphs: z.array(z.string().trim().min(1).max(2000)).min(2).max(4),
  keyPoints: z.array(z.string().trim().min(1).max(400)).min(2).max(4),
  /** Worked symbolic relation with numbered steps and named variables. */
  equations: z.array(LessonEquationSchema).max(2).default([]),
  /** Important terms highlighted in the prose with their plain-language meaning. */
  keyTerms: z.array(LessonKeyTermSchema).max(6).default([]),
});

export type LessonReading = z.infer<typeof LessonReadingSchema>;

export const LessonCheckSchema = z.object({
  item: AssessmentItemSchema,
  /** Shown after the learner answers, never before. */
  explanation: z.string().trim().min(1).max(900),
});

export type LessonCheck = z.infer<typeof LessonCheckSchema>;

export const LessonChallengeSchema = z.object({
  /** Entry tier for this lesson, adapted from the previous cleared node. */
  tier: z.number().int().min(1).max(5),
  /** The node's planned target tier before adaptation. */
  baseTier: z.number().int().min(1).max(6),
  reason: z.string().trim().min(1).max(300).nullable().default(null),
});

export type LessonChallenge = z.infer<typeof LessonChallengeSchema>;

export const LessonPackageSchema = z.object({
  version: contractVersion,
  nodeId: NodeIdSchema,
  reading: LessonReadingSchema,
  checks: z.array(LessonCheckSchema).min(1).max(3),
  /** Shown after a miss, in place of repeating the whole reading. */
  repair: z.string().trim().min(1).max(1500),
  challenge: LessonChallengeSchema.optional(),
  createdAt: IsoDateTimeSchema,
  model: z.string().min(1).max(200),
});

export type LessonPackage = z.infer<typeof LessonPackageSchema>;

// ---------------------------------------------------------------------------
// Final review
// ---------------------------------------------------------------------------

export const FINAL_SECONDS_PER_NODE = 90;
export const FINAL_MIN_SECONDS = 5 * 60;
export const FINAL_MAX_SECONDS = 20 * 60;

export const FinalReviewSchema = z.object({
  version: contractVersion,
  /** Required (critical or verify) nodes this review gates. */
  nodeIds: z.array(NodeIdSchema).min(1),
  items: z.array(AssessmentItemSchema).min(1),
  budgetSeconds: z.number().int().min(FINAL_MIN_SECONDS).max(FINAL_MAX_SECONDS),
  createdAt: IsoDateTimeSchema,
  model: z.string().min(1).max(200),
});

export type FinalReview = z.infer<typeof FinalReviewSchema>;

// ---------------------------------------------------------------------------
// Untimed refreshers (warm-ups and reviews)
// ---------------------------------------------------------------------------

export const RefreshKindSchema = z.enum(["warm_up", "review"]);
export type RefreshKind = z.infer<typeof RefreshKindSchema>;

/**
 * An untimed retrieval check. A warm-up covers every cleared node before an
 * idle session resumes; a review does the same for a completed topic. Items
 * are deterministic so the mini report is ready when the last answer lands.
 */
export const RefreshQuizNodeSchema = z.object({
  id: NodeIdSchema,
  conceptId: ConceptIdSchema,
  label: z.string().trim().min(1).max(200),
});

export const RefreshQuizSchema = z.object({
  version: contractVersion,
  kind: RefreshKindSchema,
  nodeIds: z.array(NodeIdSchema).min(1),
  /** The covered nodes and labels at authoring time, kept for reports. */
  nodes: z.array(RefreshQuizNodeSchema).default([]),
  items: z.array(AssessmentItemSchema).min(1).max(6),
  createdAt: IsoDateTimeSchema,
  model: z.string().min(1).max(200),
});

export type RefreshQuiz = z.infer<typeof RefreshQuizSchema>;

// ---------------------------------------------------------------------------
// Session events
// ---------------------------------------------------------------------------

const eventBase = {
  version: contractVersion,
  id: EventIdSchema,
  sessionId: SessionIdSchema,
  seq: z.number().int().nonnegative(),
  at: IsoDateTimeSchema,
};

const event = <T extends string, P extends z.ZodType>(type: T, payload: P) =>
  z.object({
    ...eventBase,
    type: z.literal(type),
    payload,
  });

export const SessionEventSchema = z.discriminatedUnion("type", [
  event(
    "session.created",
    z.object({
      title: z.string().min(1),
      topic: z.string().min(1),
      memoryPolicy: MemoryPolicySchema,
    }),
  ),
  event("session.renamed", z.object({ title: z.string().min(1).max(200) })),
  event("session.archived", z.object({ reason: z.string().max(400).optional() })),
  event("session.resumed", z.object({ fromPhase: SessionPhaseSchema })),
  event(
    "session.linked",
    z.object({
      parentSessionId: SessionIdSchema,
      kind: z.enum(["related_goal"]),
    }),
  ),
  event("scope.proposed", z.object({ scope: ScopeSchema })),
  event("scope.accepted", z.object({ scope: ScopeSchema })),
  event("scope.refused", z.object({ reason: z.string().max(800) })),
  event("diagnostic.blueprint", z.object({ blueprint: DiagnosticBlueprintSchema })),
  event(
    "diagnostic.started",
    z.object({
      blueprintId: z.string().min(1),
      budgetSeconds: z.number().int().min(300).max(1200),
      plannedItemCount: z.number().int().nonnegative(),
    }),
  ),
  event("diagnostic.item_served", z.object({ itemId: ItemIdSchema })),
  event("attempt.recorded", z.object({ attempt: AttemptSchema })),
  event(
    "attempt.graded",
    z.object({
      attemptId: AttemptIdSchema,
      grading: GradingSchema,
    }),
  ),
  event(
    "diagnostic.completed",
    z.object({
      reason: z.enum(["timeout", "finished", "blueprint_exhausted", "skip_limit"]),
      answeredCount: z.number().int().nonnegative(),
      unansweredCount: z.number().int().nonnegative(),
    }),
  ),
  event("profile.generated", z.object({ profile: ProfileSchema })),
  event("evidence.recorded", z.object({ evidence: EvidenceSchema })),
  event(
    "assumption.presented",
    z.object({ assumption: AssumptionSchema }),
  ),
  event(
    "assumption.answered",
    z.object({
      assumptionId: AssumptionIdSchema,
      response: AssumptionResponseSchema,
      responseText: z.string().max(2000).optional(),
    }),
  ),
  event("path.updated", z.object({ path: LearningPathSchema, reason: z.string().max(1200) })),
  event(
    "artifact.forged",
    z.object({
      nodeId: NodeIdSchema,
      key: z.string().regex(/^[a-f0-9]{64}$/),
      artifact: ArtifactSpecSchema,
      attempts: z.number().int().min(1).max(5),
    }),
  ),
  event(
    "artifact.failed",
    z.object({
      nodeId: NodeIdSchema,
      key: z.string().regex(/^[a-f0-9]{64}$/),
      kind: ArtifactKindSchema.default("explain"),
      failures: z.array(z.string().min(1).max(2000)).min(1).max(30),
      attempts: z.number().int().min(1).max(5),
      model: z.string().min(1).max(200).optional(),
      promptVersion: z.string().min(1).max(120).optional(),
    }),
  ),
  event(
    "game.forged",
    z.object({
      key: z.string().regex(/^[a-f0-9]{64}$/),
      context: z.enum(["lesson", "diagnostic", "final", "quest"]).default("lesson"),
      nodeId: NodeIdSchema.optional(),
      attempts: z.number().int().min(1).max(5).default(1),
      blind: z.boolean().default(false),
      title: z.string().trim().min(1).max(200),
      subtitle: z.string().trim().max(400).default(""),
      goal: z.string().trim().max(400).default(""),
      howTo: z.string().trim().max(800).default(""),
    }),
  ),
  event(
    "game.started",
    z.object({
      gameKey: z.string().regex(/^[a-f0-9]{64}$/),
      nodeId: NodeIdSchema.optional(),
      context: z.enum(["lesson", "diagnostic", "final", "quest"]).default("lesson"),
      seed: z.number().int().nonnegative(),
    }),
  ),
  event(
    "game.finished",
    z.object({
      gameKey: z.string().regex(/^[a-f0-9]{64}$/),
      nodeId: NodeIdSchema.optional(),
      context: z.enum(["lesson", "diagnostic", "final", "quest"]).default("lesson"),
      seed: z.number().int().nonnegative(),
      outcome: GameOutcomeSchema,
      trace: z.array(GameTraceEntrySchema).min(1).max(12),
      summary: z.string().trim().min(1).max(2400),
      insightKind: z
        .enum(["clean", "single_violation", "multiple_violations", "no_signal"])
        .optional(),
      candidateIds: z.array(z.string().max(20)).max(4).default([]),
    }),
  ),
  event(
    "game.failed",
    z.object({
      nodeId: NodeIdSchema.optional(),
      key: z.string().regex(/^[a-f0-9]{64}$/),
      context: z.enum(["lesson", "diagnostic", "final", "quest"]).default("lesson"),
      failures: z.array(z.string().min(1).max(2000)).min(1).max(30),
      attempts: z.number().int().min(1).max(5),
      model: z.string().min(1).max(200).optional(),
      promptVersion: z.string().min(1).max(120).optional(),
    }),
  ),
  event(
    "game.decided",
    z.object({
      nodeId: NodeIdSchema.optional(),
      context: z.enum(["lesson", "diagnostic", "final", "quest"]).default("lesson"),
    }),
  ),
  event(
    "lesson.step.started",
    z.object({ nodeId: NodeIdSchema, artifactId: ArtifactIdSchema.optional() }),
  ),
  event("lesson.package", z.object({ nodeId: NodeIdSchema, lesson: LessonPackageSchema })),
  event(
    "lesson.check.answered",
    z.object({
      nodeId: NodeIdSchema,
      check: LessonCheckSchema,
      attempt: AttemptSchema,
    }),
  ),
  event(
    "lesson.step.completed",
    z.object({ nodeId: NodeIdSchema, evidenceIds: z.array(EvidenceIdSchema).default([]) }),
  ),
  event(
    "lesson.insight.presented",
    z.object({
      nodeId: NodeIdSchema.optional(),
      context: z.enum(["lesson", "diagnostic", "final", "quest"]).default("lesson"),
      gameKey: z.string().regex(/^[a-f0-9]{64}$/).optional(),
      kind: z.enum(["clean", "single_violation", "multiple_violations", "no_signal"]),
      summary: z.string().trim().min(1).max(2000),
      patternId: z.string().max(20).optional(),
      candidateIds: z.array(z.string().max(20)).max(4).default([]),
      question: z.string().max(500).optional(),
      ambiguous: z.boolean().default(false),
    }),
  ),
  event(
    "lesson.insight.answered",
    z.object({
      nodeId: NodeIdSchema.optional(),
      context: z.enum(["lesson", "diagnostic", "final", "quest"]).default("lesson"),
      gameKey: z.string().regex(/^[a-f0-9]{64}$/).optional(),
      response: z.enum(["confirmed", "corrected"]),
      assumption: z.string().trim().min(1).max(800),
      patternId: z.string().max(20).optional(),
    }),
  ),
  event("final.package", z.object({ review: FinalReviewSchema })),
  event(
    "final.started",
    z.object({
      budgetSeconds: z.number().int().min(FINAL_MIN_SECONDS).max(FINAL_MAX_SECONDS),
      plannedItemCount: z.number().int().positive(),
    }),
  ),
  event(
    "final.item.answered",
    z.object({ item: AssessmentItemSchema, attempt: AttemptSchema }),
  ),
  event(
    "final.attempt.graded",
    z.object({ attemptId: AttemptIdSchema, grading: GradingSchema }),
  ),
  event(
    "final.completed",
    z.object({
      passed: z.boolean(),
      clearedNodeIds: z.array(NodeIdSchema),
      reopenedNodeIds: z.array(NodeIdSchema),
    }),
  ),
  event(
    "refresh.package",
    z.object({ quiz: RefreshQuizSchema }),
  ),
  event(
    "refresh.item.answered",
    z.object({
      kind: RefreshKindSchema,
      item: AssessmentItemSchema,
      attempt: AttemptSchema,
    }),
  ),
  event(
    "refresh.skipped",
    z.object({
      kind: RefreshKindSchema,
      reason: z.enum(["learner_declined", "stopped_early"]),
    }),
  ),
  event(
    "refresh.completed",
    z.object({
      kind: RefreshKindSchema,
      answeredCount: z.number().int().nonnegative(),
      correctCount: z.number().int().nonnegative(),
      refreshedNodeIds: z.array(NodeIdSchema),
      needsRefreshNodeIds: z.array(NodeIdSchema),
    }),
  ),
  event(
    "refresh.acknowledged",
    z.object({ kind: RefreshKindSchema }),
  ),
  event(
    "explore.quest",
    z.object({
      kind: z.enum(["deeper", "broader", "applied"]),
      nodeId: NodeIdSchema,
    }),
  ),
  event(
    "session.completed",
    z.object({
      outcome: z.enum(["passed", "completed_with_gaps", "ended_early"]),
      summary: z.string().max(2000).optional(),
    }),
  ),
]);

export type SessionEvent = z.infer<typeof SessionEventSchema>;
export type SessionEventType = SessionEvent["type"];
