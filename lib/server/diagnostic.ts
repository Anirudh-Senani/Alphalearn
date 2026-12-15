import "server-only";

import { authorBlueprint } from "@/lib/ai/diagnostic";
import { gradeWritten } from "@/lib/ai/grading";
import { answerProblem } from "@/lib/diagnostic/answers";
import { gradeDeterministic, ungradedFallback } from "@/lib/diagnostic/grading";
import {
  readDiagnostic,
  snapshotDiagnostic,
  stateFromAttempts,
  type DiagnosticRecord,
} from "@/lib/diagnostic/state";
import { materializeBlueprint } from "@/lib/diagnostic/blueprint";
import { selectNextItem } from "@/lib/diagnostic/scheduler";
import { newId } from "@/lib/domain/ids";
import {
  SessionIdSchema,
  type AssessmentItem,
  type Attempt,
  type AttemptAnswer,
  type AttemptTelemetry,
  type SessionEvent,
  type SessionManifest,
} from "@/lib/domain/schemas";
import { isModelError, ModelError, type ModelGateway } from "@/lib/model/types";
import { budgetedGateway } from "@/lib/server/budget";
import { getSettingsStore } from "@/lib/server/settings";
import { getSessionStore } from "@/lib/server/store";

/** Kept small: the timer is authoritative, this only absorbs network latency. */
const SUBMISSION_GRACE_SECONDS = 20;

export interface LoadedDiagnostic {
  session: SessionManifest;
  events: SessionEvent[];
  record: DiagnosticRecord;
  snapshot: ReturnType<typeof snapshotDiagnostic>;
}

export async function loadDiagnostic(sessionId: string): Promise<LoadedDiagnostic | null> {
  const store = getSessionStore();
  const session = await store.getSession(sessionId);
  if (!session) return null;
  const events = await store.readEvents(sessionId);
  const record = readDiagnostic(events);
  return { session, events, record, snapshot: snapshotDiagnostic(record, new Date()) };
}

export async function startDiagnostic(sessionId: string): Promise<void> {
  const loaded = await loadDiagnostic(sessionId);
  if (!loaded) throw new Error("Unknown session.");
  const { session, record } = loaded;
  if (session.phase !== "diagnostic") throw new Error("This session is not at the diagnostic step.");
  if (record.started) return;
  if (!record.scope || record.scope.verdict !== "accepted") {
    throw new Error("Accept a scope before starting the diagnostic.");
  }

  const settings = await getSettingsStore().read();
  if (!settings.provider.baseUrl || !settings.provider.authoringModel) {
    throw new ModelError("unsupported", "Configure a provider and authoring model in Settings first.");
  }

  let blueprint = record.blueprint;
  if (!blueprint) {
    const gateway = await budgetedGateway(sessionId, "diagnostic.blueprint");
    const proposal = await authorBlueprint(gateway, {
      scope: record.scope,
      model: settings.provider.authoringModel,
    });
    blueprint = materializeBlueprint(proposal, {
      sessionId,
      scope: record.scope,
      createdAt: new Date().toISOString(),
      generateId: newId,
    });
    await getSessionStore().appendEvent(sessionId, "diagnostic.blueprint", { blueprint });
  }

  const started = await getSessionStore().appendEvent(sessionId, "diagnostic.started", {
    blueprintId: blueprint.id,
    budgetSeconds: record.scope.diagnosticBudgetSeconds,
    plannedItemCount: blueprint.items.length,
  });

  const remaining = Math.max(
    0,
    record.scope.diagnosticBudgetSeconds - elapsedSeconds(started.at, new Date()),
  );
  const state = stateFromAttempts(record.attempts, blueprint);
  const selection = selectNextItem(state, blueprint.items, { remainingSeconds: remaining });
  if (selection.kind === "item") {
    await getSessionStore().appendEvent(sessionId, "diagnostic.item_served", {
      itemId: selection.item.id,
    });
  }
}

export interface AnswerInput {
  itemId: string;
  answer: AttemptAnswer;
  telemetry: Partial<AttemptTelemetry> & { totalMs: number };
  /** Set by the client when its countdown reached zero. */
  expired?: boolean;
}

export interface SubmitResult {
  status: "next" | "completed";
  reason?: "timeout" | "finished" | "blueprint_exhausted" | "skip_limit";
}

