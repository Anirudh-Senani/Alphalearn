import "server-only";

import { readDiagnostic } from "@/lib/diagnostic/state";
import { newId } from "@/lib/domain/ids";
import {
  PathNodeSchema,
  type LearningPath,
  type PathNode,
  type Scope,
  type SessionManifest,
} from "@/lib/domain/schemas";
import { QUEST_KINDS, readQuests, type QuestKind } from "@/lib/explore/state";
import { finalBudgetForPath, requiredNodes } from "@/lib/final/rules";
import { readGameGate, type GameGate } from "@/lib/lesson/game";
import { readLesson, snapshotLesson, type LessonSnapshot } from "@/lib/lesson/state";
import { withAddedNode } from "@/lib/path/update";
import { latestPath } from "@/lib/path/state";
import { readProfile } from "@/lib/profile/state";
import { loadNodeArtifact, type LoadedArtifact } from "@/lib/server/artifact";
import { startLesson } from "@/lib/server/lesson";
import { syncLearnerMemory } from "@/lib/server/memory";
import { getSessionStore } from "@/lib/server/store";

export interface ExploreQuest {
  kind: QuestKind;
  node: PathNode;
  lesson: LessonSnapshot | null;
  artifact: LoadedArtifact | null;
  game: LoadedArtifact | null;
  gameGate: GameGate;
}

export interface QuestOffer {
  kind: QuestKind;
  detail: string;
}

export interface LoadedExplore {
  session: SessionManifest;
  path: LearningPath;
  quests: ExploreQuest[];
  active: ExploreQuest | null;
  lastCleared: ExploreQuest | null;
  offers: QuestOffer[];
  budgetSeconds: number;
}

export async function loadExplore(sessionId: string): Promise<LoadedExplore | null> {
  const store = getSessionStore();
  const session = await store.getSession(sessionId);
  if (!session) return null;
  const events = await store.readEvents(sessionId);
  const path = latestPath(events);
  if (!path) return null;

  const quests: ExploreQuest[] = [];
  for (const record of readQuests(events)) {
    const node = path.nodes.find((entry) => entry.id === record.nodeId);
    if (!node) continue;
    const lesson = snapshotLesson(readLesson(events, node.id));
    quests.push({
      kind: record.kind,
      node,
      lesson: lesson.lesson ? lesson : null,
      artifact: await loadNodeArtifact(sessionId, node.id, "explain"),
      game: await loadNodeArtifact(sessionId, node.id, "game"),
      gameGate: readGameGate(events, { context: "quest", nodeId: node.id }),
    });
  }

  const active =
    [...quests]
      .reverse()
      .find((quest) => quest.node.status === "current" || quest.node.status === "needs_refresh") ??
    null;
  const lastCleared = [...quests].reverse().find((quest) => quest.node.status === "cleared") ?? null;

  const required = requiredNodes(path);
  const anchor = required.find((node) => node.kind === "critical") ?? required[0];
  const scope = readDiagnostic(events).scope;
  const used = new Set(path.nodes.map((node) => node.conceptId));
  const untouched = scope?.strands.find((strand) => !used.has(`cpt_${strand.id}`));

  return {
    session,
    path,
    quests,
    active,
    lastCleared,
    offers: [
      {
        kind: "deeper",
        detail: anchor
          ? `${anchor.label} at tier ${Math.min(6, anchor.targetTier + 1)}, one above the gate.`
          : "No cleared node is available to deepen.",
      },
      {
        kind: "broader",
        detail: untouched
          ? `Widen into "${untouched.label}", which the main path did not need.`
          : "Revisit a strand the main path touched lightly.",
      },
      {
        kind: "applied",
        detail: scope?.goal
          ? `Use the goal on a concrete case: ${scope.goal}`
          : "Use the central idea on a concrete case.",
      },
    ],
    budgetSeconds: finalBudgetForPath(path),
  };
}

export class QuestError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "QuestError";
  }
}

/**
 * Add one optional side-quest node and start its lesson.
 *
 * The node is host-authored from the path and scope so the quest is concrete:
 * deeper raises the anchor node a tier, broader takes an untouched strand, and
 * applied uses the goal on a new case. The lesson content still comes from the
 * authoring model through the normal lesson pipeline.
 */
