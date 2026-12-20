import {
  type Attempt,
  type DiagnosticBlueprint,
  type Grading,
  type Scope,
  type SessionEvent,
} from "@/lib/domain/schemas";
import {
  canSkip,
  initialDiagnosticState,
  MAX_CONSECUTIVE_SKIPS,
  selectNextItem,
  type DiagnosticState,
  type Selection,
} from "@/lib/diagnostic/scheduler";

export interface DiagnosticStart {
  at: string;
  blueprintId: string;
  budgetSeconds: number;
  plannedItemCount: number;
}

export interface DiagnosticCompletion {
  at: string;
  reason: "timeout" | "finished" | "blueprint_exhausted" | "skip_limit";
  answeredCount: number;
  unansweredCount: number;
}

export interface DiagnosticRecord {
  scope: Scope | null;
  blueprint: DiagnosticBlueprint | null;
  started: DiagnosticStart | null;
  completed: DiagnosticCompletion | null;
  attempts: Attempt[];
  /** The item currently on screen, if any. */
  servedItemId: string | null;
}

export interface DiagnosticSnapshot extends DiagnosticRecord {
  state: DiagnosticState;
  selection: Selection | null;
  /** Seconds left, clamped at zero. Null before the diagnostic starts. */
  remainingSeconds: number | null;
  expired: boolean;
  canSkip: boolean;
  answeredCount: number;
  unansweredCount: number;
  gradedCount: number;
  pendingCount: number;
}

/** Rebuild the diagnostic from the append-only event log. */
export function readDiagnostic(events: SessionEvent[]): DiagnosticRecord {
  let scope: Scope | null = null;
  let blueprint: DiagnosticBlueprint | null = null;
  let started: DiagnosticStart | null = null;
  let completed: DiagnosticCompletion | null = null;
  let servedItemId: string | null = null;
  const attempts: Attempt[] = [];
  const gradings = new Map<string, Grading>();
  const attemptIndex = new Map<string, number>();

  for (const event of events) {
    switch (event.type) {
      case "scope.accepted":
        scope = event.payload.scope;
        break;
      case "diagnostic.blueprint":
        blueprint = event.payload.blueprint;
        break;
      case "diagnostic.started":
        started = { at: event.at, ...event.payload };
        break;
      case "diagnostic.item_served":
        servedItemId = event.payload.itemId;
        break;
      case "diagnostic.completed":
        completed = { at: event.at, ...event.payload };
        break;
      case "attempt.recorded": {
        attemptIndex.set(event.payload.attempt.id, attempts.length);
        if (servedItemId === event.payload.attempt.itemId) servedItemId = null;
        attempts.push(event.payload.attempt);
        break;
      }
      case "attempt.graded":
        gradings.set(event.payload.attemptId, event.payload.grading);
        break;
      default:
        break;
    }
  }

  for (const [attemptId, grading] of gradings) {
    const index = attemptIndex.get(attemptId);
    if (index === undefined) continue;
    attempts[index] = { ...attempts[index]!, grading };
  }

  return { scope, blueprint, started, completed, attempts, servedItemId };
}

export function snapshotDiagnostic(record: DiagnosticRecord, now: Date): DiagnosticSnapshot {
  const state = stateFromAttempts(record.attempts, record.blueprint);
  const remainingSeconds = remainingFor(record, now);
  const expired = record.completed === null && remainingSeconds !== null && remainingSeconds <= 0;

  const servedItem =
    record.blueprint?.items.find((item) => item.id === record.servedItemId) ?? null;
  const selection: Selection | null =
    record.completed !== null
      ? null
      : servedItem
        ? { kind: "item", item: servedItem }
        : record.blueprint && record.started
          ? selectNextItem(state, record.blueprint.items, { remainingSeconds: remainingSeconds ?? 0 })
          : null;

  const answeredCount = record.attempts.filter(
    (attempt) => attempt.answer.kind !== "unanswered" && !attempt.telemetry.skipped,
  ).length;
  const unansweredCount = record.attempts.filter(
    (attempt) => attempt.answer.kind === "unanswered" || attempt.telemetry.skipped,
  ).length;
  const gradedCount = record.attempts.filter((attempt) => attempt.grading !== undefined).length;

  return {
    ...record,
    state,
    selection,
    remainingSeconds,
    expired,
    canSkip: canSkip(state),
    answeredCount,
    unansweredCount,
    gradedCount,
    pendingCount: record.attempts.length - gradedCount,
  };
}

export function stateFromAttempts(
  attempts: Attempt[],
  blueprint: DiagnosticBlueprint | null = null,
): DiagnosticState {
  const strandByItem = new Map(blueprint?.items.map((item) => [item.id, item.strandId]) ?? []);
  let state = initialDiagnosticState();
  for (const attempt of attempts) {
    const grading = attempt.grading;
    const pending = grading === undefined;
    const score = grading?.status === "correct" ? 1 : (grading?.score ?? 0.5);
    const skipped = attempt.telemetry.skipped;
    const consecutiveSkips = skipped ? state.consecutiveSkips + 1 : 0;
    state = {
      servedItemIds: [...state.servedItemIds, attempt.itemId],
      results: [
        ...state.results,
        {
          itemId: attempt.itemId,
          strandId: strandByItem.get(attempt.itemId) ?? attempt.conceptIds[0] ?? "unknown",
          tier: attempt.tier,
          score,
          skipped,
          pending,
        },
      ],
      consecutiveSkips,
      skipsDisabled: state.skipsDisabled || consecutiveSkips >= MAX_CONSECUTIVE_SKIPS,
    };
  }
  return state;
}

export function remainingFor(record: DiagnosticRecord, now: Date): number | null {
  if (!record.started) return null;
  if (record.completed) return 0;
  const startedAt = new Date(record.started.at).getTime();
  const elapsed = Math.max(0, now.getTime() - startedAt) / 1000;
  return Math.max(0, Math.floor(record.started.budgetSeconds - elapsed));
}
