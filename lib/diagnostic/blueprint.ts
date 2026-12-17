import { z } from "zod";

import type { IdPrefix } from "@/lib/domain/ids";
import {
  CapabilitySchema,
  DiagnosticBlueprintSchema,
  type AssessmentItem,
  type DiagnosticBlueprint,
  type Scope,
} from "@/lib/domain/schemas";
import {
  enumValue,
  isRecord,
  numberValue,
  objectList,
  optionalTextValue,
  strandIdValue,
  stringList,
} from "@/lib/model/normalize";

const ItemType = z.enum(["mcq", "numeric", "written"]);

/** What the model is allowed to propose. Host owns ids, answers and timing defaults. */
export const BlueprintProposalSchema = z.object({
  items: z
    .array(
      z.object({
        strandId: z.string().trim().min(1),
        capability: CapabilitySchema,
        tier: z.number().int().min(1).max(5),
        type: ItemType,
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
        rubric: z.array(z.string().trim().min(1).max(500)).max(10).default([]),
        wordLimit: z.number().int().min(20).max(300).optional(),
        expectedSeconds: z.number().int().min(15).max(600).optional(),
      }),
    )
    .min(1)
    .max(48),
});

/** Normalise common model drift before validating a blueprint or final review. */
export function normalizeBlueprintProposalInput(raw: unknown): unknown {
  if (!isRecord(raw)) return raw;

  const items = objectList(raw.items, (item) => ({
    ...item,
    strandId: strandIdValue(item.strandId),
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
    rubric: stringList(item.rubric),
    wordLimit: numberValue(item.wordLimit),
    expectedSeconds: numberValue(item.expectedSeconds),
  }));

  return { ...raw, items };
}

export type BlueprintProposal = z.infer<typeof BlueprintProposalSchema>;
export type ProposedItem = BlueprintProposal["items"][number];

export class BlueprintError extends Error {
  constructor(
    message: string,
    readonly detail?: string,
  ) {
    super(message);
    this.name = "BlueprintError";
  }
}

export interface ItemMaterializeOptions {
  scope: Scope;
  generateId: (prefix: IdPrefix) => string;
}

export interface MaterializeOptions {
  sessionId: string;
  scope: Scope;
  createdAt: string;
  generateId: (prefix: IdPrefix) => string;
}

const OPTION_IDS = ["a", "b", "c", "d", "e", "f"];

/**
 * Convert a model proposal into a validated blueprint.
 *
 * Invalid items are dropped rather than silently repaired, because a wrong
 * answer key or a one-sided rubric would corrupt the evidence. The host assigns
 * item ids, concept ids, option ids and default timings.
 */
export function materializeItems(
  proposal: BlueprintProposal,
  options: ItemMaterializeOptions,
): { items: AssessmentItem[]; rejected: string[] } {
  const strands = new Map(options.scope.strands.map((strand) => [strand.id, strand]));
  const items: AssessmentItem[] = [];
  const rejected: string[] = [];

  for (const [index, candidate] of proposal.items.entries()) {
    const reason = invalidReason(candidate, strands.has(candidate.strandId));
    if (reason) {
      rejected.push(`item ${index + 1}: ${reason}`);
      continue;
    }
    items.push(toItem(candidate, index, options));
  }

  return { items, rejected };
}

export function materializeBlueprint(
  proposal: BlueprintProposal,
  options: MaterializeOptions,
): DiagnosticBlueprint {
  const { items, rejected } = materializeItems(proposal, options);

  if (items.length < 8) {
    throw new BlueprintError(
      `The authoring model produced ${items.length} usable items; at least 8 are required.`,
      rejected.slice(0, 8).join("; "),
    );
  }

  return DiagnosticBlueprintSchema.parse({
    version: 1,
    id: options.generateId("bp"),
    sessionId: options.sessionId,
    createdAt: options.createdAt,
    items,
  });
}

function invalidReason(item: ProposedItem, knownStrand: boolean): string | null {
  if (!knownStrand) return `unknown strand ${item.strandId}`;
  if (item.type === "mcq") {
    if (item.options.length < 2) return "MCQ has fewer than two options";
    if (item.correctIndex === undefined) return "MCQ has no correct index";
    if (item.correctIndex >= item.options.length) return "correct index is out of range";
  }
  if (item.type === "numeric" && item.numericAnswer === undefined) {
    return "numeric item has no answer";
  }
  if (item.type === "written" && item.rubric.length < 2) {
    return "written item needs at least two rubric criteria";
  }
  return null;
}

function toItem(item: ProposedItem, index: number, options: ItemMaterializeOptions): AssessmentItem {
  const id = options.generateId("itm");
  const conceptId = `cpt_${item.strandId}`;
  const base = {
    version: 1 as const,
    id,
    conceptIds: [conceptId],
    strandId: item.strandId,
    capability: item.capability,
    tier: item.tier,
    prompt: promptWithUnit(item),
    options: [] as { id: string; label: string; misconception?: string }[],
    rubric: [] as string[],
    sourceIds: [] as string[],
    expectedSeconds:
      item.expectedSeconds ?? (item.type === "written" ? 240 : item.type === "numeric" ? 120 : 75),
  };

  if (item.type === "mcq") {
    return {
      ...base,
      type: "mcq" as const,
      options: item.options.map((option, optionIndex) => ({
        id: OPTION_IDS[optionIndex]!,
        label: option.label,
        misconception: option.misconception,
      })),
      correctOptionId: OPTION_IDS[item.correctIndex!]!,
    };
  }

  if (item.type === "numeric") {
    return {
      ...base,
      type: "numeric" as const,
      numericAnswer: item.numericAnswer!,
      tolerance:
        item.tolerance ?? Number(Math.max(0.001, Math.abs(item.numericAnswer!) * 0.005).toFixed(6)),
    };
  }

  return {
    ...base,
    type: "written" as const,
    rubric: item.rubric,
    wordLimit: item.wordLimit ?? 300,
  };
}

function promptWithUnit(item: ProposedItem): string {
  if (item.type !== "numeric" || !item.unit) return item.prompt;
  return `${item.prompt}\n\nAnswer in ${item.unit}.`;
}
