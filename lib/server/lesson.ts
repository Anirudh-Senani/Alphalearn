import "server-only";

import { proposeLesson } from "@/lib/ai/lesson";
import { buildGameBrief } from "@/lib/artifact/game-brief";
import type { LoadedArtifact } from "@/lib/server/artifact";
import { forgeNodeGame, loadNodeArtifact, logGameForgeError } from "@/lib/server/artifact";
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
import { challengeForNode } from "@/lib/lesson/adaptive";
import {
  missSummaries,
  readLesson,
  snapshotLesson,
  type LessonSnapshot,
} from "@/lib/lesson/state";
import { publicLessonCheck, type LessonCheckView } from "@/lib/lesson/view";
import { readGameGate, type GameContext, type GameGate } from "@/lib/lesson/game";
import { recordCheckActivity } from "@/lib/server/activity";
import { completeLessonNodeIfReady, withNodeStatus } from "@/lib/server/lesson-progress";
import { latestPath } from "@/lib/path/state";
import { budgetedGateway } from "@/lib/server/budget";
import { getSettingsStore } from "@/lib/server/settings";
import { getSessionStore } from "@/lib/server/store";
import { refreshProfile } from "@/lib/server/evidence";
import { ModelError } from "@/lib/model/types";

export interface LoadedLearn {
  session: SessionManifest;
  events: SessionEvent[];
  path: LearningPath | null;
  node: PathNode | null;
  lesson: LessonSnapshot | null;
  /** Opt-in explain instrument, when the learner built it. */
  artifact: LoadedArtifact | null;
  /** Prefetched decision game for the current node. */
  game: LoadedArtifact | null;
  gameGate: GameGate | null;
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
  // Only an in-progress node resumes its package; a reopened node starts again.
  const lesson =
    node && node.status === "current" ? snapshotLesson(readLesson(events, node.id)) : null;
  const artifact = node ? await loadNodeArtifact(sessionId, node.id, "explain") : null;
  const game = node ? await loadNodeArtifact(sessionId, node.id, "game") : null;
  const gameGate = node
    ? readGameGate(events, {
        context: node.kind === "optional" ? "quest" : "lesson",
        nodeId: node.id,
      })
    : null;

  const required = path?.nodes.filter((entry) => entry.kind !== "optional") ?? [];
  const requiredCleared = required.filter((entry) => entry.status === "cleared").length;

