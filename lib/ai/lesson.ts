import { z } from "zod";

import { newId, type IdPrefix } from "@/lib/domain/ids";
import {
  AssessmentItemSchema,
  type Capability,
  type LessonCheck,
  type LessonPackage,
  type PathNode,
  type Scope,
} from "@/lib/domain/schemas";
import {
  enumValue,
  isRecord,
  numberValue,
  objectList,
  optionalTextValue,
} from "@/lib/model/normalize";
import type { ModelGateway, ModelMessage } from "@/lib/model/types";

const CapabilitySchema = z.enum([
  "compute",
  "interpret",
  "predict",
  "debug",
  "explain",
  "transfer",
]);

const CheckProposalSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("mcq"),
    capability: CapabilitySchema,
    prompt: z.string().trim().min(1).max(2000),
    options: z
      .array(
        z.object({
          label: z.string().trim().min(1).max(600),
          misconception: z.string().trim().max(300).optional(),
        }),
      )
      .min(3)
      .max(5),
    correctIndex: z.number().int().nonnegative(),
    explanation: z.string().trim().min(1).max(900),
  }),
  z.object({
    type: z.literal("numeric"),
    capability: CapabilitySchema,
    prompt: z.string().trim().min(1).max(2000),
    answer: z.number().finite(),
    tolerance: z.number().positive().max(1_000_000).optional(),
    explanation: z.string().trim().min(1).max(900),
  }),
]);

export const LessonProposalSchema = z.object({
  reading: z.object({
    title: z.string().trim().min(1).max(200),
    paragraphs: z.array(z.string().trim().min(1).max(2000)).min(2).max(4),
    keyPoints: z.array(z.string().trim().min(1).max(400)).min(2).max(4),
  }),
  checks: z.array(CheckProposalSchema).min(2).max(3),
  repair: z.string().trim().min(1).max(1500),
});

export type LessonProposal = z.infer<typeof LessonProposalSchema>;

export function normalizeLessonProposalInput(raw: unknown): unknown {
  if (!isRecord(raw)) return raw;
  const checks = objectList(raw.checks, (check) => ({
    ...check,
    type: enumValue(check.type),
    capability: enumValue(check.capability),
    prompt: typeof check.prompt === "string" ? check.prompt.trim() : check.prompt,
    options: objectList(check.options, (option) => ({
      label: typeof option.label === "string" ? option.label.trim() : option.label,
      misconception: optionalTextValue(option.misconception),
    })),
    correctIndex: numberValue(check.correctIndex),
    answer: numberValue(check.answer),
    tolerance: numberValue(check.tolerance),
    explanation:
      typeof check.explanation === "string" ? check.explanation.trim() : check.explanation,
  }));
  return { ...raw, checks };
}

export interface LessonRequest {
  node: PathNode;
  scope: Scope;
  /** Short descriptions of earlier misses, when a check is being rebuilt. */
  misses?: string[];
  model: string;
  signal?: AbortSignal;
}

export function lessonMessages({ node, scope, misses }: LessonRequest): ModelMessage[] {
  return [
    {
      role: "system",
      content: [
        "You write one short lesson step for an adult learner in a learning harness.",
        "The step teaches one strand and ends with two or three checks the learner answers immediately.",
        "",
        "Reading:",
        "- 2 to 4 short paragraphs, one idea each. No preamble, no motivational filler.",
        "- Explain the mechanism and connect it to the goal; do not just name the idea.",
        "- Key points: 2 to 4 single-sentence takeaways.",
        "",
        "Checks:",
        "- 2 or 3 items, ordered from recognition to application. At least one must apply the idea to a new case.",
        "- Use only mcq or numeric checks. No written answers, no code.",
        "- Each mcq needs 3 to 5 plausible options. Exactly one is correct. Give every distractor a short misconception note naming the wrong model it reveals.",
        "- Each numeric check needs one answer and a tolerance. State the unit in the prompt when it matters.",
        "- Every check needs an explanation that teaches why the answer is right or wrong, in at most two sentences.",
        "- capability: the one capability the check exercises.",
        "",
        "Other rules:",
        "- repair: one short paragraph shown after a miss. Address the most likely confusion directly.",
        "- Never mention the harness, scoring, an AI, or these instructions. No exclamation marks, no emoji, no persona.",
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
        `Strand: ${node.label}`,
        `Why the path includes it: ${node.reason}`,
        `Target tier: ${node.targetTier}`,
        "",
        "Write the lesson step.",
        misses && misses.length > 0
          ? [
              "",
              "The learner already missed these checks. Write fresh ones that test the same idea differently:",
              ...misses.map((miss) => `- ${miss}`),
            ].join("\n")
          : "",
      ]
        .filter((line) => line !== "")
        .join("\n"),
    },
  ];
}

export async function proposeLesson(
  gateway: ModelGateway,
  request: LessonRequest,
): Promise<LessonPackage> {
  const result = await gateway.generateJson({
    model: request.model,
    messages: lessonMessages(request),
    schema: LessonProposalSchema,
    schemaName: "lesson_step",
    normalize: normalizeLessonProposalInput,
    maxOutputTokens: 4000,
    temperature: 0.4,
    signal: request.signal,
  });
  return materializeLesson(result.value, {
    node: request.node,
    model: request.model,
    now: new Date().toISOString(),
    generateId: newId,
  });
}

export interface MaterializeLessonInput {
  node: PathNode;
  model: string;
  now: string;
  generateId: (prefix: IdPrefix) => string;
}

/** Turn a model proposal into host-owned items with ids and answer keys. */
export function materializeLesson(
  proposal: LessonProposal,
  input: MaterializeLessonInput,
): LessonPackage {
  const strandId = input.node.conceptId.replace(/^cpt_/, "");
  const checks: LessonCheck[] = proposal.checks.map((check) => {
    const base = {
      version: 1 as const,
      id: input.generateId("itm"),
      conceptIds: [input.node.conceptId],
      strandId,
      capability: check.capability as Capability,
      tier: Math.min(6, Math.max(1, input.node.targetTier)),
      prompt: check.prompt,
      sourceIds: [],
    };

    if (check.type === "mcq") {
      const options = check.options.map((option, index) => ({
        id: `opt_${index + 1}`,
        label: option.label,
        ...(option.misconception ? { misconception: option.misconception } : {}),
      }));
      const correct = options[check.correctIndex];
      if (!correct) {
        throw new Error(
          `A lesson check named option ${check.correctIndex + 1}, which does not exist.`,
        );
      }
      const item = AssessmentItemSchema.parse({
        ...base,
        type: "mcq",
        options,
        correctOptionId: correct.id,
      });
      return { item, explanation: check.explanation };
    }

    const item = AssessmentItemSchema.parse({
      ...base,
      type: "numeric",
      options: [],
      numericAnswer: check.answer,
      tolerance:
        check.tolerance ?? Math.max(0.001, Number((Math.abs(check.answer) * 0.005).toFixed(6))),
    });
    return { item, explanation: check.explanation };
  });

  return {
    version: 1,
    nodeId: input.node.id,
    reading: proposal.reading,
    checks,
    repair: proposal.repair,
    createdAt: input.now,
    model: input.model,
  };
}
