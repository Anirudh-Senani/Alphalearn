import "server-only";

import { createHash } from "node:crypto";

import {
  buildActivityObservation,
  selectAttentionMove,
} from "@/lib/activity/derive";
import {
  INITIAL_OPPORTUNITY_STATE,
  buildOpportunityCostActivity,
  describeOpportunityActionKey,
  opportunityActionEnvelopeId,
  opportunityActionKey,
  opportunityBranchIdForState,
  opportunityCostHandoff,
  opportunityPlacementFirstResponse,
  opportunityReducer,
  parseOpportunityActionKey,
  type OpportunityCaseId,
  type OpportunityDestination,
  type OpportunityEvidenceAction,
  type OpportunityHandoff,
  type OpportunityState,
} from "@/lib/activity/opportunity-cost";
import { opportunityCostEntryForNode } from "@/lib/activity/opportunity-cost-entry";
import type {
  ActivityEnvelope,
  ActivityObservation,
  BranchEvidence,
} from "@/lib/activity/schemas";
import type {
  OpportunityCostActionResult,
  OpportunityCostEvidenceRow,
  OpportunityCostFailedView,
  OpportunityCostLoad,
  OpportunityCostRepairView,
} from "@/lib/activity/opportunity-cost-view";
import { verifyActivityEnvelope } from "@/lib/activity/verify";
import { readDiagnostic } from "@/lib/diagnostic/state";
import { ARTIFACT_FAILURE_COPY } from "@/lib/domain/handoff";
import type { Scope } from "@/lib/domain/schemas";
import { findAcceptedScope } from "@/lib/domain/scope-events";
import { readLesson } from "@/lib/lesson/state";
import { latestPath } from "@/lib/path/state";
import { logActivityFailure, recordActivityObservation } from "@/lib/server/activity";
import { getActivityStore, getSessionStore } from "@/lib/server/store";

const ADAPTER_ID = "opportunity_cost_marker";
const ACTIVITY_ID = "act_opportunity_cost_slice";

export type {
  OpportunityCostActionFailure,
  OpportunityCostActionResult,
  OpportunityCostActionSuccess,
  OpportunityCostEvidenceChannelView,
  OpportunityCostEvidenceRow,
  OpportunityCostFailedView,
  OpportunityCostLoad,
  OpportunityCostRepairView,
} from "@/lib/activity/opportunity-cost-view";

export interface OpportunityCostOptions {
  /** Test seam for verifying failure behavior without authoring production failures. */
  buildEnvelope?: typeof buildOpportunityCostActivity;
}

function hash(value: string): string {
  return createHash("sha256").update(value).digest("hex").slice(0, 16);
}

function patternKeyFor(conceptId: string): string {
  return `opportunity_cost_marker:${conceptId}`;
}

function observationActions(observations: ActivityObservation[]): OpportunityEvidenceAction[] {
  const actions: OpportunityEvidenceAction[] = [];
  for (const observation of observations) {
    const parsed = parseOpportunityActionKey(observation.trace.action);
    if (parsed) actions.push(parsed);
  }
  return actions;
}

function replayState(actions: OpportunityEvidenceAction[]): OpportunityState {
  return actions.reduce(
    (state, action) => opportunityReducer(state, action),
    INITIAL_OPPORTUNITY_STATE,
  );
}

function evidenceRow(observation: ActivityObservation): OpportunityCostEvidenceRow {
  return {
    id: observation.id,
    at: observation.occurredAt,
    actionKey: observation.trace.action,
    action: describeOpportunityActionKey(observation.trace.action),
    consequence: observation.trace.consequence,
    outcome: observation.trace.outcome,
    firstResponse: observation.firstResponse ?? null,
    correctedFrom: observation.correctedFrom ?? null,
    statedIntent: observation.statedIntent ?? null,
    channels: observation.channels.map((channel) => ({
      channel: channel.channel,
      interpretation: channel.interpretation,
      summary: channel.summary,
    })),
  };
}

