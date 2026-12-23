import { describe, expect, it } from "vitest";

import {
  buildDiagnosticGameBrief,
  buildFinalGameBrief,
} from "@/lib/artifact/game-brief";
import {
  GameModuleSchema,
  type GameModule,
  type GameTraceEntry,
} from "@/lib/artifact/game-spec";
import { insightRepairText } from "@/lib/artifact/insight";
import { replayGame, replayPolicy } from "@/lib/artifact/replay";
import {
  SessionEventSchema,
  type LearningPath,
  type PathNode,
  type Scope,
  type SessionEvent,
} from "@/lib/domain/schemas";
import { readGameGate } from "@/lib/lesson/game";

const now = "2026-12-23T10:00:00.000Z";
const keyA = "a".repeat(64);
const keyB = "b".repeat(64);

const rules = `({
  init: function (seed) {
    return { turn: 0, score: 1, seed: seed, done: false, win: false };
  },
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
    if (next.turn >= 3) {
      next.done = true;
      next.win = next.score >= 7;
    }
    return next;
  },
  status: function (state) {
    if (!state.done) return "playing";
    return state.win ? "won" : "lost";
  },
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
    svg.setAttribute("width", "100%");
    var scene = doc.createElementNS(ns, "g");
    scene.setAttribute("data-alphalearn-role", "scene");
    var panel = doc.createElementNS(ns, "rect");
    panel.setAttribute("x", "16");
    panel.setAttribute("y", "16");
    panel.setAttribute("width", "608");
    panel.setAttribute("height", "240");
    panel.setAttribute("fill", "#1f1e23");
    scene.appendChild(panel);
    svg.appendChild(scene);
    var readouts = doc.createElementNS(ns, "g");
    readouts.setAttribute("data-alphalearn-role", "readouts");
    var band = doc.createElementNS(ns, "rect");
    band.setAttribute("x", "16");
    band.setAttribute("y", "272");
    band.setAttribute("width", "608");
    band.setAttribute("height", "92");
    band.setAttribute("fill", "#1f1e23");
    readouts.appendChild(band);
    svg.appendChild(readouts);
    stage.appendChild(svg);
  }`,
});

function event(
  seq: number,
  type: string,
  payload: Record<string, unknown>,
): SessionEvent {
  return SessionEventSchema.parse({
    version: 1,
    id: `evt_${seq}`,
    sessionId: "ses_test",
    seq,
    at: now,
    type,
    payload,
  });
}

function traceEntries(ids: string[]): GameTraceEntry[] {
  return ids.map((id, index) => ({
    turn: index + 1,
    id,
    label: id,
    tags: id === "good" || id === "ok" ? ["K2:follow"] : ["K2:violate"],
  }));
}

function lostRun(
  seq: number,
  input: { gameKey?: string; context?: string; nodeId?: string; trace?: GameTraceEntry[] } = {},
): SessionEvent {
  return event(seq, "game.finished", {
    gameKey: input.gameKey ?? keyA,
    context: input.context ?? "lesson",
    ...(input.nodeId ? { nodeId: input.nodeId } : {}),
    seed: 7,
    outcome: "lost",
    trace: input.trace ?? traceEntries(["bad", "bad2", "lose"]),
    summary: "The run fell short.",
  });
}

describe("replayGame", () => {
  it("replays the informed and misconception policies deterministically", () => {
    const informed = replayPolicy(module, 4, "informed");
    expect(informed.ok).toBe(true);
    if (!informed.ok) return;
    expect(informed.outcome).toBe("won");
    expect(informed.progress).toBe(1);
    expect(informed.phase).toBe("Phase 4");
    expect(informed.trace.map((entry) => entry.id)).toEqual(["good", "ok", "win"]);

    const misconception = replayPolicy(module, 4, "misconception");
    expect(misconception.ok).toBe(true);
    if (!misconception.ok) return;
    expect(misconception.outcome).toBe("lost");
    expect(misconception.trace.map((entry) => entry.id)).toEqual(["bad", "bad2", "lose"]);

    const repeat = replayGame(module, 4, ["good", "ok", "win"]);
    expect(repeat).toEqual(informed);

    const informedTags = informed.trace.flatMap((entry) => entry.tags);
    const misconceptionTags = misconception.trace.flatMap((entry) => entry.tags);
    for (const rule of module.knowledge) {
      expect(informedTags).toContain(`${rule.id}:follow`);
      expect(informedTags).not.toContain(`${rule.id}:violate`);
      expect(misconceptionTags).toContain(`${rule.id}:violate`);
      expect(misconceptionTags).not.toContain(`${rule.id}:follow`);
    }
  });

  it("rejects an illegal action, an extra move after the end and an invalid seed", () => {
    const illegal = replayGame(module, 1, ["bad", "bad", "lose"]);
    expect(illegal.ok).toBe(false);
    if (!illegal.ok) expect(illegal.error).toContain("not offered at decision 2");

    const afterEnd = replayGame(module, 1, ["good", "ok", "win", "lose"]);
    expect(afterEnd.ok).toBe(false);
    if (!afterEnd.ok) expect(afterEnd.error).toContain("ended before decision 4");

    expect(replayGame(module, -1, ["good"]).ok).toBe(false);
    expect(replayGame(module, 1, ["good", "", "win"]).ok).toBe(false);
  });

  it("refuses rules that reach for host globals or throw", () => {
    const leaky: GameModule = {
      ...module,
      rules: module.rules.replace(
        "init: function (seed) {",
        "init: function (seed) { var host = process.env;",
      ),
    };
    const leaked = replayGame(leaky, 1, []);
    expect(leaked.ok).toBe(false);
    if (!leaked.ok) expect(leaked.error.toLowerCase()).toContain("process");

    const throwing: GameModule = {
      ...module,
      rules: module.rules.replace(
        "status: function (state) {",
        "status: function (state) { throw new Error('broken status');",
      ),
    };
    const thrown = replayGame(throwing, 1, []);
    expect(thrown.ok).toBe(false);
    if (!thrown.ok) expect(thrown.error).toContain("broken status");
  });
});

