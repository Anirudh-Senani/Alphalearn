import "server-only";

import { interpretAmbiguousInsight } from "@/lib/ai/insight";
import {
  deriveGameInsight,
  insightRepairText,
  type GameInsight,
} from "@/lib/artifact/insight";
import type { GameForgeOutcome } from "@/lib/artifact/forge";
import { replayGame, replayPolicy } from "@/lib/artifact/replay";
import type {
  GameModule,
  GameOutcome,
  GameTraceEntry,
} from "@/lib/artifact/game-spec";
import type {
  GameAnswerView,
  GameInsightView,
  GamePanelView,
  GameRunResultView,
} from "@/lib/artifact/game-view";
import { readStoredArtifact } from "@/lib/artifact/store";
import { ARTIFACT_FAILURE_COPY } from "@/lib/domain/handoff";
import {
  readGameGate,
  type GameContext,
  type GameGate,
} from "@/lib/lesson/game";
import { budgetedGateway } from "@/lib/server/budget";
import { recordGameActivity } from "@/lib/server/activity";
import { completeLessonNodeIfReady } from "@/lib/server/lesson-progress";
import { finalizeFinalReview } from "@/lib/server/final";
import { getSettingsStore } from "@/lib/server/settings";
import { getDataDir, getSessionStore } from "@/lib/server/store";

export class GameRunError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "GameRunError";
  }
}

function knowledgeMap(module: GameModule | null): Map<string, string> {
  return new Map((module?.knowledge ?? []).map((rule) => [rule.id, rule.statement]));
}

function insightViewFromStored(
  module: GameModule | null,
  gate: GameGate,
): GameInsightView | null {
  const presented = gate.latestInsight;
  const run = gate.latestRun;
  if (!presented && !run) return null;
  const statements = knowledgeMap(module);

  let base: GameInsightView | null = null;
  if (module && run) {
    const reference = replayPolicy(module, run.seed, "informed");
    const derived = deriveGameInsight({
      module,
      trace: run.trace,
      outcome: run.outcome,
      seed: run.seed,
      reference: reference.ok ? reference.trace : null,
    });
    base = toInsightView(derived, null);
  }

  if (presented) {
    const candidateIds =
      presented.candidateIds.length > 0
        ? presented.candidateIds
        : (base?.candidates.map((rule) => rule.id) ?? []);
    return {
      kind: presented.kind,
      outcome: run?.outcome ?? (presented.kind === "clean" ? "won" : "lost"),
      summary: presented.summary,
      patternId: presented.patternId ?? base?.patternId ?? null,
      patternStatement: presented.patternId
        ? (statements.get(presented.patternId) ?? base?.patternStatement ?? null)
        : (base?.patternStatement ?? null),
      candidates: candidateIds.map((id) => ({
        id,
        statement: statements.get(id) ?? "An unnamed rule.",
      })),
      ambiguous: presented.ambiguous,
      question: presented.question ?? base?.question ?? null,
      decisiveTurn: base?.decisiveTurn ?? run?.trace.at(-1)?.turn ?? null,
      chosen: base?.chosen ?? null,
      counterfactual: base?.counterfactual ?? null,
      strongMove: base?.strongMove ?? null,
      interpreted: base?.interpreted ?? null,
    };
  }

  if (base) return base;
  if (!run) return null;
  const candidateIds = run.candidateIds;
  return {
    kind: run.insightKind ?? "no_signal",
    outcome: run.outcome,
    summary: run.summary,
    patternId: null,
    patternStatement: null,
    candidates: candidateIds.map((id) => ({
      id,
      statement: statements.get(id) ?? "An unnamed rule.",
    })),
    ambiguous: false,
    question: null,
    decisiveTurn: run.trace.at(-1)?.turn ?? null,
    chosen: null,
    counterfactual: null,
    strongMove: null,
    interpreted: null,
  };
}

