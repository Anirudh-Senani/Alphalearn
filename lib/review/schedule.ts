import type { SessionEvent } from "@/lib/domain/schemas";

/** Completed-topic reviews are surfaced on Home after this interval. */
export const REVIEW_INTERVAL_DAYS = 7;

/** Incomplete sessions older than this offer a warm-up before resuming. */
export const WARM_UP_AFTER_HOURS = 24;

/** Three consecutive diagnostic skips schedule a review that becomes overdue here. */
export const SKIP_REVIEW_OVERDUE_HOURS = 72;

const DAY_MS = 24 * 60 * 60 * 1000;
const HOUR_MS = 60 * 60 * 1000;

export function reviewDueAt(completedAt: string): string {
  return new Date(new Date(completedAt).getTime() + REVIEW_INTERVAL_DAYS * DAY_MS).toISOString();
}

export function isReviewDue(completedAt: string, now: Date = new Date()): boolean {
  return new Date(reviewDueAt(completedAt)).getTime() <= now.getTime();
}

export function needsWarmUp(lastActivityAt: string, now: Date = new Date()): boolean {
  return (
    now.getTime() - new Date(lastActivityAt).getTime() >= WARM_UP_AFTER_HOURS * 60 * 60 * 1000
  );
}

export interface SkipReviewState {
  triggeredAt: string;
  dueAt: string;
  resolved: boolean;
}

/**
 * Detect the review scheduled after three consecutive skipped diagnostic
 * attempts. A completed or skipped review after the trigger resolves it.
 */
export function skipReviewState(events: SessionEvent[]): SkipReviewState | null {
  let streak = 0;
  let triggeredAt: string | null = null;
  let resolved = false;

  for (const event of events) {
    if (event.type === "attempt.recorded") {
      if (event.payload.attempt.telemetry.skipped) {
        streak += 1;
        if (streak >= 3 && triggeredAt === null) {
          triggeredAt = event.payload.attempt.submittedAt ?? event.at;
        }
      } else {
        streak = 0;
      }
      continue;
    }
    if (!triggeredAt) continue;
    if (
      (event.type === "refresh.completed" || event.type === "refresh.skipped") &&
      event.payload.kind === "review" &&
      event.at >= triggeredAt
    ) {
      resolved = true;
    }
  }

  if (!triggeredAt) return null;
  return {
    triggeredAt,
    dueAt: new Date(new Date(triggeredAt).getTime() + SKIP_REVIEW_OVERDUE_HOURS * HOUR_MS).toISOString(),
    resolved,
  };
}

export function isSkipReviewOverdue(
  state: SkipReviewState | null,
  now: Date = new Date(),
): boolean {
  return Boolean(state && !state.resolved && new Date(state.dueAt).getTime() <= now.getTime());
}
