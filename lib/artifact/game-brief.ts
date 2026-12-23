import {
  GameBriefSchema,
  type GameBrief,
} from "@/lib/artifact/game-spec";
import type { LearningPath, LessonPackage, PathNode, Scope } from "@/lib/domain/schemas";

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
    mode: node.kind === "optional" ? "quest" : "lesson",
    capability: checks[0]!.capability,
    targetTier: node.targetTier,
    lessonTitle,
    keyPoints,
    checks,
  });
}

export interface DiagnosticGameBriefInput {
  scope: Scope;
  /** Optional strand labels already probed, to focus the blind game. */
  strands?: Array<{ label: string; description?: string }>;
}

/**
 * Build the prefetched blind diagnostic game brief from the accepted scope.
 * The game is untimed and closes the sitting; it is not tied to one path node.
 */
export function buildDiagnosticGameBrief({
  scope,
  strands,
}: DiagnosticGameBriefInput): GameBrief {
  const source =
    strands && strands.length > 0
      ? strands
      : scope.strands.map((strand) => ({
          label: strand.label,
          description: strand.description,
        }));
  const checks = source.slice(0, 3).map((strand, index) => ({
    type: "mcq" as const,
    capability: index === 0 ? ("interpret" as const) : ("predict" as const),
    tier: 2,
    prompt: `Which decision uses "${strand.label}" correctly?`,
    answer: strand.description?.trim() || `Follows the idea of ${strand.label}.`,
    explanation: strand.description?.trim() || `Applies ${strand.label} to the next decision.`,
    misconceptions: [`Treats ${strand.label} as a label to recall rather than a decision to apply.`],
  }));
  return GameBriefSchema.parse({
    concept: "Diagnostic decision game",
    objective:
      "Show how the accepted scope's ideas change a short sequence of decisions, without feedback until the host grades the run.",
    nodeReason: `Closes the diagnostic for the goal: ${scope.goal}`.slice(0, 1200),
    mode: "diagnostic",
    blind: true,
    capability: "interpret",
    targetTier: 2,
    lessonTitle: "Diagnostic decision game",
    keyPoints: source.slice(0, 4).map((strand) => `${strand.label}: ${strand.description ?? "apply it to a decision"}`.slice(0, 400)),
    checks,
  });
}

export interface FinalGameBriefInput {
  path: LearningPath;
  scope?: Scope | null;
}

/**
 * Build the composite three-phase final game spanning every required node.
 * The phases correspond to the critical strands, and the informed line must
 * meet the goal while the misconception line falls short.
 */
export function buildFinalGameBrief({ path, scope }: FinalGameBriefInput): GameBrief {
  const required = path.nodes.filter((node) => node.kind !== "optional");
  if (required.length === 0) throw new Error("The path has no required nodes for the final game.");
  const phases = required.slice(0, 3).map((node) => node.label.slice(0, 60));
  while (phases.length < 3) phases.push(`Integration ${phases.length + 1}`);
  const checks = required.slice(0, 3).map((node) => ({
    type: "mcq" as const,
    capability: "transfer" as const,
    tier: node.targetTier,
    prompt: `In the phase "${node.label}", which move carries the idea into the next stage?`,
    answer: `The move that follows: ${node.reason}`.slice(0, 600),
    explanation: `Keeps ${node.label} at tier ${node.targetTier} while the composite run continues.`.slice(0, 900),
    misconceptions: [`Treats ${node.label} as an isolated fact rather than part of the composite decision.`.slice(0, 400)],
  }));
  return GameBriefSchema.parse({
    concept: "Final composite decision game",
    objective: `Integrate ${required.map((node) => node.label).join(", ")} across three linked phases.`.slice(0, 600),
    nodeReason: `Composite final over: ${required.map((node) => `${node.label} (tier ${node.targetTier})`).join("; ")}`.slice(0, 1200),
    mode: "final",
    phases,
    capability: "transfer",
    targetTier: Math.max(...required.map((node) => node.targetTier)),
    lessonTitle: `Composite final: ${phases.join(" → ")}`.slice(0, 200),
    keyPoints: required.slice(0, 4).map((node) => node.label.slice(0, 200)),
    checks: checks.length > 0 ? checks : [
      {
        type: "mcq" as const,
        capability: "transfer" as const,
        tier: 3,
        prompt: "Which move carries the goal through the composite run?",
        answer: "The move informed by the required nodes.",
        explanation: "Integrates the required nodes across every phase.",
        misconceptions: ["Treats one phase as the whole review."],
      },
    ],
  });
}
