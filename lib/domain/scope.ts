import { z } from "zod";

import { ScopeSchema, type Scope } from "@/lib/domain/schemas";
import {
  enumValue,
  isRecord,
  objectList,
  optionalTextValue,
  stringList,
  stripNullObjectKeys,
  textValue,
} from "@/lib/model/normalize";

const VERDICT_ALIASES: Record<string, string> = {
  accept: "accepted",
  approve: "accepted",
  approved: "accepted",
};

const REFUSAL_REASONS: Record<string, string> = {
  safety: "safety",
  unsafe: "safety",
  harm: "safety",
  harmful: "safety",
  support: "support",
  unsupported: "support",
  not_verifiable: "support",
  unverifiable: "support",
  verifiability: "support",
  regulated_advice: "regulated_advice",
  regulated: "regulated_advice",
  professional_advice: "regulated_advice",
};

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

/**
 * Normalise common provider drift before validating a scope proposal:
 * string strands, name/title aliases, null optionals, casing, and
 * contradictory refusal fields.
 */
export function normalizeScopeProposalInput(raw: unknown): unknown {
  if (!isRecord(raw)) return raw;

  const verdict = enumValue(raw.verdict, VERDICT_ALIASES);
  const refusalKey = typeof raw.refusalReason === "string" ? enumValue(raw.refusalReason) : undefined;
  const refusalReason =
    typeof refusalKey === "string" ? REFUSAL_REASONS[refusalKey] : undefined;

  const strands = Array.isArray(raw.strands)
    ? raw.strands
        .filter((strand) => strand !== null && strand !== undefined)
        .map((strand) => {
          if (typeof strand === "string") return { label: strand.trim() };
          if (!isRecord(strand)) return strand;
          return {
            label: textValue(strand.label ?? strand.name ?? strand.title),
            description: optionalTextValue(
              strand.description ?? strand.detail ?? strand.summary,
            ),
          };
        })
    : raw.strands;

  const proposal: Record<string, unknown> = {
    verdict,
    goal: typeof raw.goal === "string" ? raw.goal.trim() : (raw.goal ?? ""),
    strands,
    prerequisites: stringList(raw.prerequisites),
    depth: optionalTextValue(raw.depth),
    clarifyingQuestion: optionalTextValue(raw.clarifyingQuestion),
    refusalReason,
    refusalMessage: optionalTextValue(raw.refusalMessage),
  };

  if (verdict === "accepted") {
    delete proposal.refusalReason;
    delete proposal.refusalMessage;
  } else {
    // A refusal stores no teaching strands.
    proposal.goal = "";
    proposal.strands = [];
  }

  return proposal;
}

/** Normalise and validate a raw scope proposal (used by tests and offline replay). */
export function parseScopeProposal(raw: unknown): ScopeProposal {
  return ScopeProposalSchema.parse(
    stripNullObjectKeys(normalizeScopeProposalInput(stripNullObjectKeys(raw))),
  );
}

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
  const budget = options.diagnosticBudgetSeconds ?? 1200;

  if (accepted && proposal.strands.length === 0) {
    throw new Error("An accepted scope needs at least one strand.");
  }
  if (accepted && proposal.goal.trim() === "") {
    throw new Error("An accepted scope needs a goal.");
  }

  const scope = ScopeSchema.parse({
    version: 1,
    goal: accepted ? proposal.goal : "Not accepted",
    strands: (accepted ? proposal.strands : []).map((strand, index) => ({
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
    refusalReason: accepted ? undefined : proposal.refusalReason,
    refusalMessage: accepted ? undefined : proposal.refusalMessage,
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
