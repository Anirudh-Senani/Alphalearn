import { SessionPhaseSchema, type SessionPhase } from "@/lib/domain/schemas";

/**
 * The legal phase graph. The model may propose a transition; only the host
 * performs one, and only along these edges.
 *
 * `complete` is terminal. A session can be abandoned from any active phase,
 * which is tracked by status rather than by this graph.
 */
export const LEGAL_TRANSITIONS: Record<SessionPhase, readonly SessionPhase[]> = {
  scope: ["diagnostic"],
  diagnostic: ["profile"],
  profile: ["plan", "assumption"],
  plan: ["learn"],
  learn: ["assumption", "update", "final"],
  assumption: ["update", "learn"],
  update: ["learn", "final"],
  final: ["report", "learn"],
  report: ["explore", "complete"],
  explore: ["complete", "scope"],
  complete: [],
};

export const PHASE_ORDER: readonly SessionPhase[] = [
  "scope",
  "diagnostic",
  "profile",
  "plan",
  "learn",
  "assumption",
  "update",
  "final",
  "report",
  "explore",
  "complete",
];

export const PHASE_LABELS: Record<SessionPhase, string> = {
  scope: "Scope",
  diagnostic: "Diagnostic",
  profile: "Profile",
  plan: "Path",
  learn: "Learn",
  assumption: "Check",
  update: "Update",
  final: "Final review",
  report: "Report",
  explore: "Explore",
  complete: "Complete",
};

export const PHASE_DESCRIPTIONS: Record<SessionPhase, string> = {
  scope: "Agree the goal, strands and depth before the clock starts.",
  diagnostic: "A timed adaptive challenge. It starts accessible, climbs on hits and eases on misses. No feedback until submission.",
  profile: "A working theory of what you can do, with evidence and alternatives.",
  plan: "The smallest path to the agreed goal.",
  learn: "One reasoning step at a time, with a reading, an interactive, and checks that clear the node only when all hold.",
  assumption: "The system states one hypothesis. You confirm, correct or refute it.",
  update: "Revised beliefs and a visible path diff.",
  final: "An unseen timed review of the critical nodes and their transfer to a new case.",
  report: "Before and after, remaining uncertainty, optional next steps.",
  explore: "Deeper, broader, applied, or a related goal.",
  complete: "Session closed.",
};

export function isTerminal(phase: SessionPhase): boolean {
  return LEGAL_TRANSITIONS[phase].length === 0;
}

export function canTransition(from: SessionPhase, to: SessionPhase): boolean {
  return LEGAL_TRANSITIONS[SessionPhaseSchema.parse(from)].includes(to);
}

export class IllegalTransitionError extends Error {
  constructor(
    readonly from: SessionPhase,
    readonly to: SessionPhase,
  ) {
    super(`Illegal phase transition: ${from} -> ${to}`);
    this.name = "IllegalTransitionError";
  }
}

export function assertTransition(from: SessionPhase, to: SessionPhase): void {
  if (!canTransition(from, to)) throw new IllegalTransitionError(from, to);
}

export function nextPhases(phase: SessionPhase): readonly SessionPhase[] {
  return LEGAL_TRANSITIONS[phase];
}

export function phaseIndex(phase: SessionPhase): number {
  return PHASE_ORDER.indexOf(phase);
}

/** Progress through the phase graph, 0–100. */
export function phaseProgress(phase: SessionPhase): number {
  if (phase === "complete") return 100;
  const index = phaseIndex(phase);
  const lastWorkingPhase = PHASE_ORDER.length - 2;
  return Math.round((index / lastWorkingPhase) * 100);
}
