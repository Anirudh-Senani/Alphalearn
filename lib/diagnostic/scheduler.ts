import type { AssessmentItem } from "@/lib/domain/schemas";

export interface DiagnosticResult {
  itemId: string;
  strandId: string;
  tier: number;
  /** 0–1. Unanswered and skipped results score 0. */
  score: number;
  skipped: boolean;
  /** Written answers graded after the timed section; do not raise or lower a tier yet. */
  pending?: boolean;
}

export interface DiagnosticState {
  servedItemIds: string[];
  results: DiagnosticResult[];
  consecutiveSkips: number;
  skipsDisabled: boolean;
}

export const MAX_CONSECUTIVE_SKIPS = 3;
export const MAX_TIER = 5;
export const START_TIER = 2;
const CORRECT_SCORE = 0.8;

export type Selection =
  | { kind: "item"; item: AssessmentItem }
  | { kind: "done"; reason: "exhausted" | "time" };

export function initialDiagnosticState(): DiagnosticState {
  return { servedItemIds: [], results: [], consecutiveSkips: 0, skipsDisabled: false };
}

export function canSkip(state: DiagnosticState): boolean {
  return !state.skipsDisabled;
}

/** Record an answered item and update the skip counter. */
export function recordResult(
  state: DiagnosticState,
  result: Omit<DiagnosticResult, "skipped"> & { skipped?: boolean },
): DiagnosticState {
  const skipped = result.skipped ?? false;
  const consecutiveSkips = skipped ? state.consecutiveSkips + 1 : 0;
  return {
    servedItemIds: [...state.servedItemIds, result.itemId],
    results: [...state.results, { ...result, skipped }],
    consecutiveSkips,
    skipsDisabled: state.skipsDisabled || consecutiveSkips >= MAX_CONSECUTIVE_SKIPS,
  };
}

/** Record that the learner passed on the current item without an answer. */
export function recordSkip(state: DiagnosticState, item: AssessmentItem): DiagnosticState {
  return recordResult(state, {
    itemId: item.id,
    strandId: item.strandId,
    tier: item.tier,
    score: 0,
    skipped: true,
  });
}

/**
 * Choose the next item.
 *
 * The ladder follows one reasoning step at a time: a correct answer raises the
 * tier on the same strand, a miss lowers it, and every second result switches
 * to the least-covered strand so breadth is not lost to depth.
 */
export function selectNextItem(
  state: DiagnosticState,
  items: AssessmentItem[],
  options: { remainingSeconds: number },
): Selection {
  const served = new Set(state.servedItemIds);
  const unserved = items.filter((item) => !served.has(item.id));
  if (unserved.length === 0) return { kind: "done", reason: "exhausted" };

  const fits = (item: AssessmentItem) =>
    (item.expectedSeconds ?? 75) + 10 <= Math.max(options.remainingSeconds, 0);
  let pool = unserved.filter(fits);
  if (pool.length === 0) {
    // Time is short: offer anything that can plausibly be attempted.
    pool = unserved.filter((item) => (item.expectedSeconds ?? 75) <= options.remainingSeconds);
    if (pool.length === 0) return { kind: "done", reason: "time" };
  }

  const last = state.results.at(-1);
  const strandOrder = orderStrands(items, state);
  let targetStrand = strandOrder[0]!;

  if (last) {
    const switchForBreadth = state.results.length % 2 === 0;
    targetStrand = switchForBreadth ? strandOrder[0]! : last.strandId;
  }

  const targetTier = tierFor(targetStrand, state.results);

  const own = pool.filter(
    (item) => item.strandId === targetStrand && Math.abs(item.tier - targetTier) <= 1,
  );
  const chosen = nearestTier(own, targetTier) ?? nearestTier(pool, targetTier);
  if (!chosen) return { kind: "done", reason: "exhausted" };
  return { kind: "item", item: chosen };
}

/** Strands ordered by fewest served items, then by first appearance in the bank. */
function orderStrands(items: AssessmentItem[], state: DiagnosticState): string[] {
  const counts = new Map<string, number>();
  for (const item of items) if (!counts.has(item.strandId)) counts.set(item.strandId, 0);
  for (const result of state.results) {
    counts.set(result.strandId, (counts.get(result.strandId) ?? 0) + 1);
  }
  return [...counts.entries()]
    .sort((a, b) => a[1] - b[1])
    .map(([strandId]) => strandId);
}

/** Desired tier for a strand: start accessible, climb on success, drop on a miss. */
export function tierFor(strandId: string, results: DiagnosticResult[]): number {
  const forStrand = results.filter((result) => result.strandId === strandId);
  const last = forStrand.at(-1);
  if (!last) return START_TIER;
  if (last.pending) return last.tier;
  if (last.skipped) return last.tier;
  if (last.score >= CORRECT_SCORE) return Math.min(MAX_TIER, last.tier + 1);
  return Math.max(1, last.tier - 1);
}

function nearestTier(pool: AssessmentItem[], tier: number): AssessmentItem | undefined {
  if (pool.length === 0) return undefined;
  return [...pool].sort((a, b) => {
    const distance = Math.abs(a.tier - tier) - Math.abs(b.tier - tier);
    if (distance !== 0) return distance;
    return a.tier - b.tier;
  })[0];
}
