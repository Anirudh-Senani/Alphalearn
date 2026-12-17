import type { IdPrefix } from "@/lib/domain/ids";
import {
  type AssessmentItem,
  type Attempt,
  type Belief,
  type BeliefStatus,
  type Capability,
  type DiagnosticBlueprint,
  type Evidence,
  type Hypothesis,
  type HypothesisKind,
  type Profile,
  type Scope,
} from "@/lib/domain/schemas";

const CAPABILITIES: Capability[] = [
  "compute",
  "interpret",
  "predict",
  "debug",
  "explain",
  "transfer",
];

const CORRECT = 0.8;
const WRONG = 0.5;

const CAPABILITY_NOUN: Record<Capability, string> = {
  compute: "computation",
  interpret: "interpretation",
  predict: "prediction",
  debug: "debugging",
  explain: "explanation",
  transfer: "transfer",
};

export interface Observation {
  attempt: Attempt;
  item: AssessmentItem;
  conceptId: string;
  strandLabel: string;
  score: number;
}

export interface ProfileInput {
  sessionId: string;
  scope: Scope;
  blueprint: DiagnosticBlueprint;
  attempts: Attempt[];
  evidence: Evidence[];
  /** Items outside the diagnostic, such as lesson checks and final-review items. */
  extraItems?: AssessmentItem[];
  extraAttempts?: Attempt[];
  now: string;
  generateId: (prefix: IdPrefix) => string;
}

export interface ProfileResult {
  newEvidence: Evidence[];
  profile: Profile;
}

/** Create one evidence record per graded attempt, skipping attempts already recorded. */
export function evidenceFromAttempts(input: {
  blueprint: DiagnosticBlueprint;
  scope: Scope;
  attempts: Attempt[];
  existing: Evidence[];
  extraItems?: AssessmentItem[];
  now: string;
  generateId: (prefix: IdPrefix) => string;
}): Evidence[] {
  const existingSources = new Set(
    input.existing
      .filter((evidence) => evidence.sourceAttemptId)
      .map((evidence) => `${evidence.sourceAttemptId}:${evidence.conceptId}`),
  );
  const items = new Map(
    [...input.blueprint.items, ...(input.extraItems ?? [])].map((item) => [item.id, item]),
  );
  const strands = new Map(input.scope.strands.map((strand) => [strand.id, strand]));
  const evidence: Evidence[] = [];

  const labelFor = (conceptId: string, fallbackStrandId: string) => {
    const strandId = conceptId.startsWith("cpt_") ? conceptId.slice(4) : conceptId;
    return strands.get(strandId)?.label ?? strands.get(fallbackStrandId)?.label ?? "topic";
  };

  for (const attempt of input.attempts) {
    if (!attempt.grading || attempt.grading.status === "ungraded") continue;
    const item = items.get(attempt.itemId);
    if (!item) continue;
    const misconception = misconceptionFor(item, attempt);

    // A multi-concept item counts once for each concept it names.
    for (const conceptId of new Set(item.conceptIds)) {
      const key = `${attempt.id}:${conceptId}`;
      if (existingSources.has(key)) continue;
      existingSources.add(key);
      evidence.push({
        version: 1,
        id: input.generateId("evd"),
        sessionId: attempt.sessionId,
        conceptId,
        capability: item.capability,
        kind: "attempt",
        direction: directionFor(attempt),
        strength: strengthFor(item.tier, attempt),
        summary: summaryFor(item, attempt, labelFor(conceptId, item.strandId), misconception),
        sourceAttemptId: attempt.id,
        observedAt: attempt.submittedAt ?? attempt.startedAt,
      });
    }
  }

  return evidence;
}

