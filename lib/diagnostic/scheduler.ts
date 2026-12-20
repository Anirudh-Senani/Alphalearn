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
/** The sitting opens at the accessible tier and climbs from there. */
export const START_TIER = 1;
/** Ration the slower item types so the clock is not eaten by a few long answers. */
export const MAX_WRITTEN_ITEMS = 2;
export const MAX_NUMERIC_ITEMS = 3;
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

  const servedTypes = countsByType(items, state.servedItemIds);
  // Slower item types are capped per sitting; remaining time is saved for breadth.
  const eligible = unserved.filter((item) => {
    if (item.type === "written") return servedTypes.written < MAX_WRITTEN_ITEMS;
    if (item.type === "numeric") return servedTypes.numeric < MAX_NUMERIC_ITEMS;
    return true;
  });
  if (eligible.length === 0) return { kind: "done", reason: "exhausted" };

  const fits = (item: AssessmentItem) =>
    (item.expectedSeconds ?? 75) + 10 <= Math.max(options.remainingSeconds, 0);
  let pool = eligible.filter(fits);
  if (pool.length === 0) {
    // Time is short: offer anything that can plausibly be attempted.
    pool = eligible.filter((item) => (item.expectedSeconds ?? 75) <= options.remainingSeconds);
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
  // On equal distance, climb on a hit and ease down after a miss so a duplicate
  // lower-tier item never blocks the upward ramp.
  const direction: "up" | "down" =
    last && targetTier > last.tier ? "up" : "down";

  const own = pool.filter(
    (item) => item.strandId === targetStrand && Math.abs(item.tier - targetTier) <= 1,
  );
  const chosen =
    nearestTier(own, targetTier, direction) ?? nearestTier(pool, targetTier, direction);
  if (!chosen) return { kind: "done", reason: "exhausted" };
  return { kind: "item", item: chosen };
}

/** How many served items of each slow type have already been drawn from the bank. */
function countsByType(
  items: AssessmentItem[],
  servedIds: string[],
): { written: number; numeric: number } {
  const served = new Set(servedIds);
  let written = 0;
  let numeric = 0;
  for (const item of items) {
    if (!served.has(item.id)) continue;
    if (item.type === "written") written += 1;
    else if (item.type === "numeric") numeric += 1;
  }
  return { written, numeric };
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

function nearestTier(
  pool: AssessmentItem[],
  tier: number,
  direction: "up" | "down",
): AssessmentItem | undefined {
  if (pool.length === 0) return undefined;
  return [...pool].sort((a, b) => {
    const distance = Math.abs(a.tier - tier) - Math.abs(b.tier - tier);
    if (distance !== 0) return distance;
    return direction === "up" ? b.tier - a.tier : a.tier - b.tier;
  })[0];
}
