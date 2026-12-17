import "server-only";

import { authorRefreshQuiz } from "@/lib/ai/refresh";
import { answerProblem } from "@/lib/diagnostic/answers";
import { gradeDeterministic } from "@/lib/diagnostic/grading";
import { readDiagnostic } from "@/lib/diagnostic/state";
import { newId } from "@/lib/domain/ids";
import {
  PathNodeSchema,
  type Attempt,
  type AttemptAnswer,
  type LearningPath,
  type PathNode,
  type RefreshKind,
  type Scope,
  type SessionEvent,
  type SessionManifest,
} from "@/lib/domain/schemas";
import { ModelError } from "@/lib/model/types";
import { latestPath } from "@/lib/path/state";
import { readProfile } from "@/lib/profile/state";
import {
  applyRefreshToPath,
  outcomeForNodes,
  readRefresh,
  snapshotRefresh,
  type RefreshRecord,
  type RefreshResult,
  type RefreshRun,
  type RefreshSnapshot,
} from "@/lib/refresh/state";
import { RefreshQuizError, materializeRefreshQuiz } from "@/lib/refresh/materialize";
import {
  isReviewDue,
  isSkipReviewOverdue,
  needsWarmUp,
  skipReviewState,
} from "@/lib/review/schedule";
import { budgetedGateway } from "@/lib/server/budget";
import { refreshProfile } from "@/lib/server/evidence";
import { getSettingsStore } from "@/lib/server/settings";
import { getSessionStore } from "@/lib/server/store";

export type RefreshStage = "prompt" | "review_prompt" | "quiz" | "summary" | null;

export interface RefreshView {
  path: LearningPath | null;
  record: RefreshRecord;
  run: RefreshRun | null;
  snapshot: RefreshSnapshot;
  clearedNodes: PathNode[];
  warmUpDue: boolean;
  skipReviewDue: boolean;
  stage: RefreshStage;
}

export interface LoadedRefresh extends RefreshView {
  session: SessionManifest;
  events: SessionEvent[];
}

/** Derive the warm-up gate from the manifest, events and path. */
export function buildRefreshView(
  session: SessionManifest,
  events: SessionEvent[],
  path: LearningPath | null,
  now: Date = new Date(),
): RefreshView {
  const record = readRefresh(events);
  const run = record.latest;
  const snapshot = snapshotRefresh(run);
  const clearedNodes = path?.nodes.filter((node) => node.status === "cleared") ?? [];
  const warmUpDue =
    session.status === "active" &&
    session.phase !== "complete" &&
    clearedNodes.length > 0 &&
    needsWarmUp(session.lastActivityAt, now);
  const summaryVisible = Boolean(run?.completed) && run!.acknowledgedAt === null;
  const skipReviewDue =
    session.status === "active" &&
    session.phase !== "complete" &&
    isSkipReviewOverdue(skipReviewState(events), now);

  let stage: RefreshStage = null;
  if (snapshot.active) stage = "quiz";
  else if (summaryVisible) stage = "summary";
  else if (skipReviewDue) stage = "review_prompt";
  else if (warmUpDue) stage = "prompt";

  return { path, record, run, snapshot, clearedNodes, warmUpDue, skipReviewDue, stage };
}

export async function loadRefresh(sessionId: string): Promise<LoadedRefresh | null> {
  const store = getSessionStore();
  const session = await store.getSession(sessionId);
  if (!session) return null;
  const events = await store.readEvents(sessionId);
  const path = latestPath(events);
  return {
    session,
    events,
    ...buildRefreshView(session, events, path, new Date()),
  };
}

/**
 * Author an untimed refresh quiz and store it. The learner can skip the
 * warm-up; starting it never locks the session.
 */