/** Derive beliefs, hypotheses and unknowns from the graded evidence. */
export function inferProfile(input: ProfileInput): ProfileResult {
  const newEvidence = evidenceFromAttempts({
    blueprint: input.blueprint,
    scope: input.scope,
    attempts: input.attempts,
    existing: input.evidence,
    extraItems: input.extraItems,
    now: input.now,
    generateId: input.generateId,
  });
  const evidence = [...input.evidence, ...newEvidence];
  const observations = observationsFrom(input);

  const groups = groupObservations(observations);
  const beliefs: Belief[] = [];
  const hypotheses: Hypothesis[] = [];
  const sessionMedian = median(observations.map((observation) => observation.attempt.telemetry.totalMs));

  for (const [key, group] of groups) {
    const { conceptId, capability } = parseGroupKey(key);
    const evidenceIds = group.map((observation) => evidenceIdFor(observation, evidence)).filter(Boolean) as string[];
    const scores = group.map((observation) => observation.score);
    const tiers = group.map((observation) => observation.item.tier);
    const status = statusFor(scores, tiers);
    const misconceptions = unique(
      group.map((observation) => misconceptionFor(observation.item, observation.attempt)).filter(Boolean) as string[],
    );

    beliefs.push({
      version: 1,
      id: input.generateId("blf"),
      conceptId,
      capability,
      status,
      confidence: confidenceFor(scores, tiers, status),
      evidenceIds,
      updatedAt: input.now,
      note: noteFor(misconceptions),
    });

    hypotheses.push(...hypothesesForGroup(group, evidence, sessionMedian, input));
  }

  const unknowns = unknownsFor(input.scope, observations);
  const ranked = dedupeHypotheses(hypotheses)
    .sort((a, b) => b.confidence - a.confidence)
    .slice(0, 6);

  return {
    newEvidence,
    profile: {
      version: 1,
      sessionId: input.sessionId,
      generatedAt: input.now,
      beliefs: beliefs.sort((a, b) => a.conceptId.localeCompare(b.conceptId)),
      hypotheses: ranked,
      unknowns,
    },
  };
}

function observationsFrom(input: ProfileInput): Observation[] {
  const items = new Map(
    [...input.blueprint.items, ...(input.extraItems ?? [])].map((item) => [item.id, item]),
  );
  const strands = new Map(input.scope.strands.map((strand) => [strand.id, strand]));
  const observations: Observation[] = [];

  for (const attempt of [...input.attempts, ...(input.extraAttempts ?? [])]) {
    if (!attempt.grading) continue;
    if (attempt.grading.status === "ungraded") continue;
    if (attempt.answer.kind === "unanswered" || attempt.telemetry.skipped) continue;
    const item = items.get(attempt.itemId);
    if (!item) continue;
    const score =
      attempt.grading.status === "correct"
        ? 1
        : attempt.grading.status === "partial"
          ? attempt.grading.score
          : 0;
    for (const conceptId of new Set(item.conceptIds)) {
      const strandId = conceptId.startsWith("cpt_") ? conceptId.slice(4) : conceptId;
      observations.push({
        attempt,
        item,
        conceptId,
        strandLabel: strands.get(strandId)?.label ?? strands.get(item.strandId)?.label ?? "topic",
        score,
      });
    }
  }
  return observations;
}

function groupObservations(observations: Observation[]): Map<string, Observation[]> {
  const groups = new Map<string, Observation[]>();
  for (const observation of observations) {
    const key = `${observation.conceptId}::${observation.item.capability}`;
    const group = groups.get(key) ?? [];
    group.push(observation);
    groups.set(key, group);
  }
  return groups;
}

function parseGroupKey(key: string): { conceptId: string; capability: Capability } {
  const [conceptId, capability] = key.split("::");
  return { conceptId: conceptId!, capability: capability as Capability };
}

function statusFor(scores: number[], tiers: number[]): BeliefStatus {
  if (scores.length === 0) return "unknown";
  const correct = scores.filter((score) => score >= CORRECT).length;
  const wrong = scores.filter((score) => score < WRONG).length;
  const partial = scores.length - correct - wrong;
  const maxTier = Math.max(...tiers);

  if (wrong === 0) {
    if (partial === 0) return maxTier >= 3 ? "held" : "likely";
    return "fragile";
  }
  if (correct === 0) {
    return partial > 0 ? "fragile" : "gap";
  }

  const sameTier = tiers.some((tier) => {
    const atTier = scores.filter((_, index) => tiers[index] === tier);
    return atTier.some((score) => score >= CORRECT) && atTier.some((score) => score < WRONG);
  });
  return sameTier ? "conflict" : "fragile";
}

function confidenceFor(scores: number[], tiers: number[], status: BeliefStatus): number {
  const n = scores.length;
  const maxTier = Math.max(...tiers);
  let confidence = 0.3 + 0.09 * n + 0.045 * maxTier;
  if (status === "held" && n >= 2) confidence += 0.08;
  if (status === "conflict") confidence -= 0.08;
  if (status === "gap" && n >= 2) confidence += 0.05;
  if (n === 1) confidence = Math.min(confidence, 0.55);
  return Number(Math.min(0.9, Math.max(0.15, confidence)).toFixed(2));
}

function noteFor(misconceptions: string[]): string | undefined {
  if (misconceptions.length === 0) return undefined;
  const cleaned = misconceptions
    .slice(0, 3)
    .map((entry) => entry.trim().replace(/[.;,]+$/, ""));
  return `Wrong options point to: ${cleaned.join("; ")}.`;
}

