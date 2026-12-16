import type {
  AssessmentItem,
  FinalReview,
  Grading,
  LearningPath,
  SessionEvent,
} from "@/lib/domain/schemas";
import { evaluateFinal, type FinalAttemptView, type FinalEvaluation } from "@/lib/final/rules";

export interface FinalResult {
  passed: boolean;
  clearedNodeIds: string[];
  reopenedNodeIds: string[];
  completedAt: string;
}

export interface FinalAttempt extends FinalAttemptView {
  attemptId: string;
  submittedAt: string;
}

export interface FinalRecord {
  review: FinalReview | null;
  startedAt: string | null;
  budgetSeconds: number | null;
  attempts: FinalAttempt[];
  completed: FinalResult | null;
}

export interface FinalSnapshot {
  currentIndex: number;
  currentItem: AssessmentItem | null;
  answeredCount: number;
  remainingSeconds: number | null;
  finished: boolean;
}

/** Rebuild the timed review from the append-only log. */
export function readFinal(events: SessionEvent[]): FinalRecord {
  let review: FinalReview | null = null;
  let startedAt: string | null = null;
  let budgetSeconds: number | null = null;
  let completed: FinalResult | null = null;
  const attempts: FinalAttempt[] = [];
  const gradings = new Map<string, Grading>();

  for (const event of events) {
    if (event.type === "final.package") {
      // A rebuilt review starts a clean sequence; earlier attempts stay on record.
      review = event.payload.review;
      startedAt = null;
      budgetSeconds = null;
      completed = null;
      attempts.length = 0;
    } else if (event.type === "final.started") {
      startedAt = event.at;
      budgetSeconds = event.payload.budgetSeconds;
    } else if (event.type === "final.item.answered") {
      attempts.push({
        attemptId: event.payload.attempt.id,
        submittedAt: event.payload.attempt.submittedAt ?? event.at,
        item: event.payload.item,
        answer: event.payload.attempt.answer,
        grading: event.payload.attempt.grading,
      });
    } else if (event.type === "final.attempt.graded") {
      gradings.set(event.payload.attemptId, event.payload.grading);
    } else if (event.type === "final.completed") {
      completed = {
        passed: event.payload.passed,
        clearedNodeIds: event.payload.clearedNodeIds,
        reopenedNodeIds: event.payload.reopenedNodeIds,
        completedAt: event.at,
      };
    }
  }

  for (const attempt of attempts) {
    const grading = gradings.get(attempt.attemptId);
    if (grading) attempt.grading = grading;
  }

  return { review, startedAt, budgetSeconds, attempts, completed };
}

export function snapshotFinal(record: FinalRecord, now: Date): FinalSnapshot {
  const items = record.review?.items ?? [];
  const currentIndex = record.attempts.length;
  const deadline =
    record.startedAt && record.budgetSeconds !== null
      ? new Date(record.startedAt).getTime() + record.budgetSeconds * 1000
      : null;

  return {
    currentIndex,
    currentItem: record.completed ? null : (items[currentIndex] ?? null),
    answeredCount: record.attempts.length,
    remainingSeconds:
      deadline === null ? null : Math.max(0, Math.ceil((deadline - now.getTime()) / 1000)),
    finished: record.completed !== null || (record.review !== null && currentIndex >= items.length),
  };
}

export function evaluateRecord(record: FinalRecord, path: LearningPath): FinalEvaluation {
  return evaluateFinal(path, record.attempts);
}
