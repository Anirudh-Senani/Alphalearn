import type { LearningPath, PathNode, Profile, Scope } from "@/lib/domain/schemas";
import { requiredNodes } from "@/lib/final/rules";
import type { ModelGateway, ModelMessage } from "@/lib/model/types";
import {
  BlueprintProposalSchema,
  normalizeBlueprintProposalInput,
  type BlueprintProposal,
} from "@/lib/diagnostic/blueprint";

export interface FinalReviewRequest {
  path: LearningPath;
  scope: Scope;
  profile: Profile | null;
  model: string;
  /** Coverage problems from a rejected proposal, used once for a repair pass. */
  gaps?: string[];
  signal?: AbortSignal;
}

function strandIdFor(node: PathNode): string {
  return node.conceptId.startsWith("cpt_") ? node.conceptId.slice(4) : node.conceptId;
}

export function finalReviewMessages(request: FinalReviewRequest): ModelMessage[] {
  const nodes = requiredNodes(request.path);
  const beliefs = new Map<string, string[]>();
  for (const belief of request.profile?.beliefs ?? []) {
    const list = beliefs.get(belief.conceptId) ?? [];
    list.push(`${belief.capability}: ${belief.status} (${Math.round(belief.confidence * 100)}%)`);
    beliefs.set(belief.conceptId, list);
  }

  const nodeLines = nodes
    .map((node, index) => {
      const notes = beliefs.get(node.conceptId)?.join("; ") ?? "no direct evidence";
      return [
        `${index + 1}. strandId=${strandIdFor(node)} — ${node.label}`,
        `   target tier ${node.targetTier}; why it is required: ${node.reason}`,
        `   current beliefs: ${notes}`,
      ].join("\n");
    })
    .join("\n");

  const repair =
    request.gaps && request.gaps.length > 0
      ? [
          "",
          "The previous set failed these coverage checks. Fix every one and return the whole set again:",
          ...request.gaps.map((gap) => `- ${gap}`),
        ].join("\n")
      : "";

  return [
    {
      role: "system",
      content: [
        "You author an unseen, timed final review for a learning harness.",
        "The learner has already been taught every required node. This review decides whether the path may close.",
        "",
        "Rules:",
        "- Use exactly the strandId values given. Never invent a strand.",
        "- For every listed node, write exactly two items:",
        "  1. one item at the node's target tier that tests its central idea directly;",
        "  2. one transfer item: capability `transfer`, the same idea used in a new case, representation or edge condition.",
        "- Across the whole set, include at least one written item with 2 to 4 rubric criteria. Cap written answers at 300 words.",
        "- Vary item types; use numeric items where the idea has a computable quantity.",
        "- Every MCQ needs 3 or 4 options, a correctIndex, and a misconception note on each distractor.",
        "- No hints, no references to other items, no answer revealed in the prompt.",
        "- Items are independent. Do not repeat a prompt already used in the diagnostic or lessons.",
        "- Keep prompts answerable from the prompt alone, in plain neutral English. No encouragement or persona.",
        "- expectedSeconds: 45-90 for MCQ, 90-180 for numeric, 180-300 for written.",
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
        "Required nodes:",
        nodeLines,
        "",
        "Write the final review.",
      ]
        .filter((line) => line !== "")
        .join("\n"),
    },
  ];
}

export async function authorFinalReview(
  gateway: ModelGateway,
  request: FinalReviewRequest,
): Promise<BlueprintProposal> {
  const result = await gateway.generateJson({
    model: request.model,
    messages: finalReviewMessages(request),
    schema: BlueprintProposalSchema,
    schemaName: "final_review",
    normalize: normalizeBlueprintProposalInput,
    maxOutputTokens: 8000,
    temperature: 0.4,
    signal: request.signal,
  });
  return result.value;
}
