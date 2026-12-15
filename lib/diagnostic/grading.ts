import type {
  AssessmentItem,
  Attempt,
  AttemptAnswer,
  Grading,
} from "@/lib/domain/schemas";

const DEFAULT_TOLERANCE = 1e-6;

/**
 * Grade answers that have a single verifiable answer.
 *
 * Returns null for written or otherwise model-graded answers so the caller can
 * defer them; those attempts stay ungraded until the timed section closes.
 */
export function gradeDeterministic(
  item: AssessmentItem,
  answer: AttemptAnswer,
  gradedAt: string,
): Grading | null {
  if (answer.kind === "unanswered") {
    return {
      status: "unanswered",
      score: 0,
      rationale: "No answer was submitted.",
      criterionScores: [],
      grader: "deterministic",
      gradedAt,
    };
  }

  if (item.type === "mcq") {
    if (answer.kind !== "mcq") return null;
    const correct = answer.optionId === item.correctOptionId;
    return {
      status: correct ? "correct" : "incorrect",
      score: correct ? 1 : 0,
      rationale: correct
        ? "Selected the correct option."
        : "Selected an option that does not satisfy the prompt.",
      criterionScores: [],
      grader: "deterministic",
      gradedAt,
    };
  }

  if (item.type === "numeric") {
    if (answer.kind !== "numeric") return null;
    const expected = item.numericAnswer;
    if (expected === undefined) return null;
    const tolerance = item.tolerance ?? Math.max(DEFAULT_TOLERANCE, Math.abs(expected) * 0.001);
    const correct = Math.abs(answer.value - expected) <= tolerance;
    return {
      status: correct ? "correct" : "incorrect",
      score: correct ? 1 : 0,
      rationale: correct
        ? "The value is inside the accepted tolerance."
        : `The value is outside the accepted tolerance (±${formatNumber(tolerance)}).`,
      criterionScores: [],
      grader: "deterministic",
      gradedAt,
    };
  }

  if (item.type === "written") {
    if (answer.kind !== "written") return null;
    if (answer.text.trim() !== "") return null;
    return {
      status: "unanswered",
      score: 0,
      rationale: "No answer was submitted.",
      criterionScores: [],
      grader: "deterministic",
      gradedAt,
    };
  }

  return null;
}

/** Recorded when automatic rubric grading could not run. Not counted as evidence. */
export function ungradedFallback(gradedAt: string, detail: string): Grading {
  return {
    status: "ungraded",
    score: 0,
    rationale: `This answer could not be graded automatically. ${detail}`.slice(0, 3000),
    criterionScores: [],
    grader: "unavailable",
    gradedAt,
  };
}
function formatNumber(value: number): string {
  return Number.isInteger(value) ? String(value) : value.toPrecision(3);
}