function branchEvidence(
  branch: ActivityEnvelope["branches"][number] | undefined,
): Array<{
  channel: BranchEvidence["channel"];
  interpretation: BranchEvidence["interpretation"];
  summary: string;
  conceptIds: string[];
  sourceRefs: BranchEvidence["sourceRefs"];
}> {
  if (!branch) return [];
  return branch.evidence.map((entry) => ({
    channel: entry.channel,
    interpretation: entry.interpretation,
    summary: entry.summary,
    conceptIds: entry.conceptIds,
    sourceRefs: entry.sourceRefs,
  }));
}

function attentionView() {
  const attention = selectAttentionMove({ engagement: "unknown" });
  return { kind: attention.kind, reason: attention.reason };
}

function buildRepairView(input: {
  sessionId: string;
  nodeId: string;
  envelope: ActivityEnvelope;
  state: OpportunityState;
  observations: ActivityObservation[];
  fresh: boolean;
}): OpportunityCostRepairView {
  const { envelope, state, observations, fresh } = input;
  const handoff = opportunityCostHandoff(state, envelope);
  return {
    status: "available",
    sessionId: input.sessionId,
    nodeId: input.nodeId,
    activityId: envelope.id,
    adapterId: envelope.adapterId,
    role: envelope.role,
    pattern: envelope.pattern,
    target: {
      topic: envelope.target.topic,
      conceptId: envelope.target.conceptIds[0]!,
      conceptLabel: envelope.target.conceptLabel,
      relationship: envelope.target.relationship,
      context: "lesson",
      acceptedPhase: "learn",
      gate: "lesson_clear",
    },
    purpose: { ...envelope.purpose },
    attention: attentionView(),
    initialState: state,
    handoff,
    evidence: observations.map(evidenceRow),
    latestObservationId: fresh ? null : (observations.at(-1)?.id ?? null),
    fresh,
    fullExplanation:
      "Opportunity cost is the value of the best alternative you give up when making a choice. Here, the hour (or budget) can be used once, so the other use is the alternative to inspect. Which personal choice is best can still depend on what you value more.",
    sourceNote:
      "Concept: opportunity cost is the value of the next-best alternative forgone. The scenario details are illustrative.",
    provenance: {
      sourceRefs: envelope.provenance.sourceRefs.map((entry) => ({ ...entry })),
      claims: envelope.provenance.claims.map((claim) => ({
        id: claim.id,
        text: claim.text,
        kind: claim.kind,
        grounded: claim.grounded,
      })),
    },
    accessibility: {
      textEquivalent: envelope.accessibility.textEquivalent,
      keyboard: [...envelope.accessibility.keyboard],
      stateAnnouncements: [...envelope.accessibility.stateAnnouncements],
    },
  };
}

function failedView(activityId: string): OpportunityCostFailedView {
  return { status: "failed", activityId, copy: ARTIFACT_FAILURE_COPY };
}

async function verifiedEnvelope(
  input: Parameters<typeof opportunityCostEntryForNode>[0],
  sessionId: string,
  options: OpportunityCostOptions,
): Promise<
  | { ok: true; entry: NonNullable<ReturnType<typeof opportunityCostEntryForNode>>; envelope: ActivityEnvelope }
  | { ok: false; activityId: string }
  | null
> {
  const entry = opportunityCostEntryForNode(input);
  if (!entry) return null;
  let envelope: ActivityEnvelope;
  try {
    const build = options.buildEnvelope ?? buildOpportunityCostActivity;
    envelope = build(entry);
  } catch (error) {
    await logActivityFailure(sessionId, ACTIVITY_ID, [
      error instanceof Error ? error.message : "The activity envelope could not be built.",
    ]);
    return { ok: false, activityId: ACTIVITY_ID };
  }
  const verified = verifyActivityEnvelope(envelope);
  if (!verified.ok || !verified.envelope) {
    await logActivityFailure(sessionId, envelope.id, verified.failures);
    return { ok: false, activityId: envelope.id };
  }
  return { ok: true, entry, envelope: verified.envelope };
}

