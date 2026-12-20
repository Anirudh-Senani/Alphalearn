import type {
  AssessmentItem,
  Attempt,
  DiagnosticBlueprint,
  Scope,
} from "@/lib/domain/schemas";

/** Everything the client may see during the timed section. Never answer keys. */
export interface DiagnosticItemView {
  id: string;
  prompt: string;
  type: "mcq" | "numeric" | "written";
  tier: number;
  capability: string;
  strandId: string;
  strandLabel: string;
  options: Array<{ id: string; label: string }>;
  wordLimit: number;
  expectedSeconds: number;
}

export function publicItemView(item: AssessmentItem, scope: Scope | null): DiagnosticItemView | null {
  if (item.type !== "mcq" && item.type !== "numeric" && item.type !== "written") return null;
  const strand = scope?.strands.find((entry) => entry.id === item.strandId);
  return {
    id: item.id,
    prompt: item.prompt,
    type: item.type,
    tier: item.tier,
    capability: item.capability,
    strandId: item.strandId,
    strandLabel: strand?.label ?? "Topic",
    options: item.options.map((option) => ({ id: option.id, label: option.label })),
    wordLimit: item.wordLimit ?? 300,
    expectedSeconds: item.expectedSeconds ?? 90,
  };
}

function formatDuration(seconds: number): string {
  if (seconds < 60) return `${Math.max(1, Math.round(seconds))}s`;
  const minutes = Math.floor(seconds / 60);
  const rest = Math.round(seconds % 60);
  return rest === 0 ? `${minutes}m` : `${minutes}m ${rest}s`;
}

/**
 * Plain observations from the sitting's behaviour. These are pacing and effort
 * facts only: correctness stays in the profile, never in this summary.
 */
export function diagnosticInsights(input: {
  attempts: Attempt[];
  blueprint: DiagnosticBlueprint | null;
  scope: Scope | null;
}): string[] {
  const { attempts, blueprint, scope } = input;
  if (attempts.length === 0) return ["No answers were recorded in this sitting."];

  const itemById = new Map((blueprint?.items ?? []).map((item) => [item.id, item]));
  const strandLabel = new Map((scope?.strands ?? []).map((strand) => [strand.id, strand.label]));
  const insights: string[] = [];

  const timed = attempts.filter(
    (attempt) => attempt.answer.kind !== "unanswered" && !attempt.telemetry.skipped,
  );
  const totalSeconds = timed.reduce((sum, attempt) => sum + attempt.telemetry.totalMs / 1000, 0);
  if (timed.length > 0) {
    insights.push(
      `You worked through ${timed.length} item${timed.length === 1 ? "" : "s"} in about ${formatDuration(totalSeconds)} of clock time, averaging ${formatDuration(totalSeconds / timed.length)} per answered item.`,
    );
  }

  const perStrand = new Map<string, { label: string; totalMs: number; count: number }>();
  for (const attempt of timed) {
    const item = itemById.get(attempt.itemId);
    if (!item) continue;
    const entry = perStrand.get(item.strandId) ?? {
      label: strandLabel.get(item.strandId) ?? item.strandId,
      totalMs: 0,
      count: 0,
    };
    entry.totalMs += attempt.telemetry.totalMs;
    entry.count += 1;
    perStrand.set(item.strandId, entry);
  }
  const slowest = [...perStrand.values()].sort(
    (a, b) => b.totalMs / b.count - a.totalMs / a.count,
  )[0];
  if (slowest && perStrand.size > 1) {
    insights.push(
      `Most of your time went to "${slowest.label}" (${formatDuration(slowest.totalMs / slowest.count / 1000)} on average); the other strands moved faster.`,
    );
  }

  const skipped = attempts.filter((attempt) => attempt.telemetry.skipped).length;
  const unanswered = attempts.length - timed.length - skipped;
  if (skipped > 0 || unanswered > 0) {
    insights.push(
      `${skipped} item${skipped === 1 ? " was" : "s were"} skipped and ${Math.max(0, unanswered)} left unanswered. Those stay marked unanswered, not wrong, and feed the next practice review.`,
    );
  }

  const written = attempts.filter((attempt) => attempt.answer.kind === "written").length;
  if (written > 0) {
    insights.push(
      `${written} written answer${written === 1 ? " was" : "s were"} graded after the timer closed, so deliberation counted as evidence rather than speed.`,
    );
  }

  return insights.slice(0, 4);
}
