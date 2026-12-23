import "server-only";

import { authorFinalReview } from "@/lib/ai/final";
import { buildFinalGameBrief } from "@/lib/artifact/game-brief";
import { forgeContextGame, logGameForgeError } from "@/lib/server/artifact";
import { readGameGate } from "@/lib/lesson/game";
import { gradeWritten } from "@/lib/ai/grading";
import { answerProblem } from "@/lib/diagnostic/answers";
import { gradeDeterministic, ungradedFallback } from "@/lib/diagnostic/grading";
import { readDiagnostic } from "@/lib/diagnostic/state";
import { newId } from "@/lib/domain/ids";
import { assertTransition } from "@/lib/domain/phases";
import {
  SessionIdSchema,
  type AssessmentItem,
  type Attempt,
  type AttemptAnswer,
  type FinalReview,
  type LearningPath,
  type SessionEvent,
  type SessionManifest,
} from "@/lib/domain/schemas";
import {
  FinalReviewError,
  materializeFinalReview,
} from "@/lib/final/materialize";
import { requiredNodes, type FinalEvaluation } from "@/lib/final/rules";
import {
  evaluateRecord,
  readFinal,
  snapshotFinal,
  type FinalRecord,
  type FinalSnapshot,
} from "@/lib/final/state";
import { isModelError, ModelError, type ModelGateway } from "@/lib/model/types";
import { latestPath } from "@/lib/path/state";
import { readProfile } from "@/lib/profile/state";
import { budgetedGateway } from "@/lib/server/budget";
import { refreshProfile } from "@/lib/server/evidence";
import { getSettingsStore } from "@/lib/server/settings";
import { getSessionStore } from "@/lib/server/store";

const SUBMISSION_GRACE_SECONDS = 20;

export interface LoadedFinal {
  session: SessionManifest;
  events: SessionEvent[];
  path: LearningPath | null;
  record: FinalRecord;
  snapshot: FinalSnapshot;
  evaluation: FinalEvaluation | null;
}

export async function loadFinal(sessionId: string): Promise<LoadedFinal | null> {
  const store = getSessionStore();
  const session = await store.getSession(sessionId);
  if (!session) return null;
  const events = await store.readEvents(sessionId);
  const path = latestPath(events);
  const record = readFinal(events);
  const baseEvaluation = path && record.review ? evaluateRecord(record, path) : null;
  let evaluation = baseEvaluation;
  // A final that failed only because the composite game was not met carries a
  // failed completion record, while the item outcomes themselves all passed.
  // Mark those reopened nodes as not holding so the summary names them.
  if (
    baseEvaluation &&
    record.completed &&
    !record.completed.passed &&
    baseEvaluation.passed &&
    record.completed.reopenedNodeIds.length > 0
  ) {
    const reopened = new Set(record.completed.reopenedNodeIds);
    evaluation = {
      ...baseEvaluation,
      passed: false,
      clearedNodeIds: baseEvaluation.clearedNodeIds.filter((id) => !reopened.has(id)),
      reopenedNodeIds: record.completed.reopenedNodeIds,
      outcomes: baseEvaluation.outcomes.map((outcome) =>
        reopened.has(outcome.nodeId) ? { ...outcome, passed: false } : outcome,
      ),
    };
  }
  return {
    session,
    events,
    path,
    record,
    snapshot: snapshotFinal(record, new Date()),
    evaluation,
  };
}

/**
 * Build (or resume) the timed final review. The item set covers every required
 * node at its target tier plus at least one application or transfer item, and
 * the clock starts only after the package is stored.
 */
