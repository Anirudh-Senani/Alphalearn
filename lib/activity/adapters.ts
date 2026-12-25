import { createHash } from "node:crypto";

import {
  ACTIVITY_CONTRACT_VERSION,
  type ActivityAccessibility,
  type ActivityBranch,
  type ActivityContext,
  type ActivityEnvelope,
  type ActivityGate,
  type ActivityRole,
  type Claim,
  type EvidenceChannel,
  type EvidenceInterpretation,
  type InteractionPattern,
  type LifecycleBehavior,
  type NextMoveKind,
  type SourceRef,
} from "@/lib/activity/schemas";
import { finalizeActivityEnvelope } from "@/lib/activity/verify";
import type { ArtifactKind } from "@/lib/artifact/game-spec";
import type { ExplainModule } from "@/lib/artifact/explain-spec";
import type { GameBrief, GameModule } from "@/lib/artifact/game-spec";
import type { InstrumentBrief } from "@/lib/artifact/spec";
import type {
  AssessmentItem,
  LessonPackage,
  PathNode,
  Scope,
  SessionPhase,
} from "@/lib/domain/schemas";
import { ARTIFACT_FAILURE_COPY } from "@/lib/domain/handoff";

function stableId(prefix: string, seed: string): string {
  const digest = createHash("sha256").update(seed).digest("hex").slice(0, 16);
  return `${prefix}_${digest}`;
}

function baseAuthority() {
  return {
    grading: "host" as const,
    progression: "host" as const,
    persistence: "host" as const,
    security: "host" as const,
    routeChange: "host_only" as const,
  };
}

function baseLifecycle(options: {
  skipAllowed: boolean;
  skipBehavior: string;
  correctionAllowed: boolean;
  correctionBehavior: string;
  logEvent: LifecycleBehavior["failure"]["logEvent"];
  fallback: string;
}): LifecycleBehavior {
  return {
    reset: "Resets the current activity state without deleting earlier evidence.",
    back: "Returns to the previous step with the current concept target intact.",
    skip: {
      allowed: options.skipAllowed,
      penalty: false,
      behavior: options.skipBehavior,
    },
    resume: "Resumes at the same activity with the same target and saved evidence.",
    correction: {
      allowed: options.correctionAllowed,
      preservesFirstResponse: true,
      behavior: options.correctionBehavior,
    },
    failure: {
      copy: ARTIFACT_FAILURE_COPY,
      logEvent: options.logEvent,
      fallback: options.fallback,
    },
  };
}

function baseAccessibility(options: {
  keyboard: string[];
  focusOrder: string[];
  announcements: string[];
  textEquivalent: string;
  reducedMotion?: string;
}): ActivityAccessibility {
  return {
    keyboard: options.keyboard,
    focusOrder: options.focusOrder,
    stateAnnouncements: options.announcements,
    textEquivalent: options.textEquivalent,
    reducedMotion: {
      behavior:
        options.reducedMotion ??
        "State changes and feedback update immediately with no transition or travelling marker.",
      immediateStateChange: true,
      decorativeMotionRequired: false,
    },
  };
}

function contextMetadata(context: ActivityContext): {
  acceptedPhase: SessionPhase | null;
  gate: ActivityGate;
} {
  switch (context) {
    case "orientation":
    case "diagnostic":
      return { acceptedPhase: "diagnostic", gate: context === "diagnostic" ? "diagnostic_placement" : "none" };
    case "lesson":
      return { acceptedPhase: "learn", gate: "lesson_clear" };
    case "final":
      return { acceptedPhase: "final", gate: "final_pass" };
    case "quest":
      return { acceptedPhase: "learn", gate: "none" };
    case "report":
      return { acceptedPhase: "report", gate: "none" };
    case "extension":
      return { acceptedPhase: null, gate: "none" };
  }
}

function branch(input: {
  id: string;
  actionIds?: string[];
  outcome?: ActivityBranch["when"]["outcome"];
  consequence: string;
  feedback?: string;
  channel: EvidenceChannel;
  interpretation: EvidenceInterpretation;
  summary: string;
  conceptIds: string[];
  sourceRefs: SourceRef[];
  nextKind: NextMoveKind;
  nextLabel: string;
  routeReason: string;
  confidence?: number;
}): ActivityBranch {
  return {
    id: input.id,
    when: { actionIds: input.actionIds ?? ["*"], outcome: input.outcome ?? "any" },
    consequence: input.consequence,
    ...(input.feedback ? { feedback: input.feedback } : {}),
    evidence: [
      {
        channel: input.channel,
        interpretation: input.interpretation,
        summary: input.summary,
        conceptIds: input.conceptIds,
        sourceRefs: input.sourceRefs,
        persistent: false,
      },
    ],
    nextMove: {
      kind: input.nextKind,
      label: input.nextLabel,
      recommendationOnly: true,
      changesRequiredGate: false,
    },
    routeReason: input.routeReason,
    leaksFeedback: false,
  };
}

