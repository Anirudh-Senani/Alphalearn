import { z } from "zod";

import {
  BeliefStatusSchema,
  CapabilitySchema,
  ConceptIdSchema,
  EvidenceIdSchema,
  IsoDateTimeSchema,
  SessionIdSchema,
} from "@/lib/domain/schemas";

export const MEMORY_VERSION = 1 as const;

export const LearnerBeliefRecordSchema = z.object({
  version: z.literal(MEMORY_VERSION),
  id: z.string().regex(/^lrn_[a-z0-9]+$/),
  sessionId: SessionIdSchema,
  sessionTitle: z.string().min(1),
  conceptId: ConceptIdSchema,
  conceptLabel: z.string().min(1),
  capability: CapabilitySchema,
  status: BeliefStatusSchema,
  confidence: z.number().min(0).max(1),
  evidenceIds: z.array(EvidenceIdSchema).default([]),
  note: z.string().optional(),
  recordedAt: IsoDateTimeSchema,
});

export type LearnerBeliefRecord = z.infer<typeof LearnerBeliefRecordSchema>;

export const PatternKindSchema = z.enum([
  "recurring_misconception",
  "capability_weakness",
  "confidence_shift",
]);
export type PatternKind = z.infer<typeof PatternKindSchema>;

export const PATTERN_LABELS: Record<PatternKind, string> = {
  recurring_misconception: "Recurring misconception",
  capability_weakness: "Capability watch",
  confidence_shift: "Confidence shift",
};

/**
 * A thresholded, labelled pattern derived from stored evidence. An automatic
 * pattern is a hypothesis to inspect, not a fact, and can be dismissed.
 */
export const LearnerPatternSchema = z.object({
  version: z.literal(MEMORY_VERSION),
  id: z.string().regex(/^pat_[a-z0-9]+$/),
  kind: PatternKindSchema,
  label: z.string().min(1),
  summary: z.string().min(1),
  confidence: z.number().min(0).max(1),
  evidenceCount: z.number().int().nonnegative(),
  sessionIds: z.array(SessionIdSchema).min(1),
  evidenceIds: z.array(EvidenceIdSchema).default([]),
  threshold: z.string().min(1),
  detectedAt: IsoDateTimeSchema,
});

export type LearnerPattern = z.infer<typeof LearnerPatternSchema>;

export const AdvancedThresholdSchema = z.object({
  sessions: z.number().int().min(1).max(100).default(5),
  conceptHistories: z.number().int().min(1).max(1000).default(20),
});

export const DEFAULT_ADVANCED_THRESHOLD = { sessions: 5, conceptHistories: 20 } as const;

export const LearnerPreferencesSchema = z.object({
  version: z.literal(MEMORY_VERSION),
  dismissedPatternIds: z.array(z.string()).default([]),
  confirmedAdvancedHypothesisIds: z.array(z.string().regex(/^hyp_[a-f0-9]{16}$/)).default([]),
  dismissedAdvancedHypothesisIds: z.array(z.string().regex(/^hyp_[a-f0-9]{16}$/)).default([]),
  advancedThreshold: AdvancedThresholdSchema.default({
    sessions: DEFAULT_ADVANCED_THRESHOLD.sessions,
    conceptHistories: DEFAULT_ADVANCED_THRESHOLD.conceptHistories,
  }),
  updatedAt: IsoDateTimeSchema.optional(),
});

export type LearnerPreferences = z.infer<typeof LearnerPreferencesSchema>;

export function defaultPreferences(): LearnerPreferences {
  return LearnerPreferencesSchema.parse({ version: 1 });
}

export interface AdvancedAnalysisFile {
  id: string;
  createdAt: string;
  markdown: string;
  hypotheses?: AdvancedHypothesis[];
}

export const AdvancedHypothesisSchema = z.object({
  id: z.string().regex(/^hyp_[a-f0-9]{16}$/),
  summary: z.string().min(1),
  confidence: z.number().min(0).max(1),
  alternative: z.string().min(1),
  disambiguator: z.string().min(1),
  citations: z.array(
    z.object({
      sessionId: SessionIdSchema,
      sessionTitle: z.string().min(1),
      evidenceIds: z.array(EvidenceIdSchema),
    }),
  ),
});

/** Evidence-cited hypothesis written to learner/advanced/<id>.md. */
export type AdvancedHypothesis = z.infer<typeof AdvancedHypothesisSchema>;
