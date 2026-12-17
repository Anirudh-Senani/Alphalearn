import type { Scope } from "@/lib/domain/schemas";
import {
  BlueprintProposalSchema,
  normalizeBlueprintProposalInput,
  type BlueprintProposal,
} from "@/lib/diagnostic/blueprint";
import type { ModelGateway, ModelMessage } from "@/lib/model/types";

export interface BlueprintRequest {
  scope: Scope;
  model: string;
  signal?: AbortSignal;
}

export function blueprintMessages(scope: Scope): ModelMessage[] {
  const strands = scope.strands
    .map(
      (strand, index) =>
        `${index + 1}. id=${strand.id} — ${strand.label}${strand.description ? `: ${strand.description}` : ""}`,
    )
    .join("\n");

  return [
    {
      role: "system",
      content: [
        "You author the items for a timed, adaptive diagnostic in a learning harness.",
        "Every item must be answerable from the prompt alone, with no external material and no hints.",
        "",
        "Rules:",
        "- Use exactly the strandId values given. Never invent a strand.",
        "- Produce 3 to 5 items per strand, for a total of 16 to 24.",
        "- Across each strand, cover tiers 1, 2, 3 and 4 at least once. Tier 1 is recall; tier 2 is a direct application; tier 3 combines a prerequisite or a second step; tier 4 transfers the idea to a new representation or edge case.",
        "- Mix item types: every strand needs at least one written item; include numeric items for strands with computation; MCQs must have 3 or 4 options.",
        "- For an MCQ, supply the options in a fixed order, set correctIndex to the zero-based index of the correct option, and give every distractor a short misconception note.",
        "- For a numeric item, supply numericAnswer and a tolerance. Put the unit in the prompt, not only in a separate field.",
        "- For a written item, supply 2 to 4 rubric criteria that a grader can check independently. Cap the answer at 300 words.",
        "- Use only the item types mcq, numeric and written.",
        "- expectedSeconds should be realistic: about 45-90 for MCQ, 90-180 for numeric, 180-300 for written.",
        "- Make each item independent. Never refer to another item by number, and never reveal its answer.",
        "- Do not add a preamble, encouragement, or a request for feedback.",
        "- Avoid trick questions and culturally specific assumptions.",
        "",
        "Content quality matters more than volume. A smaller set of unambiguous items is better than a large set with contested answers.",
      ].join("\n"),
    },
    {
      role: "user",
      content: [
        `Goal: ${scope.goal}`,
        scope.depth ? `Intended depth: ${scope.depth}` : "",
        `Prerequisites to probe where relevant: ${scope.prerequisites.join(", ") || "none listed"}`,
        "",
        "Strands:",
        strands,
        "",
        "Return one JSON object with an `items` array. Each item uses: strandId, capability, tier, type, prompt, and the fields required for its type.",
      ]
        .filter((line) => line !== "")
        .join("\n"),
    },
  ];
}

export async function authorBlueprint(
  gateway: ModelGateway,
  request: BlueprintRequest,
): Promise<BlueprintProposal> {
  const result = await gateway.generateJson({
    model: request.model,
    messages: blueprintMessages(request.scope),
    schema: BlueprintProposalSchema,
    schemaName: "diagnostic_blueprint",
    normalize: normalizeBlueprintProposalInput,
    maxOutputTokens: 8000,
    temperature: 0.35,
    signal: request.signal,
  });
  return result.value;
}
