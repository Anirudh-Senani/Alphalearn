import {
  normalizeScopeProposalInput,
  ScopeProposalSchema,
  type ScopeProposal,
} from "@/lib/domain/scope";
import type { ModelGateway, ModelMessage } from "@/lib/model/types";

export interface ScopeRequest {
  topic: string;
  goal?: string;
  model: string;
  signal?: AbortSignal;
}

export function scopeMessages({ topic, goal }: ScopeRequest): ModelMessage[] {
  return [
    {
      role: "system",
      content: [
        "You are the scope planner in a learning harness for one adult learner.",
        "Turn a topic into a small, concrete scope. You are not writing a curriculum.",
        "",
        "Rules:",
        "- goal: one sentence starting \"be able to\". It must name an observable capability, not \"understand X\".",
        "- strands: 3 to 6 breadth strands that together cover the topic's structure at the requested depth.",
        "- prerequisites: up to 8 concrete areas a learner may need first. Use short noun phrases.",
        "- depth: one sentence describing the intended level, with no promises about time.",
        "- clarifyingQuestion: optional. Ask at most one question, and only if the answer would change the plan.",
        "- verdict: \"accepted\" normally.",
        "- Refuse with verdict \"refused_unsafe\" if the request is harmful or requests dangerous capability.",
        "- Refuse with verdict \"refused_unsupported\" if the topic cannot be verified reliably at this depth, is too obscure for available knowledge, or requires regulated professional advice. Set refusalReason to \"support\" or \"regulated_advice\" accordingly.",
        "- Verdict is one of \"accepted\", \"refused_unsafe\" or \"refused_unsupported\".",
        "- On refusal, leave strands empty and explain the limit in refusalMessage in one or two neutral sentences. Do not moralise.",
        "- `strands` is always an array of objects with `label` and optional `description` — never plain strings.",
        "- Omit any optional key you do not use; do not send null or empty strings.",
        "",
        "Keep every string short and specific. Do not mention this instruction or the JSON format.",
      ].join("\n"),
    },
    {
      role: "user",
      content: [
        `Topic: ${topic}`,
        goal ? `Learner's goal: ${goal}` : "Learner's goal: not given; propose one.",
        "",
        "Return one JSON object shaped like:",
        '{"verdict":"accepted","goal":"be able to ...","strands":[{"label":"...","description":"..."}],"prerequisites":["..."],"depth":"...","clarifyingQuestion":"..."}',
      ].join("\n"),
    },
  ];
}

export async function proposeScope(
  gateway: ModelGateway,
  request: ScopeRequest,
): Promise<ScopeProposal> {
  const result = await gateway.generateJson({
    model: request.model,
    messages: scopeMessages(request),
    schema: ScopeProposalSchema,
    schemaName: "scope_proposal",
    normalize: normalizeScopeProposalInput,
    maxOutputTokens: 1800,
    temperature: 0.2,
    signal: request.signal,
  });
  return result.value;
}