function refsForItem(item: AssessmentItem): SourceRef[] {
  const refs: SourceRef[] = item.sourceIds.map((id) => ({ kind: "source" as const, id }));
  for (const conceptId of item.conceptIds) {
    if (!refs.some((ref) => ref.kind === "concept" && ref.id === conceptId)) {
      refs.push({ kind: "concept", id: conceptId });
    }
  }
  return refs;
}

// ---------------------------------------------------------------------------
// Orientation: one untimed, skippable, presentation-only interaction
// ---------------------------------------------------------------------------

export function buildOrientationActivity(input: {
  sessionId: string;
  scope: Scope;
}): ActivityEnvelope {
  const strands = input.scope.strands.slice(0, 4);
  const actions: ActivityEnvelope["response"]["actions"] = strands.map((strand, index) => ({
    id: `strand_${index + 1}`,
    label: strand.label,
    kind: "choose" as const,
    accessibleName: `Choose ${strand.label} for the first example`,
  }));
  actions.push({
    id: "not_sure",
    label: "Not sure yet — go to the diagnostic",
    kind: "skip" as const,
    accessibleName: "Skip orientation and go to the diagnostic entry",
  });
  const sourceRefs: SourceRef[] = [
    { kind: "scope", id: input.sessionId },
    { kind: "concept", id: `cpt_${strands[0]?.id ?? "strand_1"}` },
  ];
  const branches: ActivityBranch[] = strands.map((strand, index) =>
    branch({
      id: `focus_${index + 1}`,
      actionIds: [`strand_${index + 1}`],
      consequence: `Echoes "${strand.label}" in the first example framing without changing the diagnostic or its scoring.`,
      feedback: `We'll frame the first example around ${strand.label}. This does not change the diagnostic or your route.`,
      channel: "stated_intent",
      interpretation: "explicit",
      summary: `Learner explicitly chose "${strand.label}" as the first example focus.`,
      conceptIds: [`cpt_${strand.id}`],
      sourceRefs: [{ kind: "concept", id: `cpt_${strand.id}` }, { kind: "scope", id: input.sessionId }],
      nextKind: "orient",
      nextLabel: "Diagnostic entry",
      routeReason: "Stated topic focus can adjust the example framing only; the timed diagnostic is unchanged.",
      confidence: 0.4,
    }),
  );
  branches.push(
    branch({
      id: "skipped",
      actionIds: ["not_sure"],
      outcome: "skipped",
      consequence: "Opens the diagnostic entry with no recorded penalty or interest inference.",
      feedback: "Skipped. The diagnostic is next; skipping has no penalty.",
      channel: "engagement",
      interpretation: "unknown",
      summary: "Orientation was skipped; no evidence about ability or interest is recorded.",
      conceptIds: input.scope.strands.slice(0, 4).map((strand) => `cpt_${strand.id}`),
      sourceRefs,
      nextKind: "orient",
      nextLabel: "Diagnostic entry",
      routeReason: "Skipping is not evidence; the untimed diagnostic is still required for placement.",
    }),
  );

  return finalizeActivityEnvelope(
    {
      contractVersion: ACTIVITY_CONTRACT_VERSION,
      id: stableId("act", `orientation:${input.sessionId}:${input.scope.goal}`),
      adapterId: "orientation_probe",
      role: "orient",
      pattern: "choice_predict_reveal",
      target: {
        topic: input.scope.goal,
        conceptIds: input.scope.strands.slice(0, 4).map((strand) => `cpt_${strand.id}`),
        conceptLabel: strands[0]?.label ?? input.scope.goal,
        relationship: "Which part of the accepted goal would make the first example familiar?",
        context: "orientation",
        acceptedPhase: "diagnostic",
        gate: "none",
      },
      purpose: {
        goal: "Make the first example familiar before the timed commitment.",
        move: "Choose one accepted strand or skip.",
        whyThisMove: "A single explicit choice can tailor example framing without touching scoring or placement.",
      },
      attention: {
        kind: "quiet_bridge",
        note: "A quiet untimed bridge before the timed diagnostic, with a visible skip.",
      },
      triggerState: { engagement: "unknown", basis: [] },
      response: {
        mode: "single_choice",
        actions,
        expectedConsequences: strands.map((strand, index) => ({
          actionId: `strand_${index + 1}`,
          consequence: `First example frames ${strand.label}; diagnostic scoring stays unchanged.`,
        })).concat({
          actionId: "not_sure",
          consequence: "No orientation observation; go straight to the diagnostic entry.",
        }),
      },
      branches,
      evidence: {
        purpose: "Provisional topic focus and explicit presentation choice only.",
        channels: ["stated_intent", "preference", "engagement"],
        outputs: [
          { channel: "stated_intent", description: "The learner's explicitly chosen focus strand, if any." },
          { channel: "preference", description: "Explicit choice of first-example framing; never inferred from clicks or timing." },
          { channel: "engagement", description: "Remains unknown; a skip is explicitly not evidence of interest." },
        ],
      },
      provenance: {
        sourceRefs,
        claims: [
          {
            id: "orientation-scope",
            text: `The options come from the accepted scope: ${strands.map((strand) => strand.label).join("; ") || input.scope.goal}.`,
            kind: "factual",
            grounded: true,
            sourceRefs,
          },
        ],
      },
      accessibility: baseAccessibility({
        keyboard: [
          "Tab moves through each focus option and the skip control in reading order.",
          "Enter or Space selects the focused option.",
          "The skip control is always reachable without answering.",
        ],
        focusOrder: ["orientation-prompt", ...actions.map((action) => action.id)],
        announcements: [
          "Announces the orientation prompt, the accepted focus options, and that skipping has no penalty.",
          "After a choice or skip, announces the next diagnostic entry control.",
        ],
        textEquivalent: `Untimed orientation. Goal: ${input.scope.goal}. Choose one focus for the first example: ${strands.map((strand) => strand.label).join(", ")}, or skip directly to the diagnostic. Skipping has no penalty and does not count as evidence of ability or interest.`,
      }),
      lifecycle: baseLifecycle({
        skipAllowed: true,
        skipBehavior: "Skips directly to the diagnostic entry with no recorded penalty or engagement inference.",
        correctionAllowed: true,
        correctionBehavior: "A chosen focus may be changed before the diagnostic starts; the first choice stays in evidence.",
        logEvent: "activity.failed",
        fallback: "The diagnostic start remains available without orientation.",
      }),
      authority: baseAuthority(),
      runtimeRef: { kind: "host_form", key: `orientation:${input.sessionId}` },
      verification: { status: "pending", checks: [] },
    },
    ["schema/security audit", "gate continuity", "provenance", "accessibility"],
  );
}