export async function startQuest(sessionId: string, kind: QuestKind): Promise<string> {
  if (!QUEST_KINDS.includes(kind)) throw new QuestError("Unknown side quest.");
  const store = getSessionStore();
  const session = await store.getSession(sessionId);
  if (!session) throw new Error("Unknown session.");
  if (session.phase !== "explore") throw new Error("Side quests open after the report.");

  const events = await store.readEvents(sessionId);
  const path = latestPath(events);
  const diagnostic = readDiagnostic(events);
  if (!path || !diagnostic.scope) throw new Error("The path or scope is missing.");

  const active = path.nodes.find(
    (node) => node.kind === "optional" && (node.status === "current" || node.status === "needs_refresh"),
  );
  if (active) throw new QuestError("Finish the open side quest first.");

  const required = requiredNodes(path);
  const anchor = required.find((node) => node.kind === "critical") ?? required[0];
  if (!anchor) throw new QuestError("There is no cleared node to extend.");

  const node = questNode(kind, path, anchor, diagnostic.scope, readProfile(events).profile?.unknowns ?? []);
  const now = new Date().toISOString();
  await store.appendEvent(sessionId, "path.updated", {
    path: withAddedNode(path, node, now),
    reason: questReason(kind, node),
  });
  await store.appendEvent(sessionId, "explore.quest", { kind, nodeId: node.id });

  await startLesson(sessionId, node.id);
  return node.id;
}

function questNode(
  kind: QuestKind,
  path: LearningPath,
  anchor: PathNode,
  scope: Scope,
  unknowns: string[],
): PathNode {
  if (kind === "broader") {
    const used = new Set(path.nodes.map((node) => node.conceptId));
    const untouched = scope.strands.find((strand) => !used.has(`cpt_${strand.id}`));
    const strand =
      untouched ??
      [...scope.strands].sort(
        (a, b) =>
          path.nodes.filter((node) => node.conceptId === `cpt_${a.id}`).length -
          path.nodes.filter((node) => node.conceptId === `cpt_${b.id}`).length,
      )[0]!;
    return PathNodeSchema.parse({
      id: newId("nod"),
      conceptId: `cpt_${strand.id}`,
      label: `Broader: ${strand.label}`.slice(0, 200),
      kind: "optional",
      status: "current",
      targetTier: 3,
      reason: `The main path stayed on the goal. This widens the topic to "${strand.label}" without reopening the gate.`,
      activityTypes: ["mcq", "written"],
      requires: [],
    });
  }

  if (kind === "applied") {
    const detail =
      unknowns[0] ??
      "Use the idea on a concrete case rather than restating it.";
    return PathNodeSchema.parse({
      id: newId("nod"),
      conceptId: anchor.conceptId,
      label: `Applied: ${anchor.label}`.slice(0, 200),
      kind: "optional",
      status: "current",
      targetTier: Math.min(6, Math.max(4, anchor.targetTier)),
      reason: `An applied case for the goal: ${detail}`.slice(0, 800),
      activityTypes: ["numeric", "written"],
      requires: [],
    });
  }

  return PathNodeSchema.parse({
    id: newId("nod"),
    conceptId: anchor.conceptId,
    label: `Deeper: ${anchor.label}`.slice(0, 200),
    kind: "optional",
    status: "current",
    targetTier: Math.min(6, anchor.targetTier + 1),
    reason: `The final review held "${anchor.label}" at tier ${anchor.targetTier}. This asks for the same idea one tier higher.`,
    activityTypes: ["mcq", "numeric", "written"],
    requires: [],
  });
}

function questReason(kind: QuestKind, node: PathNode): string {
  return kind === "deeper"
    ? `Opened an optional deeper node on "${node.label}".`
    : kind === "broader"
      ? `Opened an optional broader node on "${node.label}".`
      : `Opened an optional applied node on "${node.label}".`;
}

export interface RelatedGoalInput {
  topic: string;
  goal: string;
}

/** Start a linked session under the carry memory policy. */
export async function startRelatedGoal(
  sessionId: string,
  input: RelatedGoalInput,
): Promise<string> {
  const store = getSessionStore();
  const parent = await store.getSession(sessionId);
  if (!parent) throw new Error("Unknown session.");
  if (parent.phase !== "explore") throw new Error("A related goal starts from exploration.");

  const topic = input.topic.trim() || parent.topic;
  const goal = input.goal.trim();
  const session = await store.createSession({
    title: topic.length > 64 ? `${topic.slice(0, 61).trimEnd()}…` : topic,
    topic,
    memoryPolicy: { mode: "carry", persistSession: true },
  });
  await store.updateSession(session.id, { goal: goal || undefined });
  await store.appendEvent(session.id, "session.linked", {
    parentSessionId: parent.id,
    kind: "related_goal",
  });
  return session.id;
}

export async function completeSession(sessionId: string): Promise<void> {
  const store = getSessionStore();
  const session = await store.getSession(sessionId);
  if (!session) throw new Error("Unknown session.");
  if (session.phase === "complete") return;
  if (session.phase !== "explore") throw new Error("The session closes from exploration.");
  await store.appendEvent(sessionId, "session.completed", {
    outcome: "passed",
    summary: session.goal ?? session.topic,
  });
  await store.updateSession(sessionId, { phase: "complete", status: "complete" });
  await syncLearnerMemory();
}
