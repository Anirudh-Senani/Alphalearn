import "server-only";

import { proposeLesson } from "@/lib/ai/lesson";
import type { LoadedArtifact } from "@/lib/server/artifact";
import { loadNodeArtifact } from "@/lib/server/artifact";
import { gradeDeterministic } from "@/lib/diagnostic/grading";
import { readDiagnostic } from "@/lib/diagnostic/state";
import { newId } from "@/lib/domain/ids";
import type {
  Attempt,
  AttemptAnswer,
  LearningPath,
  PathNode,
  SessionEvent,
  SessionManifest,
} from "@/lib/domain/schemas";
import { AttemptAnswerSchema } from "@/lib/domain/schemas";
import {
  missSummaries,
  readLesson,
  snapshotLesson,
  type LessonSnapshot,
} from "@/lib/lesson/state";
import { publicLessonCheck, type LessonCheckView } from "@/lib/lesson/view";
import { latestPath } from "@/lib/path/state";
import { inferProfile } from "@/lib/profile/infer";
import { readProfile } from "@/lib/profile/state";
import { budgetedGateway } from "@/lib/server/budget";
import { getSettingsStore } from "@/lib/server/settings";
import { getSessionStore } from "@/lib/server/store";
import { ModelError } from "@/lib/model/types";

export interface LoadedLearn {
  session: SessionManifest;
  events: SessionEvent[];
  path: LearningPath | null;
  node: PathNode | null;
  lesson: LessonSnapshot | null;
  artifact: LoadedArtifact | null;
  requiredTotal: number;
  requiredCleared: number;
  /** True when every required node is cleared and the final review is next. */
  readyForFinal: boolean;
}

/**
 * The next node to teach: the first required node whose prerequisites are all
 * cleared. Optional nodes never block the final gate and are not taught in the
 * main line.
 */
export function nextRequiredNode(path: LearningPath | null): PathNode | null {
  if (!path) return null;
  const cleared = new Set(path.nodes.filter((node) => node.status === "cleared").map((node) => node.id));
  return (
    path.nodes.find((node) => {
      if (node.kind === "optional") return false;
      if (node.status === "cleared") return false;
      return node.requires.every((id) => cleared.has(id) || !path.nodes.some((entry) => entry.id === id));
    }) ?? null
  );
}

export async function loadLearn(sessionId: string): Promise<LoadedLearn | null> {
  const store = getSessionStore();
  const session = await store.getSession(sessionId);
  if (!session) return null;
  const events = await store.readEvents(sessionId);
  const path = latestPath(events);
  const node = nextRequiredNode(path);
  const lesson = node ? snapshotLesson(readLesson(events, node.id)) : null;
  const artifact = node ? await loadNodeArtifact(sessionId, node.id) : null;

  const required = path?.nodes.filter((entry) => entry.kind !== "optional") ?? [];
  const requiredCleared = required.filter((entry) => entry.status === "cleared").length;

  return {
    session,
    events,
    path,
    node,
    lesson,
    artifact,
    requiredTotal: required.length,
    requiredCleared,
    readyForFinal: required.length > 0 && requiredCleared === required.length,
  };
}

/**
 * Author a lesson package for one node. Reuses an existing package unless the
 * learner asked for a fresh check after exhausting the current ones.
 */
export async function startLesson(
  sessionId: string,
  nodeId: string,
  options: { fresh?: boolean } = {},
): Promise<void> {
  const store = getSessionStore();
  const session = await store.getSession(sessionId);
  if (!session) throw new Error("Unknown session.");
  if (session.phase !== "learn") throw new Error("The session is not at the lesson step.");

  const events = await store.readEvents(sessionId);
  const path = latestPath(events);
  const node = path?.nodes.find((entry) => entry.id === nodeId);
  if (!path || !node) throw new Error("That path node does not exist.");
  if (node.status === "cleared") throw new Error("That node is already cleared.");

  const record = readLesson(events, nodeId);
  if (record.lesson && !options.fresh) return;

  const diagnostic = readDiagnostic(events);
  if (!diagnostic.scope) throw new Error("The accepted scope is missing.");

  const settings = await getSettingsStore().read();
  if (!settings.provider.baseUrl || !settings.provider.authoringModel) {
    throw new ModelError(
      "unsupported",
      "Configure a provider and authoring model in Settings before starting a lesson.",
    );
  }

  const gateway = await budgetedGateway(sessionId, "lesson.authoring");
  const lesson = await proposeLesson(gateway, {
    node,
    scope: diagnostic.scope,
    misses: options.fresh ? missSummaries(record) : undefined,
    model: settings.provider.authoringModel,
  });

  await store.appendEvent(sessionId, "lesson.package", { nodeId, lesson });
  if (!record.startedAt) {
    await store.appendEvent(sessionId, "lesson.step.started", { nodeId });
  }
  if (node.status !== "current") {
    await store.appendEvent(sessionId, "path.updated", {
      path: withNodeStatus(path, nodeId, "current", new Date().toISOString()),
      reason: `Started the lesson on "${node.label}".`,
    });
  }
}

export interface LessonAnswer {
  nodeId: string;
  itemId: string;
  answer: AttemptAnswer;
  totalMs?: number;
}

export interface LessonResult {
  correct: boolean;
  rationale: string | null;
  explanation: string;
  repair: string;
  completedNode: boolean;
  needsFreshChecks: boolean;
  nextCheck: LessonCheckView | null;
}

/**
 * Grade one lesson check immediately, record the attempt as evidence, and
 * clear the node when a check passes. A miss records the attempt and leaves
 * the node open for the next check or a fresh package.
 */