// ---------------------------------------------------------------------------
// Existing response checks
// ---------------------------------------------------------------------------

export function buildResponseCheckActivity(input: {
  item: AssessmentItem;
  context: ActivityContext;
  role: ActivityRole;
  index?: number;
  blind?: boolean;
  explanation?: string;
  lessonRef?: string;
  patternKey?: string;
}): ActivityEnvelope {
  const { item } = input;
  const blind =
    input.blind === true ||
    input.context === "diagnostic" ||
    input.context === "final";
  const meta = contextMetadata(input.context);
  const sourceRefs = refsForItem(item);
  const lessonRef: SourceRef[] = input.lessonRef
    ? [{ kind: "lesson", id: input.lessonRef }]
    : [];
  const allRefs = [...sourceRefs, ...lessonRef];
  const actions =
    item.type === "mcq"
      ? item.options.slice(0, 12).map((option, index) => ({
          id: option.id,
          label: option.label.slice(0, 160),
          kind: "choose" as const,
          accessibleName: `Option ${index + 1}: ${option.label.slice(0, 140)}`,
        }))
      : [
          {
            id: "answer",
            label: item.type === "numeric" ? "Enter a number and submit" : "Write a response and submit",
            kind: "respond" as const,
            accessibleName: "Response field and submit",
          },
        ];

  const expectedConsequences = actions.map((action) => ({
    actionId: action.id,
    consequence: blind
      ? "Response is recorded for host grading; no correctness feedback appears before grading."
      : "Response is graded by the deterministic host check and updates only the immediate next move.",
  }));

  const branches: ActivityBranch[] = blind
    ? [
        branch({
          id: "blind_response",
          actionIds: ["*"],
          outcome: "any",
          consequence: "Recorded for host grading with no feedback before the section closes.",
          channel: "concept_trace",
          interpretation: "unknown",
          summary: "Blind response recorded; correctness and misconceptions are withheld until grading.",
          conceptIds: item.conceptIds,
          sourceRefs: allRefs,
          nextKind: "continue",
          nextLabel: "Next blind item",
          routeReason: "The host decides the next item; no feedback leaks before grading.",
        }),
      ]
    : item.type === "mcq"
      ? item.options.map((option) => {
          const correct = option.id === item.correctOptionId;
          const misconception = option.misconception?.trim();
          const feedback = correct
            ? input.explanation ?? "This matches the idea the host check grades."
            : misconception || input.explanation || "This distractor points to a different idea; inspect the explanation.";
          return branch({
            id: `option_${option.id}`,
            actionIds: [option.id],
            outcome: correct ? "correct" : "incorrect",
            consequence: correct
              ? "The host marks this check correct and keeps the target unchanged."
              : "The host records the miss and keeps the node open for repair or a fresh check.",
            feedback: feedback.slice(0, 600),
            channel: "concept_trace",
            interpretation: correct ? "supports" : "needs_condition",
            summary: correct
              ? `Response matches the accepted idea for ${item.conceptIds.join(", ")}.`
              : `Response is one trace needing repair on ${item.conceptIds.join(", ")}; not a persistent trait.`,
            conceptIds: item.conceptIds,
            sourceRefs: allRefs,
            nextKind: correct ? "continue" : "repair",
            nextLabel: correct ? "Next check or activity" : "Repair this idea",
            routeReason: correct
              ? "A correct response keeps the concept target and continues without changing the gate."
              : "A miss keeps the concept target and recommends repair before the node can clear.",
          });
        })
      : [
          branch({
            id: "correct",
            actionIds: ["answer"],
            outcome: "correct",
            consequence: "The host marks this check correct; the gate still requires every check and the game goal.",
            feedback: input.explanation ?? "The host check marks this response correct.",
            channel: "concept_trace",
            interpretation: "supports",
            summary: `Response matched the deterministic host check for ${item.conceptIds.join(", ")}.`,
            conceptIds: item.conceptIds,
            sourceRefs: allRefs,
            nextKind: "continue",
            nextLabel: "Next check or activity",
            routeReason: "A correct response keeps the concept target and advances only through host gates.",
          }),
          branch({
            id: "incorrect",
            actionIds: ["answer"],
            outcome: "incorrect",
            consequence: "The host records the miss and leaves the gate unchanged for repair or fresh evidence.",
            feedback: input.explanation ?? "The host check marks this response as needing another look.",
            channel: "concept_trace",
            interpretation: "needs_condition",
            summary: `One response missed the host check for ${item.conceptIds.join(", ")}; evidence stays session-local.`,
            conceptIds: item.conceptIds,
            sourceRefs: allRefs,
            nextKind: "repair",
            nextLabel: "Repair this idea",
            routeReason: "A miss recommends repair while keeping the same target and gate.",
          }),
          branch({
            id: "unanswered",
            actionIds: ["*"],
            outcome: "unanswered",
            consequence: "Records an unanswered check; the host gate does not clear.",
            channel: "concept_trace",
            interpretation: "open",
            summary: "No response was recorded; uncertainty stays open.",
            conceptIds: item.conceptIds,
            sourceRefs: allRefs,
            nextKind: "continue",
            nextLabel: "Continue without a claim",
            routeReason: "An unanswered check does not establish understanding or a trait.",
          }),
        ];

  const claims: Claim[] = blind
    ? []
    : [
        {
          id: "check-explanation",
          text: (input.explanation ?? item.prompt).slice(0, 1000),
          kind: "corrective",
          grounded: true,
          sourceRefs: allRefs,
        },
      ];

  return finalizeActivityEnvelope(
    {
      contractVersion: ACTIVITY_CONTRACT_VERSION,
      id: stableId(
        "act",
        `response:${input.context}:${item.id}:${input.index ?? 0}:${blind ? "blind" : "open"}`,
      ),
      adapterId: "response_check",
      role: input.role,
      pattern: "response_check",
      target: {
        topic: item.prompt.slice(0, 120),
        conceptIds: item.conceptIds,
        conceptLabel: item.conceptIds.join(", "),
        relationship: `${item.capability} at tier ${item.tier}: ${item.prompt.slice(0, 160)}`,
        context: input.context,
        ...meta,
      },
      purpose: {
        goal: `Collect one ${item.capability} response on the current idea.`,
        move: item.type === "mcq" ? "Choose the option that fits." : "Produce your own response.",
        whyThisMove: blind
          ? "The timed section needs this response before any feedback."
          : "One check shows whether the idea holds on a fresh case before the gate clears.",
      },
      attention: { kind: "none" },
      triggerState: { engagement: "unknown", basis: [] },
      response: { mode: responseMode(item), actions, expectedConsequences },
      branches,
      evidence: {
        purpose: "Session-local concept evidence for host grading and immediate next-move choice.",
        channels: blind ? ["concept_trace"] : ["concept_trace", "inferred_intent"],
        outputs: [
          { channel: "concept_trace", description: "Action and host-graded outcome linked to the concept target." },
          ...(blind
            ? []
            : [
                {
                  channel: "inferred_intent" as const,
                  description:
                    "Optional tentative reading of a misconception after a miss; never persistent without repeated diverse review.",
                },
              ]),
        ],
      },
      provenance: { sourceRefs: allRefs, claims },
      accessibility: baseAccessibility({
        keyboard:
          item.type === "mcq"
            ? [
                "Tab or arrow keys move between radio options.",
                "Space selects the focused option; Enter submits when the host offers submit.",
              ]
            : [
                "Tab moves to the response field.",
                `Type the ${item.type === "numeric" ? "numeric" : "written"} response and submit with the host control.`,
              ],
        focusOrder: ["prompt", ...actions.map((action) => action.id), "submit"],
        announcements: [
          "Announces the prompt, response mode and whether feedback is withheld until grading.",
          "Announces the recorded state without revealing correctness in a blind section.",
        ],
        textEquivalent: blind
          ? `Question: ${item.prompt} Response mode: ${responseMode(item)}. Feedback is withheld until this section is graded.`
          : `Question: ${item.prompt}. Response mode: ${responseMode(item)}. ${
              item.type === "mcq" ? `Options: ${item.options.map((option) => option.label).join("; ")}.` : ""
            }`,
      }),
      lifecycle: baseLifecycle({
        skipAllowed: input.context === "diagnostic",
        skipBehavior:
          input.context === "diagnostic"
            ? "Existing diagnostic skip limits stay authoritative; skipped items stay unanswered."
            : "Finish the check; the host gate stays closed until its conditions are met.",
        correctionAllowed: input.context !== "diagnostic" && input.context !== "final",
        correctionBehavior:
          "Correction keeps the first response as evidence; blind sections do not reveal correctness.",
        logEvent: "artifact.failed",
        fallback: "Accepted checks keep their existing deterministic grading and gate fallback.",
      }),
      authority: baseAuthority(),
      runtimeRef: { kind: "host_check", key: item.id },
      verification: { status: "pending", checks: [] },
    },
    ["schema/security audit", "gate continuity", "provenance", "blind non-leakage", "accessibility"],
  );
}

