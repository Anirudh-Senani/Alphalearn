import type { OpportunityHandoff, OpportunityState } from "@/lib/activity/opportunity-cost";
import type { ARTIFACT_FAILURE_COPY } from "@/lib/domain/handoff";

export interface OpportunityCostEvidenceChannelView {
  channel: string;
  interpretation: string;
  summary: string;
}

export interface OpportunityCostEvidenceRow {
  id: string;
  at: string;
  actionKey: string;
  action: string;
  consequence: string;
  outcome: string;
  firstResponse: string | null;
  correctedFrom: string | null;
  statedIntent: string | null;
  channels: OpportunityCostEvidenceChannelView[];
}

export interface OpportunityCostRepairView {
  status: "available";
  sessionId: string;
  nodeId: string;
  activityId: string;
  adapterId: string;
  role: string;
  pattern: string;
  target: {
    topic: string;
    conceptId: string;
    conceptLabel: string;
    relationship: string;
    context: "lesson";
    acceptedPhase: "learn";
    gate: "lesson_clear";
  };
  purpose: { goal: string; move: string; whyThisMove: string };
  attention: { kind: string; reason: string };
  initialState: OpportunityState;
  handoff: OpportunityHandoff;
  evidence: OpportunityCostEvidenceRow[];
  latestObservationId: string | null;
  fresh: boolean;
  fullExplanation: string;
  sourceNote: string;
  provenance: {
    sourceRefs: Array<{ kind: string; id: string }>;
    claims: Array<{ id: string; text: string; kind: string; grounded: boolean }>;
  };
  accessibility: {
    textEquivalent: string;
    keyboard: string[];
    stateAnnouncements: string[];
  };
}

export interface OpportunityCostFailedView {
  status: "failed";
  activityId: string;
  copy: typeof ARTIFACT_FAILURE_COPY;
}

export type OpportunityCostLoad = OpportunityCostRepairView | OpportunityCostFailedView;

export interface OpportunityCostActionSuccess {
  status: "ok";
  state: OpportunityState;
  handoff: OpportunityHandoff;
  evidence: OpportunityCostEvidenceRow[];
  observation: OpportunityCostEvidenceRow | null;
  observationId: string | null;
  fresh: boolean;
  attention: { kind: string; reason: string };
}

export interface OpportunityCostActionFailure {
  status: "error";
  message: string;
  failure?: boolean;
}

export type OpportunityCostActionResult =
  | OpportunityCostActionSuccess
  | OpportunityCostActionFailure;