export async function submitDiagnosticAnswer(
  sessionId: string,
  input: AnswerInput,
): Promise<SubmitResult> {
  SessionIdSchema.parse(sessionId);
  const loaded = await loadDiagnostic(sessionId);
  if (!loaded) throw new Error("Unknown session.");
  const { session, record } = loaded;
  if (session.phase !== "diagnostic") throw new Error("This session is not at the diagnostic step.");
  if (record.completed) return { status: "completed", reason: record.completed.reason };
  if (!record.started || !record.blueprint) throw new Error("Start the diagnostic first.");

  const item = record.blueprint.items.find((entry) => entry.id === input.itemId) ?? null;
  if (!item) throw new Error("Unknown item.");
  if (record.attempts.some((attempt) => attempt.itemId === item.id)) {
    throw new Error("This item was already submitted.");
  }
  if (record.servedItemId && record.servedItemId !== item.id) {
    throw new Error("This item is no longer the active item.");
  }

  const now = new Date();
  const deadline = new Date(record.started.at).getTime() + record.started.budgetSeconds * 1000;
  const overdue = now.getTime() > deadline + SUBMISSION_GRACE_SECONDS * 1000;
  const timedOut = input.expired === true || now.getTime() >= deadline;
  const answer = overdue ? ({ kind: "unanswered" } as const) : input.answer;

  const problem = answerProblem(item, answer);
  if (problem) throw new Error(problem);

  await recordAttempt(sessionId, item, answer, input.telemetry, now);

  if (timedOut) {
    await finalize(sessionId, "timeout");
    return { status: "completed", reason: "timeout" };
  }

  await serveNext(sessionId);
  const next = await loadDiagnostic(sessionId);
  if (next?.record.completed) {
    return { status: "completed", reason: next.record.completed.reason };
  }
  return { status: "next" };
}

export async function skipDiagnosticItem(
  sessionId: string,
  input: { itemId: string; telemetry: Partial<AttemptTelemetry> & { totalMs: number } },
): Promise<SubmitResult> {
  const loaded = await loadDiagnostic(sessionId);
  if (!loaded) throw new Error("Unknown session.");
  if (!loaded.snapshot.canSkip) {
    throw new Error("Skip is disabled after three consecutive skips. Answer or finish.");
  }
  return submitDiagnosticAnswer(sessionId, {
    itemId: input.itemId,
    answer: { kind: "unanswered" },
    telemetry: { ...input.telemetry, skipped: true },
  });
}

export interface FinishInput {
  reason: "finished" | "timeout";
  /** A current selection or draft text at the moment of timeout. */
  answer?: AttemptAnswer;
  telemetry?: Partial<AttemptTelemetry> & { totalMs: number };
}

export async function finishDiagnostic(
  sessionId: string,
  input: FinishInput,
): Promise<{ reason: "timeout" | "finished" | "blueprint_exhausted" | "skip_limit" }> {
  const loaded = await loadDiagnostic(sessionId);
  if (!loaded) throw new Error("Unknown session.");
  if (loaded.record.completed) return { reason: loaded.record.completed.reason };
  if (!loaded.record.started || !loaded.record.blueprint) {
    throw new Error("Start the diagnostic first.");
  }

  const now = new Date();
  const servedItem = loaded.record.blueprint.items.find(
    (entry) => entry.id === loaded.record.servedItemId,
  );
  const alreadyAttempted = servedItem
    ? loaded.record.attempts.some((attempt) => attempt.itemId === servedItem.id)
    : true;
  if (servedItem && !alreadyAttempted) {
    const answer = input.reason === "timeout" && input.answer ? input.answer : { kind: "unanswered" as const };
    const problem = answerProblem(servedItem, answer);
    if (problem) throw new Error(problem);
    await recordAttempt(
      sessionId,
      servedItem,
      answer,
      input.telemetry ?? { totalMs: 0 },
      now,
    );
  }

  const reason = input.reason === "timeout" ? "timeout" : "finished";
  await finalize(sessionId, reason);
  return { reason };
}

async function serveNext(sessionId: string): Promise<void> {
  const loaded = await loadDiagnostic(sessionId);
  if (!loaded || !loaded.record.started || !loaded.record.blueprint) return;
  if (loaded.record.completed) return;

  const remaining = loaded.snapshot.remainingSeconds ?? 0;
  const state = stateFromAttempts(loaded.record.attempts, loaded.record.blueprint);
  const selection = selectNextItem(state, loaded.record.blueprint.items, {
    remainingSeconds: remaining,
  });

  if (selection.kind === "done") {
    await finalize(sessionId, selection.reason === "time" ? "timeout" : "blueprint_exhausted");
    return;
  }

  await getSessionStore().appendEvent(sessionId, "diagnostic.item_served", {
    itemId: selection.item.id,
  });
}