export async function loadOpportunityCostRepair(
  sessionId: string,
  nodeId: string,
  options: OpportunityCostOptions = {},
): Promise<OpportunityCostLoad | null> {
  const store = getSessionStore();
  const session = await store.getSession(sessionId).catch(() => null);
  if (!session || session.phase !== "learn") return null;
  const events = await store.readEvents(sessionId);
  const path = latestPath(events);
  const node = path?.nodes.find((entry) => entry.id === nodeId);
  if (!node) return null;
  const record = readLesson(events, nodeId);
  if (!record.lesson) return null;
  const scope = readDiagnostic(events).scope ?? findAcceptedScope(events);
  const resolved = await verifiedEnvelope(
    { session, scope, node, lesson: record.lesson },
    sessionId,
    options,
  );
  if (!resolved) return null;
  if (!resolved.ok) return failedView(resolved.activityId);

  const fresh = session.memoryPolicy.mode === "fresh";
  const observations = fresh
    ? []
    : (await getActivityStore().readObservations()).filter(
        (entry) =>
          entry.sessionId === sessionId &&
          entry.adapterId === ADAPTER_ID &&
          entry.patternKey === patternKeyFor(resolved.entry.conceptId),
      );
  const state = replayState(observationActions(observations));
  return buildRepairView({
    sessionId,
    nodeId,
    envelope: resolved.envelope,
    state,
    observations,
    fresh,
  });
}

function statedIntentFor(action: OpportunityEvidenceAction): string | undefined {
  switch (action.type) {
    case "change_first_answer":
      return "Change my first answer";
    case "not_sure":
      return "Not sure yet — show a small preview";
    case "try_other_choice":
      return `Try the other hour choice: ${action.choice === "maya" ? "meet Maya" : "paid design task"}`;
    case "next_case":
      return `Try case: ${action.caseId}`;
    case "choose_use":
    case "place_marker":
      return undefined;
  }
}

function outcomeFor(action: OpportunityEvidenceAction, state: OpportunityState): string {
  switch (action.type) {
    case "choose_use":
      return "chosen";
    case "not_sure":
      return "skipped";
    case "change_first_answer":
      return "corrected";
    case "try_other_choice":
      return "changed";
    case "next_case":
      return "new_case";
    case "place_marker":
      return state.marker === "alternative" ? "correct" : "incorrect";
  }
}

