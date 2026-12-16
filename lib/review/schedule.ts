/** Completed-topic reviews are surfaced on Home after this interval. */
export const REVIEW_INTERVAL_DAYS = 7;

/** Incomplete sessions older than this offer a warm-up before resuming. */
export const WARM_UP_AFTER_HOURS = 24;

const DAY_MS = 24 * 60 * 60 * 1000;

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