export async function startFinal(sessionId: string): Promise<void> {
  const store = getSessionStore();
  const session = await store.getSession(sessionId);
  if (!session) throw new Error("Unknown session.");
  if (session.phase !== "learn") throw new Error("The final review starts from the learn step.");

  const events = await store.readEvents(sessionId);
  const path = latestPath(events);
  if (!path) throw new Error("The learning path is missing.");
  const required = requiredNodes(path);
  if (required.length === 0) throw new Error("This path has no required nodes.");
  if (required.some((node) => node.status !== "cleared")) {
    throw new Error("Clear every required node before the final review.");
  }

  const existing = readFinal(events);
  const resumable =
    existing.review !== null &&
    existing.completed === null &&
    existing.attempts.length < existing.review.items.length;

  if (!resumable) {
    const review = await authorReview(sessionId, path, events);
    await store.appendEvent(sessionId, "final.package", { review });
    await store.appendEvent(sessionId, "final.started", {
      budgetSeconds: review.budgetSeconds,
      plannedItemCount: review.items.length,
    });
  } else if (!existing.startedAt) {
    await store.appendEvent(sessionId, "final.started", {
      budgetSeconds: existing.review!.budgetSeconds,
      plannedItemCount: existing.review!.items.length,
    });
  }

  assertTransition(session.phase, "final");
  await store.updateSession(sessionId, { phase: "final" });

  // Forge the composite three-phase game for this final review.
  const scope = readDiagnostic(events).scope;
  if (scope) {
    const brief = buildFinalGameBrief({ path, scope });
    try {
      await forgeContextGame(sessionId, "final", brief, { blind: false });
    } catch (error) {
      try {
        await logGameForgeError(sessionId, {
          context: "final",
          brief,
          blind: false,
          message: error instanceof Error ? error.message : "The final game forge failed.",
        });
      } catch {
        // The final review still runs on its items if logging fails.
      }
    }
  }
}

async function authorReview(
  sessionId: string,
  path: LearningPath,
  events: SessionEvent[],
): Promise<FinalReview> {
  const diagnostic = readDiagnostic(events);
  if (!diagnostic.scope) throw new Error("The accepted scope is missing.");

  const settings = await getSettingsStore().read();
  if (!settings.provider.baseUrl || !settings.provider.authoringModel) {
    throw new ModelError(
      "unsupported",
      "Configure a provider and authoring model in Settings before starting the final review.",
    );
  }
  const model = settings.provider.authoringModel;
  const profile = readProfile(events).profile;
  const gateway = await budgetedGateway(sessionId, "final.authoring");
  const createdAt = new Date().toISOString();

  const proposal = await authorFinalReview(gateway, {
    path,
    scope: diagnostic.scope,
    profile,
    model,
  });

  try {
    return materializeFinalReview(proposal, {
      sessionId,
      path,
      scope: diagnostic.scope,
      model,
      createdAt,
      generateId: newId,
    });
  } catch (error) {
    if (!(error instanceof FinalReviewError) || !error.detail) throw error;
    const repaired = await authorFinalReview(gateway, {
      path,
      scope: diagnostic.scope,
      profile,
      model,
      gaps: error.detail.split("; "),
    });
    return materializeFinalReview(repaired, {
      sessionId,
      path,
      scope: diagnostic.scope,
      model,
      createdAt,
      generateId: newId,
    });
  }
}

export interface FinalAnswerInput {
  itemId: string;
  answer: AttemptAnswer;
  totalMs?: number;
  /** Set by the client when its countdown reached zero. */
  expired?: boolean;
}

export interface FinalSubmitResult {
  status: "next" | "completed";
  passed?: boolean;
}

export async function answerFinalItem(
  sessionId: string,
  input: FinalAnswerInput,
): Promise<FinalSubmitResult> {
  SessionIdSchema.parse(sessionId);
  const loaded = await loadFinal(sessionId);
  if (!loaded) throw new Error("Unknown session.");
  if (loaded.session.phase !== "final") throw new Error("This session is not at the final review.");
  if (loaded.record.completed) {
    return { status: "completed", passed: loaded.record.completed.passed };
  }
  if (!loaded.record.review) throw new Error("Start the final review first.");
  if (!loaded.record.startedAt) throw new Error("The final review has not started.");

  const item = loaded.record.review.items[loaded.record.attempts.length];
  if (!item || item.id !== input.itemId) throw new Error("This item is no longer the active item.");
  if (loaded.record.attempts.some((attempt) => attempt.item.id === item.id)) {
    throw new Error("This item was already submitted.");
  }

  const now = new Date();
  const deadline = new Date(loaded.record.startedAt).getTime() + loaded.record.budgetSeconds! * 1000;
  const timedOut = input.expired === true || now.getTime() >= deadline;
  const answer =
    now.getTime() > deadline + SUBMISSION_GRACE_SECONDS * 1000
      ? ({ kind: "unanswered" } as const)
      : input.answer;

  const problem = answerProblem(item, answer);
  if (problem) throw new Error(problem);

  await recordFinalAttempt(sessionId, item, answer, input.totalMs ?? 0, now);

  const isLast = loaded.record.attempts.length + 1 >= loaded.record.review.items.length;
  if (timedOut || isLast) {
    const result = await finalizeFinal(sessionId, { allowGamePending: timedOut });
    if (result.deferred) return { status: "next" };
    return { status: "completed", passed: result.passed };
  }
  return { status: "next" };
}