function misconceptionsForGroup(group: Observation[]): { misconception: string; observation: Observation }[] {
  return group
    .map((observation) => ({
      misconception: misconceptionFor(observation.item, observation.attempt),
      observation,
    }))
    .filter(
      (entry): entry is { misconception: string; observation: Observation } =>
        typeof entry.misconception === "string" && entry.misconception.length > 0,
    );
}

function hypothesesForGroup(
  group: Observation[],
  evidence: Evidence[],
  sessionMedian: number | null,
  input: ProfileInput,
): Hypothesis[] {
  const hypotheses: Hypothesis[] = [];
  const conceptId = group[0]!.conceptId;
  const capability = group[0]!.item.capability;
  const label = group[0]!.strandLabel;
  const wrong = group.filter((observation) => observation.score < WRONG);
  const correct = group.filter((observation) => observation.score >= CORRECT);
  const evidenceFor = (observation: Observation) => evidenceIdFor(observation, evidence);
  const idsFor = (observations: Observation[]) =>
    observations.map(evidenceFor).filter((id): id is string => Boolean(id)).slice(0, 4);
  const make = (
    kind: HypothesisKind,
    confidence: number,
    summary: string,
    evidenceIds: string[],
    alternatives: string[],
    disambiguator: string,
  ): Hypothesis | null => {
    if (evidenceIds.length === 0) return null;
    return {
      version: 1,
      id: input.generateId("hyp"),
      sessionId: input.sessionId,
      conceptId,
      capability,
      kind,
      summary,
      confidence,
      evidenceIds,
      alternatives,
      disambiguator,
      createdAt: input.now,
    };
  };

  if (wrong.length > 0 && correct.length === 0 && wrong.length >= 2) {
    const candidate = make(
      "likely_gap",
      0.62,
      `Independent misses on "${label}" point to a likely gap in ${CAPABILITY_NOUN[capability]}.`,
      idsFor(wrong),
      [
        "The items sampled a prerequisite that was never checked.",
        "The prompt was misread rather than misunderstood.",
        "The capability label overstates what the items asked for.",
      ],
      "Two fresh items in different contexts at the same tier, then one that embeds the prerequisite.",
    );
    if (candidate) hypotheses.push(candidate);
  }

  if (correct.length > 0 && wrong.length > 0) {
    const sameTierConflict = [...new Set(group.map((observation) => observation.item.tier))].some(
      (tier) => {
        const atTier = group.filter((observation) => observation.item.tier === tier);
        return atTier.some((observation) => observation.score >= CORRECT) &&
          atTier.some((observation) => observation.score < WRONG);
      },
    );
    const candidate = make(
      sameTierConflict ? "inconsistent_evidence" : "fragile_success",
      sameTierConflict ? 0.55 : 0.5,
      sameTierConflict
        ? `Correct and incorrect answers at the same tier on "${label}" do not yet agree.`
        : `Success on "${label}" is mixed with misses, so the ${CAPABILITY_NOUN[capability]} model may be fragile.`,
      idsFor([...correct, ...wrong]),
      [
        "A partial model that works on familiar forms but not on new ones.",
        "Careless errors on one item rather than a conceptual gap.",
        "Uneven item difficulty inside the same tier.",
      ],
      "Two fresh items at the same tier in different formats, one familiar and one transferred.",
    );
    if (candidate) hypotheses.push(candidate);
  }

  const lowCorrect = correct.filter((observation) => observation.item.tier <= 2);
  const highWrong = wrong.filter((observation) => observation.item.tier >= 3);
  if (lowCorrect.length > 0 && highWrong.length > 0) {
    const candidate = make(
      "extension_gap",
      0.58,
      `The basics of "${label}" are present, but the higher-tier ${CAPABILITY_NOUN[capability]} items did not hold.`,
      idsFor([...lowCorrect, ...highWrong]),
      [
        "The higher-tier items added a prerequisite that is still missing.",
        "The step from recognition to transfer was too large.",
        "The higher-tier items were ambiguous.",
      ],
      "A tier-3 item that embeds a named prerequisite, followed by a transfer item in a new representation.",
    );
    if (candidate) hypotheses.push(candidate);
  }

  if (correct.some((observation) => observation.item.tier >= 3) && wrong.some((observation) => observation.item.tier <= 2)) {
    const highCorrect = correct.filter((observation) => observation.item.tier >= 3);
    const lowWrong = wrong.filter((observation) => observation.item.tier <= 2);
    const candidate = make(
      "possible_lucky_guess",
      0.42,
      `A higher-tier success on "${label}" sits beside a lower-tier miss; the route is not yet consistent.`,
      idsFor([...highCorrect, ...lowWrong]),
      [
        "A lucky route through one item.",
        "A different valid reading of the higher-tier prompt.",
        "The lower-tier item tested an unrelated prerequisite.",
      ],
      "A prerequisite-embedded item at the lower tier, then a second transfer item.",
    );
    if (candidate) hypotheses.push(candidate);
  }

  const misconceptions = misconceptionsForGroup(group);
  if (misconceptions.length > 0) {
    const fastest = [...wrong].sort(
      (a, b) => a.attempt.telemetry.totalMs - b.attempt.telemetry.totalMs,
    )[0];
    const baseline = sessionMedian ?? fastest?.attempt.telemetry.totalMs ?? 0;
    const fast = fastest && baseline > 0 && fastest.attempt.telemetry.totalMs <= baseline * 0.6;
    if (fast) {
      const misconception = misconceptionFor(fastest.item, fastest.attempt);
      const candidate = make(
        "high_confidence_error",
        0.4,
        `A fast miss on "${label}" chose a distractor that ${misconception}.`,
        idsFor([fastest!]),
        [
          "The prompt was misread under time pressure.",
          "The distractor is defensible under a different reading.",
          "The speed came from guessing, not from a settled model.",
        ],
        "An untimed written probe asking for the reasoning behind the same choice.",
      );
      if (candidate) hypotheses.push(candidate);
    }
  }

  return hypotheses;
}

