import "server-only";

import { createHash } from "node:crypto";

import { buildOrientationActivity, buildResponseCheckActivity } from "@/lib/activity/adapters";
import {
  attachPatternReviews,
  buildActivityObservation,
  correctObservation,
  deriveActivityPreferences,
  deriveRepeatedPatterns,
  prunePatternReviews,
  selectAttentionMove,
} from "@/lib/activity/derive";
import type {
  ActivityObservation,
  ActivityPatternReview,
  ActivityPreferences,
  RepeatedPatternHypothesis,
} from "@/lib/activity/schemas";
import { ActivityObservationSchema } from "@/lib/activity/schemas";
import { verifyActivityEnvelope } from "@/lib/activity/verify";
import { readDiagnostic } from "@/lib/diagnostic/state";
import type {
  AssessmentItem,
  Attempt,
  LessonCheck,
  PathNode,
  Scope,
  SessionEvent,
} from "@/lib/domain/schemas";
import { latestPath } from "@/lib/path/state";
import { getActivityStore, getSessionStore } from "@/lib/server/store";

export interface ActivitySnapshot {
  observations: ActivityObservation[];
  patterns: RepeatedPatternHypothesis[];
  preferences: ActivityPreferences;
  patternReviews: ActivityPatternReview[];
  attention: ReturnType<typeof selectAttentionMove>;
}

function hash(value: string): string {
  return createHash("sha256").update(value).digest("hex").slice(0, 16);
}

function serializeAnswer(answer: Attempt["answer"]): string {
  switch (answer.kind) {
    case "mcq":
      return `Option ${answer.optionId}`;
    case "numeric":
      return String(answer.value);
    case "written":
      return answer.text.slice(0, 600);
    case "matching":
      return JSON.stringify(answer.pairs).slice(0, 600);
    case "unanswered":
      return "Unanswered";
  }
}

function channelsFromBranch(branch: {
  evidence: Array<{
    channel: ActivityObservation["channels"][number]["channel"];
    interpretation: ActivityObservation["channels"][number]["interpretation"];
    summary: string;
    conceptIds: string[];
    sourceRefs: ActivityObservation["sourceRefs"];
  }>;
}): ActivityObservation["channels"] {
  return branch.evidence.map((entry) => ({
    channel: entry.channel,
    interpretation: entry.interpretation,
    summary: entry.summary,
    conceptIds: entry.conceptIds,
    sourceRefs: entry.sourceRefs,
  }));
}

/** Load the derived activity evidence view, recomputing patterns and pruning stale reviews. */
export async function loadActivitySnapshot(): Promise<ActivitySnapshot> {
  const store = getActivityStore();
  const observations = await store.readObservations();
  const derivedPatterns = deriveRepeatedPatterns(observations);
  const storedPreferences = await store.readPreferences();
  const patterns = attachPatternReviews(derivedPatterns, storedPreferences);
  const pruned = prunePatternReviews(patterns, storedPreferences);
  const derivedPreferences = deriveActivityPreferences(observations);
  const next: ActivityPreferences = {
    ...pruned,
    preferences: derivedPreferences,
  };
  const changed =
    JSON.stringify(pruned.patternReviews) !== JSON.stringify(storedPreferences.patternReviews) ||
    JSON.stringify(next.preferences) !== JSON.stringify(storedPreferences.preferences);
  if (changed) await store.writePreferences(next);
  return {
    observations,
    patterns,
    preferences: pruned,
    patternReviews: pruned.patternReviews,
    attention: selectAttentionMove({ engagement: "unknown" }),
  };
}

export async function recordActivityObservation(
  observation: ActivityObservation,
): Promise<ActivityObservation> {
  const session = await getSessionStore()
    .getSession(observation.sessionId)
    .catch(() => null);
  // Fresh-start sessions neither read nor write learner memory (loop.md §11).
  if (session?.memoryPolicy.mode === "fresh") {
    return ActivityObservationSchema.parse(observation);
  }
  const saved = await getActivityStore().appendObservation(observation);
  await loadActivitySnapshot();
  return saved;
}

/** Remove one session's evidence and recompute derived patterns/preferences. */
export async function removeSessionActivity(sessionId: string): Promise<void> {
  await getActivityStore().deleteSessionObservations(sessionId);
  await loadActivitySnapshot();
}