/** Build the serialisable view of a game and its progress for the workbench. */
export function buildGamePanelView(input: {
  outcome: GameForgeOutcome | null;
  gate: GameGate;
  context: GameContext;
  nodeId?: string;
}): GamePanelView {
  const { outcome, gate, context, nodeId } = input;
  const module = outcome?.module ?? null;
  const status: GamePanelView["status"] =
    gate.failed !== null || outcome?.status === "failed"
      ? "failed"
      : outcome?.status === "verified" && module
        ? "verified"
        : "absent";
  const copy = module?.copy;
  const brief = outcome?.brief;
  const answeredRecord = gate.answeredInsight;
  return {
    status,
    key: outcome?.key ?? gate.forged?.key ?? gate.failed?.key ?? null,
    context,
    ...(nodeId ? { nodeId } : {}),
    blind: outcome?.blind ?? gate.forged?.blind ?? context === "diagnostic",
    title:
      gate.forged?.title ?? copy?.title ?? brief?.concept ?? "Decision game",
    subtitle:
      gate.forged?.subtitle ?? copy?.subtitle ?? brief?.objective ?? "",
    goal: gate.forged?.goal ?? copy?.goal ?? "",
    howTo: gate.forged?.howTo ?? copy?.howTo ?? "",
    won: gate.won,
    failedRuns: gate.failedRuns,
    needsDecision: gate.needsDecision,
    decided: gate.decided,
    failed: status === "failed",
    open: gate.open,
    failureCopy: status === "failed" ? ARTIFACT_FAILURE_COPY : null,
    insight: insightViewFromStored(module, gate),
    answered: answeredRecord
      ? {
          response: answeredRecord.response,
          assumption: answeredRecord.assumption,
          repair: insightRepairText(answeredRecord.response, answeredRecord.assumption),
        }
      : null,
    runs: gate.runs.length,
  };
}

function toInsightView(
  insight: GameInsight,
  interpreted: { patternId: string; reading: string } | null,
): GameInsightView {
  const patternId = interpreted?.patternId ?? insight.pattern?.id ?? null;
  return {
    kind: insight.kind,
    outcome: insight.outcome,
    summary: interpreted
      ? `${insight.summary} ${interpreted.reading}`.slice(0, 2000)
      : insight.summary,
    patternId,
    patternStatement:
      insight.pattern?.statement ??
      insight.alternatives.find((entry) => entry.id === patternId)?.statement ??
      null,
    candidates: insight.candidates.map((rule) => ({
      id: rule.id,
      statement: rule.statement,
    })),
    ambiguous: insight.ambiguous,
    question: insight.question,
    decisiveTurn: insight.decisiveTurn,
    chosen: insight.chosen,
    counterfactual: insight.counterfactual,
    strongMove: insight.strongMove,
    interpreted,
  };
}

async function loadVerifiedGame(
  sessionId: string,
  input: { gameKey: string; context: GameContext; nodeId?: string },
): Promise<{ module: GameModule; gate: GameGate }> {
  const store = getSessionStore();
  const events = await store.readEvents(sessionId);
  const gate = readGameGate(events, {
    context: input.context,
    ...(input.nodeId ? { nodeId: input.nodeId } : {}),
  });
  if (!gate.forged || gate.forged.key !== input.gameKey) {
    throw new GameRunError("This game is not the active game for this step.");
  }
  const outcome = await readStoredArtifact(getDataDir(), input.gameKey);
  if (!outcome || outcome.kind !== "game" || outcome.status !== "verified" || !outcome.module) {
    throw new GameRunError("This game has no verified module to replay.");
  }
  return { module: outcome.module, gate };
}

async function hasStarted(
  sessionId: string,
  input: { gameKey: string; context: GameContext; nodeId?: string; seed: number },
): Promise<boolean> {
  const events = await getSessionStore().readEvents(sessionId);
  return events.some(
    (event) =>
      event.type === "game.started" &&
      event.payload.gameKey === input.gameKey &&
      event.payload.context === input.context &&
      (event.payload.nodeId ?? undefined) === input.nodeId &&
      event.payload.seed === input.seed,
  );
}

