import type { LearningPath, PathNode, SessionEvent } from "@/lib/domain/schemas";
import { readLesson, snapshotLesson } from "@/lib/lesson/state";

export const MASTERY_TIERS = [
  { tier: 1, label: "Recall" },
  { tier: 2, label: "Apply" },
  { tier: 3, label: "Connect" },
  { tier: 4, label: "Transfer" },
  { tier: 5, label: "Master" },
] as const;

export function masteryTierLabel(tier: number): string {
  return MASTERY_TIERS[Math.min(MASTERY_TIERS.length, Math.max(1, tier)) - 1]!.label;
}

export interface LessonChallengePlan {
  tier: number;
  baseTier: number;
  reason: string | null;
}

function clampTier(tier: number): number {
  return Math.min(5, Math.max(1, Math.round(tier)));
}

/**
 * Pick the entry tier for a lesson from the learner's own trial and error.
 *
 * A clean first pass on the previous cleared node in the same strand raises
 * the challenge by one tier. A node that needed a repair before it cleared
 * eases the next lesson in one tier lower so the learner can rebuild momentum.
 * The node's planned target tier stays on the path for the final review.
 */
export function challengeForNode(
  node: PathNode,
  path: LearningPath,
  events: SessionEvent[],
): LessonChallengePlan {
  const baseTier = clampTier(node.targetTier);
  const sameStrand = new Map(
    path.nodes
      .filter((entry) => entry.conceptId === node.conceptId && entry.id !== node.id)
      .map((entry) => [entry.id, entry]),
  );

  // The most recently completed same-strand node is the nearest evidence.
  let previous: PathNode | null = null;
  for (let index = events.length - 1; index >= 0; index -= 1) {
    const event = events[index]!;
    if (event.type !== "lesson.step.completed") continue;
    const candidate = sameStrand.get(event.payload.nodeId);
    if (!candidate) continue;
    previous = candidate;
    break;
  }
  if (!previous) return { tier: baseTier, baseTier, reason: null };

  const record = readLesson(events, previous.id);
  const snapshot = snapshotLesson(record);
  if (!snapshot.lesson || !snapshot.solved) return { tier: baseTier, baseTier, reason: null };

  const neededRepair = record.attempts.some(
    (entry) => entry.attempt.grading?.status !== "correct",
  );
  if (!neededRepair) {
    const tier = clampTier(Math.min(5, baseTier + 1));
    return {
      tier,
      baseTier,
      reason: `Clean sweep on "${previous.label}". This lesson opens one tier harder, at tier ${tier}.`,
    };
  }

  const tier = clampTier(Math.max(1, baseTier - 1));
  return {
    tier,
    baseTier,
    reason: `"${previous.label}" needed a repair, so this lesson eases in at tier ${tier} and climbs on hits.`,
  };
}
