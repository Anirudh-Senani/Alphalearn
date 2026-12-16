import {
  FINAL_MAX_SECONDS,
  FINAL_MIN_SECONDS,
  FINAL_SECONDS_PER_NODE,
  type AssessmentItem,
  type AttemptAnswer,
  type Grading,
  type LearningPath,
  type PathNode,
} from "@/lib/domain/schemas";

export interface FinalAttemptView {
  item: AssessmentItem;
  answer: AttemptAnswer;
  grading?: Grading;
}

export interface FinalNodeOutcome {
  nodeId: string;
  label: string;
  passed: boolean;
  targetTier: number;
  /** A correct answer at or above the node's target tier. */
  atTarget: boolean;
  /** A correct application or transfer answer for the same node. */
  applied: boolean;
  /** Misconceptions the learner revealed on this node's items. */
  misconceptions: string[];
}

export interface FinalEvaluation {
  passed: boolean;
  outcomes: FinalNodeOutcome[];
  clearedNodeIds: string[];
  reopenedNodeIds: string[];
}

/** The timed review scales with the number of required nodes, within fixed bounds. */
export function finalBudgetSeconds(nodeCount: number): number {
  const seconds = Math.round(nodeCount * FINAL_SECONDS_PER_NODE);
  return Math.min(FINAL_MAX_SECONDS, Math.max(FINAL_MIN_SECONDS, seconds));
}

export function requiredNodes(path: LearningPath): PathNode[] {
  return path.nodes.filter((node) => node.kind !== "optional");
}

/** The clock scales with the critical nodes the goal actually depends on. */
export function criticalNodes(path: LearningPath): PathNode[] {
  return path.nodes.filter((node) => node.kind === "critical");
}

export function finalBudgetForPath(path: LearningPath): number {
  return finalBudgetSeconds(criticalNodes(path).length);
}

/**
 * An application item asks for the idea to be used on a case rather than
 * restated. A transfer item is the explicit form; an item set above the target
 * tier is treated the same way.
 */
export function isApplicationItem(item: AssessmentItem, node: PathNode): boolean {
  return item.capability === "transfer" || item.tier > node.targetTier;
}

export function passed(grading: Grading | undefined): boolean {
  return grading?.status === "correct";
}

export function nodeItems(attempts: FinalAttemptView[], node: PathNode): FinalAttemptView[] {
  return attempts.filter((entry) => entry.item.conceptIds.includes(node.conceptId));
}

/**
 * Apply the pass rule: every required node needs a correct answer at or above
 * its target tier plus a correct application or transfer answer. A node fails
 * if either is missing, and the failure list drives the reopening.
 */
export function evaluateFinal(
  path: LearningPath,
  attempts: FinalAttemptView[],
): FinalEvaluation {
  const outcomes = requiredNodes(path).map((node): FinalNodeOutcome => {
    const relevant = nodeItems(attempts, node);
    const atTarget = relevant.some((entry) => passed(entry.grading) && entry.item.tier >= node.targetTier);
    const applied = relevant.some(
      (entry) => passed(entry.grading) && isApplicationItem(entry.item, node),
    );
    const misconceptions = new Set<string>();
    for (const entry of relevant) {
      if (passed(entry.grading)) continue;
      const answer = entry.answer;
      if (answer.kind !== "mcq") continue;
      const chosen = entry.item.options.find((option) => option.id === answer.optionId);
      if (chosen?.misconception) misconceptions.add(chosen.misconception);
    }
    return {
      nodeId: node.id,
      label: node.label,
      passed: atTarget && applied,
      targetTier: node.targetTier,
      atTarget,
      applied,
      misconceptions: [...misconceptions],
    };
  });

  return {
    passed: outcomes.length > 0 && outcomes.every((outcome) => outcome.passed),
    outcomes,
    clearedNodeIds: outcomes.filter((outcome) => outcome.passed).map((outcome) => outcome.nodeId),
    reopenedNodeIds: outcomes.filter((outcome) => !outcome.passed).map((outcome) => outcome.nodeId),
  };
}