export interface SubmitGameInput {
  sessionId: string;
  gameKey: string;
  context: GameContext;
  nodeId?: string;
  seed: number;
  actionIds: string[];
}

/**
 * Grade one submitted game trace on the server: replay it against the cached
 * verified module, derive the deterministic insight, record the run and apply
 * the lesson gate. The client only sends action ids; it never decides outcomes.
 */
export async function submitGameRun(
  input: SubmitGameInput,
): Promise<
  | { status: "playing" }
  | { status: "finished"; result: GameRunResultView }
> {
  const store = getSessionStore();
  const session = await store.getSession(input.sessionId);
  if (!session) throw new GameRunError("Unknown session.");
  if (input.context === "lesson" || input.context === "quest") {
    if (session.phase !== "learn" && session.phase !== "explore") {
      throw new GameRunError("The session is not at a lesson step.");
    }
    if (!input.nodeId) throw new GameRunError("This game is not linked to a lesson node.");
  } else if (input.context === "diagnostic") {
    if (session.phase !== "diagnostic") throw new GameRunError("The session is not at the diagnostic step.");
  } else if (input.context === "final") {
    if (session.phase !== "final") throw new GameRunError("The session is not at the final review.");
  }

  const { module, gate } = await loadVerifiedGame(input.sessionId, input);
  const replay = replayGame(module, input.seed, input.actionIds);
  if (!replay.ok) throw new GameRunError(replay.error);

  if (!(await hasStarted(input.sessionId, {
    gameKey: input.gameKey,
    context: input.context,
    nodeId: input.nodeId,
    seed: input.seed,
  }))) {
    await store.appendEvent(input.sessionId, "game.started", {
      gameKey: input.gameKey,
      context: input.context,
      ...(input.nodeId ? { nodeId: input.nodeId } : {}),
      seed: input.seed,
    });
  }

  if (replay.outcome === "playing") return { status: "playing" };

  const reference = replayPolicy(module, input.seed, "informed");
  const deterministic = deriveGameInsight({
    module,
    trace: replay.trace,
    outcome: replay.outcome,
    seed: input.seed,
    reference: reference.ok ? reference.trace : null,
  });

  let interpreted: { patternId: string; reading: string } | null = null;
  if (deterministic.ambiguous && deterministic.candidates.length > 0) {
    try {
      const settings = await getSettingsStore().read();
      if (settings.provider.baseUrl && settings.provider.authoringModel) {
        const gateway = await budgetedGateway(input.sessionId, "game.insight");
        const picked = await interpretAmbiguousInsight(gateway, {
          module,
          insight: deterministic,
          model: settings.provider.authoringModel,
        });
        interpreted = picked ? { patternId: picked.candidateId, reading: picked.reading } : null;
      }
    } catch {
      interpreted = null;
    }
  }

  const view = toInsightView(deterministic, interpreted);
  const summary = view.summary.slice(0, 2100);
  const patternId = view.patternId ?? undefined;
  const candidateIds = deterministic.ambiguous
    ? deterministic.candidates.map((rule) => rule.id).slice(0, 4)
    : [];

  await store.appendEvent(input.sessionId, "game.finished", {
    gameKey: input.gameKey,
    context: input.context,
    ...(input.nodeId ? { nodeId: input.nodeId } : {}),
    seed: input.seed,
    outcome: replay.outcome,
    trace: replay.trace.map((entry) => ({
      turn: entry.turn,
      id: entry.id,
      label: entry.label,
      tags: entry.tags,
    })),
    summary,
    insightKind: deterministic.kind,
    candidateIds,
  });

  try {
    await recordGameActivity({
      sessionId: input.sessionId,
      context: input.context,
      nodeId: input.nodeId,
      gameKey: input.gameKey,
      seed: input.seed,
      outcome: replay.outcome,
      trace: replay.trace.map((entry) => ({
        turn: entry.turn,
        id: entry.id,
        label: entry.label,
      })),
      summary,
      events: await store.readEvents(input.sessionId),
    });
  } catch {
    // Activity evidence recording never changes the accepted host games path.
  }

  await store.appendEvent(input.sessionId, "lesson.insight.presented", {
    ...(input.nodeId ? { nodeId: input.nodeId } : {}),
    context: input.context,
    gameKey: input.gameKey,
    kind: deterministic.kind,
    summary: summary.slice(0, 2000),
    ...(patternId ? { patternId } : {}),
    candidateIds,
    ...(deterministic.question ? { question: deterministic.question } : {}),
    ambiguous: deterministic.ambiguous,
  });

  let cleared: boolean | undefined;
  if (
    replay.outcome === "won" &&
    input.nodeId &&
    (input.context === "lesson" || input.context === "quest")
  ) {
    cleared = await completeLessonNodeIfReady(input.sessionId, input.nodeId);
  }

  const after = readGameGate(await store.readEvents(input.sessionId), {
    context: input.context,
    ...(input.nodeId ? { nodeId: input.nodeId } : {}),
  });

  if (input.context === "final" && after.open) {
    try {
      await finalizeFinalReview(input.sessionId);
    } catch {
      // The final review stays at its current step; the panel shows the run.
    }
  }

  return {
    status: "finished",
    result: {
      outcome: replay.outcome,
      won: replay.outcome === "won",
      failedRuns: after.failedRuns,
      needsDecision: after.needsDecision,
      decided: after.decided,
      failed: after.failed !== null,
      open: after.open,
      summary,
      insight: view,
      answered: null,
    },
  };
}