export interface FinishFinalInput {
  reason: "finished" | "timeout";
  /** A current selection or draft text at the moment of timeout. */
  itemId?: string;
  answer?: AttemptAnswer;
  totalMs?: number;
}

export async function finishFinal(
  sessionId: string,
  input: FinishFinalInput,
): Promise<FinalEvaluation | null> {
  const loaded = await loadFinal(sessionId);
  if (!loaded) throw new Error("Unknown session.");
  if (loaded.session.phase !== "final") throw new Error("This session is not at the final review.");
  if (loaded.record.completed) return loaded.evaluation;
  const review = loaded.record.review;
  if (!review) throw new Error("Start the final review first.");

  const current = review.items[loaded.record.attempts.length];
  if (current && !loaded.record.attempts.some((attempt) => attempt.item.id === current.id)) {
    const answer =
      input.answer && input.itemId === current.id ? input.answer : ({ kind: "unanswered" } as const);
    const problem = answerProblem(current, answer);
    if (problem) throw new Error(problem);
    await recordFinalAttempt(sessionId, current, answer, input.totalMs ?? 0, new Date());
  }

  const result = await finalizeFinal(sessionId, { allowGamePending: true });
  return result.evaluation ?? null;
}

async function recordFinalAttempt(
  sessionId: string,
  item: AssessmentItem,
  answer: AttemptAnswer,
  totalMs: number,
  now: Date,
): Promise<Attempt> {
  const at = now.toISOString();
  const duration = Math.min(20 * 60 * 1000, Math.max(0, Math.round(totalMs)));
  const grading = gradeDeterministic(item, answer, at);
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
    answer,
    telemetry: {
      totalMs: duration,
      selectionTrace: [],
      revisionCount: 0,
      rewriteCount: 0,
      skipped: false,
    },
    ...(grading ? { grading } : {}),
  };
  await getSessionStore().appendEvent(sessionId, "final.item.answered", { item, attempt });
  return attempt;
}

