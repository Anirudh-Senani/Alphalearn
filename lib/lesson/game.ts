import type { GameOutcome, GameTraceEntry } from "@/lib/artifact/game-spec";
import type { SessionEvent } from "@/lib/domain/schemas";

export type GameContext = "lesson" | "diagnostic" | "final" | "quest";

export interface ForgedGameRecord {
  key: string;
  context: GameContext;
  nodeId?: string;
  attempts: number;
  blind: boolean;
  title: string;
  subtitle: string;
  goal: string;
  howTo: string;
}

export interface FailedGameRecord {
  key: string;
  context: GameContext;
  nodeId?: string;
  failures: string[];
}

export interface GameRunRecord {
  gameKey: string;
  context: GameContext;
  nodeId?: string;
  seed: number;
  outcome: GameOutcome;
  trace: GameTraceEntry[];
  summary: string;
  insightKind?: "clean" | "single_violation" | "multiple_violations" | "no_signal";
  candidateIds: string[];
  at: string;
}

export interface PresentedInsightRecord {
  gameKey?: string;
  context: GameContext;
  nodeId?: string;
  kind: "clean" | "single_violation" | "multiple_violations" | "no_signal";
  summary: string;
  patternId?: string;
  candidateIds: string[];
  question?: string;
  ambiguous: boolean;
  at: string;
}

export interface AnsweredInsightRecord {
  gameKey?: string;
  context: GameContext;
  nodeId?: string;
  response: "confirmed" | "corrected";
  assumption: string;
  patternId?: string;
  at: string;
}

export interface GameGate {
  forged: ForgedGameRecord | null;
  failed: FailedGameRecord | null;
  runs: GameRunRecord[];
  latestRun: GameRunRecord | null;
  won: boolean;
  failedRuns: number;
  decided: boolean;
  /** No game was ever forged or recorded for this node (older sessions). */
  absent: boolean;
  /** The node / phase may proceed on its checks alone. */
  open: boolean;
  /** Three failed runs make "let the checks decide" available. */
  needsDecision: boolean;
  latestInsight: PresentedInsightRecord | null;
  answeredInsight: AnsweredInsightRecord | null;
}

interface GameScope {
  context: GameContext;
  nodeId?: string;
}

function matches(scope: GameScope, context: unknown, nodeId: unknown): boolean {
  if (context !== scope.context) return false;
  if (scope.nodeId !== undefined) return nodeId === scope.nodeId;
  return nodeId === undefined || nodeId === null;
}

/**
 * Read the learner's game progress for one lesson node, diagnostic sitting,
 * final review or side quest from the append-only log. Pure and deterministic.
 */
export function readGameGate(events: SessionEvent[], scope: GameScope): GameGate {
  let forged: ForgedGameRecord | null = null;
  let failed: FailedGameRecord | null = null;
  let absent = true;
  const runs: GameRunRecord[] = [];
  let decided = false;
  let latestInsight: { record: PresentedInsightRecord; index: number } | null = null;
  let answeredInsight: { record: AnsweredInsightRecord; index: number } | null = null;

  for (let index = 0; index < events.length; index += 1) {
    const event = events[index]!;
    if (event.type === "game.forged" && matches(scope, event.payload.context, event.payload.nodeId)) {
      forged = {
        key: event.payload.key,
        context: event.payload.context,
        ...(event.payload.nodeId ? { nodeId: event.payload.nodeId } : {}),
        attempts: event.payload.attempts,
        blind: event.payload.blind,
        title: event.payload.title,
        subtitle: event.payload.subtitle,
        goal: event.payload.goal,
        howTo: event.payload.howTo,
      };
      failed = null;
      absent = false;
    } else if (event.type === "game.failed" && matches(scope, event.payload.context, event.payload.nodeId)) {
      failed = {
        key: event.payload.key,
        context: event.payload.context,
        ...(event.payload.nodeId ? { nodeId: event.payload.nodeId } : {}),
        failures: event.payload.failures,
      };
      forged = null;
      absent = false;
    } else if (event.type === "game.finished" && matches(scope, event.payload.context, event.payload.nodeId)) {
      runs.push({
        gameKey: event.payload.gameKey,
        context: event.payload.context,
        ...(event.payload.nodeId ? { nodeId: event.payload.nodeId } : {}),
        seed: event.payload.seed,
        outcome: event.payload.outcome,
        trace: event.payload.trace,
        summary: event.payload.summary,
        ...(event.payload.insightKind ? { insightKind: event.payload.insightKind } : {}),
        candidateIds: event.payload.candidateIds ?? [],
        at: event.at,
      });
    } else if (event.type === "game.decided" && matches(scope, event.payload.context, event.payload.nodeId)) {
      decided = true;
    } else if (event.type === "lesson.insight.presented" && matches(scope, event.payload.context, event.payload.nodeId)) {
      latestInsight = {
        record: {
          ...(event.payload.gameKey ? { gameKey: event.payload.gameKey } : {}),
          context: event.payload.context,
          ...(event.payload.nodeId ? { nodeId: event.payload.nodeId } : {}),
          kind: event.payload.kind,
          summary: event.payload.summary,
          ...(event.payload.patternId ? { patternId: event.payload.patternId } : {}),
          candidateIds: event.payload.candidateIds ?? [],
          ...(event.payload.question ? { question: event.payload.question } : {}),
          ambiguous: event.payload.ambiguous ?? false,
          at: event.at,
        },
        index,
      };
    } else if (event.type === "lesson.insight.answered" && matches(scope, event.payload.context, event.payload.nodeId)) {
      answeredInsight = {
        record: {
          ...(event.payload.gameKey ? { gameKey: event.payload.gameKey } : {}),
          context: event.payload.context,
          ...(event.payload.nodeId ? { nodeId: event.payload.nodeId } : {}),
          response: event.payload.response,
          assumption: event.payload.assumption,
          ...(event.payload.patternId ? { patternId: event.payload.patternId } : {}),
          at: event.at,
        },
        index,
      };
    }
  }

  const activeRuns = forged ? runs.filter((run) => run.gameKey === forged.key) : runs;
  const won = activeRuns.some((run) => run.outcome === "won");
  const failedRuns = activeRuns.filter((run) => run.outcome !== "won").length;
  const open = absent || failed !== null || decided || won;

  return {
    forged,
    failed,
    runs: activeRuns,
    latestRun: activeRuns.at(-1) ?? null,
    won,
    failedRuns,
    decided,
    absent,
    open,
    needsDecision: forged !== null && !open && failedRuns >= 3,
    latestInsight: latestInsight?.record ?? null,
    answeredInsight:
      answeredInsight && (!latestInsight || answeredInsight.index > latestInsight.index)
        ? answeredInsight.record
        : null,
  };
}
