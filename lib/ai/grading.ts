import { z } from "zod";

import type { AssessmentItem, Grading } from "@/lib/domain/schemas";
import { isRecord, numberValue, optionalTextValue } from "@/lib/model/normalize";
import type { ModelGateway, ModelMessage } from "@/lib/model/types";

export const GradeProposalSchema = z.object({
  criterionScores: z
    .array(
      z.object({
        criterion: z.string().trim().min(1).max(300),
        score: z.number().min(0).max(1),
        note: z.string().trim().max(500).optional(),
      }),
    )
    .min(1)
    .max(10),
  rationale: z.string().trim().max(1200),
});

export type GradeProposal = z.infer<typeof GradeProposalSchema>;

export function normalizeGradeProposalInput(raw: unknown): unknown {
  if (!isRecord(raw)) return raw;
  const criterionScores = Array.isArray(raw.criterionScores)
    ? raw.criterionScores
        .filter((entry) => entry !== null && entry !== undefined)
        .map((entry) => {
          if (!isRecord(entry)) return entry;
          return {
            ...entry,
            criterion: typeof entry.criterion === "string" ? entry.criterion.trim() : entry.criterion,
            score: numberValue(entry.score),
            note: optionalTextValue(entry.note),
          };
        })
    : raw.criterionScores;
  return { ...raw, criterionScores };
}

export interface WrittenGradeRequest {
  item: AssessmentItem;
  answer: string;
  model: string;
  signal?: AbortSignal;
}

export function gradingMessages({ item, answer }: { item: AssessmentItem; answer: string }): ModelMessage[] {
  return [
    {
      role: "system",
      content: [
        "You grade one short written answer against a fixed rubric for a learning harness.",
        "",
        "Rules:",
        "- Score each rubric criterion independently from 0 to 1, where 0 means absent and 1 means fully met.",
        "- Judge the substance of the answer, not its length, style or confidence.",
        "- Do not give credit for restating the prompt.",
        "- If the answer addresses a different question, score the criteria it misses at 0 and say so.",
        "- Use the learner's own words. Do not require a specific phrasing when the meaning is right.",
        "- The rationale is one or two neutral sentences, written to the learner, with no encouragement or coaching.",
        "- Return every rubric criterion exactly once, using its text as written.",
        "",
        "Return one JSON object.",
      ].join("\n"),
    },
    {
      role: "user",
      content: [
        `Item: ${item.prompt}`,
        `Word limit: ${item.wordLimit ?? 300}`,
        "",
        "Rubric:",
        ...item.rubric.map((criterion, index) => `${index + 1}. ${criterion}`),
        "",
        "Learner's answer:",
        answer.trim() === "" ? "(empty)" : answer.trim(),
      ].join("\n"),
    },
  ];
}

export async function gradeWritten(
  gateway: ModelGateway,
  request: WrittenGradeRequest,
): Promise<Grading> {
  const result = await gateway.generateJson({
    model: request.model,
    messages: gradingMessages({ item: request.item, answer: request.answer }),
    schema: GradeProposalSchema,
    schemaName: "written_grade",
    normalize: normalizeGradeProposalInput,
    maxOutputTokens: 1200,
    temperature: 0,
    signal: request.signal,
  });
  return gradingFromProposal(result.value, request.item, new Date().toISOString());
}

export function gradingFromProposal(
  proposal: GradeProposal,
  item: AssessmentItem,
  gradedAt: string,
): Grading {
  const byCriterion = new Map(proposal.criterionScores.map((entry) => [entry.criterion, entry.score]));
  const scores = item.rubric.map((criterion, index) => {
    const matched = byCriterion.get(criterion);
    const positional = proposal.criterionScores[index]?.score;
    return clamp(matched ?? positional ?? 0);
  });
  const overall = scores.length > 0 ? scores.reduce((sum, value) => sum + value, 0) / scores.length : 0;
  const status = overall >= 0.8 ? "correct" : overall >= 0.4 ? "partial" : "incorrect";

  return {
    status,
    score: Number(overall.toFixed(3)),
    rationale: proposal.rationale,
    criterionScores: item.rubric.map((criterion, index) => ({
      criterion,
      score: scores[index]!,
      note: proposal.criterionScores.find((entry) => entry.criterion === criterion)?.note,
    })),
    grader: "rubric_model",
    gradedAt,
  };
}

function clamp(value: number): number {
  return Math.min(1, Math.max(0, value));
}
