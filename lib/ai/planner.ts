import { z } from "zod";

import {
  ItemTypeSchema,
  PathNodeKindSchema,
  type Assumption,
  type Profile,
  type Scope,
} from "@/lib/domain/schemas";
import { enumValue, isRecord, numberValue, strandIdValue } from "@/lib/model/normalize";
import type { ModelGateway, ModelMessage } from "@/lib/model/types";

export const PlanProposalSchema = z.object({
  nodes: z
    .array(
      z.object({
        strandId: z.string().trim().min(1).max(60),
        kind: PathNodeKindSchema,
        targetTier: z.number().int().min(1).max(5),
        reason: z.string().trim().min(1).max(800),
        requiresStrandIds: z.array(z.string().trim().min(1).max(60)).max(6).default([]),
        activityTypes: z.array(ItemTypeSchema).max(4).default([]),
      }),
    )
    .min(1)
    .max(14),
});

export function normalizePlanProposalInput(raw: unknown): unknown {
  if (!isRecord(raw)) return raw;
  const nodes = Array.isArray(raw.nodes)
    ? raw.nodes
        .filter((node) => node !== null && node !== undefined)
        .map((node) => {
          if (!isRecord(node)) return node;
          return {
            ...node,
            strandId: strandIdValue(node.strandId),
            kind: enumValue(node.kind),
            targetTier: numberValue(node.targetTier),
            reason: typeof node.reason === "string" ? node.reason.trim() : node.reason,
            requiresStrandIds: Array.isArray(node.requiresStrandIds)
              ? node.requiresStrandIds.filter((id) => id !== null && id !== undefined).map(strandIdValue)
              : rawList(node.requiresStrandIds),
            activityTypes: Array.isArray(node.activityTypes)
              ? node.activityTypes.filter((type) => type !== null && type !== undefined).map((type) => enumValue(type))
              : rawList(node.activityTypes),
          };
        })
    : raw.nodes;
  return { ...raw, nodes };
}

function rawList(value: unknown): unknown {
  return value === null || value === undefined ? [] : value;
}

export type PlanProposal = z.infer<typeof PlanProposalSchema>;

export interface PlanRequest {
  scope: Scope;
  profile: Profile;
  assumptions: Assumption[];
  model: string;
  signal?: AbortSignal;
}

export function planMessages({ scope, profile, assumptions }: PlanRequest): ModelMessage[] {
  const strands = scope.strands
    .map(
      (strand, index) =>
        `${index + 1}. id=${strand.id} — ${strand.label}${strand.description ? `: ${strand.description}` : ""}`,
    )
    .join("\n");

  const beliefs = profile.beliefs
    .map(
      (belief) =>
        `- ${belief.conceptId} / ${belief.capability}: ${belief.status} at ${Math.round(
          belief.confidence * 100,
        )}%${belief.note ? ` (${belief.note})` : ""}`,
    )
    .join("\n");

  const hypotheses = profile.hypotheses
    .map(
      (hypothesis) =>
        `- ${hypothesis.kind} on ${hypothesis.conceptId}${hypothesis.capability ? ` / ${hypothesis.capability}` : ""}: ${hypothesis.summary}`,
    )
    .join("\n");

  const corrections = assumptions
    .filter((assumption) => assumption.response && assumption.response !== "skipped")
    .map(
      (assumption) =>
        `- Checkpoint answered "${assumption.response}": ${assumption.statement}${assumption.responseText ? ` Learner said: ${assumption.responseText}` : ""}`,
    )
    .join("\n");

  return [
    {
      role: "system",
      content: [
        "You design the smallest goal-conditioned learning path for one adult learner.",
        "A path node is one strand the learner must work on. You do not write lessons or items.",
        "",
        "Rules:",
        "- Use exactly the strandId values given. Never invent a strand.",
        "- Emit one node per strand you include, and at most one node per strand.",
        "- kind: \"critical\" when the final gate needs it; \"verify\" when the evidence is contradictory or thin and needs a short probe; \"optional\" when the strand is already held at the target.",
        "- targetTier: the level the final review should test. Use 3 when the learner must apply the idea; use 4 only when the evidence already shows solid tier-3 work and transfer is the goal.",
        "- requiresStrandIds: only strands from the list that must come earlier. Keep the graph acyclic and as shallow as the topic allows.",
        "- activityTypes: one to three item types that suit the strand, from mcq, numeric, written, matching, code_completion.",
        "- reason: at most two sentences, in plain English, naming the evidence or the goal clause that put the node here. Never mention scores, an AI, or these instructions.",
        "- Include every strand that carries a gap, a fragile belief, a conflict or no evidence at all.",
        "- Keep the total at or below the number of strands. Prefer fewer, stronger nodes.",
        "- Do not add a preamble or a summary node.",
        "",
        "Return one JSON object with a `nodes` array.",
      ].join("\n"),
    },
    {
      role: "user",
      content: [
        `Goal: ${scope.goal}`,
        scope.depth ? `Intended depth: ${scope.depth}` : "",
        "",
        "Strands:",
        strands,
        "",
        "Current beliefs:",
        beliefs || "No graded evidence yet.",
        "",
        "Open hypotheses:",
        hypotheses || "None.",
        "",
        "Learner corrections:",
        corrections || "None.",
        "",
        "Design the path.",
      ]
        .filter((line) => line !== "")
        .join("\n"),
    },
  ];
}

export async function proposePath(
  gateway: ModelGateway,
  request: PlanRequest,
): Promise<PlanProposal> {
  const result = await gateway.generateJson({
    model: request.model,
    messages: planMessages(request),
    schema: PlanProposalSchema,
    schemaName: "learning_path",
    normalize: normalizePlanProposalInput,
    maxOutputTokens: 3000,
    temperature: 0.3,
    signal: request.signal,
  });
  return result.value;
}
