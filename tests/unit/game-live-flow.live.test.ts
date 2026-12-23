import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { buildDiagnosticGameBrief, buildFinalGameBrief } from "@/lib/artifact/game-brief";
import {
  LessonPackageSchema,
  PathNodeSchema,
  type LearningPath,
  type LessonPackage,
  type PathNode,
  type Scope,
} from "@/lib/domain/schemas";
import { buildGamePanelView, submitGameRun } from "@/lib/server/game";
import { forgeContextGame, forgeNodeGame } from "@/lib/server/artifact";
import { readGameGate } from "@/lib/lesson/game";
import { latestPath } from "@/lib/path/state";
import { getSessionStore } from "@/lib/server/store";

const live = process.env.ALPHALEARN_LIVE_PROVIDER === "1";

const previousEnv = {
  data: process.env.ALPHALEARN_DATA_DIR,
  config: process.env.ALPHALEARN_CONFIG_DIR,
};
let root = "";

function resetGlobals() {
  const globals = globalThis as unknown as Record<string, unknown>;
  delete globals.__alphalearnStore;
  delete globals.__alphalearnSettings;
  delete globals.__alphalearnSecrets;
  delete globals.__alphalearnLedger;
}

beforeEach(async () => {
  root = await mkdtemp(path.join(tmpdir(), "alphalearn-game-live-"));
  process.env.ALPHALEARN_DATA_DIR = root;
  process.env.ALPHALEARN_CONFIG_DIR = path.join(root, "config");
  resetGlobals();
  const settings = await readFile("data/settings.json", "utf8");
  await mkdir(root, { recursive: true });
  await writeFile(path.join(root, "settings.json"), settings, "utf8");
});

afterEach(async () => {
  if (previousEnv.data === undefined) delete process.env.ALPHALEARN_DATA_DIR;
  else process.env.ALPHALEARN_DATA_DIR = previousEnv.data;
  if (previousEnv.config === undefined) delete process.env.ALPHALEARN_CONFIG_DIR;
  else process.env.ALPHALEARN_CONFIG_DIR = previousEnv.config;
  await rm(root, { recursive: true, force: true });
});

const createdAt = "2026-01-01T00:00:00.000Z";

function failDetail(outcome: { status: string; failure?: string[] }) {
  return { status: outcome.status, failures: outcome.failure ?? [] };
}

function scopeFixture(): Scope {
  return {
    version: 1,
    goal: "be able to predict how momentum changes a descent path",
    strands: [
      { id: "strand_1", label: "The update rule", description: "Velocity and gradient." },
      { id: "strand_2", label: "Why it helps", description: "Damping and oscillation." },
      { id: "strand_3", label: "Choosing beta", description: "Ranges and failure modes." },
    ],
    prerequisites: ["gradients"],
    depth: "Working predictions.",
    verdict: "accepted",
    diagnosticBudgetSeconds: 900,
  };
}

function nodeFixture(id: string, kind: PathNode["kind"], status: PathNode["status"] = "pending"): PathNode {
  return PathNodeSchema.parse({
    id,
    conceptId: "cpt_1",
    label: `Node ${id}`,
    kind,
    status,
    targetTier: 3,
    reason: "The goal depends on tuning each move.",
    activityTypes: ["mcq"],
    requires: [],
  });
}

function pathFixture(sessionId: string, nodes: PathNode[]): LearningPath {
  return {
    version: 1,
    sessionId,
    revision: 1,
    createdAt,
    updatedAt: createdAt,
    nodes,
  };
}

