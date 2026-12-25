import { createHash } from "node:crypto";

import {
  ACTIVITY_EVIDENCE_VERSION,
  type ActivityObservation,
  type ActivityPreferences,
  type ActivityPreferenceRecord,
  type ActivityTrace,
  type EvidenceChannel,
  type EvidenceInterpretation,
  type EngagementState,
  type RepeatedPatternHypothesis,
  type SourceRef,
} from "@/lib/activity/schemas";

function hash(value: string): string {
  return createHash("sha256").update(value).digest("hex").slice(0, 16);
}

function round2(value: number): number {
  return Number(value.toFixed(2));
}

/** One trace is independent when it is its own observation with an action and outcome. */
function usableTrace(observation: ActivityObservation): boolean {
  const { action, consequence, outcome } = observation.trace;
  if (!action.trim() || !consequence.trim() || !outcome.trim()) return false;
  const outcomeKey = outcome.trim().toLowerCase();
  if (
    outcomeKey === "skipped" ||
    outcomeKey === "unknown" ||
    outcomeKey === "playing" ||
    outcomeKey === "unanswered"
  ) {
    return false;
  }
  return observation.channels.some(
    (channel) =>
      channel.channel === "concept_trace" &&
      channel.interpretation !== "skip_not_evidence" &&
      channel.interpretation !== "unknown",
  );
}

/**
 * Derive tentative repeated reasoning-pattern hypotheses from stored traces.
 *
 * Threshold: at least 3 independent traces, at least 2 sessions, and at least
 * 2 distinct contexts. Each trace links an observable action to an outcome.
 * A single response can shape its immediate next activity but never reaches
 * this threshold on its own.
 */
export function deriveRepeatedPatterns(
  observations: ActivityObservation[],
  now: string = new Date().toISOString(),
): RepeatedPatternHypothesis[] {
  const groups = new Map<string, ActivityObservation[]>();
  for (const observation of observations) {
    if (!usableTrace(observation)) continue;
    const list = groups.get(observation.patternKey) ?? [];
    list.push(observation);
    groups.set(observation.patternKey, list);
  }

  const patterns: RepeatedPatternHypothesis[] = [];
  for (const [patternKey, group] of groups) {
    const traceIds = [...new Set(group.map((entry) => entry.id))];
    const sessionIds = [...new Set(group.map((entry) => entry.sessionId))].sort();
    const contexts = [...new Set(group.map((entry) => entry.context))].sort();
    if (traceIds.length < 3 || sessionIds.length < 2 || contexts.length < 2) continue;
    const conceptIds = [...new Set(group.flatMap((entry) => entry.conceptIds))].sort();
    const confidence = round2(Math.min(0.62, 0.38 + 0.03 * traceIds.length));
    patterns.push({
      version: ACTIVITY_EVIDENCE_VERSION,
      id: `arp_${hash(`${patternKey}:${traceIds.sort().join(",")}`)}`,
      kind: "repeated_reasoning_pattern",
      patternKey,
      summary: `${traceIds.length} traces across ${sessionIds.length} sessions and ${contexts.length} contexts linked actions in "${patternKey}" to an outcome. Review before it can influence a recommendation.`,
      confidence,
      traceIds,
      sessionIds,
      contexts,
      conceptIds,
      threshold: "3 independent traces across 2 sessions and 2 contexts",
      review: "unreviewed",
      derivedAt: now,
    });
  }
  return patterns.sort((a, b) => b.confidence - a.confidence || a.id.localeCompare(b.id));
}

/** Recompute preferences strictly from explicit learner choices. */
export function deriveActivityPreferences(
  observations: ActivityObservation[],
): ActivityPreferenceRecord[] {
  const groups = new Map<
    string,
    { key: ActivityPreferenceRecord["key"]; value: string; traceIds: Set<string>; last: string }
  >();
  for (const observation of observations) {
    if (!observation.preference) continue;
    const explicit = observation.channels.some(
      (channel) =>
        channel.channel === "preference" && channel.interpretation === "explicit",
    );
    if (!explicit) continue;
    const key = `${observation.preference.key}:${observation.preference.value}`;
    const group = groups.get(key) ?? {
      key: observation.preference.key,
      value: observation.preference.value,
      traceIds: new Set<string>(),
      last: observation.occurredAt,
    };
    group.traceIds.add(observation.id);
    if (observation.occurredAt > group.last) group.last = observation.occurredAt;
    groups.set(key, group);
  }
  const records: ActivityPreferenceRecord[] = [];
  for (const group of groups.values()) {
    const count = group.traceIds.size;
    records.push({
      key: group.key,
      value: group.value,
      source: count >= 2 ? "repeated_choice" : "explicit_choice",
      choiceCount: count,
      lastChosenAt: group.last,
      traceIds: [...group.traceIds].sort(),
    });
  }
  return records.sort(
    (a, b) => a.key.localeCompare(b.key) || b.choiceCount - a.choiceCount || a.value.localeCompare(b.value),
  );
}

