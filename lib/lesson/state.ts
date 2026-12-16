import type {
  AssessmentItem,
  Attempt,
  LessonCheck,
  LessonPackage,
  SessionEvent,
} from "@/lib/domain/schemas";

export interface LessonAttempt {
  check: LessonCheck;
  attempt: Attempt;
}

export interface LessonRecord {
  startedAt: string | null;
  lesson: LessonPackage | null;
  attempts: LessonAttempt[];
  completedAt: string | null;
  evidenceIds: string[];
}

export interface LessonSnapshot extends LessonRecord {
  currentIndex: number;
  currentCheck: AssessmentItem | null;
  solved: boolean;
  /** True when every check in the package has been tried and none passed. */
  needsFreshChecks: boolean;
  misses: number;
  lastFeedback: {
    correct: boolean;
    rationale: string | null;
    explanation: string;
  } | null;
}

/** Rebuild one node's lesson from the append-only log. */
export function readLesson(events: SessionEvent[], nodeId: string): LessonRecord {
  let startedAt: string | null = null;
  let lesson: LessonPackage | null = null;
  let completedAt: string | null = null;
  let evidenceIds: string[] = [];
  const attempts: LessonAttempt[] = [];

  for (const event of events) {
    if (event.type === "lesson.step.started" && event.payload.nodeId === nodeId) {
      startedAt = startedAt ?? event.at;
    } else if (event.type === "lesson.package" && event.payload.nodeId === nodeId) {
      lesson = event.payload.lesson;
    } else if (event.type === "lesson.check.answered" && event.payload.nodeId === nodeId) {
      attempts.push({ check: event.payload.check, attempt: event.payload.attempt });
    } else if (event.type === "lesson.step.completed" && event.payload.nodeId === nodeId) {
      completedAt = completedAt ?? event.at;
      evidenceIds = event.payload.evidenceIds;
    }
  }

  return { startedAt, lesson, attempts, completedAt, evidenceIds };
}

export function snapshotLesson(record: LessonRecord): LessonSnapshot {
  const checks = record.lesson?.checks ?? [];
  // A rebuilt package starts its own sequence; earlier attempts stay on record.
  const active = record.lesson
    ? record.attempts.filter(
        (entry) =>
          entry.attempt.submittedAt !== undefined &&
          entry.attempt.submittedAt >= record.lesson!.createdAt,
      )
    : [];
  const solved = active.some((entry) => entry.attempt.grading?.status === "correct");
  const currentIndex = Math.min(active.length, Math.max(0, checks.length - 1));
  const needsFreshChecks = !solved && checks.length > 0 && active.length >= checks.length;
  const last = active.at(-1) ?? null;
  const misses = record.attempts.filter(
    (entry) => entry.attempt.grading?.status !== "correct",
  ).length;

  return {
    ...record,
    currentIndex,
    currentCheck:
      solved || record.completedAt || needsFreshChecks ? null : (checks[currentIndex]?.item ?? null),
    solved,
    needsFreshChecks,
    misses,
    lastFeedback: last
      ? {
          correct: last.attempt.grading?.status === "correct",
          rationale: last.attempt.grading?.rationale ?? null,
          explanation: last.check.explanation,
        }
      : null,
  };
}

/** Prompts of missed checks, used when rebuilding a fresh package. */
export function missSummaries(record: LessonRecord): string[] {
  return record.attempts
    .filter((entry) => entry.attempt.grading?.status !== "correct" && entry.attempt.answer.kind !== "unanswered")
    .map((entry) => entry.check.item.prompt.replace(/\s+/g, " ").trim().slice(0, 200));
}