function lessonFixture(nodeId: string): LessonPackage {
  return LessonPackageSchema.parse({
    version: 1,
    nodeId,
    reading: {
      title: "Tuning the run",
      paragraphs: ["The first move sets the direction.", "The second move corrects the drift."],
      keyPoints: ["The first move sets the direction.", "The second move corrects the drift."],
      equations: [],
      keyTerms: [],
    },
    checks: [
      {
        item: {
          version: 1,
          id: `itm_${nodeId}`,
          conceptIds: ["cpt_1"],
          strandId: "strand_1",
          capability: "interpret",
          tier: 3,
          type: "mcq",
          prompt: "Which move comes first?",
          options: [
            { id: "opt_1", label: "Good first" },
            { id: "opt_2", label: "Bad first", misconception: "Starts backwards." },
          ],
          correctOptionId: "opt_1",
          rubric: [],
          sourceIds: [],
        },
        explanation: "The first move sets the direction.",
      },
    ],
    repair: "Start with the move that sets the direction.",
    createdAt,
    model: "live-test",
  });
}

function correctAttempt(sessionId: string, nodeId: string, itemId: string) {
  return {
    version: 1 as const,
    id: `att_${nodeId}`,
    sessionId,
    itemId,
    conceptIds: ["cpt_1"],
    capability: "interpret" as const,
    tier: 3,
    startedAt: "2026-01-02T00:00:00.000Z",
    submittedAt: "2026-01-02T00:00:01.000Z",
    answer: { kind: "mcq" as const, optionId: "opt_1" },
    telemetry: {
      totalMs: 1_000,
      selectionTrace: [],
      revisionCount: 0,
      rewriteCount: 0,
      skipped: false,
    },
    grading: {
      status: "correct" as const,
      score: 1,
      rationale: "Right.",
      criterionScores: [],
      grader: "deterministic" as const,
      gradedAt: "2026-01-02T00:00:01.000Z",
    },
  };
}