export async function startRefreshQuiz(
  sessionId: string,
  kind: RefreshKind = "warm_up",
): Promise<void> {
  const store = getSessionStore();
  const session = await store.getSession(sessionId);
  if (!session) throw new Error("Unknown session.");

  const events = await store.readEvents(sessionId);
  const path = latestPath(events);
  const record = readRefresh(events);
  if (record.latest && snapshotRefresh(record.latest).active) return;

  const diagnostic = readDiagnostic(events);
  if (!diagnostic.scope) throw new Error("The accepted scope is missing.");

  if (kind === "warm_up") {
    if (session.status !== "active") throw new Error("This session is already closed.");
    if (!path || !path.nodes.some((node) => node.status === "cleared")) {
      throw new Error("There are no cleared nodes to warm up.");
    }
    if (!needsWarmUp(session.lastActivityAt)) {
      throw new Error("This session has not been idle long enough for a warm-up.");
    }
  } else if (session.status === "complete") {
    if (!isReviewDue(session.updatedAt)) {
      throw new Error("This completed-topic review is not due yet.");
    }
  } else if (session.status === "active") {
    if (!isSkipReviewOverdue(skipReviewState(events))) {
      throw new Error("No overdue review is scheduled for this session.");
    }
  } else {
    throw new Error("Reviews run only on active or completed sessions.");
  }

  // Skip-triggered reviews happening before a path exists cover the accepted
  // scope strands directly. Every other refresh covers cleared path nodes.
  const clearedOnPath = path?.nodes.filter((node) => node.status === "cleared") ?? [];
  const refreshNodes =
    kind === "review" && session.status === "active" && clearedOnPath.length === 0
      ? skipReviewNodes(diagnostic.scope)
      : clearedOnPath;
  if (refreshNodes.length === 0) throw new Error("There are no cleared nodes to refresh.");

  const settings = await getSettingsStore().read();
  if (!settings.provider.baseUrl || !settings.provider.authoringModel) {
    throw new ModelError(
      "unsupported",
      "Configure a provider and authoring model in Settings before starting a warm-up.",
    );
  }
  const model = settings.provider.authoringModel;
  const gateway = await budgetedGateway(sessionId, "refresh.authoring");
  const profile = readProfile(events).profile;
  const createdAt = new Date().toISOString();

  const materialize = (proposal: Awaited<ReturnType<typeof authorRefreshQuiz>>) =>
    materializeRefreshQuiz(proposal, {
      kind,
      scope: diagnostic.scope!,
      nodes: refreshNodes,
      model,
      createdAt,
      generateId: newId,
    });

  try {
    const proposal = await authorRefreshQuiz(gateway, {
      kind,
      path,
      nodes: refreshNodes,
      scope: diagnostic.scope,
      profile,
      model,
    });
    const quiz = materialize(proposal);
    await store.appendEvent(sessionId, "refresh.package", { quiz });
  } catch (error) {
    if (!(error instanceof RefreshQuizError) || !error.detail) throw error;
    const repaired = await authorRefreshQuiz(gateway, {
      kind,
      path,
      nodes: refreshNodes,
      scope: diagnostic.scope,
      profile,
      model,
      gaps: error.detail.split("; "),
    });
    const quiz = materialize(repaired);
    await store.appendEvent(sessionId, "refresh.package", { quiz });
  }

  await store.updateSession(sessionId, {});
}

export interface RefreshAnswerInput {
  itemId: string;
  answer: AttemptAnswer;
  totalMs?: number;
}

export interface RefreshAnswerResult {
  status: "next" | "completed";
  summary?: RefreshResult;
}

/** Grade one refresh item deterministically; the last answer closes the quiz. */
export async function answerRefreshItem(
  sessionId: string,
  input: RefreshAnswerInput,
): Promise<RefreshAnswerResult> {
  const store = getSessionStore();
  const session = await store.getSession(sessionId);
  if (!session) throw new Error("Unknown session.");
  const events = await store.readEvents(sessionId);
  const record = readRefresh(events);
  const run = record.latest;
  const snapshot = snapshotRefresh(run);
  if (!run || !snapshot.active || !snapshot.currentItem) {
    throw new Error("There is no active warm-up.");
  }
  if (run.quiz.kind === "warm_up" && session.status !== "active") {
    throw new Error("This session is not open.");
  }
  if (run.quiz.kind === "review" && session.status === "abandoned") {
    throw new Error("This session is closed.");
  }

  const item = snapshot.currentItem;
  if (item.id !== input.itemId) throw new Error("This item is no longer the active item.");

  const problem = answerProblem(item, input.answer);
  if (problem) throw new Error(problem);

  const now = new Date();
  const at = now.toISOString();
  const grading = gradeDeterministic(item, input.answer, at);
  if (!grading) throw new Error("This item cannot be graded automatically.");

  const duration = clampDuration(input.totalMs);
  const attempt: Attempt = {
    version: 1,
    id: newId("att"),
    sessionId,
    itemId: item.id,
    conceptIds: item.conceptIds,
    capability: item.capability,
    tier: item.tier,
    startedAt: new Date(now.getTime() - duration).toISOString(),
    submittedAt: at,
    answer: input.answer,
    telemetry: {
      totalMs: duration,
      selectionTrace: [],
      revisionCount: 0,
      rewriteCount: 0,
      skipped: false,
    },
    grading,
  };

  await store.appendEvent(sessionId, "refresh.item.answered", {
    kind: run.quiz.kind,
    item,
    attempt,
  });

  if (run.attempts.length + 1 >= run.quiz.items.length) {
    const summary = await finalizeRefresh(sessionId);
    return { status: "completed", summary };
  }
  return { status: "next" };
}

