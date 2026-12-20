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
  /** Index of the next unanswered check in the active package. */
  currentIndex: number;
  currentCheck: AssessmentItem | null;
  /** Every check in the active package has a correct attempt. */
  solved: boolean;
  /** True when every check in the package has been tried and at least one missed. */
  needsFreshChecks: boolean;
  answeredCount: number;
  correctCount: number;
  /** Misses inside the active package only. */
  packageMisses: number;
  /** Misses across the whole node record, including earlier packages. */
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
  const checkIds = new Set(checks.map((check) => check.item.id));
  // Only attempts against this package's checks count; a rebuilt package
  // starts with no answers even though earlier attempts stay on record.
  const packageStart = record.lesson?.createdAt;
  const active = record.attempts.filter(
    (entry) =>
      entry.attempt.submittedAt !== undefined &&
      checkIds.has(entry.attempt.itemId) &&
      (packageStart === undefined || entry.attempt.submittedAt >= packageStart),
  );
  const attemptByItem = new Map<string, LessonAttempt>();
  for (const entry of active) attemptByItem.set(entry.attempt.itemId, entry);
  const isCorrect = (entry: LessonAttempt | undefined) =>
    entry?.attempt.grading?.status === "correct";

  const correctCount = checks.filter((check) => isCorrect(attemptByItem.get(check.item.id))).length;
  const solved = checks.length > 0 && correctCount === checks.length;
  const nextIndex = checks.findIndex((check) => !attemptByItem.has(check.item.id));
  const currentIndex = nextIndex === -1 ? checks.length : nextIndex;
  const needsFreshChecks =
    !solved && checks.length > 0 && active.length >= checks.length;
  const last = active.at(-1) ?? null;
  const packageMisses = active.filter((entry) => !isCorrect(entry)).length;
  const misses = record.attempts.filter(
    (entry) => entry.attempt.grading?.status !== "correct",
  ).length;

  return {
    ...record,
    currentIndex,
    currentCheck:
      solved || record.completedAt || needsFreshChecks
        ? null
        : (checks[currentIndex]?.item ?? null),
    solved,
    needsFreshChecks,
    answeredCount: active.length,
    correctCount,
    packageMisses,
    misses,
    lastFeedback: last
      ? {
          correct: isCorrect(last),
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
