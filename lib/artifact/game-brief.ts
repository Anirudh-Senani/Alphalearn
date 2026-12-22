import {
  GameBriefSchema,
  type GameBrief,
} from "@/lib/artifact/game-spec";
import type { LessonPackage, PathNode, Scope } from "@/lib/domain/schemas";

export interface GameBriefInput {
  node: PathNode;
  lesson: LessonPackage;
  scope?: Scope | null;
}

/**
 * Build the stable, host-owned brief for one lesson game from the node and
 * its authored lesson package. The model receives only this brief, never raw
 * learner history or session internals.
 */
export function buildGameBrief({ node, lesson }: GameBriefInput): GameBrief {
  const checks = lesson.checks
    .filter((check) => check.item.type === "mcq" || check.item.type === "numeric")
    .slice(0, 3)
    .map((check) => {
      const item = check.item;
      let answer: string;
      let misconceptions: string[] = [];
      if (item.type === "mcq") {
        const correct = item.options.find((option) => option.id === item.correctOptionId);
        answer = correct?.label ?? "The correct option.";
        misconceptions = item.options
          .filter((option) => option.id !== item.correctOptionId && option.misconception?.trim())
          .map((option) => `${option.label}: ${option.misconception!.trim()}`)
          .slice(0, 8)
          .map((line) => line.slice(0, 400));
      } else {
        answer =
          `Numeric answer: ${item.numericAnswer}` +
          (item.tolerance !== undefined && item.tolerance > 0 ? ` (within ±${item.tolerance})` : "");
      }
      return {
        type: item.type as "mcq" | "numeric",
        capability: item.capability,
        tier: item.tier,
        prompt: item.prompt.slice(0, 1200),
        answer: answer.slice(0, 600),
        explanation: check.explanation.slice(0, 900),
        misconceptions,
      };
    });

  if (checks.length === 0) {
    throw new Error("This lesson has no multiple-choice or numeric checks to base a game on.");
  }

  const keyPoints = lesson.reading.keyPoints.slice(0, 4).map((point) => point.slice(0, 400));
  const concept = node.label.slice(0, 200);
  const lessonTitle = lesson.reading.title.slice(0, 200);
  const objective = `Make this idea consequential in play: ${keyPoints[0]}`.slice(0, 600);
  const nodeReason = (node.reason || `The goal depends on "${concept}".`).slice(0, 1200);

  return GameBriefSchema.parse({
    concept,
    objective,
    nodeReason,
    capability: checks[0]!.capability,
    targetTier: node.targetTier,
    lessonTitle,
    keyPoints,
    checks,
  });
}
