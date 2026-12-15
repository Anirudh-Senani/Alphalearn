import type { AssessmentItem, AttemptAnswer } from "@/lib/domain/schemas";

/** Validate that an answer payload can belong to this item. */
export function answerProblem(item: AssessmentItem, answer: AttemptAnswer): string | null {
  if (answer.kind === "unanswered") return null;

  if (item.type === "mcq") {
    if (answer.kind !== "mcq") return "Choose one option.";
    if (!item.options.some((option) => option.id === answer.optionId)) {
      return "That option does not belong to this item.";
    }
    return null;
  }

  if (item.type === "numeric") {
    if (answer.kind !== "numeric") return "Enter a number.";
    if (!Number.isFinite(answer.value)) return "Enter a finite number.";
    return null;
  }

  if (item.type === "written") {
    if (answer.kind !== "written") return "Write an answer before submitting.";
    const limit = item.wordLimit ?? 300;
    const words = answer.text.trim() === "" ? 0 : answer.text.trim().split(/\s+/).length;
    if (words > limit) return `Written answers are capped at ${limit} words.`;
    return null;
  }

  return "This item type is not supported yet.";
}