export async function correctActivityObservation(
  observationId: string,
  note: string,
): Promise<ActivityObservation | null> {
  const trimmed = note.replace(/\s+/g, " ").trim().slice(0, 600);
  if (!trimmed) return null;
  const store = getActivityStore();
  const updated = await store.replaceObservation(observationId, (observation) =>
    correctObservation(observation, {
      note: trimmed,
      at: new Date().toISOString(),
      correctedFrom: observation.correctedFrom ?? observation.trace.action,
    }),
  );
  if (updated) await loadActivitySnapshot();
  return updated;
}

export async function reviewActivityPattern(input: {
  patternId: string;
  review: ActivityPatternReview["review"];
  note?: string;
}): Promise<boolean> {
  const snapshot = await loadActivitySnapshot();
  if (!snapshot.patterns.some((pattern) => pattern.id === input.patternId)) return false;
  const store = getActivityStore();
  if (input.review === "unreviewed") {
    const current = await store.readPreferences();
    await store.writePreferences({
      ...current,
      patternReviews: current.patternReviews.filter((entry) => entry.patternId !== input.patternId),
      updatedAt: new Date().toISOString(),
    });
  } else {
    await store.setPatternReview(input.patternId, input.review, input.note);
  }
  await loadActivitySnapshot();
  return true;
}

// ---------------------------------------------------------------------------
// Orientation
// ---------------------------------------------------------------------------

export interface OrientationOptionView {
  id: string;
  label: string;
}

export interface OrientationView {
  sessionId: string;
  activityId: string;
  goal: string;
  prompt: string;
  options: OrientationOptionView[];
  skipActionId: string;
  skipLabel: string;
  textEquivalent: string;
  chosenOptionId: string | null;
  chosenLabel: string | null;
  skipped: boolean;
  feedback: string | null;
  routeReason: string | null;
  observationId: string | null;
  completed: boolean;
}

function buildOrientationView(input: {
  sessionId: string;
  scope: Scope;
  envelope: ReturnType<typeof buildOrientationActivity>;
  existing: ActivityObservation | undefined;
  persisted: boolean;
}): OrientationView {
  const { sessionId, scope, envelope, existing, persisted } = input;
  const options = envelope.response.actions
    .filter((action) => action.kind === "choose")
    .map((action) => ({ id: action.id, label: action.label }));
  const skipAction = envelope.response.actions.find((action) => action.kind === "skip");
  const branchFor = (id: string) =>
    envelope.branches.find((branch) => branch.when.actionIds.includes(id)) ?? envelope.branches.at(-1)!;
  const chosenBranch = existing ? branchFor(existing.trace.action) : null;
  const chosenOption = existing
    ? options.find((option) => option.id === existing.trace.action) ?? null
    : null;
  return {
    sessionId,
    activityId: envelope.id,
    goal: scope.goal,
    prompt:
      "Before the timed diagnostic, pick the one part of this goal that would make the first example feel familiar. This is optional, untimed, and only changes how the first example is framed.",
    options,
    skipActionId: skipAction?.id ?? "not_sure",
    skipLabel: skipAction?.label ?? "Not sure yet — go to the diagnostic",
    textEquivalent: envelope.accessibility.textEquivalent,
    chosenOptionId: chosenOption?.id ?? null,
    chosenLabel: chosenOption?.label ?? null,
    skipped: existing?.trace.outcome === "skipped",
    feedback: chosenBranch?.feedback ?? null,
    routeReason: chosenBranch?.routeReason ?? null,
    observationId: persisted ? existing?.id ?? null : null,
    completed: existing !== undefined,
  };
}

export async function loadOrientation(sessionId: string): Promise<OrientationView | null> {
  const store = getSessionStore();
  const session = await store.getSession(sessionId);
  if (!session || session.phase !== "diagnostic") return null;
  const events = await store.readEvents(sessionId);
  const record = readDiagnostic(events);
  if (record.started || !record.scope) return null;
  const scope = record.scope;
  const envelope = buildOrientationActivity({ sessionId, scope });
  const verified = verifyActivityEnvelope(envelope);
  if (!verified.ok) {
    await logActivityFailure(sessionId, envelope.id, verified.failures);
    return null;
  }
  // Fresh-start sessions never read or write learner memory.
  const fresh = session.memoryPolicy.mode === "fresh";
  let existing: ActivityObservation | undefined;
  if (!fresh) {
    const observations = await getActivityStore().readObservations();
    existing = observations
      .filter((entry) => entry.sessionId === sessionId && entry.adapterId === "orientation_probe")
      .sort((a, b) => a.occurredAt.localeCompare(b.occurredAt))
      .at(-1);
  }
  return buildOrientationView({ sessionId, scope, envelope, existing, persisted: !fresh });
}