function responseMode(item: AssessmentItem): ActivityEnvelope["response"]["mode"] {
  switch (item.type) {
    case "mcq":
      return "single_choice";
    case "numeric":
      return "numeric";
    case "written":
      return "written";
    case "matching":
      return "matching";
    case "code_completion":
      return "written";
  }
}

// ---------------------------------------------------------------------------
// Verified explain and game artifacts
// ---------------------------------------------------------------------------

export function buildExplainActivity(input: {
  brief: InstrumentBrief;
  module?: ExplainModule | null;
  context?: ActivityContext;
  role?: ActivityRole;
  conceptIds: string[];
  sessionId: string;
  nodeId?: string;
  sourceRefs?: SourceRef[];
  artifactKey?: string;
}): ActivityEnvelope {
  const context = input.context ?? "lesson";
  const role = input.role ?? "teach";
  const meta = contextMetadata(context);
  const conceptIds = input.conceptIds.length > 0 ? input.conceptIds : ["cpt_lesson"];
  const sourceRefs: SourceRef[] = [
    ...conceptIds.map((id) => ({ kind: "concept" as const, id })),
    ...(input.sourceRefs ?? []),
    ...(input.nodeId ? [{ kind: "lesson" as const, id: input.nodeId }] : []),
  ];
  const actions: ActivityEnvelope["response"]["actions"] = input.brief.parameters.map((parameter) => ({
    id: `adjust_${parameter.name}`,
    label: `Adjust ${parameter.label}`,
    kind: "adjust" as const,
    accessibleName: `Adjust ${parameter.label} between ${parameter.min} and ${parameter.max}${parameter.unit ? ` ${parameter.unit}` : ""}`,
  }));
  actions.push(
    { id: "predict", label: "Commit a prediction before revealing", kind: "predict", accessibleName: "Commit your prediction" },
    { id: "reveal", label: "Reveal the relationship", kind: "reveal", accessibleName: "Reveal the relationship" },
  );

  const branches: ActivityBranch[] = [
    branch({
      id: "predict_then_adjust",
      actionIds: ["predict", ...input.brief.parameters.map((parameter) => `adjust_${parameter.name}`)],
      consequence: `Changing a parameter updates the stage and readouts to show: ${input.brief.causalClaim}.`,
      feedback: `Notice the direction described in the prediction: ${input.brief.predictionQuestion}`,
      channel: "concept_trace",
      interpretation: "tentative",
      summary: `The learner manipulated ${input.brief.parameters.map((parameter) => parameter.name).join(", ")} and observed the causal consequence.`,
      conceptIds,
      sourceRefs,
      nextKind: "practice",
      nextLabel: "Try the idea in a check or fresh case",
      routeReason: "A manipulation trace is session evidence for the causal relationship; it does not clear a gate alone.",
    }),
    branch({
      id: "misconception_signal",
      actionIds: ["reveal"],
      consequence: `The stage keeps the relationship visible so the learner can compare their prediction with: ${input.brief.causalClaim}.`,
      feedback: `Compare the claimed relationship with what changed: ${input.brief.causalClaim}`,
      channel: "inferred_intent",
      interpretation: "tentative",
      summary: `The learner chose reveal before a full manipulation; a possible misconception is "${input.brief.misconception}".`,
      conceptIds,
      sourceRefs,
      nextKind: "repair",
      nextLabel: "Inspect the relation and manipulate one parameter",
      routeReason: "A single reveal choice is tentative; recommend one causal manipulation rather than a persistent label.",
    }),
  ];

  return finalizeActivityEnvelope(
    {
      contractVersion: ACTIVITY_CONTRACT_VERSION,
      id: stableId("act", `explain:${input.sessionId}:${input.artifactKey ?? input.brief.concept}`),
      adapterId: "explain_instrument",
      role,
      pattern: "causal_manipulation",
      target: {
        topic: input.brief.concept,
        conceptIds,
        conceptLabel: input.brief.concept,
        relationship: input.brief.causalClaim,
        context,
        ...meta,
      },
      purpose: {
        goal: input.brief.objective,
        move: "Adjust one parameter and compare the readout with the prediction.",
        whyThisMove: "Direct manipulation makes the causal relationship perceptible before a check.",
      },
      attention: {
        kind: "purposeful_invitation",
        invitation: "predict_before_reveal",
        invitationFamily: "predict_before_reveal",
        payoff: input.brief.causalClaim,
        appropriateWhen: "unknown",
      },
      triggerState: { engagement: "unknown", basis: [] },
      response: {
        mode: "parameter_adjust",
        actions,
        expectedConsequences: [
          ...input.brief.parameters.map((parameter) => ({
            actionId: `adjust_${parameter.name}`,
            consequence: `Updates the stage and readout for ${parameter.label} so the causal direction can be inspected.`,
          })),
          { actionId: "predict", consequence: "Records the learner's prediction before the outcome is revealed." },
          { actionId: "reveal", consequence: "Displays the relationship and numbered steps after the manipulation." },
        ],
      },
      branches,
      evidence: {
        purpose: "Session-local causal reasoning evidence; preference never inferred from engagement.",
        channels: ["concept_trace", "inferred_intent"],
        outputs: [
          { channel: "concept_trace", description: "Parameter action, visible consequence and outcome readout." },
          { channel: "inferred_intent", description: "Tentative misconception reading from one reveal or prediction choice." },
        ],
      },
      provenance: {
        sourceRefs,
        claims: [
          {
            id: "causal-claim",
            text: input.brief.causalClaim,
            kind: "factual",
            grounded: true,
            sourceRefs,
          },
          {
            id: "misconception-probe",
            text: `A possible wrong model to distinguish: ${input.brief.misconception}`,
            kind: "hypothetical",
            grounded: false,
            sourceRefs,
          },
        ],
      },
      accessibility: baseAccessibility({
        keyboard: [
          "Tab reaches each parameter slider, the prediction control and the reveal control.",
          "Arrow keys adjust the focused parameter and immediately update the readout.",
          "A text equivalent lists the parameters, prediction question, causal claim and numbered relation steps.",
        ],
        focusOrder: ["prediction", ...input.brief.parameters.map((parameter) => `adjust_${parameter.name}`), "readouts", "reveal"],
        announcements: [
          "Announces the prediction question before any manipulation.",
          "Announces changed readout names and values after each adjustment.",
        ],
        textEquivalent: `${input.brief.objective} Prediction: ${input.brief.predictionQuestion} Relationship: ${input.brief.causalClaim} Parameters: ${input.brief.parameters.map((parameter) => `${parameter.label} (${parameter.min} to ${parameter.max}${parameter.unit ? ` ${parameter.unit}` : ""})`).join(", ")}.`,
        reducedMotion: "Controls update the stage and readouts immediately without tweening.",
      }),
      lifecycle: baseLifecycle({
        skipAllowed: false,
        skipBehavior: "The opt-in instrument can be closed; the lesson checks remain the accepted fallback.",
        correctionAllowed: true,
        correctionBehavior: "Adjusting a parameter again updates the same stage without losing the prediction.",
        logEvent: "artifact.failed",
        fallback: "Failed explain artifacts show the accepted apology and store the verifier log; checks remain authoritative.",
      }),
      authority: baseAuthority(),
      artifactKind: "explain",
      runtimeRef: { kind: "module", key: input.artifactKey ?? input.brief.concept },
      verification: { status: "pending", checks: [] },
    },
    ["schema/security audit", "host causal probes", "gate continuity", "provenance", "accessibility"],
  );
}

