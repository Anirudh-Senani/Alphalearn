import type {
  AssessmentItem,
  Attempt,
  AttemptAnswer,
  Grading,
  LearningPath,
  PathNode,
  RefreshKind,
  RefreshQuiz,
  SessionEvent,
} from "@/lib/domain/schemas";

export interface RefreshAttempt {
  item: AssessmentItem;
  attemptId: string;
  answer: AttemptAnswer;
  grading: Grading | null;
  submittedAt: string;
}

export interface RefreshSkip {
  reason: "learner_declined" | "stopped_early";
  at: string;
}

export interface RefreshResult {
  kind: RefreshKind;
  answeredCount: number;
  correctCount: number;
  refreshedNodeIds: string[];
  needsRefreshNodeIds: string[];
  completedAt: string;
}

export interface RefreshRun {
  quiz: RefreshQuiz;
  startedAt: string;
  attempts: RefreshAttempt[];
  skipped: RefreshSkip | null;
  completed: RefreshResult | null;
  acknowledgedAt: string | null;
}

export interface RefreshRecord {
  runs: RefreshRun[];
  latest: RefreshRun | null;
}

/** Rebuild refresh quiz runs from the append-only log. */
export function readRefresh(events: SessionEvent[]): RefreshRecord {
  const runs: RefreshRun[] = [];

  for (const event of events) {
    if (event.type === "refresh.package") {
      runs.push({
        quiz: event.payload.quiz,
        startedAt: event.at,
        attempts: [],
        skipped: null,
        completed: null,
        acknowledgedAt: null,
      });
      continue;
    }
    const run = runs[runs.length - 1];
    if (!run) continue;

    if (event.type === "refresh.item.answered") {
      const attempt = event.payload.attempt;
      run.attempts.push({
        item: event.payload.item,
        attemptId: attempt.id,
        answer: attempt.answer,
        grading: attempt.grading ?? null,
        submittedAt: attempt.submittedAt ?? event.at,
      });
    } else if (event.type === "refresh.skipped") {
      run.skipped = { reason: event.payload.reason, at: event.at };
    } else if (event.type === "refresh.completed") {
      run.completed = {
        kind: event.payload.kind,
        answeredCount: event.payload.answeredCount,
        correctCount: event.payload.correctCount,
        refreshedNodeIds: event.payload.refreshedNodeIds,
        needsRefreshNodeIds: event.payload.needsRefreshNodeIds,
        completedAt: event.at,
      };
    } else if (event.type === "refresh.acknowledged") {
      run.acknowledgedAt = event.at;
    }
  }

  return { runs, latest: runs[runs.length - 1] ?? null };
}

export interface RefreshSnapshot {
  index: number;
  total: number;
  currentItem: AssessmentItem | null;
  active: boolean;
  finished: boolean;
}

export function snapshotRefresh(run: RefreshRun | null): RefreshSnapshot {
  if (!run) {
    return { index: 0, total: 0, currentItem: null, active: false, finished: false };
  }
  const index = run.attempts.length;
  const total = run.quiz.items.length;
  const finished = run.completed !== null || index >= total;
  const active = run.completed === null && run.skipped === null && index < total;
  return {
    index,
    total,
    currentItem: active ? run.quiz.items[index] ?? null : null,
    active,
    finished,
  };
}

export interface RefreshOutcome {
  refreshedNodeIds: string[];
  needsRefreshNodeIds: string[];
}

/**
 * Attribute each item to the cleared nodes it covers. A node counts as missed
 * when any covering item was not answered correctly.
 */
export function outcomeForNodes(
  quiz: RefreshQuiz,
  attempts: RefreshAttempt[],
  path: LearningPath | null,
): RefreshOutcome {
  const nodesById = new Map<string, { id: string; conceptId: string }>();
  for (const node of quiz.nodes) nodesById.set(node.id, node);
  for (const node of path?.nodes ?? []) nodesById.set(node.id, node);
  const byItem = new Map(attempts.map((attempt) => [attempt.item.id, attempt]));
  const refreshed: string[] = [];
  const missed: string[] = [];

  for (const nodeId of quiz.nodeIds) {
    const node = nodesById.get(nodeId);
    if (!node) continue;
    const covering = quiz.items.filter((item) => item.conceptIds.includes(node.conceptId));
    const allHeld =
      covering.length > 0 &&
      covering.every((item) => byItem.get(item.id)?.grading?.status === "correct");
    if (allHeld) refreshed.push(nodeId);
    else missed.push(nodeId);
  }

  return { refreshedNodeIds: refreshed, needsRefreshNodeIds: missed };
}

/** Path after a refresh: missed nodes reopen; everything else stays. */
export function applyRefreshToPath(
  path: LearningPath,
  result: Pick<RefreshOutcome, "needsRefreshNodeIds">,
  now: string,
): LearningPath | null {
  const missed = new Set(result.needsRefreshNodeIds);
  if (missed.size === 0) return null;
  let changed = false;
  const nodes: PathNode[] = path.nodes.map((node) => {
    if (missed.has(node.id) && node.status !== "needs_refresh") {
      changed = true;
      return { ...node, status: "needs_refresh" };
    }
    return node;
  });
  if (!changed) return null;
  return {
    ...path,
    revision: path.revision + 1,
    updatedAt: now,
    nodes,
  };
}

/** Shape used by the server when hydrating a run. */
export function refreshNodeLabels(
  quiz: RefreshQuiz | null | undefined,
  path: LearningPath | null | undefined,
): Map<string, string> {
  const labels = new Map<string, string>();
  for (const node of path?.nodes ?? []) labels.set(node.id, node.label);
  for (const node of quiz?.nodes ?? []) labels.set(node.id, node.label);
  return labels;
}

export function attemptFromEvent(item: AssessmentItem, attempt: Attempt): RefreshAttempt {
  return {
    item,
    attemptId: attempt.id,
    answer: attempt.answer,
    grading: attempt.grading ?? null,
    submittedAt: attempt.submittedAt ?? attempt.startedAt,
  };
}