export async function recordOpportunityCostAction(input: {
  sessionId: string;
  nodeId: string;
  action: OpportunityEvidenceAction;
  /** Used only for fresh-start sessions, which never read or write learner memory. */
  priorActions?: OpportunityEvidenceAction[];
  options?: OpportunityCostOptions;
}): Promise<OpportunityCostActionResult> {
  const options = input.options ?? {};
  const store = getSessionStore();
  const session = await store.getSession(input.sessionId).catch(() => null);
  if (!session || session.phase !== "learn") {
    return { status: "error", message: "The session is not at a lesson step." };
  }
  const events = await store.readEvents(input.sessionId);
  const path = latestPath(events);
  const node = path?.nodes.find((entry) => entry.id === input.nodeId);
  const record = readLesson(events, input.nodeId);
  if (!node || !record.lesson) {
    return { status: "error", message: "That lesson step is not available." };
  }
  const scope = readDiagnostic(events).scope ?? findAcceptedScope(events);
  const resolved = await verifiedEnvelope(
    { session, scope, node, lesson: record.lesson },
    input.sessionId,
    options,
  );
  if (!resolved) {
    return {
      status: "error",
      message: "This lesson does not use the opportunity-cost activity. Lesson checks are unchanged.",
    };
  }
  if (!resolved.ok) {
    return { status: "error", message: ARTIFACT_FAILURE_COPY, failure: true };
  }
  const { entry, envelope } = resolved;

  const advertised = envelope.response.actions.find(
    (action) => action.id === opportunityActionEnvelopeId(input.action),
  );
  if (!advertised) {
    return { status: "error", message: "That activity action is not available." };
  }
  const actionKey = opportunityActionKey(input.action);
  if (!parseOpportunityActionKey(actionKey)) {
    return { status: "error", message: "That activity action could not be read." };
  }

  const fresh = session.memoryPolicy.mode === "fresh";
  const scopedExisting = fresh
    ? []
    : (await getActivityStore().readObservations()).filter(
        (observation) =>
          observation.sessionId === input.sessionId &&
          observation.adapterId === ADAPTER_ID &&
          observation.patternKey === patternKeyFor(entry.conceptId),
      );
  const priorActions = fresh
    ? (input.priorActions ?? []).filter((action) => parseOpportunityActionKey(opportunityActionKey(action)))
    : observationActions(scopedExisting);
  const currentState = replayState(priorActions);
  const nextState = opportunityReducer(currentState, input.action);
  if (nextState === currentState) {
    const observations = scopedExisting;
    return {
      status: "ok",
      state: currentState,
      handoff: opportunityCostHandoff(currentState, envelope),
      evidence: observations.map(evidenceRow),
      observation: null,
      observationId: null,
      fresh,
      attention: attentionView(),
    };
  }

  const branchId = opportunityBranchIdForState(nextState);
  const branch = envelope.branches.find((entryBranch) => entryBranch.id === branchId);
  if (!branch) {
    await logActivityFailure(input.sessionId, envelope.id, [
      `No verified branch matched action "${actionKey}".`,
    ]);
    return { status: "error", message: ARTIFACT_FAILURE_COPY, failure: true };
  }

  const sequence = scopedExisting.length + 1;
  const observationId = `eva_${hash(
    `${input.sessionId}:${input.nodeId}:${envelope.id}:${sequence}:${actionKey}`,
  )}`;
  const caseFirstMarker = nextState.firstAnswerByCase[nextState.caseId];
  const firstResponse =
    scopedExisting.find((observation) => observation.firstResponse)?.firstResponse ??
    (input.action.type === "place_marker"
      ? opportunityPlacementFirstResponse(
          nextState,
          nextState.caseId,
          caseFirstMarker ?? input.action.marker,
        )
      : undefined);
  const correctedFrom =
    input.action.type === "change_first_answer"
      ? (currentState.marker ?? undefined)
      : input.action.type === "place_marker" &&
          currentState.marker !== null &&
          currentState.marker !== input.action.marker
        ? currentState.marker
        : undefined;
  const statedIntent = statedIntentFor(input.action);
  const observation = buildActivityObservation({
    id: observationId,
    activityId: envelope.id,
    adapterId: envelope.adapterId,
    sessionId: input.sessionId,
    context: "lesson",
    role: envelope.role,
    pattern: envelope.pattern,
    topic: envelope.target.topic,
    conceptIds: envelope.target.conceptIds,
    relationship: envelope.target.relationship,
    patternKey: patternKeyFor(entry.conceptId),
    occurredAt: new Date().toISOString(),
    trace: {
      action: actionKey,
      consequence: branch.consequence,
      outcome: outcomeFor(input.action, nextState),
    },
    channels: branchEvidence(branch),
    sourceRefs: envelope.provenance.sourceRefs,
    ...(firstResponse ? { firstResponse } : {}),
    ...(correctedFrom ? { correctedFrom } : {}),
    ...(statedIntent ? { statedIntent } : {}),
  });
  if (!fresh) await recordActivityObservation(observation);
  const observations = fresh ? [] : [...scopedExisting, observation];
  const row = evidenceRow(observation);
  return {
    status: "ok",
    state: nextState,
    handoff: opportunityCostHandoff(nextState, envelope),
    evidence: fresh ? [row] : observations.map(evidenceRow),
    observation: row,
    observationId: fresh ? null : observation.id,
    fresh,
    attention: attentionView(),
  };
}

export function opportunityCostEntryMatches(input: {
  session: Parameters<typeof opportunityCostEntryForNode>[0]["session"];
  scope: Scope | null;
  node: Parameters<typeof opportunityCostEntryForNode>[0]["node"];
  lesson: Parameters<typeof opportunityCostEntryForNode>[0]["lesson"];
}): boolean {
  return opportunityCostEntryForNode(input) !== null;
}

/** Re-export shared types used by actions without importing the runtime module there. */
export type { OpportunityCaseId, OpportunityDestination };
