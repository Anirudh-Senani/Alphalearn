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
import type { LessonChallengePlan } from "@/lib/lesson/adaptive";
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

const EquationProposalSchema = z.object({
  title: z.string().trim().min(1).max(160),
  expression: z.string().trim().min(1).max(300),
  steps: z
    .array(
      z.object({
        expression: z.string().trim().min(1).max(300),
        note: z.string().trim().min(1).max(400),
      }),
    )
    .min(2)
    .max(5),
  variables: z
    .array(
      z.object({
        symbol: z.string().trim().min(1).max(40),
        meaning: z.string().trim().min(1).max(200),
      }),
    )
    .min(1)
    .max(6),
});

const KeyTermProposalSchema = z.object({
  term: z.string().trim().min(1).max(80),
  meaning: z.string().trim().min(1).max(300),
});

export const LessonProposalSchema = z.object({
  reading: z.object({
    title: z.string().trim().min(1).max(200),
    paragraphs: z.array(z.string().trim().min(1).max(2000)).min(2).max(4),
    keyPoints: z.array(z.string().trim().min(1).max(400)).min(2).max(4),
    equations: z.array(EquationProposalSchema).min(1).max(2),
    keyTerms: z.array(KeyTermProposalSchema).min(2).max(5),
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
  const reading = isRecord(raw.reading)
    ? {
        ...raw.reading,
        equations: objectList(raw.reading.equations, (equation) => ({
          ...equation,
          title: typeof equation.title === "string" ? equation.title.trim() : equation.title,
          expression:
            typeof equation.expression === "string"
              ? equation.expression.trim()
              : equation.expression,
          steps: objectList(equation.steps, (step) => ({
            ...step,
            expression:
              typeof step.expression === "string" ? step.expression.trim() : step.expression,
            note: typeof step.note === "string" ? step.note.trim() : step.note,
          })),
          variables: objectList(equation.variables, (variable) => ({
            ...variable,
            symbol: typeof variable.symbol === "string" ? variable.symbol.trim() : variable.symbol,
            meaning:
              typeof variable.meaning === "string" ? variable.meaning.trim() : variable.meaning,
          })),
        })),
        keyTerms: objectList(raw.reading.keyTerms, (term) => ({
          ...term,
          term: typeof term.term === "string" ? term.term.trim() : term.term,
          meaning: typeof term.meaning === "string" ? term.meaning.trim() : term.meaning,
        })),
      }
    : raw.reading;
  return { ...raw, reading, checks };
}

export interface LessonRequest {
  node: PathNode;
  scope: Scope;
  /** Short descriptions of earlier misses, when a check is being rebuilt. */
  misses?: string[];
  /** Entry tier adapted from the previous cleared node, when one exists. */
  challenge?: LessonChallengePlan;
  model: string;
  signal?: AbortSignal;
}

export function lessonMessages({
  node,
  scope,
  misses,
  challenge,
}: LessonRequest): ModelMessage[] {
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
        "- equations: always include 1 or 2 worked equations that anchor the idea. Each has a short title, the main expression, 2 to 5 numbered steps (each an expression plus a one-sentence note explaining the move), and 1 to 6 variables (symbol plus meaning). Use plain text or Unicode symbols (×, ÷, Δ, β, θ, subscripts with _, superscripts with ^). Never use LaTeX, HTML or Markdown in expressions.",
        "- keyTerms: 2 to 5 important terms from the reading, each with a short plain-language meaning. Use these exact terms in the paragraphs so the app can highlight them.",
        "- Highlight the variables inside the notes and explanations by naming them explicitly; do not leave a symbol undefined.",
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
        challenge ? `Adaptive entry tier: ${challenge.tier}${challenge.reason ? ` — ${challenge.reason}` : ""}` : "",
        "",
        "Order the checks from easier to harder so each one earns the next: recall or direct application first, transfer on the last check. Name the variables from the equations in the checks and explanations.",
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
    challenge: request.challenge,
    model: request.model,
    now: new Date().toISOString(),
    generateId: newId,
  });
}

export interface MaterializeLessonInput {
  node: PathNode;
  challenge?: LessonChallengePlan;
  model: string;
  now: string;
  generateId: (prefix: IdPrefix) => string;
}

/**
 * Spread the package's checks across a small ascending ladder: the first check
 * sits at the adaptive entry tier (one lower when there are three checks), and
 * the last asks for transfer one tier above it.
 */
export function lessonCheckTier(index: number, total: number, entryTier: number): number {
  const base = Math.min(5, Math.max(1, entryTier));
  if (total <= 1) return base;
  if (total === 2) return index === 0 ? base : Math.min(5, base + 1);
  if (index === 0) return Math.max(1, base - 1);
  if (index === 1) return base;
  return Math.min(5, base + 1);
}

/** Turn a model proposal into host-owned items with ids and answer keys. */
export function materializeLesson(
  proposal: LessonProposal,
  input: MaterializeLessonInput,
): LessonPackage {
  const strandId = input.node.conceptId.replace(/^cpt_/, "");
  const baseTier = Math.min(5, Math.max(1, Math.round(input.node.targetTier)));
  const entryTier = input.challenge?.tier ?? baseTier;
  const total = proposal.checks.length;
  const checks: LessonCheck[] = proposal.checks.map((check, index) => {
    const base = {
      version: 1 as const,
      id: input.generateId("itm"),
      conceptIds: [input.node.conceptId],
      strandId,
      capability: check.capability as Capability,
      tier: lessonCheckTier(index, total, entryTier),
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
    reading: {
      title: proposal.reading.title,
      paragraphs: proposal.reading.paragraphs,
      keyPoints: proposal.reading.keyPoints,
      equations: proposal.reading.equations,
      keyTerms: proposal.reading.keyTerms,
    },
    checks,
    repair: proposal.repair,
    challenge: {
      tier: entryTier,
      baseTier: input.challenge?.baseTier ?? baseTier,
      reason: input.challenge?.reason ?? null,
    },
    createdAt: input.now,
    model: input.model,
  };
}
