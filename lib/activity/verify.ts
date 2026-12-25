import {
  ACTIVITY_CONTRACT_VERSION,
  ActivityEnvelopeSchema,
  type ActivityEnvelope,
  type ActivityContext,
  type ActivityGate,
} from "@/lib/activity/schemas";
import { adapterSupports, resolveActivityAdapter } from "@/lib/activity/registry";
import { ARTIFACT_FAILURE_COPY } from "@/lib/domain/handoff";

export interface ActivityAuditResult {
  ok: boolean;
  failures: string[];
  envelope: ActivityEnvelope | null;
}

export interface ActivityAuditOptions {
  blind?: boolean;
}

const REQUIRED_PHASE: Record<ActivityContext, ActivityEnvelope["target"]["acceptedPhase"]> = {
  orientation: "diagnostic",
  diagnostic: "diagnostic",
  lesson: "learn",
  final: "final",
  quest: "learn",
  report: "report",
  extension: null,
};

const REQUIRED_GATE: Record<ActivityContext, ActivityGate> = {
  orientation: "none",
  diagnostic: "diagnostic_placement",
  lesson: "lesson_clear",
  final: "final_pass",
  quest: "none",
  report: "none",
  extension: "none",
};

function textChecks(value: unknown, path: string, failures: string[]): void {
  if (typeof value === "string") {
    if (/<\s*\/?\s*(?:script|iframe|object|embed|link|base|meta)\b/i.test(value)) {
      failures.push(`${path} contains embedded active markup.`);
    }
    if (/\bjavascript\s*:/i.test(value)) {
      failures.push(`${path} uses a javascript: URL.`);
    }
    if (/\son[a-z]+\s*=/i.test(value)) {
      failures.push(`${path} contains an inline event handler.`);
    }
    return;
  }
  if (Array.isArray(value)) {
    value.forEach((entry, index) => textChecks(entry, `${path}[${index}]`, failures));
    return;
  }
  if (value && typeof value === "object") {
    for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
      if (["script", "html", "eval", "handler", "controlsHtml"].includes(key)) {
        failures.push(`${path}.${key} is not permitted in an activity envelope.`);
      }
      textChecks(entry, `${path}.${key}`, failures);
    }
  }
}

/**
 * Deterministic schema/security/policy audit for a declarative activity
 * envelope. It never runs model code; explain and game modules have their own
 * browser/module verifiers and must point at those results.
 */
