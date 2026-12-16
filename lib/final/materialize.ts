import type { IdPrefix } from "@/lib/domain/ids";
import {
  FinalReviewSchema,
  type AssessmentItem,
  type FinalReview,
  type LearningPath,
  type PathNode,
  type Scope,
} from "@/lib/domain/schemas";
import {
  BlueprintProposalSchema,
  materializeItems,
  type BlueprintProposal,
} from "@/lib/diagnostic/blueprint";
import { finalBudgetForPath, isApplicationItem, requiredNodes } from "@/lib/final/rules";

export class FinalReviewError extends Error {
  constructor(
    message: string,
    readonly detail?: string,
  ) {
    super(message);
    this.name = "FinalReviewError";
  }
}

export const FinalProposalSchema = BlueprintProposalSchema;

export type FinalProposal = BlueprintProposal;

export interface MaterializeFinalOptions {
  sessionId: string;
  path: LearningPath;
  scope: Scope;
  model: string;
  createdAt: string;
  generateId: (prefix: IdPrefix) => string;
}

/**
 * Convert a model proposal into the timed final review.
 *
 * Items that do not belong to a required node are dropped, written answers are
 * capped at 300 words, and the review is refused unless every required node has
 * an item at or above its target tier and an application or transfer item.
 */
export function materializeFinalReview(
  proposal: FinalProposal,
  options: MaterializeFinalOptions,
): FinalReview {
  const nodes = requiredNodes(options.path);
  if (nodes.length === 0) {
    throw new FinalReviewError("The path has no required nodes to review.");
  }

  const { items: materialized } = materializeItems(proposal, {
    scope: options.scope,
    generateId: options.generateId,
  });

  const items = materialized.filter((item) =>
    nodes.some((node) => item.conceptIds.includes(node.conceptId)),
  );
  const missing = coverageGaps(nodes, items);
  if (missing.length > 0) {
    throw new FinalReviewError(
      "The final review does not cover every required node.",
      missing.join("; "),
    );
  }
  if (!items.some((item) => item.type === "written")) {
    throw new FinalReviewError("The final review needs at least one short written item.");
  }

  const capped = items.map((item) =>
    item.type === "written" && (item.wordLimit ?? 300) > 300
      ? { ...item, wordLimit: 300 }
      : item,
  );

  return FinalReviewSchema.parse({
    version: 1,
    nodeIds: nodes.map((node) => node.id),
    items: capped,
    budgetSeconds: finalBudgetForPath(options.path),
    createdAt: options.createdAt,
    model: options.model,
  });
}

/** Human-readable coverage problems, used to repair one failed proposal. */
export function coverageGaps(nodes: PathNode[], items: AssessmentItem[]): string[] {
  const gaps: string[] = [];
  for (const node of nodes) {
    const relevant = items.filter((item) => item.conceptIds.includes(node.conceptId));
    if (!relevant.some((item) => item.tier >= node.targetTier)) {
      gaps.push(`"${node.label}" has no item at tier ${node.targetTier} or above`);
    }
    if (!relevant.some((item) => isApplicationItem(item, node))) {
      gaps.push(`"${node.label}" has no application or transfer item`);
    }
  }
  return gaps;
}
