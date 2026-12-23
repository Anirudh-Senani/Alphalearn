import "server-only";

import { latestPath } from "@/lib/path/state";
import { readProfile } from "@/lib/profile/state";
import { readGameGate, type GameContext } from "@/lib/lesson/game";
import { readLesson, snapshotLesson } from "@/lib/lesson/state";
import { getSessionStore } from "@/lib/server/store";
import type { LearningPath } from "@/lib/domain/schemas";

export interface LessonGateRead {
  checksSolved: boolean;
  gateOpen: boolean;
  gameAbsent: boolean;
  gameFailed: boolean;
  gameWon: boolean;
  decided: boolean;
  failedRuns: number;
  needsDecision: boolean;
}

export function readLessonGate(
  events: Awaited<ReturnType<ReturnType<typeof getSessionStore>["readEvents"]>>,
  nodeId: string,
  kind: "lesson" | "quest" = "lesson",
): LessonGateRead {
  const snapshot = snapshotLesson(readLesson(events, nodeId));
  const gate = readGameGate(events, { context: kind, nodeId });
  return {
    checksSolved: snapshot.solved,
    gateOpen: gate.open,
    gameAbsent: gate.absent,
    gameFailed: gate.failed !== null,
    gameWon: gate.won,
    decided: gate.decided,
    failedRuns: gate.failedRuns,
    needsDecision: gate.needsDecision,
  };
}

/**
 * Clear a lesson node once every check in the active package has a correct
 * attempt AND the decision game gate is open (goal met, forge failed, or the
 * learner chose "let the checks decide" after three failed runs).
 */
export async function completeLessonNodeIfReady(
  sessionId: string,
  nodeId: string,
): Promise<boolean> {
  const store = getSessionStore();
  const session = await store.getSession(sessionId);
  if (!session) throw new Error("Unknown session.");
  const events = await store.readEvents(sessionId);
  const path = latestPath(events);
  const node = path?.nodes.find((entry) => entry.id === nodeId);
  if (!path || !node) throw new Error("That path node does not exist.");
  if (node.status === "cleared") return true;

  const snapshot = snapshotLesson(readLesson(events, nodeId));
  if (!snapshot.solved) return false;
  const context: GameContext = node.kind === "optional" ? "quest" : "lesson";
  const gate = readGameGate(events, { context, nodeId });
  if (!gate.open) return false;

  const alreadyCompleted = events.some(
    (event) => event.type === "lesson.step.completed" && event.payload.nodeId === nodeId,
  );
  if (!alreadyCompleted) {
    const record = readLesson(events, nodeId);
    const attemptIds = new Set(record.attempts.map((entry) => entry.attempt.id));
    const evidenceIds = readProfile(events).evidence
      .filter((evidence) => evidence.sourceAttemptId && attemptIds.has(evidence.sourceAttemptId))
      .map((evidence) => evidence.id);
    await store.appendEvent(sessionId, "lesson.step.completed", { nodeId, evidenceIds });
  }

  const latestEvents = await store.readEvents(sessionId);
  const latest = latestPath(latestEvents) ?? path;
  if (latest.nodes.find((entry) => entry.id === nodeId)?.status === "cleared") return true;
  const cleared = withNodeStatus(latest, nodeId, "cleared", new Date().toISOString());
  await store.appendEvent(sessionId, "path.updated", {
    path: cleared,
    reason: `Cleared "${node.label}" after every lesson check passed and the decision game goal was met.`,
  });
  const fresh = (await store.getSession(sessionId)) ?? session;
  await store.updateSession(sessionId, {
    stats: {
      ...fresh.stats,
      criticalNodesTotal: cleared.nodes.filter((entry) => entry.kind === "critical").length,
      criticalNodesCleared: cleared.nodes.filter(
        (entry) => entry.kind === "critical" && entry.status === "cleared",
      ).length,
    },
  });
  return true;
}

export function withNodeStatus(
  path: LearningPath,
  nodeId: string,
  status: LearningPath["nodes"][number]["status"],
  now: string,
): LearningPath {
  return {
    ...path,
    revision: path.revision + 1,
    updatedAt: now,
    nodes: path.nodes.map((node) => (node.id === nodeId ? { ...node, status } : node)),
  };
}