export function auditActivityEnvelope(
  input: unknown,
  options: ActivityAuditOptions = {},
): ActivityAuditResult {
  const rawFailures: string[] = [];
  // Scan the raw payload before parsing so injected keys cannot be silently stripped.
  textChecks(input, "activity", rawFailures);
  const parsed = ActivityEnvelopeSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      failures: [
        ...new Set([
          ...rawFailures,
          ...parsed.error.issues.map(
            (issue) => `${issue.path.join(".") || "activity"}: ${issue.message}`,
          ),
        ]),
      ],
      envelope: null,
    };
  }
  const envelope = parsed.data;
  const failures: string[] = [...rawFailures];

  if (envelope.contractVersion !== ACTIVITY_CONTRACT_VERSION) {
    failures.push(`Unsupported activity contract version ${String(envelope.contractVersion)}.`);
  }

  const adapter = resolveActivityAdapter(envelope.adapterId);
  if (!adapter) {
    failures.push(`Adapter "${envelope.adapterId}" is not on the activity allow-list.`);
  } else {
    if (!adapterSupports(envelope.adapterId, envelope.role, envelope.pattern)) {
      failures.push(
        `Adapter "${envelope.adapterId}" does not allow role "${envelope.role}" with pattern "${envelope.pattern}".`,
      );
    }
    if (adapter.runtime !== envelope.runtimeRef.kind) {
      failures.push(
        `Adapter "${envelope.adapterId}" expects runtime "${adapter.runtime}", not "${envelope.runtimeRef.kind}".`,
      );
    }
  }

  textChecks(envelope, "activity", failures);

  const expectedPhase = REQUIRED_PHASE[envelope.target.context];
  if (envelope.target.acceptedPhase !== expectedPhase) {
    failures.push(
      `Context "${envelope.target.context}" must keep accepted phase ${String(expectedPhase)}; it cannot create or alter a phase.`,
    );
  }
  const expectedGate = REQUIRED_GATE[envelope.target.context];
  if (envelope.target.gate !== expectedGate) {
    failures.push(
      `Context "${envelope.target.context}" must use gate "${expectedGate}", not "${envelope.target.gate}".`,
    );
  }

  for (const branch of envelope.branches) {
    if (branch.nextMove.changesRequiredGate !== false || branch.nextMove.recommendationOnly !== true) {
      failures.push(`Branch "${branch.id}" tries to own progression or a required gate.`);
    }
    if (branch.evidence.length === 0) {
      failures.push(`Branch "${branch.id}" has no typed evidence mapping.`);
    }
    for (const evidence of branch.evidence) {
      if (!envelope.evidence.channels.includes(evidence.channel)) {
        failures.push(`Branch "${branch.id}" emits undeclared channel "${evidence.channel}".`);
      }
      if (evidence.persistent !== false) {
        failures.push(`Branch "${branch.id}" treats a single response as persistent.`);
      }
      if (evidence.channel === "inferred_intent" && !["tentative", "open"].includes(evidence.interpretation)) {
        failures.push(`Branch "${branch.id}" states inferred intent without uncertainty.`);
      }
      if (evidence.channel === "preference" && !["explicit", "skip_not_evidence"].includes(evidence.interpretation)) {
        failures.push(`Branch "${branch.id}" infers preference from anything other than an explicit choice.`);
      }
      if (evidence.channel === "engagement" && !["unknown", "tentative", "skip_not_evidence"].includes(evidence.interpretation)) {
        failures.push(`Branch "${branch.id}" treats engagement as a determined trait or score.`);
      }
      if (
        evidence.channel === "concept_trace" &&
        ["supports", "needs_condition"].includes(evidence.interpretation) &&
        evidence.sourceRefs.length === 0
      ) {
        failures.push(`Branch "${branch.id}" makes a concept claim without source references.`);
      }
    }
  }

  if (envelope.triggerState.engagement !== "unknown" && envelope.triggerState.basis.length === 0) {
    failures.push("A non-unknown engagement state needs an explicit basis; it cannot be inferred from clicks, speed or time.");
  }
  if (
    envelope.attention.kind === "purposeful_invitation" &&
    envelope.attention.appropriateWhen === "unknown" &&
    envelope.triggerState.engagement === "strong"
  ) {
    failures.push("A purposeful invitation cannot be planned after strong engagement evidence.");
  }

  const blind =
    options.blind === true ||
    (envelope.artifactKind === "game" &&
      (envelope.target.context === "diagnostic" || envelope.target.context === "final"));
  if (blind) {
    if (envelope.target.context === "diagnostic" && envelope.target.gate !== "diagnostic_placement") {
      failures.push("A blind diagnostic game cannot change diagnostic placement gates.");
    }
    for (const branch of envelope.branches) {
      if (branch.feedback !== undefined) {
        failures.push(`Blind activity branch "${branch.id}" leaks feedback before grading.`);
      }
      if (branch.leaksFeedback) {
        failures.push(`Blind activity branch "${branch.id}" is marked as leaking feedback.`);
      }
    }
  }

  for (const claim of envelope.provenance.claims) {
    if (claim.kind === "factual" || claim.kind === "corrective") {
      const nonLearner = claim.sourceRefs.filter((ref) => ref.kind !== "learner");
      if (!claim.grounded || nonLearner.length === 0) {
        failures.push(`Claim "${claim.id}" needs accepted concept/source/lesson grounding.`);
      }
    }
  }
  if (
    envelope.purpose.whyThisMove.trim().length === 0 ||
    envelope.branches.some((branch) => branch.routeReason.trim().length === 0)
  ) {
    failures.push("Every activity and branch needs a concise route reason.");
  }

  if (
    envelope.accessibility.keyboard.length === 0 ||
    envelope.accessibility.focusOrder.length === 0 ||
    envelope.accessibility.stateAnnouncements.length === 0 ||
    envelope.accessibility.textEquivalent.trim().length === 0
  ) {
    failures.push("Accessibility route needs keyboard steps, focus order, state announcements and a text equivalent.");
  }
  if (
    envelope.accessibility.reducedMotion.immediateStateChange !== true ||
    envelope.accessibility.reducedMotion.decorativeMotionRequired !== false
  ) {
    failures.push("Reduced motion must change state immediately without requiring decoration.");
  }

  const lifecycle = envelope.lifecycle;
  if (lifecycle.failure.copy !== ARTIFACT_FAILURE_COPY) {
    failures.push("Failure copy must match the accepted learner-facing apology.");
  }
  if ((envelope.role === "orient" || envelope.role === "extend") && lifecycle.skip.penalty) {
    failures.push("Orientation and extension skips cannot carry a penalty.");
  }
  if ((envelope.target.context === "orientation" || envelope.target.context === "extension") && !lifecycle.skip.allowed) {
    failures.push("Orientation and extension must be skippable.");
  }
  if (
    (envelope.role === "repair" || envelope.pattern === "compare_mark_match") &&
    (!lifecycle.correction.allowed || !lifecycle.correction.preservesFirstResponse)
  ) {
    failures.push("Repair and compare activities must allow correction while preserving the first response.");
  }
  if (
    envelope.role === "orient" &&
    envelope.pattern === "choice_predict_reveal" &&
    envelope.target.gate !== "none"
  ) {
    failures.push("Orientation is presentation evidence only and cannot own a gate.");
  }
  if (envelope.verification.status === "failed") {
    failures.push("A failed activity cannot be rendered.");
  }

  return { ok: failures.length === 0, failures: [...new Set(failures)], envelope };
}