async function finalizeRefresh(sessionId: string): Promise<RefreshResult> {
  const store = getSessionStore();
  const session = await store.getSession(sessionId);
  if (!session) throw new Error("Unknown session.");
  const events = await store.readEvents(sessionId);
  const path = latestPath(events);
  const record = readRefresh(events);
  const run = record.latest;
  if (!run) throw new Error("The warm-up could not be evaluated.");
  if (run.completed) return run.completed;

  const outcome = outcomeForNodes(run.quiz, run.attempts, path);
  const correctCount = run.attempts.filter(
    (attempt) => attempt.grading?.status === "correct",
  ).length;
  const now = new Date().toISOString();

  await store.appendEvent(sessionId, "refresh.completed", {
    kind: run.quiz.kind,
    answeredCount: run.attempts.length,
    correctCount,
    refreshedNodeIds: outcome.refreshedNodeIds,
    needsRefreshNodeIds: outcome.needsRefreshNodeIds,
  });

  let nextPath: LearningPath | null = null;
  if (path && outcome.needsRefreshNodeIds.length > 0) {
    const labels = outcome.needsRefreshNodeIds
      .map((id) => path.nodes.find((node) => node.id === id)?.label ?? run.quiz.nodes.find((node) => node.id === id)?.label)
      .filter(Boolean);
    const reason =
      run.quiz.kind === "warm_up"
        ? `Warm-up missed ${labels.join(", ")}; reopened for refresh.`
        : `Review missed ${labels.join(", ")}; marked for refresh.`;
    nextPath = applyRefreshToPath(path, outcome, now);
    if (nextPath) {
      await store.appendEvent(sessionId, "path.updated", { path: nextPath, reason });
    }
  }

  const phase = nextPhaseAfterRefresh(session, run.quiz.kind, outcome.needsRefreshNodeIds.length > 0);
  const stats = nextPath
    ? {
        ...session.stats,
        criticalNodesTotal: nextPath.nodes.filter((node) => node.kind === "critical").length,
        criticalNodesCleared: nextPath.nodes.filter(
          (node) => node.kind === "critical" && node.status === "cleared",
        ).length,
      }
    : session.stats;
  await store.updateSession(sessionId, {
    ...(phase !== session.phase ? { phase } : {}),
    stats,
  });

  await refreshProfile(sessionId);

  return {
    kind: run.quiz.kind,
    answeredCount: run.attempts.length,
    correctCount,
    refreshedNodeIds: outcome.refreshedNodeIds,
    needsRefreshNodeIds: outcome.needsRefreshNodeIds,
    completedAt: now,
  };
}

function nextPhaseAfterRefresh(
  session: SessionManifest,
  kind: RefreshKind,
  reopened: boolean,
): SessionManifest["phase"] {
  if (kind !== "warm_up" || !reopened) return session.phase;
  if (session.phase === "final" || session.phase === "assumption" || session.phase === "update") {
    return "learn";
  }
  return session.phase;
}

/** Record a declined or stopped warm-up. The session stays open. */
export async function skipRefresh(
  sessionId: string,
  input: { kind: RefreshKind; reason: "learner_declined" | "stopped_early" },
): Promise<void> {
  const store = getSessionStore();
  const session = await store.getSession(sessionId);
  if (!session) throw new Error("Unknown session.");
  const events = await store.readEvents(sessionId);
  const record = readRefresh(events);
  const run = record.latest;
  const kind = run && snapshotRefresh(run).active ? run.quiz.kind : input.kind;

  await store.appendEvent(sessionId, "refresh.skipped", {
    kind,
    reason: input.reason,
  });
  await store.updateSession(sessionId, {});
}

/** Dismiss the mini report and return to the session's phase workbench. */
export async function acknowledgeRefresh(sessionId: string): Promise<void> {
  const store = getSessionStore();
  const session = await store.getSession(sessionId);
  if (!session) throw new Error("Unknown session.");
  const events = await store.readEvents(sessionId);
  const run = readRefresh(events).latest;
  if (!run?.completed || run.acknowledgedAt) return;

  await store.appendEvent(sessionId, "refresh.acknowledged", { kind: run.quiz.kind });
  await store.updateSession(sessionId, {});
}

function skipReviewNodes(scope: Scope): PathNode[] {
  return scope.strands.map((strand) =>
    PathNodeSchema.parse({
      id: newId("nod"),
      conceptId: strand.id.startsWith("cpt_") ? strand.id : `cpt_${strand.id}`,
      label: strand.label,
      kind: "critical",
      status: "cleared",
      targetTier: 2,
      reason: "Scheduled after three consecutive diagnostic skips.",
      activityTypes: ["mcq", "numeric"],
      requires: [],
    }),
  );
}

function clampDuration(value: number | undefined): number {
  if (!value || !Number.isFinite(value)) return 0;
  return Math.min(2 * 60 * 60 * 1000, Math.max(0, Math.round(value)));
}