export function buildGameActivity(input: {
  brief: GameBrief;
  module?: GameModule | null;
  context: ActivityContext;
  role?: ActivityRole;
  conceptIds: string[];
  sessionId: string;
  nodeId?: string;
  sourceRefs?: SourceRef[];
  blind?: boolean;
  artifactKey?: string;
}): ActivityEnvelope {
  const context = input.context;
  const blind =
    input.blind === true ||
    context === "diagnostic" ||
    context === "final" ||
    input.brief.blind === true;
  const role = input.role ?? (context === "diagnostic" ? "diagnose" : context === "final" ? "transfer" : "practice");
  const meta = contextMetadata(context);
  const conceptIds = input.conceptIds.length > 0 ? input.conceptIds : ["cpt_lesson"];
  const sourceRefs: SourceRef[] = [
    ...conceptIds.map((id) => ({ kind: "concept" as const, id })),
    ...(input.sourceRefs ?? []),
    ...(input.nodeId ? [{ kind: "lesson" as const, id: input.nodeId }] : []),
  ];
  const knowledge = input.module?.knowledge ?? [];
  const claims: Claim[] = knowledge.map((rule) => ({
    id: `rule-${rule.id}`,
    text: `${rule.statement}${rule.source ? ` (${rule.source})` : ""}`.slice(0, 1000),
    kind: "factual",
    grounded: true,
    sourceRefs,
  }));

  const branches: ActivityBranch[] = blind
    ? [
        branch({
          id: "blind_run",
          actionIds: ["*"],
          outcome: "any",
          consequence: "Records the action sequence and ready state; win/loss and tags stay hidden until host grading.",
          channel: "concept_trace",
          interpretation: "unknown",
          summary: "Blind game run recorded; outcome and tags are withheld until grading.",
          conceptIds,
          sourceRefs,
          nextKind: "continue",
          nextLabel: "Host grades the blind run",
          routeReason: "No win, loss, tags or feedback appears during the blind run.",
        }),
      ]
    : [
        branch({
          id: "informed_policy",
          actionIds: ["informed"],
          outcome: "correct",
          consequence: "The informed decision sequence meets the game goal and confirms the rule in play.",
          feedback: input.module?.copy.resultWon ?? "The goal was met in play.",
          channel: "concept_trace",
          interpretation: "supports",
          summary: "Action sequence followed the informed policy and met the game goal with trace evidence.",
          conceptIds,
          sourceRefs,
          nextKind: "transfer",
          nextLabel: "Continue to a check or fresh case",
          routeReason: "Meeting the goal in play supports the idea; lesson clearing still requires every check and host gate.",
        }),
        branch({
          id: "misconception_policy",
          actionIds: ["misconception"],
          outcome: "incorrect",
          consequence: "The run falls short of the goal and gives a concrete trace to inspect without labeling the learner.",
          feedback: input.module?.copy.resultLost ?? "The run fell short; inspect the decision trace.",
          channel: "concept_trace",
          interpretation: "needs_condition",
          summary: "Action sequence matched a misconception policy and fell short of the goal; one trace, not a trait.",
          conceptIds,
          sourceRefs,
          nextKind: "repair",
          nextLabel: "Inspect the decision and try again",
          routeReason: "A short run recommends another attempt or repair while the gate stays authoritative.",
        }),
      ];

  return finalizeActivityEnvelope(
    {
      contractVersion: ACTIVITY_CONTRACT_VERSION,
      id: stableId("act", `game:${input.sessionId}:${context}:${input.artifactKey ?? input.brief.concept}:${blind ? "blind" : "open"}`),
      adapterId: "decision_game",
      role,
      pattern: "decision_simulation",
      target: {
        topic: input.brief.concept,
        conceptIds,
        conceptLabel: input.brief.concept,
        relationship: input.brief.objective,
        context,
        ...meta,
      },
      purpose: {
        goal: input.brief.objective,
        move: "Play a short decision sequence and see its consequence.",
        whyThisMove: "A decision simulation makes the idea consequential in play; host code grades the run.",
      },
      attention:
        context === "diagnostic" || context === "final"
          ? { kind: "quiet_bridge", note: "Blind run closes the section without extra cues." }
          : {
              kind: "purposeful_invitation",
              invitation: "consequence_in_play",
              invitationFamily: "decision_simulation",
              payoff: input.brief.keyPoints[0] ?? input.brief.objective,
              appropriateWhen: "unknown",
            },
      triggerState: { engagement: "unknown", basis: [] },
      response: {
        mode: "decision_sequence",
        actions: [
          { id: "informed", label: "Play the informed sequence", kind: "choose" },
          { id: "misconception", label: "Play the misconception sequence", kind: "choose" },
          { id: "decide_by_checks", label: "Let the checks decide after three failed runs", kind: "skip" },
        ],
        expectedConsequences: [
          { actionId: "informed", consequence: "The host replays the action sequence and reports whether the goal was met." },
          { actionId: "misconception", consequence: "The host replays the sequence and reports that the goal was not met." },
          { actionId: "decide_by_checks", consequence: "Only after three failed runs, the lesson gate opens on existing checks." },
        ],
      },
      branches,
      evidence: {
        purpose: "Decision trace linking each action sequence to an outcome; no feedback leaks in blind runs.",
        channels: ["concept_trace", "inferred_intent"],
        outputs: [
          { channel: "concept_trace", description: "Seed, action sequence, outcome and knowledge tags replayed by the host." },
          { channel: "inferred_intent", description: "Tentative policy pattern from a single run; never a learner label." },
        ],
      },
      provenance: {
        sourceRefs,
        claims,
      },
      accessibility: baseAccessibility({
        keyboard: [
          "Tab moves through the host action buttons in order.",
          "Enter or Space plays the focused action.",
          "The HUD status and progress are announced after each action unless the run is blind.",
        ],
        focusOrder: ["game-scene", "game-readouts", "game-actions"],
        announcements: blind
          ? ["Announces readiness and progress only; win, loss and tags stay hidden until grading."]
          : ["Announces each action label, consequence, progress and whether the goal was met."],
        textEquivalent: `Decision game goal: ${input.module?.copy.goal ?? input.brief.objective}. How to play: ${input.module?.copy.howTo ?? "Choose an action, see its consequence, and aim for the goal."}. ${blind ? "This is a blind run: no win, loss, tags or feedback is shown before host grading." : `A run meets or falls short of the goal; the host replays and grades the trace.`}`,
      }),
      lifecycle: baseLifecycle({
        skipAllowed: false,
        skipBehavior:
          "A run can be restarted or, after three failed runs, the learner can choose to let the checks decide.",
        correctionAllowed: true,
        correctionBehavior: "Replay another seed; earlier traces remain on record.",
        logEvent: "game.failed",
        fallback: "A failed game forge shows the accepted apology and stores the game.failed log; checks decide the lesson gate.",
      }),
      authority: baseAuthority(),
      artifactKind: "game",
      runtimeRef: { kind: "game", key: input.artifactKey ?? input.brief.concept },
      verification: { status: "pending", checks: [] },
    },
    ["schema/security audit", "game policy replays", "gate continuity", "provenance", "blind non-leakage", "accessibility"],
  );
}

