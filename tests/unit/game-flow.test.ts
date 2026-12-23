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
import { ARTIFACT_FAILURE_COPY } from "@/lib/domain/handoff";
import {
  AssessmentItemSchema,
  AttemptSchema,
  DiagnosticBlueprintSchema,
  FinalReviewSchema,
  ScopeSchema,
  type Attempt,
  type LearningPath,
  type LessonPackage,
  type PathNode,
} from "@/lib/domain/schemas";
import { readGameGate } from "@/lib/lesson/game";
import { latestPath } from "@/lib/path/state";
import {
  answerGameInsight,
  buildGamePanelView,
  decideGameByChecks,
  submitGameRun,
} from "@/lib/server/game";
import { finishFinal, finalizeFinalReview } from "@/lib/server/final";
import { completeLessonNodeIfReady } from "@/lib/server/lesson-progress";
import { generateProfile } from "@/lib/server/profile";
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
  context: "lesson" | "diagnostic" | "final";
  nodeId?: string;
  blind?: boolean;
  brief?: GameBrief;
}): Promise<string> {
  const brief = input.brief ?? briefFor(input.context);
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

async function setupFinalWithSolvedItems(): Promise<void> {
  const store = getSessionStore();
  await store.updateSession(activeSessionId, { phase: "final" });
  const pathData: LearningPath = {
    version: 1,
    sessionId: activeSessionId,
    revision: 1,
    createdAt: now,
    updatedAt: now,
    nodes: [
      {
        ...lessonNode(),
        status: "cleared",
      },
    ],
  };
  await store.appendEvent(activeSessionId, "path.updated", {
    path: pathData,
    reason: "All required nodes cleared.",
  });

  const items = [
    AssessmentItemSchema.parse({
      version: 1,
      id: "itm_final_1",
      conceptIds: ["cpt_1"],
      strandId: "strand_1",
      capability: "interpret",
      tier: 3,
      type: "mcq",
      prompt: "Which move comes first?",
      options: [
        { id: "a", label: "Good first" },
        { id: "b", label: "Bad first", misconception: "Starts backwards." },
      ],
      correctOptionId: "a",
      rubric: [],
      sourceIds: [],
    }),
    AssessmentItemSchema.parse({
      version: 1,
      id: "itm_final_2",
      conceptIds: ["cpt_1"],
      strandId: "strand_1",
      capability: "transfer",
      tier: 3,
      type: "mcq",
      prompt: "Apply the move to a new run.",
      options: [
        { id: "a", label: "Good transfer" },
        { id: "b", label: "Bad transfer", misconception: "Starts backwards." },
      ],
      correctOptionId: "a",
      rubric: [],
      sourceIds: [],
    }),
  ];
  const review = FinalReviewSchema.parse({
    version: 1,
    nodeIds: ["nod_1"],
    items,
    budgetSeconds: 300,
    createdAt: now,
    model: "mock",
  });
  await store.appendEvent(activeSessionId, "final.package", { review });
  await store.appendEvent(activeSessionId, "final.started", {
    budgetSeconds: 300,
    plannedItemCount: items.length,
  });
  for (const [index, item] of items.entries()) {
    const attempt = AttemptSchema.parse({
      version: 1,
      id: `att_final_${index + 1}`,
      sessionId: activeSessionId,
      itemId: item.id,
      conceptIds: item.conceptIds,
      capability: item.capability,
      tier: item.tier,
      startedAt: now,
      submittedAt: now,
      answer: { kind: "mcq", optionId: "a" },
      telemetry: {
        totalMs: 2_000,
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
    });
    await store.appendEvent(activeSessionId, "final.item.answered", { item, attempt });
  }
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

    const confirmed = await answerGameInsight({
      sessionId: activeSessionId,
      context: "diagnostic",
      gameKey: key,
      response: "confirmed",
      assumption: "Check the first rule before choosing.",
    });
    expect(confirmed.repair).toContain("check each decision against this reading");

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

  it("shows the exact failure copy and clears the node on checks after a failed forge", async () => {
    await lessonSessionWithSolvedChecks();
    const store = getSessionStore();
    const key = "d".repeat(64);
    await store.appendEvent(activeSessionId, "game.failed", {
      nodeId: "nod_1",
      key,
      context: "lesson",
      failures: ["The informed policy ended lost."],
      attempts: 3,
      model: "mock",
      promptVersion: "game-4",
    });

    const events = await store.readEvents(activeSessionId);
    const gate = readGameGate(events, { context: "lesson", nodeId: "nod_1" });
    const view = buildGamePanelView({
      outcome: null,
      gate,
      context: "lesson",
      nodeId: "nod_1",
    });
    expect(view.status).toBe("failed");
    expect(view.failureCopy).toBe(ARTIFACT_FAILURE_COPY);
    expect(view.open).toBe(true);
    expect(view.needsDecision).toBe(false);
    const logged = events.find((entry) => entry.type === "game.failed");
    expect(logged?.type === "game.failed" && logged.payload.failures).toEqual([
      "The informed policy ended lost.",
    ]);

    expect(await completeLessonNodeIfReady(activeSessionId, "nod_1")).toBe(true);
    expect(latestPath(await store.readEvents(activeSessionId))?.nodes[0]?.status).toBe("cleared");
  });

  it("keeps the profile available when the diagnostic game fails to forge", async () => {
    const store = getSessionStore();
    const scope = ScopeSchema.parse({
      version: 1,
      goal: "predict how momentum changes a descent path",
      strands: [{ id: "strand_1", label: "The update rule" }],
      prerequisites: [],
      verdict: "accepted",
      diagnosticBudgetSeconds: 900,
    });
    const items = Array.from({ length: 8 }, (_, index) =>
      AssessmentItemSchema.parse({
        version: 1,
        id: `itm_diag_${index + 1}`,
        conceptIds: ["cpt_strand_1"],
        strandId: "strand_1",
        capability: "interpret",
        tier: 1,
        type: "mcq",
        prompt: `Diagnostic item ${index + 1}`,
        options: [
          { id: "a", label: "Right" },
          { id: "b", label: "Wrong", misconception: "Confuses velocity with position." },
        ],
        correctOptionId: "a",
        rubric: [],
        sourceIds: [],
      }),
    );
    const blueprint = DiagnosticBlueprintSchema.parse({
      version: 1,
      id: "bp_diag_1",
      sessionId: activeSessionId,
      createdAt: now,
      items,
    });
    const item = items[0]!;
    const attempt = AttemptSchema.parse({
      version: 1,
      id: "att_diag_1",
      sessionId: activeSessionId,
      itemId: item.id,
      conceptIds: item.conceptIds,
      capability: item.capability,
      tier: item.tier,
      startedAt: now,
      submittedAt: now,
      answer: { kind: "mcq", optionId: "a" },
      telemetry: {
        totalMs: 4_000,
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
    });

    await store.updateSession(activeSessionId, { phase: "diagnostic" });
    await store.appendEvent(activeSessionId, "scope.accepted", { scope });
    await store.appendEvent(activeSessionId, "diagnostic.blueprint", { blueprint });
    await store.appendEvent(activeSessionId, "diagnostic.started", {
      blueprintId: blueprint.id,
      budgetSeconds: 900,
      plannedItemCount: items.length,
    });
    await store.appendEvent(activeSessionId, "attempt.recorded", { attempt });
    await store.appendEvent(activeSessionId, "diagnostic.completed", {
      reason: "finished",
      answeredCount: 1,
      unansweredCount: 0,
    });

    const key = "c".repeat(64);
    await store.appendEvent(activeSessionId, "game.forged", {
      key,
      context: "diagnostic",
      attempts: 1,
      blind: true,
      title: "Blind game",
      subtitle: "Hold a decision back until the end.",
      goal: "Meet the goal in three decisions.",
      howTo: "Pick one move at each decision.",
    });
    await expect(generateProfile(activeSessionId)).rejects.toThrow(
      "Finish the blind decision game",
    );

    await store.appendEvent(activeSessionId, "game.failed", {
      key,
      context: "diagnostic",
      failures: ["The informed policy could not be replayed."],
      attempts: 3,
      model: "mock",
      promptVersion: "game-4",
    });
    await generateProfile(activeSessionId);
    const events = await store.readEvents(activeSessionId);
    expect(events.some((entry) => entry.type === "profile.generated")).toBe(true);
    expect((await store.getSession(activeSessionId))?.phase).toBe("profile");
    const gate = readGameGate(events, { context: "diagnostic" });
    const view = buildGamePanelView({ outcome: null, gate, context: "diagnostic" });
    expect(view.status).toBe("failed");
    expect(view.failureCopy).toBe(ARTIFACT_FAILURE_COPY);
  });

  it("closes a timed-out final as failed when the composite game is still pending", async () => {
    const store = getSessionStore();
    await setupFinalWithSolvedItems();
    await store.appendEvent(activeSessionId, "game.forged", {
      key: "e".repeat(64),
      context: "final",
      attempts: 1,
      blind: false,
      title: "Final game",
      subtitle: "Carry the idea across three phases.",
      goal: "Meet the goal across every phase.",
      howTo: "Pick one move at each decision.",
    });

    const deferred = await finalizeFinalReview(activeSessionId);
    expect(deferred?.deferred).toBe(true);
    expect(
      (await store.readEvents(activeSessionId)).some((entry) => entry.type === "final.completed"),
    ).toBe(false);

    const evaluation = await finishFinal(activeSessionId, { reason: "timeout" });
    expect(evaluation?.passed).toBe(false);
    expect(evaluation?.reopenedNodeIds).toEqual(["nod_1"]);
    const events = await store.readEvents(activeSessionId);
    const completed = events.find((entry) => entry.type === "final.completed");
    expect(completed?.type === "final.completed" && completed.payload.passed).toBe(false);
    expect(latestPath(events)?.nodes[0]?.status).toBe("needs_refresh");
    expect((await store.getSession(activeSessionId))?.phase).toBe("final");
  });

  it("lets the checks pass a final after three failed composite game runs", async () => {
    const store = getSessionStore();
    await setupFinalWithSolvedItems();
    const key = await storeVerifiedGame({ context: "final" });
    for (let run = 0; run < 3; run += 1) {
      const result = await submitGameRun({
        sessionId: activeSessionId,
        gameKey: key,
        context: "final",
        seed: 9,
        actionIds: ["bad", "bad2", "lose"],
      });
      expect(result.status).toBe("finished");
      if (result.status === "finished") {
        expect(result.result.won).toBe(false);
        expect(result.result.needsDecision).toBe(run === 2);
      }
    }
    const decided = await decideGameByChecks({ sessionId: activeSessionId, context: "final" });
    expect(decided.ok).toBe(true);
    const events = await store.readEvents(activeSessionId);
    expect(events.some((entry) => entry.type === "game.decided" && entry.payload.context === "final")).toBe(true);
    const completed = events.find((entry) => entry.type === "final.completed");
    expect(completed?.type === "final.completed" && completed.payload.passed).toBe(true);
    expect((await store.getSession(activeSessionId))?.phase).not.toBe("final");
  });

});