/** Attach saved reviews, dropping reviews whose evidence no longer supports a pattern. */
export function attachPatternReviews(
  patterns: RepeatedPatternHypothesis[],
  preferences: Pick<ActivityPreferences, "patternReviews">,
): RepeatedPatternHypothesis[] {
  const byId = new Map(preferences.patternReviews.map((entry) => [entry.patternId, entry]));
  return patterns.map((pattern) => {
    const review = byId.get(pattern.id);
    if (!review) return pattern;
    return {
      ...pattern,
      review: review.review,
      ...(review.note ? { reviewNote: review.note } : {}),
    };
  });
}

/** Prune saved reviews that point at a hypothesis which no longer meets threshold. */
export function prunePatternReviews(
  patterns: RepeatedPatternHypothesis[],
  preferences: ActivityPreferences,
): ActivityPreferences {
  const active = new Set(patterns.map((pattern) => pattern.id));
  const kept = preferences.patternReviews.filter((entry) => active.has(entry.patternId));
  if (kept.length === preferences.patternReviews.length) return preferences;
  return { ...preferences, patternReviews: kept };
}

export interface AttentionInput {
  engagement?: EngagementState;
  /** Explicit signals or identified plausible causes; never clicks/time alone. */
  causes?: string[];
  recentInvitationFamilies?: string[];
  candidateInvitations?: Array<{ family: string; invitation: string; payoff: string }>;
}

export type AttentionMove =
  | { kind: "continue"; reason: string }
  | { kind: "quiet_bridge"; reason: string }
  | { kind: "light_steering_choice"; reason: string }
  | { kind: "ask_cause"; question: string; reason: string }
  | { kind: "purposeful_invitation"; family: string; invitation: string; payoff: string; reason: string }
  | { kind: "repair" | "format_switch" | "pause"; reason: string };

/**
 * Select one attention move at a natural boundary. Engagement defaults to
 * unknown and is never inferred from click count, speed, or time.
 */
export function selectAttentionMove(input: AttentionInput = {}): AttentionMove {
  const engagement = input.engagement ?? "unknown";
  const recent = new Set(input.recentInvitationFamilies ?? []);
  const candidate = input.candidateInvitations?.find((entry) => !recent.has(entry.family));

  if (engagement === "strong") {
    return { kind: "quiet_bridge", reason: "Strong explicit engagement: no extra invitation, only a quiet bridge." };
  }
  if (engagement === "unclear") {
    return { kind: "light_steering_choice", reason: "Engagement is unclear: continue the flow or offer one light steering choice." };
  }
  if (engagement === "unknown") {
    return { kind: "continue", reason: "Engagement is unknown by default: keep the current flow without adding stimulation." };
  }

  const causes = (input.causes ?? []).map((cause) => cause.toLowerCase());
  if (causes.length === 0) {
    return {
      kind: "ask_cause",
      question: "What would make this easier right now: a smaller step, a different example, a change of format, or a pause?",
      reason: "Low engagement needs a plausible cause before any invitation; do not escalate stimulation.",
    };
  }
  if (causes.some((cause) => cause.includes("confus") || cause.includes("unclear") || cause.includes("hard"))) {
    return { kind: "repair", reason: "The likely cause is confusion: repair the current idea once." };
  }
  if (causes.some((cause) => cause.includes("format") || cause.includes("read") || cause.includes("visual") || cause.includes("access"))) {
    return { kind: "format_switch", reason: "The likely cause is a format or access mismatch: offer the equivalent format." };
  }
  if (causes.some((cause) => cause.includes("tired") || cause.includes("fatigue") || cause.includes("interrupt") || cause.includes("pause"))) {
    return { kind: "pause", reason: "The likely cause is fatigue or interruption: offer a pause." };
  }
  if (candidate) {
    return {
      kind: "purposeful_invitation",
      family: candidate.family,
      invitation: candidate.invitation,
      payoff: candidate.payoff,
      reason: "A plausible low-engagement cause is identified and the invitation family has not been used recently.",
    };
  }
  return { kind: "continue", reason: "No suitable invitation is available; continue the current flow." };
}

export interface RecommendationInput {
  topicConceptIds: string[];
  currentSessionId: string;
  hypotheses: RepeatedPatternHypothesis[];
  currentObservations: ActivityObservation[];
  preferences?: ActivityPreferenceRecord[];
}