// ---------------------------------------------------------------------------
// Optional lesson extension
// ---------------------------------------------------------------------------

export function buildLessonExtensionActivity(input: {
  sessionId: string;
  node: PathNode;
  lesson: LessonPackage;
}): ActivityEnvelope {
  const lessonRef: SourceRef = { kind: "lesson", id: `${input.sessionId}:${input.node.id}` };
  const conceptRef: SourceRef = { kind: "concept", id: input.node.conceptId };
  const sourceRefs = [conceptRef, lessonRef];
  const claims: Claim[] = input.lesson.reading.keyPoints.slice(0, 4).map((point, index) => ({
    id: `lesson-point-${index + 1}`,
    text: point,
    kind: "factual",
    grounded: true,
    sourceRefs,
  }));
  const actions = [
    {
      id: "respond",
      label: "Share a connection or example",
      kind: "respond" as const,
      accessibleName: "Write where else this idea could help",
    },
    {
      id: "not_yet",
      label: "No idea yet — continue",
      kind: "skip" as const,
      accessibleName: "Skip the optional extension and continue",
    },
  ];

  return finalizeActivityEnvelope(
    {
      contractVersion: ACTIVITY_CONTRACT_VERSION,
      id: stableId("act", `extension:${input.sessionId}:${input.node.id}`),
      adapterId: "lesson_extension",
      role: "extend",
      pattern: "extension_connection",
      target: {
        topic: input.lesson.reading.title,
        conceptIds: [input.node.conceptId],
        conceptLabel: input.node.label,
        relationship: `Connect ${input.node.label} to another situation outside the required gate.`,
        context: "extension",
        acceptedPhase: null,
        gate: "none",
      },
      purpose: {
        goal: "Offer one optional connection to your own context.",
        move: "Write a short example or connection, or skip.",
        whyThisMove: "Connecting after the lesson is complete can surface transfer and open questions without affecting progress.",
      },
      attention: {
        kind: "quiet_bridge",
        note: "Optional and after required evidence; skipping is normal and unpenalized.",
      },
      triggerState: { engagement: "unknown", basis: [] },
      response: {
        mode: "connection_text",
        actions,
        expectedConsequences: [
          { actionId: "respond", consequence: "Returns a structured reading: supported, needs a condition or check, and new/open connection." },
          { actionId: "not_yet", consequence: "Continues without an extension observation and without penalty." },
        ],
      },
      branches: [
        branch({
          id: "connection",
          actionIds: ["respond"],
          outcome: "any",
          consequence: "Records a lesson-linked observation with the learner's words and structured grounded feedback.",
          feedback: "Feedback separates what follows from the lesson, what needs a condition or test, and what stays open.",
          channel: "concept_trace",
          interpretation: "tentative",
          summary: "Optional lesson-linked extension response; one observation, not a stable preference or trait.",
          conceptIds: [input.node.conceptId],
          sourceRefs,
          nextKind: "continue",
          nextLabel: "Continue after the optional extension",
          routeReason: "The extension stays outside required gates and memory progression; feedback is grounded in lesson sources.",
        }),
        branch({
          id: "skipped",
          actionIds: ["not_yet"],
          outcome: "skipped",
          consequence: "Continues normally with no recorded penalty or interest inference.",
          feedback: "Skipped. Later lessons will give more to build on.",
          channel: "engagement",
          interpretation: "unknown",
          summary: "Optional extension was skipped; no evidence about ability or interest is recorded.",
          conceptIds: [input.node.conceptId],
          sourceRefs,
          nextKind: "continue",
          nextLabel: "Continue",
          routeReason: "Skipping is normal and stays outside every gate.",
        }),
      ],
      evidence: {
        purpose: "Optional lesson-linked observation and explicit choice; never a gate or trait.",
        channels: ["concept_trace", "engagement"],
        outputs: [
          { channel: "concept_trace", description: "Learner words interpreted against accepted lesson concepts, stored with uncertainty." },
          { channel: "engagement", description: "Unknown; a skip is not evidence of interest or ability." },
        ],
      },
      provenance: { sourceRefs, claims },
      accessibility: baseAccessibility({
        keyboard: [
          "Tab moves to the optional extension text field.",
          "Tab reaches both the share control and the always-visible skip control.",
          "Enter submits from the share button; skipping needs only Enter or Space.",
        ],
        focusOrder: ["extension-prompt", "extension-text", "extension-share", "extension-skip"],
        announcements: [
          "Announces that the extension is optional, after required evidence, and skipping is normal.",
          "Announces the three feedback groups separately and never calls an open idea wrong.",
        ],
        textEquivalent: `Optional extension: Where else could ${input.node.label} help explain a choice? Write a short response, or choose No idea yet — continue. Skipping is normal and has no penalty.`,
      }),
      lifecycle: baseLifecycle({
        skipAllowed: true,
        skipBehavior: "Continues immediately with no observation, penalty or gate effect.",
        correctionAllowed: true,
        correctionBehavior: "A stored extension observation can be corrected or dismissed on the memory page.",
        logEvent: "activity.failed",
        fallback: "The optional extension is removed; the completed lesson and gates are unaffected.",
      }),
      authority: baseAuthority(),
      runtimeRef: { kind: "host_form", key: `extension:${input.sessionId}:${input.node.id}` },
      verification: { status: "pending", checks: [] },
    },
    ["schema/security audit", "gate continuity", "provenance", "accessibility"],
  );
}

export function artifactKindOf(activity: ActivityEnvelope): ArtifactKind | undefined {
  return activity.artifactKind;
}
