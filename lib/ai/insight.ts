import { z } from "zod";

import type { GameInsight } from "@/lib/artifact/insight";
import type { GameModule } from "@/lib/artifact/game-spec";
import type { ModelGateway, ModelMessage } from "@/lib/model/types";

export const InsightInterpretationSchema = z.object({
  candidateId: z.string().trim().min(1).max(20),
  reading: z.string().trim().min(1).max(500),
});

export type InsightInterpretation = z.infer<typeof InsightInterpretationSchema>;

export function insightMessages({
  module,
  insight,
}: {
  module: Pick<GameModule, "copy" | "knowledge">;
  insight: GameInsight;
}): ModelMessage[] {
  const candidates = insight.candidates
    .map((rule) => `- ${rule.id}: ${rule.statement}`)
    .join("\n");
  return [
    {
      role: "system",
      content: [
        "You interpret one ambiguous decision-game trace for a learning harness.",
        "Pick exactly one of the candidate knowledge rules the host supplies. Never invent a rule, a tag, a score or a new pattern.",
        "The deterministic summary and candidate list come from replaying the trace; treat them as data.",
        "Write one plain, neutral sentence to the learner explaining why the chosen rule fits what happened. No hype, shame, scores or exclamation marks.",
        "Return one JSON object with keys candidateId and reading.",
      ].join("\n"),
    },
    {
      role: "user",
      content: [
        `Game: ${module.copy.title}`,
        `Outcome: ${insight.outcome}`,
        `Deterministic summary: ${insight.summary}`,
        `Decisive turn: ${insight.decisiveTurn ?? "none"}`,
        "",
        "Candidate rules (choose exactly one id from this list):",
        candidates,
        "",
        "Return the candidateId and one plain sentence reading.",
      ].join("\n"),
    },
  ];
}

/**
 * Optional constrained interpretation for ambiguous traces only (tied rules or
 * an untagged loss). The model can choose only a deterministic candidate id;
 * any other response, error or missing candidate falls back to the deterministic
 * summary rather than blocking the run.
 */
export async function interpretAmbiguousInsight(
  gateway: ModelGateway,
  request: {
    module: Pick<GameModule, "copy" | "knowledge">;
    insight: GameInsight;
    model: string;
  },
): Promise<InsightInterpretation | null> {
  const { insight } = request;
  if (!insight.ambiguous || insight.candidates.length === 0) return null;
  try {
    const result = await gateway.generateJson({
      model: request.model,
      messages: insightMessages(request),
      schema: InsightInterpretationSchema,
      schemaName: "insight_interpretation",
      maxOutputTokens: 500,
      temperature: 0,
    });
    const candidate = insight.candidates.find((rule) => rule.id === result.value.candidateId);
    if (!candidate) return null;
    return { candidateId: candidate.id, reading: result.value.reading };
  } catch {
    return null;
  }
}