describe("readGameGate", () => {
  it("treats an absent game as open for older sessions", () => {
    const gate = readGameGate([], { context: "lesson", nodeId: "nod_1" });
    expect(gate.absent).toBe(true);
    expect(gate.open).toBe(true);
    expect(gate.forged).toBeNull();
    expect(gate.needsDecision).toBe(false);
  });

  it("keeps a forged game closed until it is won, decided or failed", () => {
    const events = [
      event(0, "game.forged", {
        key: keyA,
        context: "lesson",
        nodeId: "nod_1",
        attempts: 1,
        blind: false,
        title: "Tune the run",
        subtitle: "Choose well.",
        goal: "Meet the goal.",
        howTo: "Pick a move.",
      }),
    ];
    const fresh = readGameGate(events, { context: "lesson", nodeId: "nod_1" });
    expect(fresh.open).toBe(false);
    expect(fresh.forged?.title).toBe("Tune the run");
    expect(fresh.needsDecision).toBe(false);

    const won = readGameGate(
      [
        ...events,
        event(1, "game.finished", {
          gameKey: keyA,
          context: "lesson",
          nodeId: "nod_1",
          seed: 1,
          outcome: "won",
          trace: traceEntries(["good", "ok", "win"]),
          summary: "The run met its goal.",
        }),
      ],
      { context: "lesson", nodeId: "nod_1" },
    );
    expect(won.open).toBe(true);
    expect(won.won).toBe(true);

    const failed = readGameGate(
      [
        ...events,
        event(1, "game.failed", {
          key: keyA,
          context: "lesson",
          nodeId: "nod_1",
          failures: ["The informed policy lost."],
          attempts: 3,
        }),
      ],
      { context: "lesson", nodeId: "nod_1" },
    );
    expect(failed.open).toBe(true);
    expect(failed.failed?.failures).toEqual(["The informed policy lost."]);
    expect(failed.forged).toBeNull();
  });

  it("offers the checks after three failed runs and opens once decided", () => {
    const forged = event(0, "game.forged", {
      key: keyA,
      context: "lesson",
      nodeId: "nod_1",
      attempts: 1,
      blind: false,
      title: "Tune the run",
    });
    const two = readGameGate([forged, lostRun(1, { nodeId: "nod_1" }), lostRun(2, { nodeId: "nod_1" })], {
      context: "lesson",
      nodeId: "nod_1",
    });
    expect(two.failedRuns).toBe(2);
    expect(two.needsDecision).toBe(false);
    expect(two.open).toBe(false);

    const three = readGameGate([forged, lostRun(1, { nodeId: "nod_1" }), lostRun(2, { nodeId: "nod_1" }), lostRun(3, { nodeId: "nod_1" })], {
      context: "lesson",
      nodeId: "nod_1",
    });
    expect(three.failedRuns).toBe(3);
    expect(three.needsDecision).toBe(true);
    expect(three.open).toBe(false);

    const decided = readGameGate(
      [
        forged,
        lostRun(1, { nodeId: "nod_1" }),
        lostRun(2, { nodeId: "nod_1" }),
        lostRun(3, { nodeId: "nod_1" }),
        event(4, "game.decided", { context: "lesson", nodeId: "nod_1" }),
      ],
      { context: "lesson", nodeId: "nod_1" },
    );
    expect(decided.decided).toBe(true);
    expect(decided.open).toBe(true);
    expect(decided.needsDecision).toBe(false);
  });

  it("scopes runs, decisions and insights to their context and node", () => {
    const events = [
      event(0, "game.forged", {
        key: keyA,
        context: "lesson",
        nodeId: "nod_1",
        attempts: 1,
        blind: false,
        title: "Lesson one",
      }),
      lostRun(1, { nodeId: "nod_1" }),
      lostRun(2, { nodeId: "nod_1" }),
      lostRun(3, { nodeId: "nod_1" }),
      lostRun(4, { gameKey: keyB, context: "quest", nodeId: "nod_2" }),
      event(5, "game.decided", { context: "quest", nodeId: "nod_2" }),
      event(6, "lesson.insight.answered", {
        context: "lesson",
        nodeId: "nod_1",
        response: "confirmed",
        assumption: "Earlier reading",
      }),
      event(7, "lesson.insight.presented", {
        context: "lesson",
        nodeId: "nod_1",
        gameKey: keyA,
        kind: "single_violation",
        summary: "This pattern fits K1.",
        patternId: "K1",
        candidateIds: ["K1"],
        ambiguous: false,
      }),
    ];
    const lesson = readGameGate(events, { context: "lesson", nodeId: "nod_1" });
    expect(lesson.failedRuns).toBe(3);
    expect(lesson.needsDecision).toBe(true);
    expect(lesson.open).toBe(false);
    expect(lesson.latestInsight?.patternId).toBe("K1");
    expect(lesson.answeredInsight).toBeNull();

    const quest = readGameGate(events, { context: "quest", nodeId: "nod_2" });
    expect(quest.open).toBe(true);
    expect(quest.decided).toBe(true);
    expect(quest.runs).toHaveLength(1);

    const other = readGameGate(events, { context: "lesson", nodeId: "nod_2" });
    expect(other.absent).toBe(true);
    expect(other.open).toBe(true);
  });

  it("keeps the posted insight and hides stale answers from an earlier run", () => {
    const events = [
      event(0, "lesson.insight.answered", {
        context: "final",
        response: "confirmed",
        assumption: "Old assumption",
      }),
      event(1, "lesson.insight.presented", {
        context: "final",
        kind: "clean",
        summary: "The trace followed K1.",
        candidateIds: [],
        ambiguous: false,
      }),
      event(2, "lesson.insight.answered", {
        context: "final",
        response: "corrected",
        assumption: "It was really K2.",
      }),
    ];
    const gate = readGameGate(events, { context: "final" });
    expect(gate.latestInsight?.kind).toBe("clean");
    expect(gate.answeredInsight?.response).toBe("corrected");
  });
});