async function finalizeFinal(
  sessionId: string,
  options: { allowGamePending?: boolean } = {},
): Promise<{ passed: boolean; evaluation: FinalEvaluation | null; deferred?: boolean }> {
  const store = getSessionStore();
  await gradePendingWritten(sessionId);

  const loaded = await loadFinal(sessionId);
  if (!loaded || !loaded.path || !loaded.record.review) {
    throw new Error("The final review could not be evaluated.");
  }
  if (loaded.record.completed) {
    return { passed: loaded.record.completed.passed, evaluation: loaded.evaluation };
  }

  const events = await store.readEvents(sessionId);
  const gate = readGameGate(events, { context: "final" });
  if (gate.forged && !gate.open && !options.allowGamePending) {
    return { passed: false, evaluation: evaluateRecord(loaded.record, loaded.path), deferred: true };
  }

  const baseEvaluation = evaluateRecord(loaded.record, loaded.path);
  const gamePassed = gate.open;
  const evaluation: FinalEvaluation =
    baseEvaluation.passed && !gamePassed
      ? {
          ...baseEvaluation,
          passed: false,
          clearedNodeIds: [],
          reopenedNodeIds: requiredNodes(loaded.path).map((node) => node.id),
        }
      : baseEvaluation;
  await store.appendEvent(sessionId, "final.completed", {
    passed: evaluation.passed,
    clearedNodeIds: evaluation.clearedNodeIds,
    reopenedNodeIds: evaluation.reopenedNodeIds,
  });

  await refreshProfile(sessionId);
  const after = await loadFinal(sessionId);
  if (!after || !after.path) throw new Error("The final review could not be recorded.");

  const now = new Date().toISOString();
  const nextPath: LearningPath = evaluation.passed
    ? { ...after.path, revision: after.path.revision + 1, updatedAt: now }
    : {
        ...after.path,
        revision: after.path.revision + 1,
        updatedAt: now,
        nodes: after.path.nodes.map((node) =>
          evaluation.reopenedNodeIds.includes(node.id)
            ? { ...node, status: "needs_refresh" as const }
            : node,
        ),
      };

  await store.appendEvent(sessionId, "path.updated", {
    path: nextPath,
    reason: evaluation.passed
      ? "Final review passed; every required node held at its target tier and the composite game goal was met."
      : `Final review reopened ${evaluation.reopenedNodeIds.length} node${
          evaluation.reopenedNodeIds.length === 1 ? "" : "s"
        }.`,
  });

  if (evaluation.passed) {
    assertTransition("final", "report");
    await store.updateSession(sessionId, { phase: "report" });
  }

  await store.updateSession(sessionId, {
    stats: {
      ...after.session.stats,
      criticalNodesCleared: nextPath.nodes.filter(
        (node) => node.kind === "critical" && node.status === "cleared",
      ).length,
      criticalNodesTotal: nextPath.nodes.filter((node) => node.kind === "critical").length,
    },
  });

  const finished = await loadFinal(sessionId);
  return { passed: evaluation.passed, evaluation: finished?.evaluation ?? evaluation };
}

/**
 * Called after a final-game run or decision so the final completes once the
 * item set and the composite game are both done. Safe to call repeatedly.
 */
export async function finalizeFinalReview(
  sessionId: string,
): Promise<{ passed: boolean; evaluation: FinalEvaluation | null; deferred?: boolean } | null> {
  const loaded = await loadFinal(sessionId);
  if (!loaded || loaded.session.phase !== "final") return null;
  if (loaded.record.completed) {
    return { passed: loaded.record.completed.passed, evaluation: loaded.evaluation };
  }
  if (!loaded.record.review) return null;
  if (loaded.record.attempts.length < loaded.record.review.items.length) return null;
  return finalizeFinal(sessionId, { allowGamePending: false });
}

async function gradePendingWritten(sessionId: string): Promise<void> {
  const loaded = await loadFinal(sessionId);
  if (!loaded || !loaded.record.review) return;
  const pending = loaded.record.attempts.filter(
    (attempt) => attempt.grading === undefined && attempt.item.type === "written",
  );
  if (pending.length === 0) return;

  const settings = await getSettingsStore().read();
  let gateway: ModelGateway | null = null;
  let setupError: string | null = null;
  try {
    gateway = await budgetedGateway(sessionId, "final.grading");
  } catch (error) {
    setupError = isModelError(error) ? error.message : "The grading model is unavailable.";
  }

  for (const attempt of pending) {
    if (attempt.answer.kind !== "written") continue;
    let grading;
    try {
      if (!gateway) throw new Error(setupError ?? "No grading gateway.");
      grading = await gradeWritten(gateway, {
        item: attempt.item,
        answer: attempt.answer.text,
        model: settings.provider.authoringModel,
      });
    } catch (error) {
      grading = ungradedFallback(
        new Date().toISOString(),
        isModelError(error) ? error.message : "The grading request failed.",
      );
    }
    await getSessionStore().appendEvent(sessionId, "final.attempt.graded", {
      attemptId: attempt.attemptId,
      grading,
    });
  }
}

/** A failed final returns to the learn step with the opened nodes marked. */
export async function returnToLearn(sessionId: string): Promise<void> {
  const store = getSessionStore();
  const session = await store.getSession(sessionId);
  if (!session) throw new Error("Unknown session.");
  if (session.phase !== "final") throw new Error("This session is not at the final review.");
  assertTransition(session.phase, "learn");
  await store.updateSession(sessionId, { phase: "learn" });
}