  return {
    session,
    events,
    path,
    node,
    lesson,
    artifact,
    game,
    gameGate,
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
  if (session.phase !== "learn" && session.phase !== "explore") {
    throw new Error("The session is not at a lesson step.");
  }

  const events = await store.readEvents(sessionId);
  const path = latestPath(events);
  const node = path?.nodes.find((entry) => entry.id === nodeId);
  if (!path || !node) throw new Error("That path node does not exist.");
  if (node.status === "cleared") throw new Error("That node is already cleared.");

  const record = readLesson(events, nodeId);
  const fresh = options.fresh === true || node.status === "needs_refresh";
  if (record.lesson && !fresh) return;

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
  const challenge = challengeForNode(node, path, events);
  const lesson = await proposeLesson(gateway, {
    node,
    scope: diagnostic.scope,
    misses: fresh ? missSummaries(record) : undefined,
    challenge,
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

  // Prefetch the node's decision game now so it is ready when the reading ends.
  const context: GameContext = node.kind === "optional" ? "quest" : "lesson";
  try {
    await forgeNodeGame(sessionId, nodeId, { blind: false });
  } catch (error) {
    try {
      const brief = buildGameBrief({ node, lesson, scope: diagnostic.scope });
      await logGameForgeError(sessionId, {
        context,
        nodeId,
        brief,
        blind: false,
        message: error instanceof Error ? error.message : "The game forge failed.",
      });
    } catch {
      // The lesson remains usable through its checks even if logging fails.
    }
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
  /** One plain sentence describing what this attempt shows. */
  insight: string;
  completedNode: boolean;
  /** Every check in the package has a correct attempt. */
  checksSolved: boolean;
  /** Checks are solved but the decision game goal still blocks clearing. */
  gamePending: boolean;
  gameGateOpen: boolean;
  failedRuns: number;
  needsDecision: boolean;
  needsFreshChecks: boolean;
  /** True when the whole package was right on the first attempt each. */
  cleanSweep: boolean;
  nextCheck: LessonCheckView | null;
  answeredCount: number;
  correctCount: number;
  packageMisses: number;
  checkTotal: number;
  /** 1-based number of the check to answer next. */
  checkNumber: number;
}

/**
 * Grade one lesson check immediately, record the attempt as evidence, and
 * clear the node only when every check in the active package has a correct
 * attempt. A miss records the attempt and leaves the node open for the next
 * check or a fresh package.
 */
export async function answerLessonCheck(
  sessionId: string,
  input: LessonAnswer,
): Promise<LessonResult> {
  const store = getSessionStore();
  const session = await store.getSession(sessionId);
  if (!session) throw new Error("Unknown session.");
  if (session.phase !== "learn" && session.phase !== "explore") {
    throw new Error("The session is not at a lesson step.");
  }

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

  await refreshProfile(sessionId);

  const afterAttempt = snapshotLesson(
    readLesson(await store.readEvents(sessionId), input.nodeId),
  );

  let completedNode = false;
  // The node clears only when every check in this package has a correct
  // attempt AND the decision game gate is open (goal met, forge failed or the
  // learner chose "let the checks decide" after three failed runs).
  if (correct && afterAttempt.solved) {
    completedNode = await completeLessonNodeIfReady(sessionId, input.nodeId);
  }

  const refreshedEvents = await store.readEvents(sessionId);
  const updated = snapshotLesson(readLesson(refreshedEvents, input.nodeId));
  const context: GameContext = node.kind === "optional" ? "quest" : "lesson";
  const gate = readGameGate(refreshedEvents, { context, nodeId: input.nodeId });

  const chosenMisconception =
    answer.kind === "mcq"
      ? check.item.options.find((option) => option.id === answer.optionId)?.misconception ?? null
      : null;
  const total = updated.lesson?.checks.length ?? 0;
  const cleanSweep = completedNode && updated.packageMisses === 0;
  const insight = correct
    ? completedNode
      ? cleanSweep
        ? `Clean sweep: all ${total} checks held on the first pass, including ${check.item.capability} at tier ${check.item.tier}. The next node in this strand opens one tier harder.`
        : `Every check is now right after a repair, including ${check.item.capability} at tier ${check.item.tier}. The next node keeps the target tier steady until a clean pass raises it.`
      : updated.solved
        ? `Every check is right. The decision game goal is still open, so the node clears once the game goal is met or you let the checks decide after three failed runs.`
        : `That check shows ${check.item.capability} at tier ${check.item.tier} is holding. ${updated.correctCount} of ${total} checks are right so far; keep going, the node stays open until every check holds and the decision game goal is met.`
    : chosenMisconception
      ? `This miss names a specific wrong model: ${chosenMisconception} The repair below targets it before the next check.`
      : `This miss shows the idea is not yet reliable on a fresh case. The repair below targets it; a package with any miss needs a fresh set before the node clears.`;

  try {
    await recordCheckActivity({
      sessionId,
      node,
      check,
      attempt,
      correct,
      misconception: chosenMisconception,
    });
  } catch {
    // Activity evidence recording never changes the accepted host grading path.
  }

  return {
    correct,
    rationale: grading.rationale ?? null,
    explanation: check.explanation,
    repair: record.lesson.repair,
    insight,
    completedNode,
    checksSolved: updated.solved,
    gamePending: updated.solved && !gate.open,
    gameGateOpen: gate.open,
    failedRuns: gate.failedRuns,
    needsDecision: gate.needsDecision,
    needsFreshChecks: updated.needsFreshChecks,
    cleanSweep,
    nextCheck: updated.needsFreshChecks ? null : publicLessonCheck(updated.currentCheck),
    answeredCount: updated.answeredCount,
    correctCount: updated.correctCount,
    packageMisses: updated.packageMisses,
    checkTotal: total,
    checkNumber: Math.min(updated.currentIndex + 1, updated.lesson?.checks.length ?? 1),
  };
}


function clampDuration(value: number | undefined): number {
  if (!value || !Number.isFinite(value)) return 0;
  return Math.min(2 * 60 * 60 * 1000, Math.max(0, Math.round(value)));
}