/** Let the checks decide after three failed runs (or after a failed forge). */
export async function decideGameByChecks(input: {
  sessionId: string;
  context: GameContext;
  nodeId?: string;
}): Promise<{ ok: true; cleared: boolean }> {
  const store = getSessionStore();
  const session = await store.getSession(input.sessionId);
  if (!session) throw new GameRunError("Unknown session.");
  const events = await store.readEvents(input.sessionId);
  const gate = readGameGate(events, {
    context: input.context,
    ...(input.nodeId ? { nodeId: input.nodeId } : {}),
  });
  if (!gate.failed && gate.failedRuns < 3) {
    throw new GameRunError("Three failed runs are needed before the checks can decide.");
  }
  if (!gate.decided) {
    await store.appendEvent(input.sessionId, "game.decided", {
      context: input.context,
      ...(input.nodeId ? { nodeId: input.nodeId } : {}),
    });
  }
  let cleared = false;
  if (input.nodeId && (input.context === "lesson" || input.context === "quest")) {
    cleared = await completeLessonNodeIfReady(input.sessionId, input.nodeId);
  }
  if (input.context === "final") {
    try {
      const result = await finalizeFinalReview(input.sessionId);
      cleared = result?.passed ?? false;
    } catch {
      cleared = false;
    }
  }
  return { ok: true, cleared };
}

/** Record the learner's confirmation or correction of the insight reading. */
export async function answerGameInsight(input: {
  sessionId: string;
  context: GameContext;
  nodeId?: string;
  gameKey?: string;
  response: "confirmed" | "corrected";
  assumption: string;
  patternId?: string;
}): Promise<{ ok: true; repair: string }> {
  const store = getSessionStore();
  const session = await store.getSession(input.sessionId);
  if (!session) throw new GameRunError("Unknown session.");
  const assumption = input.assumption.replace(/\s+/g, " ").trim().slice(0, 800);
  if (!assumption) throw new GameRunError("Write what the trace showed before saving.");
  await store.appendEvent(input.sessionId, "lesson.insight.answered", {
    ...(input.nodeId ? { nodeId: input.nodeId } : {}),
    context: input.context,
    ...(input.gameKey ? { gameKey: input.gameKey } : {}),
    response: input.response,
    assumption,
    ...(input.patternId ? { patternId: input.patternId } : {}),
  });
  return { ok: true, repair: insightRepairText(input.response, assumption) };
}

export { ARTIFACT_FAILURE_COPY };
export type { GameAnswerView, GameInsightView, GamePanelView, GameRunResultView };
