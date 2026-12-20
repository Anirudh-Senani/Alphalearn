import type {
  AssessmentItem,
  LessonChallenge,
  LessonReading,
} from "@/lib/domain/schemas";
import type { LessonSnapshot } from "@/lib/lesson/state";

export interface LessonCheckView {
  id: string;
  prompt: string;
  type: "mcq" | "numeric";
  capability: string;
  tier: number;
  options: Array<{ id: string; label: string }>;
}

export interface LessonFeedbackView {
  correct: boolean;
  rationale: string | null;
  explanation: string;
}

export interface LessonView {
  reading: LessonReading;
  repair: string;
  check: LessonCheckView | null;
  solved: boolean;
  completed: boolean;
  needsFreshChecks: boolean;
  answeredCount: number;
  correctCount: number;
  packageMisses: number;
  misses: number;
  challenge: LessonChallenge | null;
  lastFeedback: LessonFeedbackView | null;
  checkNumber: number;
  checkTotal: number;
  /** Changes whenever the package is rebuilt, so the client can reset cleanly. */
  packageAt: string;
}

/** Strip answer keys and explanations before sending a check to the browser. */
export function publicLessonCheck(item: AssessmentItem | null): LessonCheckView | null {
  if (!item) return null;
  if (item.type !== "mcq" && item.type !== "numeric") return null;
  return {
    id: item.id,
    prompt: item.prompt,
    type: item.type,
    capability: item.capability,
    tier: item.tier,
    options: item.options.map((option) => ({ id: option.id, label: option.label })),
  };
}

export function toLessonView(snapshot: LessonSnapshot): LessonView | null {
  if (!snapshot.lesson) return null;
  return {
    reading: snapshot.lesson.reading,
    repair: snapshot.lesson.repair,
    check: publicLessonCheck(snapshot.currentCheck),
    solved: snapshot.solved,
    completed: snapshot.completedAt !== null,
    needsFreshChecks: snapshot.needsFreshChecks,
    answeredCount: snapshot.answeredCount,
    correctCount: snapshot.correctCount,
    packageMisses: snapshot.packageMisses,
    misses: snapshot.misses,
    challenge: snapshot.lesson.challenge ?? null,
    lastFeedback: snapshot.lastFeedback,
    checkNumber: snapshot.currentIndex + 1,
    checkTotal: snapshot.lesson.checks.length,
    packageAt: snapshot.lesson.createdAt,
  };
}