async function recordAttempt(
  sessionId: string,
  item: AssessmentItem,
  answer: AttemptAnswer,
  telemetry: Partial<AttemptTelemetry> & { totalMs: number },
  now: Date,
): Promise<Attempt> {
  const at = now.toISOString();
  const grading = gradeDeterministic(item, answer, at);
  const attempt = {
    version: 1 as const,
    id: newId("att"),
    sessionId,
    itemId: item.id,
    conceptIds: item.conceptIds,
    capability: item.capability,
    tier: item.tier,
    startedAt: new Date(now.getTime() - Math.max(0, telemetry.totalMs)).toISOString(),
    submittedAt: at,
    answer,
    telemetry: {
      totalMs: telemetry.totalMs,
      firstInteractionMs: telemetry.firstInteractionMs,
      decisionMs: telemetry.decisionMs,
      selectionTrace: telemetry.selectionTrace ?? [],
      revisionCount: telemetry.revisionCount ?? 0,
      rewriteCount: telemetry.rewriteCount ?? 0,
      skipped: telemetry.skipped ?? false,
    },
    ...(grading ? { grading } : {}),
  };
  await getSessionStore().appendEvent(sessionId, "attempt.recorded", { attempt });
  return attempt;
}

async function finalize(
  sessionId: string,
  reason: "timeout" | "finished" | "blueprint_exhausted",
): Promise<void> {
  const loaded = await loadDiagnostic(sessionId);
  if (!loaded || loaded.record.completed) return;

  await gradePendingWritten(sessionId);

  const after = await loadDiagnostic(sessionId);
  if (!after || after.record.completed) return;
  const answeredCount = after.record.attempts.filter(
    (attempt) => attempt.answer.kind !== "unanswered" && !attempt.telemetry.skipped,
  ).length;
  const unansweredCount = after.record.attempts.length - answeredCount;

  await getSessionStore().appendEvent(sessionId, "diagnostic.completed", {
    reason,
    answeredCount,
    unansweredCount,
  });
  await getSessionStore().updateSession(sessionId, {
    stats: {
      attempts: after.record.attempts.length,
      gradedAttempts: after.record.attempts.filter((attempt) => attempt.grading).length,
      criticalNodesCleared: after.session.stats.criticalNodesCleared,
      criticalNodesTotal: after.session.stats.criticalNodesTotal,
    },
  });
}

async function gradePendingWritten(sessionId: string): Promise<void> {
  const loaded = await loadDiagnostic(sessionId);
  if (!loaded || !loaded.record.blueprint) return;
  const pending = loaded.record.attempts.filter(
    (attempt) =>
      attempt.grading === undefined &&
      attempt.answer.kind === "written" &&
      loaded.record.blueprint!.items.find((item) => item.id === attempt.itemId)?.type === "written",
  );
  if (pending.length === 0) return;

  let gateway: ModelGateway | null = null;
  let setupError: string | null = null;
  try {
    gateway = await budgetedGateway(sessionId, "diagnostic.grading");
  } catch (error) {
    setupError = isModelError(error) ? error.message : "The grading model is unavailable.";
  }

  const settings = await getSettingsStore().read();
  for (const attempt of pending) {
    const item = loaded.record.blueprint.items.find((entry) => entry.id === attempt.itemId);
    if (!item || attempt.answer.kind !== "written") continue;

    let grading;
    try {
      if (!gateway) throw new Error(setupError ?? "No grading gateway.");
      grading = await gradeWritten(gateway, {
        item,
        answer: attempt.answer.text,
        model: settings.provider.authoringModel,
      });
    } catch (error) {
      grading = ungradedFallback(
        new Date().toISOString(),
        isModelError(error) ? error.message : "The grading request failed.",
      );
    }

    await getSessionStore().appendEvent(sessionId, "attempt.graded", {
      attemptId: attempt.id,
      grading,
    });
  }
}

function elapsedSeconds(from: string, to: Date): number {
  return Math.max(0, (to.getTime() - new Date(from).getTime()) / 1000);
}
