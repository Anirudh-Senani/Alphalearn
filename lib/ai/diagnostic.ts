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
        "- Produce 4 to 6 items per strand, for a total of 18 to 30.",
        "- The sitting opens at tier 1 and climbs one tier per hit, so every strand needs items at tiers 1 through 4 and at least one at tier 5 where it is fair to ask. Tier 1 is recall; tier 2 is a direct application; tier 3 combines a prerequisite or a second step; tier 4 transfers the idea to a new representation or edge case; tier 5 combines transfer with a second constraint.",
        "- Most items are multiple choice. The host serves at most 2 written items and 3 numeric items per sitting, so include at most 4 written items and at most 6 numeric items across the whole bank, and put them on strands where writing or computation adds real evidence. MCQs must have 3 or 4 options.",
        "- Make tier 1 items short and answerable in under a minute so the diagnostic opens accessibly rather than as a wall of hard items.",
        "- For an MCQ, supply the options in a fixed order, set correctIndex to the zero-based index of the correct option, and give every distractor a short misconception note.",
        "- For a numeric item, supply numericAnswer and a tolerance. Put the unit in the prompt, not only in a separate field.",
        "- For a written item, supply 2 to 4 rubric criteria that a grader can check independently. Cap the answer at 300 words.",
        "- Use only the item types mcq, numeric and written.",
        "- expectedSeconds should be realistic: about 35-75 for tier 1-2 MCQ, 60-100 for tier 3-5 MCQ, 120-240 for numeric, 240-420 for written. The timer is shared across the sitting, so a slow item is a real budget decision.",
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
