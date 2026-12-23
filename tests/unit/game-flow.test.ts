import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

import { afterEach, beforeEach, describe, expect, it } from "vitest";

import {
  GameBriefSchema,
  GameModuleSchema,
  type GameBrief,
  type GameModule,
} from "@/lib/artifact/game-spec";
import { gameArtifactKey, type GameForgeOutcome } from "@/lib/artifact/forge";
import { buildGameHtml } from "@/lib/artifact/game-shell";
import { writeStoredArtifact } from "@/lib/artifact/store";
import type { Attempt, LearningPath, LessonPackage, PathNode } from "@/lib/domain/schemas";
import { latestPath } from "@/lib/path/state";
import {
  answerGameInsight,
  decideGameByChecks,
  submitGameRun,
} from "@/lib/server/game";
import { completeLessonNodeIfReady } from "@/lib/server/lesson-progress";
import { getDataDir, getSessionStore } from "@/lib/server/store";

const now = "2026-12-23T10:00:00.000Z";

const rules = `({
  init: function (seed) { return { turn: 0, score: 1, seed: seed, done: false, win: false }; },
  actions: function (state) {
    if (state.done) return [];
    if (state.turn === 0) return [{ id: "good", label: "Good first" }, { id: "bad", label: "Bad first" }];
    if (state.turn === 1) return [{ id: "ok", label: "Good second" }, { id: "bad2", label: "Bad second" }];
    return [{ id: "win", label: "Finish well" }, { id: "lose", label: "Finish badly" }];
  },
  apply: function (state, actionId) {
    var next = JSON.parse(JSON.stringify(state));
    next.turn += 1;
    if (actionId === "good" || actionId === "ok") next.score += 2;
    if (actionId === "win") next.score += 5;
    if (actionId === "bad" || actionId === "bad2" || actionId === "lose") next.score -= 1;
    if (next.turn >= 3) { next.done = true; next.win = next.score >= 7; }
    return next;
  },
  status: function (state) { if (!state.done) return "playing"; return state.win ? "won" : "lost"; },
  tags: function (state, actionId) {
    if (state.turn === 0) return actionId === "good" ? ["K1:follow"] : ["K1:violate"];
    if (state.turn === 1) return actionId === "ok" ? ["K2:follow"] : ["K2:violate"];
    return actionId === "win" ? ["K1:follow", "K2:follow"] : ["K1:violate", "K2:violate"];
  },
  progress: function (state) { return state.turn / 3; },
  phase: function (state) { return "Phase " + (state.turn + 1); }
})`;

const module: GameModule = GameModuleSchema.parse({
  copy: {
    title: "Tune the run",
    subtitle: "Choose the move that keeps the score above the bar.",
    goal: "Finish three decisions with a score of seven or more.",
    howTo: "Pick one offered move at each decision.",
    resultWon: "The run met the goal.",
    resultLost: "The run fell short.",
  },
  knowledge: [
    { id: "K1", statement: "The first move sets the direction." },
    { id: "K2", statement: "The second move corrects the drift." },
  ],
  policies: {
    informed: ["good", "ok", "win"],
    misconception: ["bad", "bad2", "lose"],
  },
  rules,
  render: `function (stage, state, view) {
    var doc = stage.ownerDocument;
    var ns = "http://www.w3.org/2000/svg";
    var svg = doc.createElementNS(ns, "svg");
    svg.setAttribute("viewBox", "0 0 640 380");
    var scene = doc.createElementNS(ns, "g");
    scene.setAttribute("data-alphalearn-role", "scene");
    var rect = doc.createElementNS(ns, "rect");
    rect.setAttribute("x", "16");
    rect.setAttribute("y", "16");
    rect.setAttribute("width", "608");
    rect.setAttribute("height", "240");
    scene.appendChild(rect);
    svg.appendChild(scene);
    var readouts = doc.createElementNS(ns, "g");
    readouts.setAttribute("data-alphalearn-role", "readouts");
    svg.appendChild(readouts);
    stage.appendChild(svg);
  }`,
});

function briefFor(mode: GameBrief["mode"]): GameBrief {
  return GameBriefSchema.parse({
    concept: "Tune the run",
    objective: "Choose the move that keeps the score above the bar.",
    nodeReason: "The goal depends on tuning each move.",
    mode,
    capability: "interpret",
    targetTier: 3,
    lessonTitle: "Tuning the run",
    keyPoints: ["The first move sets the direction.", "The second move corrects the drift."],
    checks: [
      {
        type: "mcq",
        capability: "interpret",
        tier: 3,
        prompt: "Which move comes first?",
        answer: "Good first",
        explanation: "The first move sets the direction.",
        misconceptions: ["Starting with the wrong move."],
      },
    ],
  });
}

function lessonNode(): PathNode {
  return {
    id: "nod_1",
    conceptId: "cpt_1",
    label: "Tuning the run",
    kind: "critical",
    status: "current",
    targetTier: 3,
    reason: "The goal depends on it.",
    activityTypes: ["mcq"],
    requires: [],
  } as PathNode;
}