describe("insightRepairText", () => {
  it("builds a specific repair for a confirmation or a correction", () => {
    expect(insightRepairText("confirmed", "  Check beta first. ")).toBe(
      "Repair plan: on the next run, check each decision against this reading before choosing: Check beta first.",
    );
    expect(insightRepairText("corrected", "It was the learning rate.")).toBe(
      "Repair plan: target this correction on the next run — It was the learning rate.",
    );
    expect(insightRepairText("confirmed", "   ")).toBe("No reading was recorded.");
  });
});

describe("context game briefs", () => {
  const scope: Scope = {
    version: 1,
    goal: "predict how momentum changes a descent path",
    strands: [
      { id: "strand_1", label: "The update rule", description: "Carry velocity across steps." },
      { id: "strand_2", label: "Choosing beta", description: "Pick a coefficient that damps swings." },
      { id: "strand_3", label: "Why it helps", description: "Explain the link to oscillation." },
      { id: "strand_4", label: "Extra strand" },
    ],
    prerequisites: [],
    verdict: "accepted",
    diagnosticBudgetSeconds: 900,
  } as Scope;

  function pathNode(id: string, label: string, kind: PathNode["kind"]): PathNode {
    return {
      id,
      conceptId: `cpt_${id}`,
      label,
      kind,
      status: "cleared",
      targetTier: kind === "critical" ? 3 : 2,
      reason: `The goal depends on ${label}.`,
      activityTypes: ["mcq"],
      requires: [],
    } as PathNode;
  }

  it("builds a blind, untimed diagnostic brief from the accepted scope", () => {
    const brief = buildDiagnosticGameBrief({ scope });
    expect(brief.mode).toBe("diagnostic");
    expect(brief.blind).toBe(true);
    expect(brief.phases).toBeUndefined();
    expect(brief.checks).toHaveLength(3);
    expect(brief.checks.map((check) => check.prompt)).toEqual([
      'Which decision uses "The update rule" correctly?',
      'Which decision uses "Choosing beta" correctly?',
      'Which decision uses "Why it helps" correctly?',
    ]);
    expect(brief.checks[0]?.answer).toBe("Carry velocity across steps.");
    expect(brief.keyPoints).toHaveLength(4);
    expect(brief.keyPoints[3]).toBe("Extra strand: apply it to a decision");
  });

  it("builds a three-phase composite final brief over the required nodes only", () => {
    const path = {
      nodes: [
        pathNode("nod_1", "The update rule", "critical"),
        pathNode("nod_2", "Choosing beta", "critical"),
        pathNode("nod_3", "Optional extra", "optional"),
      ],
    } as LearningPath;
    const brief = buildFinalGameBrief({ path, scope });
    expect(brief.mode).toBe("final");
    expect(brief.phases).toEqual(["The update rule", "Choosing beta", "Integration 3"]);
    expect(brief.checks).toHaveLength(2);
    expect(brief.targetTier).toBe(3);
    expect(brief.checks[0]?.capability).toBe("transfer");

    expect(() => buildFinalGameBrief({ path: { nodes: [] } as unknown as LearningPath, scope })).toThrow(
      "no required nodes",
    );
  });
});
