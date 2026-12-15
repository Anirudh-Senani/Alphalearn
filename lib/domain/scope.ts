import { z } from "zod";

import { ScopeSchema, type Scope } from "@/lib/domain/schemas";

/** What the model is allowed to propose. The host owns ids, timing and version. */
export const ScopeProposalSchema = z.object({
  verdict: z.enum(["accepted", "refused_unsafe", "refused_unsupported"]),
  goal: z.string().trim().max(500).default(""),
  strands: z
    .array(
      z.object({
        label: z.string().trim().min(1).max(160),
        description: z.string().trim().max(600).optional(),
      }),
    )
    .max(6)
    .default([]),
  prerequisites: z.array(z.string().trim().min(1).max(300)).max(12).default([]),
  depth: z.string().trim().max(400).optional(),
  clarifyingQuestion: z.string().trim().max(400).optional(),
  refusalReason: z.enum(["safety", "support", "regulated_advice"]).optional(),
  refusalMessage: z.string().trim().max(800).optional(),
});

export type ScopeProposal = z.infer<typeof ScopeProposalSchema>;

export interface ScopeFromProposalOptions {
  diagnosticBudgetSeconds?: number;
  clarificationAnswer?: string;
}

/**
 * Convert a model proposal into the host-owned scope record.
 * Strands get stable, ordinal ids and the diagnostic budget is host-controlled.
 */
export function scopeFromProposal(
  proposal: ScopeProposal,
  options: ScopeFromProposalOptions = {},
): Scope {
  const accepted = proposal.verdict === "accepted";
  const budget = options.diagnosticBudgetSeconds ?? 900;

  if (accepted && proposal.strands.length === 0) {
    throw new Error("An accepted scope needs at least one strand.");
  }
  if (accepted && proposal.goal.trim() === "") {
    throw new Error("An accepted scope needs a goal.");
  }

  const scope = ScopeSchema.parse({
    version: 1,
    goal: accepted ? proposal.goal : "Not accepted",
    strands: proposal.strands.map((strand, index) => ({
      id: `strand_${index + 1}`,
      label: strand.label,
      description: strand.description,
    })),
    prerequisites: proposal.prerequisites,
    depth: proposal.depth,
    clarification: proposal.clarifyingQuestion
      ? {
          question: proposal.clarifyingQuestion,
          answer: options.clarificationAnswer?.trim() || undefined,
        }
      : undefined,
    verdict: proposal.verdict,
    refusalReason: proposal.refusalReason,
    refusalMessage: proposal.refusalMessage,
    diagnosticBudgetSeconds: budget,
  });

  return scope;
}

/** Apply a learner's edits to a proposed scope without letting them change the host fields. */
export function editScope(
  scope: Scope,
  edits: {
    goal?: string;
    depth?: string;
    clarificationAnswer?: string;
    diagnosticBudgetSeconds?: number;
  },
): Scope {
  return ScopeSchema.parse({
    ...scope,
    goal: edits.goal?.trim() || scope.goal,
    depth: edits.depth?.trim() || scope.depth,
    clarification: scope.clarification
      ? {
          ...scope.clarification,
          answer: edits.clarificationAnswer?.trim() || scope.clarification.answer,
        }
      : undefined,
    diagnosticBudgetSeconds: edits.diagnosticBudgetSeconds ?? scope.diagnosticBudgetSeconds,
  });
}