export interface ActivityRecommendation {
  /** Only confirmed, topic-relevant patterns with current-topic evidence reach this. */
  applied: RepeatedPatternHypothesis[];
  /** Unreviewed/corrected patterns are offered only as optional review or practice cues. */
  optionalCues: RepeatedPatternHypothesis[];
  presentation: ActivityPreferenceRecord | null;
  rationale: string;
}

/**
 * Recommend presentation/next-move context without mutating or advancing any
 * route. A confirmed pattern softly informs only when the current topic has
 * relevant evidence; an unreviewed pattern is only an optional cue.
 */
export function recommendActivity(input: RecommendationInput): ActivityRecommendation {
  const topic = new Set(input.topicConceptIds);
  const relevant = (pattern: RepeatedPatternHypothesis) =>
    pattern.conceptIds.some((id) => topic.has(id)) &&
    input.currentObservations.some(
      (observation) =>
        observation.patternKey === pattern.patternKey &&
        observation.conceptIds.some((id) => topic.has(id)),
    );

  const applied: RepeatedPatternHypothesis[] = [];
  const optionalCues: RepeatedPatternHypothesis[] = [];
  for (const pattern of input.hypotheses) {
    if (!relevant(pattern)) continue;
    if (pattern.review === "confirmed") applied.push(pattern);
    else if (pattern.review === "unreviewed" || pattern.review === "corrected") optionalCues.push(pattern);
  }

  const presentation =
    input.preferences?.find((entry) => entry.source === "explicit_choice" || entry.source === "repeated_choice") ??
    null;
  const rationale =
    applied.length > 0
      ? `A reviewed pattern (${applied[0]!.patternKey}) is relevant to this topic and supported by current evidence.`
      : presentation
        ? `Using the learner's explicit ${presentation.key} preference (${presentation.value}).`
        : "No pattern or preference applies; keep the standard next move.";
  return { applied, optionalCues, presentation, rationale };
}

export interface NewObservationInput {
  activityId: string;
  adapterId: string;
  sessionId: string;
  context: ActivityObservation["context"];
  role: ActivityObservation["role"];
  pattern: ActivityObservation["pattern"];
  topic: string;
  conceptIds: string[];
  relationship: string;
  patternKey: string;
  occurredAt: string;
  trace: ActivityTrace;
  channels: Array<{
    channel: EvidenceChannel;
    interpretation: EvidenceInterpretation;
    summary: string;
    conceptIds?: string[];
    sourceRefs?: SourceRef[];
    confidence?: number;
  }>;
  sourceRefs: SourceRef[];
  id: string;
  firstResponse?: string;
  correctedFrom?: string;
  statedIntent?: string;
  preference?: ActivityObservation["preference"];
  extension?: ActivityObservation["extension"];
}

export function buildActivityObservation(input: NewObservationInput): ActivityObservation {
  return {
    version: ACTIVITY_EVIDENCE_VERSION,
    id: input.id,
    activityId: input.activityId,
    adapterId: input.adapterId,
    sessionId: input.sessionId,
    context: input.context,
    role: input.role,
    pattern: input.pattern,
    topic: input.topic,
    conceptIds: input.conceptIds,
    relationship: input.relationship,
    patternKey: input.patternKey,
    occurredAt: input.occurredAt,
    trace: input.trace,
    channels: input.channels.map((channel) => ({
      channel: channel.channel,
      interpretation: channel.interpretation,
      summary: channel.summary,
      conceptIds: channel.conceptIds ?? input.conceptIds,
      sourceRefs: channel.sourceRefs ?? input.sourceRefs,
      ...(channel.confidence !== undefined ? { confidence: channel.confidence } : {}),
    })),
    sourceRefs: input.sourceRefs,
    ...(input.firstResponse ? { firstResponse: input.firstResponse } : {}),
    ...(input.correctedFrom ? { correctedFrom: input.correctedFrom } : {}),
    ...(input.statedIntent ? { statedIntent: input.statedIntent } : {}),
    ...(input.preference ? { preference: input.preference } : {}),
    ...(input.extension ? { extension: input.extension } : {}),
  };
}

/** A correction keeps the first response and records why the learner revised it. */
export function correctObservation(
  observation: ActivityObservation,
  correction: { note: string; at: string; correctedFrom?: string },
): ActivityObservation {
  return {
    ...observation,
    correctedFrom: correction.correctedFrom ?? observation.trace.action,
    learnerCorrection: { note: correction.note.slice(0, 600), at: correction.at },
    channels: observation.channels.map((channel) =>
      channel.channel === "inferred_intent"
        ? {
            ...channel,
            interpretation: "tentative" as const,
            summary: `Learner corrected the interpretation: ${correction.note.slice(0, 300)}`,
          }
        : channel,
    ),
  };
}
