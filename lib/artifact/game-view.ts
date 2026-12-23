import type { GameInsight } from "@/lib/artifact/insight";
import type { GameOutcome } from "@/lib/artifact/game-spec";
import type { GameContext } from "@/lib/lesson/game";

export interface GameInsightView {
  kind: GameInsight["kind"];
  outcome: GameOutcome;
  summary: string;
  patternId: string | null;
  patternStatement: string | null;
  candidates: Array<{ id: string; statement: string }>;
  ambiguous: boolean;
  question: string | null;
  decisiveTurn: number | null;
  chosen: GameInsight["chosen"];
  counterfactual: GameInsight["counterfactual"];
  strongMove: GameInsight["strongMove"];
  interpreted: { patternId: string; reading: string } | null;
}

export interface GameAnswerView {
  response: "confirmed" | "corrected";
  assumption: string;
  repair: string;
}

export interface GamePanelView {
  status: "verified" | "failed" | "absent";
  key: string | null;
  context: GameContext;
  nodeId?: string;
  blind: boolean;
  title: string;
  subtitle: string;
  goal: string;
  howTo: string;
  won: boolean;
  failedRuns: number;
  needsDecision: boolean;
  decided: boolean;
  failed: boolean;
  open: boolean;
  failureCopy: string | null;
  insight: GameInsightView | null;
  answered: GameAnswerView | null;
  runs: number;
}

export interface GameRunResultView {
  outcome: GameOutcome;
  won: boolean;
  failedRuns: number;
  needsDecision: boolean;
  decided: boolean;
  failed: boolean;
  open: boolean;
  summary: string;
  insight: GameInsightView;
  answered: null;
}