describe.runIf(live)("live provider game flows", () => {
  it(
    "forges, verifies and server-grades the blind diagnostic game",
    async () => {
      const store = getSessionStore();
      const session = await store.createSession({
        title: "Momentum",
        topic: "momentum",
      });
      const scope = scopeFixture();
      await store.updateSession(session.id, { phase: "diagnostic" });
      await store.appendEvent(session.id, "scope.accepted", { scope });

      const brief = buildDiagnosticGameBrief({ scope });
      const loaded = await forgeContextGame(session.id, "diagnostic", brief, { blind: true });
      console.log("diagnostic game:", failDetail(loaded.outcome), loaded.outcome.key);
      expect(loaded.outcome.status).toBe("verified");
      expect(loaded.outcome.blind).toBe(true);
      const module = loaded.outcome.module!;
      expect(module).not.toBeNull();

      const events = await store.readEvents(session.id);
      const gate = readGameGate(events, { context: "diagnostic" });
      expect(gate.forged?.blind).toBe(true);
      expect(gate.open).toBe(false);
      const view = buildGamePanelView({ outcome: loaded.outcome, gate, context: "diagnostic" });
      expect(view.status).toBe("verified");
      expect(view.blind).toBe(true);

      const result = await submitGameRun({
        sessionId: session.id,
        gameKey: loaded.outcome.key,
        context: "diagnostic",
        seed: 1,
        actionIds: module.policies.informed,
      });
      expect(result.status).toBe("finished");
      if (result.status === "finished") {
        expect(result.result.won).toBe(true);
        expect(result.result.open).toBe(true);
        expect(result.result.insight.summary.length).toBeGreaterThan(0);
      }
      const after = await store.readEvents(session.id);
      expect(after.filter((entry) => entry.type === "game.started")).toHaveLength(1);
      expect(after.some((entry) => entry.type === "game.finished")).toBe(true);
      expect(after.some((entry) => entry.type === "lesson.insight.presented")).toBe(true);
      expect(readGameGate(after, { context: "diagnostic" }).open).toBe(true);
    },
    600_000,
  );

  it(
    "forges, verifies and server-grades the composite final game",
    async () => {
      const store = getSessionStore();
      const session = await store.createSession({
        title: "Momentum",
        topic: "momentum",
      });
      const scope = scopeFixture();
      const cleared = pathFixture(session.id, [
        { ...nodeFixture("nod_1", "critical"), status: "cleared" },
        { ...nodeFixture("nod_2", "verify"), status: "cleared" },
        { ...nodeFixture("nod_3", "critical"), status: "cleared" },
      ]);
      await store.updateSession(session.id, { phase: "final" });
      await store.appendEvent(session.id, "scope.accepted", { scope });
      await store.appendEvent(session.id, "path.updated", {
        path: cleared,
        reason: "All required nodes cleared.",
      });

      const brief = buildFinalGameBrief({ path: cleared, scope });
      expect(brief.phases).toHaveLength(3);
      const loaded = await forgeContextGame(session.id, "final", brief, { blind: false });
      console.log("final game:", failDetail(loaded.outcome), loaded.outcome.key);
      expect(loaded.outcome.status).toBe("verified");
      const module = loaded.outcome.module!;
      expect(module).not.toBeNull();

      const events = await store.readEvents(session.id);
      const gate = readGameGate(events, { context: "final" });
      expect(gate.open).toBe(false);
      const result = await submitGameRun({
        sessionId: session.id,
        gameKey: loaded.outcome.key,
        context: "final",
        seed: 1,
        actionIds: module.policies.informed,
      });
      expect(result.status).toBe("finished");
      if (result.status === "finished") {
        expect(result.result.won).toBe(true);
        expect(result.result.open).toBe(true);
      }
      const after = await store.readEvents(session.id);
      expect(readGameGate(after, { context: "final" }).open).toBe(true);
    },
    600_000,
  );

  it(
    "forges and verifies a side-quest game and clears the optional node on checks",
    async () => {
      const store = getSessionStore();
      const session = await store.createSession({
        title: "Momentum",
        topic: "momentum",
      });
      const scope = scopeFixture();
      const node = nodeFixture("nod_quest_1", "optional");
      const lesson = lessonFixture(node.id);
      const pathData = pathFixture(session.id, [{ ...node, status: "current" }]);
      await store.updateSession(session.id, { phase: "explore" });
      await store.appendEvent(session.id, "scope.accepted", { scope });
      await store.appendEvent(session.id, "path.updated", {
        path: pathData,
        reason: "Open the side quest.",
      });
      await store.appendEvent(session.id, "lesson.package", { nodeId: node.id, lesson });
      await store.appendEvent(session.id, "lesson.check.answered", {
        nodeId: node.id,
        check: lesson.checks[0]!,
        attempt: correctAttempt(session.id, node.id, lesson.checks[0]!.item.id),
      });

      const loaded = await forgeNodeGame(session.id, node.id, { regenerate: true });
      console.log("quest game:", failDetail(loaded.outcome), loaded.outcome.key);
      expect(loaded.outcome.kind).toBe("game");
      if (loaded.outcome.kind !== "game") throw new Error("Expected a game outcome.");
      expect(loaded.outcome.status).toBe("verified");
      expect(loaded.outcome.brief.mode).toBe("quest");
      const module = loaded.outcome.module!;

      const events = await store.readEvents(session.id);
      const forged = events.find((entry) => entry.type === "game.forged");
      expect(forged?.type === "game.forged" && forged.payload.context).toBe("quest");
      expect(readGameGate(events, { context: "quest", nodeId: node.id }).open).toBe(false);

      const result = await submitGameRun({
        sessionId: session.id,
        gameKey: loaded.outcome.key,
        context: "quest",
        nodeId: node.id,
        seed: 1,
        actionIds: module.policies.informed,
      });
      expect(result.status).toBe("finished");
      if (result.status === "finished") {
        expect(result.result.won).toBe(true);
        expect(result.result.open).toBe(true);
      }
      const after = await store.readEvents(session.id);
      expect(readGameGate(after, { context: "quest", nodeId: node.id }).open).toBe(true);
      expect(latestPath(after)?.nodes.find((entry) => entry.id === node.id)?.status).toBe(
        "cleared",
      );
    },
    600_000,
  );
});