function lessonPackage(): LessonPackage {
  return {
    version: 1,
    nodeId: "nod_1",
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
          id: "itm_1",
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
    createdAt: now,
    model: "mock",
  } as LessonPackage;
}

function correctAttempt(): Attempt {
  return {
    version: 1,
    id: "att_1",
    sessionId: "placeholder",
    itemId: "itm_1",
    conceptIds: ["cpt_1"],
    capability: "interpret",
    tier: 3,
    startedAt: now,
    submittedAt: now,
    answer: { kind: "mcq", optionId: "opt_1" },
    telemetry: {
      totalMs: 10_000,
      selectionTrace: [],
      revisionCount: 0,
      rewriteCount: 0,
      skipped: false,
    },
    grading: {
      status: "correct",
      score: 1,
      rationale: "Right.",
      criterionScores: [],
      grader: "deterministic",
      gradedAt: now,
    },
  };
}

const previousEnv = {
  data: process.env.ALPHALEARN_DATA_DIR,
  config: process.env.ALPHALEARN_CONFIG_DIR,
};
let root = "";

async function storeVerifiedGame(input: {
  context: "lesson" | "diagnostic";
  nodeId?: string;
  blind?: boolean;
  brief?: GameBrief;
}): Promise<string> {
  const brief = input.brief ?? briefFor(input.context === "diagnostic" ? "diagnostic" : "lesson");
  const blind = input.blind ?? input.context === "diagnostic";
  const key = gameArtifactKey(brief, "mock", "game-flow-test", blind);
  const outcome: GameForgeOutcome = {
    kind: "game",
    key,
    status: "verified",
    html: buildGameHtml(module, { key, blind }),
    htmlHash: null,
    model: "mock",
    promptVersion: "game-flow-test",
    attempts: [{ index: 1, outcome: "verified", failures: [], runMs: 1 }],
    verification: null,
    failure: [],
    createdAt: now,
    brief,
    module,
    blind,
  };
  await writeStoredArtifact(getDataDir(), outcome);
  const store = getSessionStore();
  const sessionId = activeSessionId;
  await store.appendEvent(sessionId, "game.forged", {
    key,
    context: input.context,
    ...(input.nodeId ? { nodeId: input.nodeId } : {}),
    attempts: 1,
    blind,
    title: module.copy.title,
    subtitle: module.copy.subtitle,
    goal: module.copy.goal,
    howTo: module.copy.howTo,
  });
  return key;
}

let activeSessionId = "";

beforeEach(async () => {
  root = await mkdtemp(path.join(tmpdir(), "alphalearn-game-flow-"));
  process.env.ALPHALEARN_DATA_DIR = root;
  process.env.ALPHALEARN_CONFIG_DIR = path.join(root, "config");
  const globals = globalThis as unknown as Record<string, unknown>;
  delete globals.__alphalearnStore;
  delete globals.__alphalearnSettings;
  delete globals.__alphalearnSecrets;
  const session = await getSessionStore().createSession({
    title: "Momentum",
    topic: "momentum",
  });
  activeSessionId = session.id;
});

afterEach(async () => {
  if (previousEnv.data === undefined) delete process.env.ALPHALEARN_DATA_DIR;
  else process.env.ALPHALEARN_DATA_DIR = previousEnv.data;
  if (previousEnv.config === undefined) delete process.env.ALPHALEARN_CONFIG_DIR;
  else process.env.ALPHALEARN_CONFIG_DIR = previousEnv.config;
  await rm(root, { recursive: true, force: true });
});

async function lessonSessionWithSolvedChecks(): Promise<void> {
  const store = getSessionStore();
  await store.updateSession(activeSessionId, { phase: "learn" });
  const node = lessonNode();
  const pathData: LearningPath = {
    version: 1,
    sessionId: activeSessionId,
    revision: 1,
    createdAt: now,
    updatedAt: now,
    nodes: [node],
  };
  await store.appendEvent(activeSessionId, "path.updated", {
    path: pathData,
    reason: "Start.",
  });
  const lesson = lessonPackage();
  await store.appendEvent(activeSessionId, "lesson.package", {
    nodeId: node.id,
    lesson,
  });
  await store.appendEvent(activeSessionId, "lesson.check.answered", {
    nodeId: node.id,
    check: lesson.checks[0]!,
    attempt: { ...correctAttempt(), sessionId: activeSessionId },
  });
}