function unknownsFor(scope: Scope, observations: Observation[]): string[] {
  const probed = new Map<string, Set<Capability>>();
  for (const observation of observations) {
    const strandId = observation.conceptId.startsWith("cpt_")
      ? observation.conceptId.slice(4)
      : observation.conceptId;
    const set = probed.get(strandId) ?? new Set<Capability>();
    set.add(observation.item.capability);
    probed.set(strandId, set);
  }

  const unknowns: string[] = [];
  for (const strand of scope.strands) {
    const covered = probed.get(strand.id) ?? new Set<Capability>();
    const missing = CAPABILITIES.filter((capability) => !covered.has(capability));
    if (missing.length === 0) continue;
    unknowns.push(`Not yet probed in "${strand.label}": ${missing.join(", ")}.`);
  }
  return unknowns;
}

function directionFor(attempt: Attempt): Evidence["direction"] {
  const status = attempt.grading?.status;
  if (status === "correct") return "supports";
  if (status === "incorrect") return "contradicts";
  if (status === "partial") return "mixed";
  return "neutral";
}

function strengthFor(tier: number, attempt: Attempt): number {
  const status = attempt.grading?.status;
  const base = 0.4 + tier * 0.05;
  if (status === "correct") return Number(Math.min(0.85, base + 0.08).toFixed(2));
  if (status === "incorrect") return Number(Math.min(0.8, base + 0.04).toFixed(2));
  if (status === "partial") return Number(base.toFixed(2));
  return 0.15;
}

function summaryFor(
  item: AssessmentItem,
  attempt: Attempt,
  strandLabel: string,
  misconception: string | null,
): string {
  const status = attempt.grading?.status ?? "unanswered";
  if (status === "correct") {
    return `Tier ${item.tier} ${item.type} on "${strandLabel}": answered correctly.`;
  }
  if (status === "partial") {
    return `Tier ${item.tier} ${item.type} on "${strandLabel}": partly met the rubric.`;
  }
  if (status === "incorrect") {
    const detail = misconception
      ? `; the chosen option points to "${misconception.trim().replace(/[.;,]+$/, "")}"`
      : "";
    return `Tier ${item.tier} ${item.type} on "${strandLabel}": missed${detail}.`;
  }
  return `Tier ${item.tier} ${item.type} on "${strandLabel}": no answer was given.`;
}

function misconceptionFor(item: AssessmentItem, attempt: Attempt): string | null {
  const answer = attempt.answer;
  if (answer.kind !== "mcq") return null;
  const optionId = answer.optionId;
  return item.options.find((option) => option.id === optionId)?.misconception ?? null;
}

function evidenceIdFor(observation: Observation, evidence: Evidence[]): string | null {
  return (
    evidence.find(
      (entry) =>
        entry.sourceAttemptId === observation.attempt.id &&
        entry.conceptId === observation.conceptId,
    )?.id ?? null
  );
}

function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[middle - 1]! + sorted[middle]!) / 2 : sorted[middle]!;
}

function unique<T>(values: T[]): T[] {
  return [...new Set(values)];
}

function dedupeHypotheses(hypotheses: Hypothesis[]): Hypothesis[] {
  const seen = new Set<string>();
  return hypotheses.filter((hypothesis) => {
    const key = `${hypothesis.conceptId}:${hypothesis.capability}:${hypothesis.kind}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