export async function recordOrientationChoice(
  sessionId: string,
  actionId: string,
): Promise<OrientationView | null> {
  const store = getSessionStore();
  const session = await store.getSession(sessionId);
  if (!session || session.phase !== "diagnostic") return null;
  const events = await store.readEvents(sessionId);
  const record = readDiagnostic(events);
  if (record.started || !record.scope) return null;
  const scope = record.scope;
  const envelope = buildOrientationActivity({ sessionId, scope });
  const verified = verifyActivityEnvelope(envelope);
  if (!verified.ok) {
    const failure = new Error(
      `Orientation activity failed verification: ${verified.failures.join("; ")}`,
    );
    await logActivityFailure(sessionId, envelope.id, verified.failures);
    throw failure;
  }
  const action = envelope.response.actions.find((entry) => entry.id === actionId);
  if (!action) throw new Error("That orientation choice is not available.");
  const branch =
    envelope.branches.find((entry) => entry.when.actionIds.includes(action.id)) ??
    envelope.branches.at(-1);
  if (!branch) throw new Error("Orientation branch is missing.");
  const occurredAt = new Date().toISOString();
  const observation = buildActivityObservation({
    id: `eva_${hash(`${sessionId}:${envelope.id}:${action.id}`)}`,
    activityId: envelope.id,
    adapterId: envelope.adapterId,
    sessionId,
    context: "orientation",
    role: envelope.role,
    pattern: envelope.pattern,
    topic: envelope.target.topic,
    conceptIds: envelope.target.conceptIds,
    relationship: envelope.target.relationship,
    patternKey: `orientation:${action.id}`,
    occurredAt,
    trace: {
      action: action.id,
      consequence: branch.consequence,
      outcome: action.kind === "skip" ? "skipped" : "chosen",
    },
    channels: [
      ...channelsFromBranch(branch),
      ...(action.kind === "choose"
        ? [
            {
              channel: "preference" as const,
              interpretation: "explicit" as const,
              summary: `Learner explicitly chose the first-example focus "${action.label}".`,
              conceptIds: envelope.target.conceptIds,
              sourceRefs: envelope.provenance.sourceRefs,
            },
          ]
        : []),
    ],
    sourceRefs: envelope.provenance.sourceRefs,
    firstResponse: action.label,
    statedIntent: action.kind === "skip" ? undefined : action.label,
    preference:
      action.kind === "skip"
        ? undefined
        : {
            key: "presentation",
            value: action.id.slice(0, 80),
          },
  });
  await recordActivityObservation(observation);
  if (session.memoryPolicy.mode === "fresh") {
    return buildOrientationView({
      sessionId,
      scope,
      envelope,
      existing: observation,
      persisted: false,
    });
  }
  return loadOrientation(sessionId);
}

export async function logActivityFailure(
  sessionId: string,
  activityId: string,
  failures: string[],
): Promise<void> {
  const session = await getSessionStore()
    .getSession(sessionId)
    .catch(() => null);
  if (session?.memoryPolicy.mode === "fresh") {
    // Fresh-start sessions cannot write learner memory; keep the log server-visible.
    console.error(`Activity verified failed for fresh session ${sessionId} (${activityId}):`, failures);
    return;
  }
  await getActivityStore().appendFailure({
    at: new Date().toISOString(),
    sessionId,
    activityId,
    failures: [...failures],
  });
}

// ---------------------------------------------------------------------------
// Existing checks and games
// ---------------------------------------------------------------------------

