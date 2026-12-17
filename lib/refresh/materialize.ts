import type { RefreshProposal } from "@/lib/ai/refresh";
import { strandIdFor } from "@/lib/ai/refresh";
import type { IdPrefix } from "@/lib/domain/ids";
import {
  RefreshQuizSchema,
  type AssessmentItem,
  type PathNode,
  type RefreshKind,
  type RefreshQuiz,
  type Scope,
} from "@/lib/domain/schemas";

export class RefreshQuizError extends Error {
  constructor(
    message: string,
    readonly detail?: string,
  ) {
    super(message);
    this.name = "RefreshQuizError";
  }
}

export interface MaterializeRefreshOptions {
  kind: RefreshKind;
  scope: Scope;
  /** Every cleared node the quiz must cover. */
  nodes: PathNode[];
  model: string;
  createdAt: string;
  generateId: (prefix: IdPrefix) => string;
}

const OPTION_IDS = ["a", "b", "c", "d", "e", "f"];

/**
 * Turn a model proposal into an untimed refresh quiz.
 *
 * Only MCQ and numeric items survive, every cleared node must be covered, and
 * items never reach above the highest target tier they cover. The host owns
 * item ids, option ids and answer keys.
 */
export function materializeRefreshQuiz(
  proposal: RefreshProposal,
  options: MaterializeRefreshOptions,
): RefreshQuiz {
  const nodes = options.nodes;
  if (nodes.length === 0) throw new RefreshQuizError("There are no cleared nodes to refresh.");

  const nodesByStrand = new Map(nodes.map((node) => [strandIdFor(node), node]));
  const items: AssessmentItem[] = [];
  const rejected: string[] = [];

  for (const [index, candidate] of proposal.items.entries()) {
    const reason = materializeItem(candidate, index, nodesByStrand, options, items);
    if (reason) rejected.push(reason);
  }

  const cap = 6;
  const trimmed = items.length > cap ? trimToCoverage(items, nodes, cap) : items;

  const gaps: string[] = [];
  if (trimmed.length < 3) {
    gaps.push(`the set has ${trimmed.length} usable item${trimmed.length === 1 ? "" : "s"}; 3 are required`);
  }
  for (const node of nodes) {
    if (!trimmed.some((item) => item.conceptIds.includes(node.conceptId))) {
      gaps.push(`"${node.label}" has no item`);
    }
  }
  if (gaps.length > 0) {
    throw new RefreshQuizError(
      "The refresh quiz does not cover every cleared node.",
      [...gaps, ...rejected].join("; "),
    );
  }

  return RefreshQuizSchema.parse({
    version: 1,
    kind: options.kind,
    nodeIds: nodes.map((node) => node.id),
    nodes: nodes.map((node) => ({
      id: node.id,
      conceptId: node.conceptId,
      label: node.label,
    })),
    items: trimmed,
    createdAt: options.createdAt,
    model: options.model,
  });
}

function materializeItem(
  candidate: RefreshProposal["items"][number],
  index: number,
  nodesByStrand: Map<string, PathNode>,
  options: MaterializeRefreshOptions,
  items: AssessmentItem[],
): string | null {
  const covered: PathNode[] = [];
  for (const strandId of candidate.strandIds) {
    const node = nodesByStrand.get(strandId);
    if (!node) return `item ${index + 1}: strand ${strandId} is not a cleared node`;
    if (!covered.includes(node)) covered.push(node);
  }

  const maxTier = Math.max(...covered.map((node) => node.targetTier));
  if (candidate.tier > maxTier) {
    return `item ${index + 1}: tier ${candidate.tier} is above the covered target tier ${maxTier}`;
  }

  if (candidate.type === "mcq") {
    if (candidate.options.length < 2) return `item ${index + 1}: MCQ has fewer than two options`;
    if (candidate.correctIndex === undefined) return `item ${index + 1}: MCQ has no correct index`;
    if (candidate.correctIndex >= candidate.options.length) {
      return `item ${index + 1}: correct index is out of range`;
    }
  }
  if (candidate.type === "numeric" && candidate.numericAnswer === undefined) {
    return `item ${index + 1}: numeric item has no answer`;
  }

  const conceptIds = [...new Set(covered.map((node) => node.conceptId))];
  const base = {
    version: 1 as const,
    id: options.generateId("itm"),
    conceptIds,
    strandId: candidate.strandIds[0]!,
    capability: candidate.capability,
    tier: candidate.tier,
    prompt: promptWithUnit(candidate),
    options: [] as { id: string; label: string; misconception?: string }[],
    rubric: [] as string[],
    sourceIds: [] as string[],
    expectedSeconds:
      candidate.expectedSeconds ?? (candidate.type === "numeric" ? 90 : 60),
  };

  if (candidate.type === "mcq") {
    items.push({
      ...base,
      type: "mcq",
      options: candidate.options.map((option, optionIndex) => ({
        id: OPTION_IDS[optionIndex]!,
        label: option.label,
        misconception: option.misconception,
      })),
      correctOptionId: OPTION_IDS[candidate.correctIndex!]!,
    });
    return null;
  }

  items.push({
    ...base,
    type: "numeric",
    numericAnswer: candidate.numericAnswer!,
    tolerance:
      candidate.tolerance ??
      Number(Math.max(0.001, Math.abs(candidate.numericAnswer!) * 0.005).toFixed(6)),
  });
  return null;
}

function promptWithUnit(item: RefreshProposal["items"][number]): string {
  if (item.type !== "numeric" || !item.unit) return item.prompt;
  return `${item.prompt}\n\nAnswer in ${item.unit}.`;
}

/** Keep at most `cap` items while retaining coverage of every cleared node. */
function trimToCoverage(
  items: AssessmentItem[],
  nodes: PathNode[],
  cap: number,
): AssessmentItem[] {
  const uncovered = new Set(nodes.map((node) => node.conceptId));
  const chosen = new Set<AssessmentItem>();

  for (const item of items) {
    if (chosen.size >= cap) break;
    if (item.conceptIds.some((conceptId) => uncovered.has(conceptId))) {
      chosen.add(item);
      for (const conceptId of item.conceptIds) uncovered.delete(conceptId);
    }
  }
  for (const item of items) {
    if (chosen.size >= cap) break;
    chosen.add(item);
  }
  return items.filter((item) => chosen.has(item));
}
