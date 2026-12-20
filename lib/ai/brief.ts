import { z } from "zod";

import {
  InstrumentBriefSchema,
  type InstrumentBrief,
} from "@/lib/artifact/spec";
import {
  enumValue,
  isRecord,
  numberValue,
  objectList,
  optionalTextValue,
  stringList,
} from "@/lib/model/normalize";
import type { PathNode, Profile, Scope } from "@/lib/domain/schemas";
import type { ModelGateway, ModelMessage } from "@/lib/model/types";

const BriefProposalSchema = z.object({
  concept: z.string().trim().min(1).max(200),
  objective: z.string().trim().min(1).max(600),
  causalClaim: z.string().trim().min(1).max(800),
  parameters: InstrumentBriefSchema.shape.parameters,
  predictionQuestion: z.string().trim().min(1).max(500),
  misconception: z.string().trim().min(1).max(500),
  successCriteria: InstrumentBriefSchema.shape.successCriteria,
  probes: InstrumentBriefSchema.shape.probes,
});

function normalizeBriefProposalInput(raw: unknown): unknown {
  if (!isRecord(raw)) return raw;
  const parameters = objectList(raw.parameters, (parameter) => ({
    ...parameter,
    name: typeof parameter.name === "string" ? parameter.name.trim() : parameter.name,
    label: typeof parameter.label === "string" ? parameter.label.trim() : parameter.label,
    min: numberValue(parameter.min),
    max: numberValue(parameter.max),
    step: numberValue(parameter.step),
    unit: optionalTextValue(parameter.unit),
  }));
  const probes = objectList(raw.probes, (probe) => ({
    ...probe,
    param: typeof probe.param === "string" ? probe.param.trim() : probe.param,
    from: numberValue(probe.from),
    to: numberValue(probe.to),
    key: typeof probe.key === "string" ? probe.key.trim() : probe.key,
    direction: enumValue(probe.direction),
  }));
  return { ...raw, parameters, probes, successCriteria: stringList(raw.successCriteria) };
}

export interface BriefRequest {
  node: PathNode;
  scope: Scope;
  profile: Profile;
  model: string;
  signal?: AbortSignal;
}

export function briefMessages({ node, scope, profile }: BriefRequest): ModelMessage[] {
  const beliefs = profile.beliefs
    .filter((belief) => belief.conceptId === node.conceptId)
    .map(
      (belief) =>
        `- ${belief.capability}: ${belief.status} (${Math.round(belief.confidence * 100)}% confidence)${
          belief.note ? ` — ${belief.note}` : ""
        }`,
    )
    .join("\n");

  return [
    {
      role: "system",
      content: [
        "You design one small interactive teaching instrument for a learning harness.",
        "You write a brief, not code. A separate builder turns the brief into HTML.",
        "",
        "Rules:",
        "- The instrument makes one causal relationship visible by direct manipulation in a compact interactive lab (live visual, controls, readout tiles, worked relation and numbered steps).",
        "- One to three numeric parameters, each a real input to the relationship whose effect is visible in one change or step.",
        "- Every parameter needs a name that is a lowercase identifier (letters, digits, underscore) and a short human label.",
        "- Ranges must be small enough to see the effect in one step: min < max, and step is between 1% and 25% of the range.",
        "- predictionQuestion: one sentence the learner answers before touching a control. It must be answerable by looking at the result.",
        "- misconception: the specific wrong mental model the instrument should expose, stated in one sentence.",
        "- successCriteria: two or three observable conditions, not restatements of the objective.",
        "- probes: one to three causal checks. Each names a parameter, a low value, a high value, a state key and a direction.",
        "  - The state key must be a number the instrument reports from getState(). Use a plain identifier such as 'velocity' or 'distance'.",
        "  - from and to must lie inside the parameter range.",
        "  - direction: 'increases' when a higher parameter must raise the key, 'decreases' when it must lower it, 'changes' when it need only differ.",
        "- No quiz questions, scores, badges or motivational copy. The instrument teaches; the harness grades.",
        "- Plain, neutral English. No persona, no exclamation marks.",
        "",
        "Return one JSON object.",
      ].join("\n"),
    },
    {
      role: "user",
      content: [
        `Goal: ${scope.goal}`,
        scope.depth ? `Intended depth: ${scope.depth}` : "",
        "",
        `Path node: ${node.label}`,
        `Why it is here: ${node.reason}`,
        `Target tier: ${node.targetTier}`,
        node.activityTypes.length > 0 ? `Planned activities: ${node.activityTypes.join(", ")}` : "",
        "",
        "What the profile says about this node:",
        beliefs || "No graded evidence yet, so assume a novice who knows the surrounding vocabulary.",
        "",
        "Design the instrument brief.",
      ]
        .filter((line) => line !== "")
        .join("\n"),
    },
  ];
}

export async function proposeBrief(
  gateway: ModelGateway,
  request: BriefRequest,
): Promise<InstrumentBrief> {
  const result = await gateway.generateJson({
    model: request.model,
    messages: briefMessages(request),
    schema: BriefProposalSchema,
    schemaName: "instrument_brief",
    normalize: normalizeBriefProposalInput,
    maxOutputTokens: 2000,
    temperature: 0.3,
    signal: request.signal,
  });
  return InstrumentBriefSchema.parse(result.value);
}