export async function recordCheckActivity(input: {
  sessionId: string;
  node: PathNode;
  check: LessonCheck;
  attempt: Attempt;
  correct: boolean;
  misconception?: string | null;
}): Promise<ActivityObservation> {
  const context = input.node.kind === "optional" ? "quest" : "lesson";
  const envelope = buildResponseCheckActivity({
    item: input.check.item as AssessmentItem,
    context,
    role: input.correct ? "practice" : "repair",
    explanation: input.check.explanation,
    lessonRef: `${input.sessionId}:${input.node.id}`,
    patternKey: `response:${input.check.item.conceptIds.join("+")}:${input.check.item.capability}`,
  });
  if (!verifyActivityEnvelope(envelope).ok) {
    throw new Error("Response check activity failed verification.");
  }
  const answer = input.attempt.answer;
  const actionId =
    answer.kind === "mcq"
      ? answer.optionId
      : envelope.response.actions.find((action) => action.kind === "respond")?.id ?? "answer";
  const outcome = input.correct ? "correct" : "incorrect";
  const branch =
    envelope.branches.find(
      (entry) =>
        (entry.when.actionIds.includes(actionId) || entry.when.actionIds.includes("*")) &&
        (entry.when.outcome === outcome || entry.when.outcome === "any"),
    ) ?? envelope.branches.find((entry) => entry.when.outcome === outcome) ?? envelope.branches[0]!;
  const observation = buildActivityObservation({
    id: `eva_${hash(`${input.sessionId}:${envelope.id}:${input.attempt.id}`)}`,
    activityId: envelope.id,
    adapterId: envelope.adapterId,
    sessionId: input.sessionId,
    context,
    role: envelope.role,
    pattern: envelope.pattern,
    topic: envelope.target.topic,
    conceptIds: envelope.target.conceptIds,
    relationship: envelope.target.relationship,
    patternKey: `response:${input.check.item.conceptIds.join("+")}:${input.check.item.capability}`,
    occurredAt: input.attempt.submittedAt ?? new Date().toISOString(),
    trace: {
      action:
        answer.kind === "mcq"
          ? input.check.item.type === "mcq"
            ? input.check.item.options.find((option) => option.id === answer.optionId)?.label ?? actionId
            : actionId
          : actionId,
      consequence: branch.consequence,
      outcome,
    },
    channels: channelsFromBranch(branch),
    sourceRefs: envelope.provenance.sourceRefs,
    firstResponse: serializeAnswer(answer),
  });
  return recordActivityObservation(observation);
}

export async function recordGameActivity(input: {
  sessionId: string;
  context: "lesson" | "diagnostic" | "final" | "quest";
  nodeId?: string;
  gameKey: string;
  seed: number;
  outcome: string;
  trace: Array<{ turn: number; id: string; label: string }>;
  summary: string;
  events: SessionEvent[];
}): Promise<ActivityObservation | null> {
  const node = input.nodeId
    ? latestPath(input.events)?.nodes.find((entry) => entry.id === input.nodeId)
    : undefined;
  const conceptIds = node?.conceptId ? [node.conceptId] : ["cpt_lesson"];
  const conceptLabel = node?.label ?? "Decision game";
  const sourceRefs: ActivityObservation["sourceRefs"] = [
    ...conceptIds.map((id) => ({ kind: "concept" as const, id })),
    ...(node ? [{ kind: "lesson" as const, id: `${input.sessionId}:${node.id}` }] : []),
  ];
  const won = input.outcome === "won";
  const summary =
    input.summary.trim().slice(0, 600) ||
    (won ? "The action sequence met the game goal." : "The action sequence fell short of the game goal.");
  const observation = buildActivityObservation({
    id: `eva_${hash(
      `${input.sessionId}:${input.gameKey}:${input.seed}:${input.trace.map((entry) => entry.id).join(",")}`,
    )}`,
    activityId: `act_game_${input.gameKey.slice(0, 24)}`,
    adapterId: "decision_game",
    sessionId: input.sessionId,
    context: input.context,
    role: input.context === "diagnostic" ? "diagnose" : input.context === "final" ? "transfer" : "practice",
    pattern: "decision_simulation",
    topic: conceptLabel,
    conceptIds,
    relationship: node?.reason?.slice(0, 500) ?? "Decision sequence and its consequence in play.",
    patternKey: `game:${conceptIds.join("+")}`,
    occurredAt: new Date().toISOString(),
    trace: {
      action: input.trace.at(-1)?.label ?? input.trace.at(-1)?.id ?? "run",
      consequence: summary,
      outcome: won ? "correct" : input.outcome === "playing" ? "playing" : "incorrect",
    },
    channels: [
      {
        channel: "concept_trace",
        interpretation: won ? "supports" : "needs_condition",
        summary,
        conceptIds,
        sourceRefs,
      },
    ],
    sourceRefs,
    firstResponse: input.trace.map((entry) => entry.label || entry.id).join(" → ").slice(0, 600),
  });
  return recordActivityObservation(observation);
}