describe("server-graded game flow", () => {
  it("grades a diagnostic run from action ids and records the insight", async () => {
    const store = getSessionStore();
    await store.updateSession(activeSessionId, { phase: "diagnostic" });
    const key = await storeVerifiedGame({
      context: "diagnostic",
      blind: true,
      brief: briefFor("diagnostic"),
    });

    const result = await submitGameRun({
      sessionId: activeSessionId,
      gameKey: key,
      context: "diagnostic",
      seed: 4,
      actionIds: ["good", "ok", "win"],
    });
    expect(result.status).toBe("finished");
    if (result.status !== "finished") return;
    expect(result.result.won).toBe(true);
    expect(result.result.open).toBe(true);
    expect(result.result.outcome).toBe("won");
    expect(result.result.insight.kind).toBe("clean");
    expect(result.result.insight.summary).toContain("met its goal");

    const events = await store.readEvents(activeSessionId);
    expect(events.filter((entry) => entry.type === "game.started")).toHaveLength(1);
    const finished = events.find((entry) => entry.type === "game.finished");
    expect(finished?.type === "game.finished" && finished.payload.trace).toHaveLength(3);
    expect(finished?.type === "game.finished" && finished.payload.outcome).toBe("won");
    expect(events.some((entry) => entry.type === "lesson.insight.presented")).toBe(true);

    const answered = await answerGameInsight({
      sessionId: activeSessionId,
      context: "diagnostic",
      gameKey: key,
      response: "corrected",
      assumption: "The first move was wrong.",
    });
    expect(answered.repair).toContain("target this correction");
    const afterAnswer = await store.readEvents(activeSessionId);
    const recorded = afterAnswer.find((entry) => entry.type === "lesson.insight.answered");
    expect(recorded?.type === "lesson.insight.answered" && recorded.payload.assumption).toBe(
      "The first move was wrong.",
    );

    await expect(
      submitGameRun({
        sessionId: activeSessionId,
        gameKey: key,
        context: "diagnostic",
        seed: 4,
        actionIds: ["bad", "bad", "lose"],
      }),
    ).rejects.toThrow("not offered");
  });

  it("keeps a lesson node open until checks are solved and the game goal is met", async () => {
    await lessonSessionWithSolvedChecks();
    const store = getSessionStore();
    const key = await storeVerifiedGame({ context: "lesson", nodeId: "nod_1" });
    expect(await completeLessonNodeIfReady(activeSessionId, "nod_1")).toBe(false);
    expect(latestPath(await store.readEvents(activeSessionId))?.nodes[0]?.status).toBe("current");

    const pending = await submitGameRun({
      sessionId: activeSessionId,
      gameKey: key,
      context: "lesson",
      nodeId: "nod_1",
      seed: 9,
      actionIds: ["good", "ok"],
    });
    expect(pending.status).toBe("playing");

    const lost = await submitGameRun({
      sessionId: activeSessionId,
      gameKey: key,
      context: "lesson",
      nodeId: "nod_1",
      seed: 9,
      actionIds: ["bad", "bad2", "lose"],
    });
    expect(lost.status).toBe("finished");
    if (lost.status === "finished") {
      expect(lost.result.won).toBe(false);
      expect(lost.result.open).toBe(false);
      expect(lost.result.failedRuns).toBe(1);
    }
    expect(latestPath(await store.readEvents(activeSessionId))?.nodes[0]?.status).toBe("current");

    const won = await submitGameRun({
      sessionId: activeSessionId,
      gameKey: key,
      context: "lesson",
      nodeId: "nod_1",
      seed: 9,
      actionIds: ["good", "ok", "win"],
    });
    expect(won.status).toBe("finished");
    if (won.status === "finished") {
      expect(won.result.won).toBe(true);
      expect(won.result.open).toBe(true);
      expect(won.result.insight.kind).toBe("clean");
    }
    const events = await store.readEvents(activeSessionId);
    expect(latestPath(events)?.nodes[0]?.status).toBe("cleared");
    expect(events.some((entry) => entry.type === "lesson.step.completed")).toBe(true);
  });

  it("lets the checks decide a lesson after three failed runs", async () => {
    await lessonSessionWithSolvedChecks();
    const store = getSessionStore();
    const key = await storeVerifiedGame({ context: "lesson", nodeId: "nod_1" });

    for (let run = 0; run < 3; run += 1) {
      const result = await submitGameRun({
        sessionId: activeSessionId,
        gameKey: key,
        context: "lesson",
        nodeId: "nod_1",
        seed: 9,
        actionIds: ["bad", "bad2", "lose"],
      });
      expect(result.status).toBe("finished");
      if (result.status === "finished") {
        expect(result.result.failedRuns).toBe(run + 1);
        expect(result.result.needsDecision).toBe(run === 2);
      }
    }
    expect(latestPath(await store.readEvents(activeSessionId))?.nodes[0]?.status).toBe("current");

    const decided = await decideGameByChecks({
      sessionId: activeSessionId,
      context: "lesson",
      nodeId: "nod_1",
    });
    expect(decided).toEqual({ ok: true, cleared: true });
    const events = await store.readEvents(activeSessionId);
    expect(events.some((entry) => entry.type === "game.decided")).toBe(true);
    expect(latestPath(events)?.nodes[0]?.status).toBe("cleared");
  });

  it("refuses the checks-decide shortcut before three failed runs", async () => {
    await lessonSessionWithSolvedChecks();
    await storeVerifiedGame({ context: "lesson", nodeId: "nod_1" });
    await expect(
      decideGameByChecks({ sessionId: activeSessionId, context: "lesson", nodeId: "nod_1" }),
    ).rejects.toThrow("Three failed runs are needed");
  });
});