export function finalizeActivityEnvelope(
  input: unknown,
  checks: string[] = [],
): ActivityEnvelope {
  const base = ActivityEnvelopeSchema.parse(input);
  const audited = auditActivityEnvelope({ ...base, verification: { status: "pending", checks } });
  const mergedChecks = [...new Set([...checks, ...audited.failures])];
  return ActivityEnvelopeSchema.parse({
    ...base,
    verification: {
      status: audited.ok ? "verified" : "failed",
      checks: audited.ok ? mergedChecks : mergedChecks,
    },
  });
}

/** Verify an envelope that is about to be rendered. Never renders unverified output. */
export function verifyActivityEnvelope(
  input: unknown,
  options: ActivityAuditOptions = {},
): ActivityAuditResult {
  const audited = auditActivityEnvelope(input, options);
  const failures = [...audited.failures];
  if (audited.envelope && audited.envelope.verification.status !== "verified") {
    failures.push("Activity verification has not passed; unverified activities are never rendered.");
  }
  return { ok: failures.length === 0, failures: [...new Set(failures)], envelope: audited.envelope };
}

export class ActivityVerificationError extends Error {
  readonly failures: string[];
  readonly learnerMessage = ARTIFACT_FAILURE_COPY;

  constructor(failures: string[]) {
    super(`Activity verification failed: ${failures[0] ?? "unknown failure"}`);
    this.name = "ActivityVerificationError";
    this.failures = failures;
  }
}

export function assertRenderableActivity(
  input: unknown,
  options: ActivityAuditOptions = {},
): ActivityEnvelope {
  const result = verifyActivityEnvelope(input, options);
  if (!result.ok || !result.envelope) throw new ActivityVerificationError(result.failures);
  return result.envelope;
}
