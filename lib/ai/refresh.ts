import { z } from "zod";

import {
  CapabilitySchema,
  type LearningPath,
  type PathNode,
  type Profile,
  type RefreshKind,
  type Scope,
} from "@/lib/domain/schemas";
import {
  enumValue,
  isRecord,
  numberValue,
  objectList,
  optionalTextValue,
  strandIdValue,
} from "@/lib/model/normalize";
import type { ModelGateway, ModelMessage } from "@/lib/model/types";

export const RefreshProposalSchema = z.object({
  items: z
    .array(
      z.object({
        /** One or more cleared strands this item checks. */
        strandIds: z.array(z.string().trim().min(1)).min(1).max(3),
        capability: CapabilitySchema,
        tier: z.number().int().min(1).max(6),
        type: z.enum(["mcq", "numeric"]),
        prompt: z.string().trim().min(1).max(3000),
        options: z
          .array(
            z.object({
              label: z.string().trim().min(1).max(1200),
              misconception: z.string().trim().max(400).optional(),
            }),
          )
          .max(6)
          .default([]),
        correctIndex: z.number().int().nonnegative().optional(),
        numericAnswer: z.number().finite().optional(),
        tolerance: z.number().nonnegative().optional(),
        unit: z.string().trim().max(60).optional(),
        expectedSeconds: z.number().int().min(10).max(300).optional(),
      }),
    )
    .min(1)
    .max(24),
});

export function normalizeRefreshProposalInput(raw: unknown): unknown {
  if (!isRecord(raw)) return raw;

  const items = objectList(raw.items, (item) => {
    const rawStrandIds = item.strandIds;
    const strandIds =
      typeof rawStrandIds === "string" || typeof rawStrandIds === "number"
        ? [strandIdValue(rawStrandIds)]
        : Array.isArray(rawStrandIds)
          ? rawStrandIds.map(strandIdValue)
          : rawStrandIds;
    return {
      ...item,
      strandIds,
      capability: enumValue(item.capability),
      tier: numberValue(item.tier),
      type: enumValue(item.type),
      prompt: typeof item.prompt === "string" ? item.prompt.trim() : item.prompt,
      options: objectList(item.options, (option) => ({
        label: typeof option.label === "string" ? option.label.trim() : option.label,
        misconception: optionalTextValue(option.misconception),
      })),
      correctIndex: numberValue(item.correctIndex),
      numericAnswer: numberValue(item.numericAnswer),
      tolerance: numberValue(item.tolerance),
      unit: optionalTextValue(item.unit),
      expectedSeconds: numberValue(item.expectedSeconds),
    };
  });

  return { ...raw, items };
}

export type RefreshProposal = z.infer<typeof RefreshProposalSchema>;

export interface RefreshRequest {
  kind: RefreshKind;
  path: LearningPath | null;
  /** Explicit nodes to cover; defaults to every cleared node on the path. */
  nodes?: PathNode[];
  scope: Scope;
  profile: Profile | null;
  model: string;
  /** Coverage problems from a rejected proposal, used once for a repair pass. */
  gaps?: string[];
  signal?: AbortSignal;
}

export function strandIdFor(node: Pick<PathNode, "conceptId">): string {
  return node.conceptId.startsWith("cpt_") ? node.conceptId.slice(4) : node.conceptId;
}

export function clearedNodesFor(path: LearningPath | null): PathNode[] {
  return path?.nodes.filter((node) => node.status === "cleared") ?? [];
}

export function refreshMessages(request: RefreshRequest): ModelMessage[] {
  const nodes = request.nodes ?? clearedNodesFor(request.path);
  const beliefs = new Map<string, string[]>();
  for (const belief of request.profile?.beliefs ?? []) {
    const list = beliefs.get(belief.conceptId) ?? [];
    list.push(`${belief.capability}: ${belief.status} (${Math.round(belief.confidence * 100)}%)`);
    beliefs.set(belief.conceptId, list);
  }

  const heading =
    request.kind === "warm_up"
      ? "You write an untimed warm-up pop quiz for a learner returning to an unfinished session after a break."
      : "You write an untimed review quiz for a learner revisiting a completed topic weeks later.";
  const purpose =
    request.kind === "warm_up"
      ? "The session resumes after this check. Its job is to show what still holds, not to teach something new."
      : "The topic is complete. Its job is to show what was retained, not to repeat the final review.";

  const nodeLines = nodes
    .map((node, index) => {
      const notes = beliefs.get(node.conceptId)?.join("; ") ?? "no direct evidence";
      return [
        `${index + 1}. strandId=${strandIdFor(node)} — ${node.label}`,
        `   target tier ${node.targetTier}; cleared as a ${node.kind} node: ${node.reason}`,
        `   earlier evidence: ${notes}`,
      ].join("\n");
    })
    .join("\n");

  const repair =
    request.gaps && request.gaps.length > 0
      ? [
          "",
          "The previous set failed these checks. Fix every one and return the whole set again:",
          ...request.gaps.map((gap) => `- ${gap}`),
        ].join("\n")
      : "";

  return [
    {
      role: "system",
      content: [
        heading,
        purpose,
        "",
        "Rules:",
        "- Use exactly the strandId values given. Never invent a strand.",
        "- Cover every listed strand with at least one item. Use 3 to 6 items total; when more than 6 strands are listed, combine related strands in one item's `strandIds` so every strand is still covered within 6 items.",
        "- An item may cover more than one strand by listing them in `strandIds`, but only when one prompt naturally needs both.",
        "- Use only `mcq` or `numeric` items. No written, code or matching items.",
        "- Stay at or below the highest target tier among the strands the item covers. This is retrieval and application, not a climb.",
        "- Vary capabilities. Include at least one transfer item for a review.",
        "- Write fresh prompts. Never copy a lesson check or a final-review item.",
        "- Every MCQ needs 3 or 4 options, a correctIndex, and a misconception note on each distractor.",
        "- A numeric item needs one numericAnswer and a tolerance; name the unit in the prompt when it matters.",
        "- No hints, no references to other items, no answer revealed in the prompt.",
        "- Keep every prompt answerable on its own, in plain neutral English. No encouragement or persona.",
        repair,
        "",
        "Return one JSON object with an `items` array.",
      ].join("\n"),
    },
    {
      role: "user",
      content: [
        `Goal: ${request.scope.goal}`,
        request.scope.depth ? `Intended depth: ${request.scope.depth}` : "",
        "",
        "Cleared strands to cover:",
        nodeLines,
        "",
        request.kind === "warm_up" ? "Write the warm-up quiz." : "Write the review quiz.",
      ]
        .filter((line) => line !== "")
        .join("\n"),
    },
  ];
}

export async function authorRefreshQuiz(
  gateway: ModelGateway,
  request: RefreshRequest,
): Promise<RefreshProposal> {
  const result = await gateway.generateJson({
    model: request.model,
    messages: refreshMessages(request),
    schema: RefreshProposalSchema,
    schemaName: request.kind === "warm_up" ? "warm_up_quiz" : "review_quiz",
    normalize: normalizeRefreshProposalInput,
    maxOutputTokens: 5000,
    temperature: 0.4,
    signal: request.signal,
  });
  return result.value;
}
