import type { IdPrefix } from "@/lib/domain/ids";
import {
  type AssessmentItem,
  type Assumption,
  type AssumptionResponse,
  type Attempt,
  type DiagnosticBlueprint,
  type Evidence,
  type Hypothesis,
  type Profile,
  type Scope,
} from "@/lib/domain/schemas";

export interface AssumptionInput {
  sessionId: string;
  scope: Scope;
  profile: Profile;
  evidence: Evidence[];
  attempts: Attempt[];
  blueprint: DiagnosticBlueprint | null;
  now: string;
  generateId: (prefix: IdPrefix) => string;
}

const HYPOTHESIS_CONFIDENCE_FLOOR = 0.35;

/**
 * Build a calibration checkpoint from the strongest open hypothesis.
 *
 * The statement is offered as the host's working reading, not as a verdict.
 * Timing and selection traces are turned into concrete questions, never into
 * claims that the learner guessed.
 */
export function assumptionFromProfile(input: AssumptionInput): Assumption | null {
  const hypothesis = [...input.profile.hypotheses]
    .filter((entry) => entry.confidence >= HYPOTHESIS_CONFIDENCE_FLOOR)
    .sort((a, b) => b.confidence - a.confidence)[0];
  if (!hypothesis) return null;

  const evidenceById = new Map(input.evidence.map((entry) => [entry.id, entry]));
  const primary = hypothesis.evidenceIds
    .map((id) => evidenceById.get(id))
    .filter((entry): entry is Evidence => Boolean(entry));
  if (primary.length === 0) return null;

  const related = input.profile.beliefs
    .filter(
      (belief) =>
        belief.conceptId === hypothesis.conceptId &&
        belief.capability === hypothesis.capability,
    )
    .flatMap((belief) => belief.evidenceIds)
    .map((id) => evidenceById.get(id))
    .filter((entry): entry is Evidence => Boolean(entry));

  const evidenceIds = unique([
    ...primary.map((entry) => entry.id),
    ...related.map((entry) => entry.id),
  ]).slice(0, 6);
  if (evidenceIds.length < 2) return null;

  return {
    version: 1,
    id: input.generateId("asm"),
    sessionId: input.sessionId,
    statement: hypothesis.summary.slice(0, 1200),
    metacognitiveQuestion: metacognitiveQuestion(hypothesis, input, evidenceIds).slice(0, 600),
    evidenceIds,
    alternatives: hypothesis.alternatives.slice(0, 4),
    createdAt: input.now,
  };
}

/** Turn the learner's response into learner-reported evidence. */
export function evidenceFromAssumption(input: {
  assumption: Assumption;
  response: AssumptionResponse;
  responseText?: string;
  conceptId: string;
  capability: Evidence["capability"];
  existing: Evidence[];
  now: string;
  generateId: (prefix: IdPrefix) => string;
}): Evidence | null {
  if (input.response === "skipped") return null;
  if (input.existing.some((entry) => entry.sourceAssumptionId === input.assumption.id)) {
    return null;
  }

  const direction: Evidence["direction"] =
    input.response === "right"
      ? "supports"
      : input.response === "wrong"
        ? "contradicts"
        : input.response === "partly"
          ? "mixed"
          : "neutral";
  const statement = input.responseText?.trim();
  const summaries: Record<AssumptionResponse, string> = {
    right: "The learner agreed with the checkpoint reading.",
    partly: "The learner said the checkpoint reading was partly right.",
    wrong: "The learner said the checkpoint reading was wrong.",
    something_else: "The learner offered a different reading at the checkpoint.",
    skipped: "The learner skipped the checkpoint.",
  };

  return {
    version: 1,
    id: input.generateId("evd"),
    sessionId: input.assumption.sessionId,
    conceptId: input.conceptId,
    capability: input.capability,
    kind: "assumption_correction",
    direction,
    strength: input.response === "wrong" ? 0.7 : input.response === "right" ? 0.55 : 0.45,
    summary: `${summaries[input.response]}${statement ? ` They said: "${statement.slice(0, 700)}"` : ""}`,
    sourceAssumptionId: input.assumption.id,
    observedAt: input.now,
  };
}

/**
 * Prefer a question about something concrete the learner did. A selection
 * change is worth asking about; otherwise fall back to a kind-specific prompt.
 */
function metacognitiveQuestion(
  hypothesis: Hypothesis,
  input: AssumptionInput,
  evidenceIds: string[],
): string {
  const evidenceById = new Map(input.evidence.map((entry) => [entry.id, entry]));
  const attemptById = new Map(input.attempts.map((attempt) => [attempt.id, attempt]));
  const itemById = new Map((input.blueprint?.items ?? []).map((item) => [item.id, item]));

  for (const evidenceId of evidenceIds) {
    const attemptId = evidenceById.get(evidenceId)?.sourceAttemptId;
    if (!attemptId) continue;
    const attempt = attemptById.get(attemptId);
    const item = attempt ? itemById.get(attempt.itemId) : undefined;
    if (!attempt || !item) continue;

    const changed = distinctTrace(attempt.telemetry.selectionTrace);
    if (changed.length >= 2) {
      const first = changed[0]!;
      const last = changed[changed.length - 1]!;
      return `On one question, you first selected "${optionLabel(item, first)}" and later chose "${optionLabel(
        item,
        last,
      )}". What changed your mind?`;
    }
  }

  if (hypothesis.kind === "high_confidence_error") {
    return "That answer came quickly. What were you thinking as you chose it?";
  }
  if (hypothesis.kind === "possible_lucky_guess") {
    return "Does the higher-tier item feel like something you could repeat on a new problem, or did it come together only that once?";
  }
  if (hypothesis.kind === "likely_gap") {
    return "Does that match what was happening while you answered, and what did it miss?";
  }
  if (hypothesis.kind === "extension_gap") {
    return "What was different about the higher-tier item that the easier ones did not ask for?";
  }
  if (hypothesis.kind === "fragile_success") {
    return "Which parts of that felt solid, and which parts did you have to work out on the spot?";
  }
  return "Does that reading match what was happening while you answered, and what did it miss?";
}

function distinctTrace(trace: Array<{ optionId: string }>): string[] {
  const ids: string[] = [];
  for (const entry of trace) {
    if (ids[ids.length - 1] !== entry.optionId) ids.push(entry.optionId);
  }
  return ids;
}

function optionLabel(item: AssessmentItem, optionId: string): string {
  return item.options.find((option) => option.id === optionId)?.label ?? optionId;
}

function unique<T>(values: T[]): T[] {
  return [...new Set(values)];
}