export async function answerLessonCheck(
  sessionId: string,
  input: LessonAnswer,
): Promise<LessonResult> {
  const store = getSessionStore();
  const session = await store.getSession(sessionId);
  if (!session) throw new Error("Unknown session.");
  if (session.phase !== "learn") throw new Error("The session is not at the lesson step.");

  const events = await store.readEvents(sessionId);
  const path = latestPath(events);
  const node = path?.nodes.find((entry) => entry.id === input.nodeId);
  if (!path || !node) throw new Error("That path node does not exist.");
  if (node.status === "cleared") throw new Error("That node is already cleared.");

  const record = readLesson(events, input.nodeId);
  if (!record.lesson) throw new Error("Start the lesson before answering a check.");
  const check = record.lesson.checks.find((entry) => entry.item.id === input.itemId);
  if (!check) throw new Error("That check is not part of this lesson.");
  if (record.attempts.some((entry) => entry.check.item.id === input.itemId)) {
    throw new Error("That check was already answered.");
  }

  const answer = AttemptAnswerSchema.parse(input.answer);
  const now = new Date().toISOString();
  const grading = gradeDeterministic(check.item, answer, now);
  if (!grading) {
    throw new Error("This check cannot be graded automatically.");
  }
  const correct = grading.status === "correct";

  const totalMs = clampDuration(input.totalMs);
  const attempt: Attempt = {
    version: 1,
    id: newId("att"),
    sessionId,
    itemId: check.item.id,
    conceptIds: check.item.conceptIds,
    capability: check.item.capability,
    tier: check.item.tier,
    startedAt: new Date(Date.parse(now) - totalMs).toISOString(),
    submittedAt: now,
    answer,
    telemetry: {
      totalMs,
      selectionTrace: [],
      revisionCount: 0,
      rewriteCount: 0,
      skipped: false,
    },
    grading,
  };

  await store.appendEvent(sessionId, "lesson.check.answered", {
    nodeId: input.nodeId,
    check,
    attempt,
  });

  const afterAnswer = await store.readEvents(sessionId);
  await updateProfile(sessionId, afterAnswer);

  let completedNode = false;
  if (correct) {
    const completed = await store.readEvents(sessionId);
    const alreadyCompleted = completed.some(
      (event) => event.type === "lesson.step.completed" && event.payload.nodeId === input.nodeId,
    );
    if (!alreadyCompleted) {
      const evidenceIds = readProfile(completed).evidence
        .filter((evidence) => evidence.sourceAttemptId === attempt.id)
        .map((evidence) => evidence.id);
      await store.appendEvent(sessionId, "lesson.step.completed", {
        nodeId: input.nodeId,
        evidenceIds,
      });

      const latest = latestPath(await store.readEvents(sessionId)) ?? path;
      const cleared = withNodeStatus(latest, input.nodeId, "cleared", new Date().toISOString());
      await store.appendEvent(sessionId, "path.updated", {
        path: cleared,
        reason: `Cleared "${node.label}" with a lesson check.`,
      });
      await store.updateSession(sessionId, {
        stats: {
          ...session.stats,
          criticalNodesTotal: cleared.nodes.filter((entry) => entry.kind === "critical").length,
          criticalNodesCleared: cleared.nodes.filter(
            (entry) => entry.kind === "critical" && entry.status === "cleared",
          ).length,
        },
      });
    }
    completedNode = true;
  }

  const updated = snapshotLesson(
    readLesson(await store.readEvents(sessionId), input.nodeId),
  );

  return {
    correct,
    rationale: grading.rationale ?? null,
    explanation: check.explanation,
    repair: record.lesson.repair,
    completedNode,
    needsFreshChecks: !correct && updated.needsFreshChecks,
    nextCheck:
      correct || updated.needsFreshChecks ? null : publicLessonCheck(updated.currentCheck),
  };
}

/** Re-derive the profile from diagnostic and lesson evidence. */
async function updateProfile(sessionId: string, events: SessionEvent[]): Promise<void> {
  const store = getSessionStore();
  const diagnostic = readDiagnostic(events);
  if (!diagnostic.blueprint || !diagnostic.scope) return;

  const attemptEvents = events.filter((event) => event.type === "lesson.check.answered");
  const lessonAttempts = attemptEvents.map((event) => event.payload.attempt);
  const lessonItems = attemptEvents.map((event) => event.payload.check.item);

  const profileRecord = readProfile(events);
  const result = inferProfile({
    sessionId,
    scope: diagnostic.scope,
    blueprint: diagnostic.blueprint,
    attempts: diagnostic.attempts,
    extraAttempts: lessonAttempts,
    extraItems: lessonItems,
    evidence: profileRecord.evidence,
    now: new Date().toISOString(),
    generateId: newId,
  });

  for (const evidence of result.newEvidence) {
    await store.appendEvent(sessionId, "evidence.recorded", { evidence });
  }
  await store.appendEvent(sessionId, "profile.generated", { profile: result.profile });
}

function withNodeStatus(
  path: LearningPath,
  nodeId: string,
  status: PathNode["status"],
  now: string,
): LearningPath {
  return {
    ...path,
    revision: path.revision + 1,
    updatedAt: now,
    nodes: path.nodes.map((node) => (node.id === nodeId ? { ...node, status } : node)),
  };
}

function clampDuration(value: number | undefined): number {
  if (!value || !Number.isFinite(value)) return 0;
  return Math.min(2 * 60 * 60 * 1000, Math.max(0, Math.round(value)));
}
