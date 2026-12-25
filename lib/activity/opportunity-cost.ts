import {
  ACTIVITY_CONTRACT_VERSION,
  type ActivityBranch,
  type ActivityEnvelope,
} from "@/lib/activity/schemas";
import { finalizeActivityEnvelope } from "@/lib/activity/verify";
import { ARTIFACT_FAILURE_COPY } from "@/lib/domain/handoff";

export type OpportunityChoice = "task" | "maya";
export type OpportunityDestination = "chosen" | "alternative";
export type OpportunityCaseId = "initial" | "parallel" | "transfer";
export type OpportunityViewMode = "visual" | "text";

export interface OpportunityOption {
  title: string;
  detail: string;
  value: string;
  short: string;
  icon: string;
}

export interface OpportunityCase {
  id: OpportunityCaseId;
  eyebrow: string;
  context: string;
  prompt: string;
  chosen: OpportunityOption;
  alternative: OpportunityOption;
  sourceNote: string;
}

export interface OpportunityResponseRecord {
  seq: number;
  caseId: OpportunityCaseId;
  choice: OpportunityChoice | null;
  marker: OpportunityDestination;
  firstForCase: boolean;
  correctedFrom: OpportunityDestination | null;
}

export interface OpportunityState {
  stage: "choose" | "compare";
  viewMode: OpportunityViewMode;
  choice: OpportunityChoice | null;
  caseId: OpportunityCaseId;
  marker: OpportunityDestination | null;
  firstMarker: OpportunityDestination | null;
  firstAnswerByCase: Partial<Record<OpportunityCaseId, OpportunityDestination>>;
  responses: OpportunityResponseRecord[];
  correctionMode: boolean;
  skipped: boolean;
  preview: boolean;
  showFullExplanation: boolean;
  showWhy: boolean;
  showCondition: boolean;
  feedback: string;
  routeReason: string;
  consequenceMarker: OpportunityDestination | null;
  sequence: number;
}

export type OpportunityAction =
  | { type: "set_view"; viewMode: OpportunityViewMode }
  | { type: "choose_use"; choice: OpportunityChoice }
  | { type: "not_sure" }
  | { type: "place_marker"; marker: OpportunityDestination }
  | { type: "change_first_answer" }
  | { type: "try_other_choice"; choice: OpportunityChoice }
  | { type: "next_case"; caseId: OpportunityCaseId }
  | { type: "toggle_why" }
  | { type: "toggle_full_explanation" }
  | { type: "toggle_condition" }
  | { type: "reset" };

export const INITIAL_OPPORTUNITY_STATE: OpportunityState = {
  stage: "choose",
  viewMode: "visual",
  choice: null,
  caseId: "initial",
  marker: null,
  firstMarker: null,
  firstAnswerByCase: {},
  responses: [],
  correctionMode: false,
  skipped: false,
  preview: false,
  showFullExplanation: false,
  showWhy: false,
  showCondition: false,
  feedback: "",
  routeReason: "",
  consequenceMarker: null,
  sequence: 0,
};

const TASK_OPTION: OpportunityOption = {
  title: "Finish the paid design task",
  short: "Paid task",
  detail: "Earn $30",
  value: "$30 earned",
  icon: "↗",
};

const MAYA_OPTION: OpportunityOption = {
  title: "Meet Maya",
  short: "Meet Maya",
  detail: "Catch up with a friend",
  value: "time together",
  icon: "◌",
};

const LUNCH_CAFE: OpportunityOption = {
  title: "Café lunch",
  short: "Café lunch",
  detail: "Spend the full $20 budget",
  value: "$20 on lunch",
  icon: "◉",
};

const LUNCH_CHEAP: OpportunityOption = {
  title: "$12 lunch and keep $8",
  short: "$12 lunch + $8 saved",
  detail: "The next-best use of the budget",
  value: "$12 lunch and $8 saved",
  icon: "◌",
};

const TASK_THIRTY: OpportunityOption = {
  title: "$30 design task",
  short: "$30 task",
  detail: "One hour, higher pay",
  value: "$30",
  icon: "↗",
};

const TASK_TWELVE: OpportunityOption = {
  title: "$12 task",
  short: "$12 task",
  detail: "The best alternative for the same hour",
  value: "$12",
  icon: "↘",
};

export function opportunityCaseFor(
  caseId: OpportunityCaseId,
  choice: OpportunityChoice | null,
): OpportunityCase {
  if (caseId === "parallel") {
    return {
      id: "parallel",
      eyebrow: "Parallel case · same distinction, new values",
      context: "A $20 lunch budget can be used once.",
      prompt: "Move the “opportunity cost” marker to the value you gave up.",
      chosen: LUNCH_CAFE,
      alternative: LUNCH_CHEAP,
      sourceNote: "Only one lunch fits the $20 budget.",
    };
  }
  if (caseId === "transfer") {
    return {
      id: "transfer",
      eyebrow: "Transfer context · one hour, two paid tasks",
      context: "One hour can go to one task, not both.",
      prompt: "Move the “opportunity cost” marker to the value you gave up.",
      chosen: TASK_THIRTY,
      alternative: TASK_TWELVE,
      sourceNote: "The best task left behind is part of the cost.",
    };
  }
  const chosen = choice === "maya" ? MAYA_OPTION : TASK_OPTION;
  const alternative = choice === "maya" ? TASK_OPTION : MAYA_OPTION;
  return {
    id: "initial",
    eyebrow: "Notice what the choice displaced",
    context: "You have one free hour before dinner. It can be used only once.",
    prompt: "Move the “opportunity cost” marker to the value you gave up.",
    chosen,
    alternative,
    sourceNote: "Only one use fits into this hour.",
  };
}

export function currentOpportunityCase(state: OpportunityState): OpportunityCase {
  return opportunityCaseFor(state.caseId, state.choice);
}

function feedbackForPlacement(
  caseId: OpportunityCaseId,
  marker: OpportunityDestination,
  first: boolean,
  previous: OpportunityDestination | null,
  correctionMode: boolean,
): { feedback: string; routeReason: string; consequenceMarker: OpportunityDestination | null } {
  const caseLabel = caseId === "parallel" ? "parallel case" : caseId === "transfer" ? "transfer context" : "choice";
  if (first) {
    if (marker === "alternative") {
      return {
        feedback: "You found the option left behind.",
        routeReason: `You pointed to the value given up in this ${caseLabel}. That distinction is the one we keep checking.`,
        consequenceMarker: null,
      };
    }
    return {
      feedback: "Opportunity cost points to the best option you gave up.",
      routeReason:
        "Your first placement pointed at what you chose, so the cost marker now shows the option left behind. Your first answer stays on record.",
      consequenceMarker: "alternative",
    };
  }
  if (previous === "chosen" && marker === "alternative") {
    return {
      feedback: "You moved the marker to the option left behind.",
      routeReason: correctionMode
        ? "You moved the cost from the chosen option to the option left behind. Your first answer stays on record."
        : "You moved the marker from the chosen option to the option left behind. The distinction now matches the definition.",
      consequenceMarker: null,
    };
  }
  if (previous === "alternative" && marker === "chosen") {
    return {
      feedback: "The marker points to what you chose; opportunity cost is the value left behind.",
      routeReason: "You moved the cost from the option left behind to the chosen option. The best alternative is the one given up.",
      consequenceMarker: "alternative",
    };
  }
  return {
    feedback:
      marker === "alternative"
        ? "You found the option left behind."
        : "The marker points to what you chose; opportunity cost is the value left behind.",
    routeReason:
      marker === "alternative"
        ? "The marker points at the option left behind, the value given up."
        : "The marker points at the chosen option; the cost is the best option left behind.",
    consequenceMarker: marker === "alternative" ? null : "alternative",
  };
}

export function opportunityReducer(
  state: OpportunityState,
  action: OpportunityAction,
): OpportunityState {
  switch (action.type) {
    case "set_view":
      return { ...state, viewMode: action.viewMode };
    case "reset":
      return { ...INITIAL_OPPORTUNITY_STATE, viewMode: state.viewMode };
    case "toggle_why":
      return { ...state, showWhy: !state.showWhy };
    case "toggle_full_explanation":
      return { ...state, showFullExplanation: !state.showFullExplanation };
    case "toggle_condition":
      return { ...state, showCondition: !state.showCondition };
    case "choose_use":
      return {
        ...state,
        stage: "compare",
        choice: action.choice,
        caseId: "initial",
        marker: null,
        firstMarker: null,
        correctionMode: false,
        skipped: false,
        preview: false,
        consequenceMarker: null,
        feedback: `You chose ${action.choice === "task" ? "the paid task" : "to meet Maya"}. Both uses stay visible.`,
        routeReason: "Both the chosen use and the option left behind stay on the board so you can move the cost marker.",
      };
    case "not_sure": {
      const choice = state.choice ?? "task";
      return {
        ...state,
        stage: "compare",
        choice,
        caseId: "initial",
        marker: null,
        firstMarker: null,
        correctionMode: false,
        skipped: true,
        preview: true,
        consequenceMarker: null,
        feedback: "Not sure yet is fine. Preview: choosing one use makes the other unavailable.",
        routeReason: "The preview keeps the trade-off visible without treating uncertainty as a miss.",
      };
    }
    case "change_first_answer":
      return {
        ...state,
        correctionMode: true,
        skipped: false,
        preview: false,
        feedback: state.firstMarker
          ? "Your first placement stays on record. Move the marker to the option you mean."
          : "Move the marker to the option you mean. Your first placement stays on record.",
        routeReason:
          "Changing your answer moves the marker on the same board; it does not change the underlying hour choice.",
      };
    case "try_other_choice": {
      if (state.choice === action.choice && state.caseId === "initial" && state.marker === null) {
        return state;
      }
      return {
        ...state,
        stage: "compare",
        choice: action.choice,
        caseId: "initial",
        marker: null,
        firstMarker: null,
        firstAnswerByCase: {},
        correctionMode: false,
        skipped: false,
        preview: false,
        showCondition: false,
        consequenceMarker: null,
        feedback: `The underlying choice changed to ${action.choice === "task" ? "the paid task" : "meeting Maya"}. Both sides updated.`,
        routeReason:
          "Changing the hour choice is separate from changing your opportunity-cost answer, so the marker starts fresh while earlier answers stay in the session log.",
      };
    }
    case "next_case": {
      if (action.caseId === state.caseId) return state;
      const nextFirst = { ...state.firstAnswerByCase };
      delete nextFirst[action.caseId];
      const cameFrom = state.marker;
      const label =
        action.caseId === "parallel"
          ? "Parallel case: a $20 lunch budget with new values."
          : "Transfer context: two paid tasks for the same hour.";
      return {
        ...state,
        stage: "compare",
        choice: state.choice ?? "task",
        caseId: action.caseId,
        marker: null,
        firstMarker: null,
        firstAnswerByCase: nextFirst,
        correctionMode: false,
        skipped: false,
        preview: false,
        showCondition: false,
        consequenceMarker: null,
        feedback: label,
        routeReason:
          cameFrom === "alternative"
            ? "You named the value left behind, so the same distinction is checked with new values."
            : "The same chosen/forgotten comparison stays on the board while the case values change.",
      };
    }
    case "place_marker": {
      if (state.stage !== "compare" || !state.choice) return state;
      const firstForCase = state.firstAnswerByCase[state.caseId] === undefined;
      const previous = state.marker;
      if (!firstForCase && previous === action.marker && !state.correctionMode) return state;
      const sequence = state.sequence + 1;
      const firstAnswerByCase = firstForCase
        ? { ...state.firstAnswerByCase, [state.caseId]: action.marker }
        : state.firstAnswerByCase;
      const firstMarker = firstForCase ? action.marker : state.firstMarker;
      const record: OpportunityResponseRecord = {
        seq: sequence,
        caseId: state.caseId,
        choice: state.choice,
        marker: action.marker,
        firstForCase,
        correctedFrom: firstForCase ? null : previous,
      };
      const result = feedbackForPlacement(
        state.caseId,
        action.marker,
        firstForCase,
        previous,
        state.correctionMode,
      );
      return {
        ...state,
        marker: action.marker,
        firstMarker,
        firstAnswerByCase,
        responses: [...state.responses, record],
        sequence,
        correctionMode: false,
        skipped: false,
        preview: false,
        consequenceMarker: result.consequenceMarker,
        feedback: result.feedback,
        routeReason: result.routeReason,
      };
    }
  }
}

export const OPPORTUNITY_COST_CASE_ORDER: OpportunityCaseId[] = [
  "initial",
  "parallel",
  "transfer",
];

export const OPPORTUNITY_FULL_EXPLANATION =
  "Opportunity cost is the value of the best alternative you give up when making a choice. Here, the hour (or budget) can be used once, so the other use is the alternative to inspect. Which personal choice is best can still depend on what you value more.";

export const OPPORTUNITY_SOURCE_NOTE =
  "Concept: opportunity cost is the value of the next-best alternative forgone. The scenario details are illustrative.";

/** Verified declarative envelope for the isolated repair slice. */
export function buildOpportunityCostActivity(): ActivityEnvelope {
  const sourceRefs = [
    { kind: "concept" as const, id: "cpt_opportunity_cost" },
    { kind: "lesson" as const, id: "opportunity-cost-prototype" },
  ];
  const conceptIds = ["cpt_opportunity_cost"];
  const makeBranch = (
    id: string,
    actionIds: string[],
    outcome: ActivityBranch["when"]["outcome"],
    consequence: string,
    feedback: string,
    interpretation: "supports" | "needs_condition" | "tentative" | "open" | "explicit",
    channel: "concept_trace" | "stated_intent" | "engagement" | "inferred_intent",
    nextKind: ActivityBranch["nextMove"]["kind"],
    nextLabel: string,
    routeReason: string,
  ): ActivityBranch => ({
    id,
    when: { actionIds, outcome },
    consequence,
    feedback,
    evidence: [
      {
        channel,
        interpretation,
        summary: feedback,
        conceptIds,
        sourceRefs,
        persistent: false,
      },
    ],
    nextMove: { kind: nextKind, label: nextLabel, recommendationOnly: true, changesRequiredGate: false },
    routeReason,
    leaksFeedback: false,
  });

  return finalizeActivityEnvelope(
    {
      contractVersion: ACTIVITY_CONTRACT_VERSION,
      id: "act_opportunity_cost_slice",
      adapterId: "opportunity_cost_marker",
      role: "repair",
      pattern: "compare_mark_match",
      target: {
        topic: "opportunity cost",
        conceptIds,
        conceptLabel: "Opportunity cost",
        relationship: "Opportunity cost points to the value of the best option left behind, not the option chosen.",
        context: "lesson",
        acceptedPhase: "learn",
        gate: "lesson_clear",
      },
      purpose: {
        goal: "Tell the chosen option apart from the value given up.",
        move: "Move the cost marker between the two visible options.",
        whyThisMove: "Keeping both options on the board lets the learner see the consequence of placing the marker without leaving the interaction.",
      },
      attention: {
        kind: "purposeful_invitation",
        invitation: "move_marker_to_given_up_value",
        invitationFamily: "compare_mark_match",
        payoff: "The contrast between chosen and left behind becomes visible in the same board.",
        appropriateWhen: "unknown",
      },
      triggerState: { engagement: "unknown", basis: [] },
      response: {
        mode: "marker_placement",
        actions: [
          { id: "place_chosen", label: "Place marker on the chosen option", kind: "mark", accessibleName: "Place opportunity-cost marker on the chosen option" },
          { id: "place_alternative", label: "Place marker on the option left behind", kind: "mark", accessibleName: "Place opportunity-cost marker on the option left behind" },
          { id: "change_answer", label: "Change my first answer", kind: "correct", accessibleName: "Change my first answer and move the same marker" },
          { id: "try_other_choice", label: "Try the other choice", kind: "back", accessibleName: "Change the underlying hour choice and start the marker fresh" },
          { id: "not_sure", label: "Not sure yet", kind: "skip", accessibleName: "Not sure yet: show a small preview without marking it wrong" },
        ],
        expectedConsequences: [
          { actionId: "place_chosen", consequence: "Keeps the answer on record and shows the cost belongs to the option left behind." },
          { actionId: "place_alternative", consequence: "Names the option left behind and opens a parallel case." },
          { actionId: "change_answer", consequence: "Lets the learner move the same marker while preserving the first placement." },
          { actionId: "try_other_choice", consequence: "Updates chosen and left-behind options and starts a fresh answer." },
          { actionId: "not_sure", consequence: "Shows a low-commitment preview without recording a miss." },
        ],
      },
      branches: [
        makeBranch(
          "placed_alternative",
          ["place_alternative"],
          "correct",
          "Marker stays on the option left behind; same chosen and left-behind cards remain visible.",
          "You found the option left behind.",
          "supports",
          "concept_trace",
          "transfer",
          "Try a parallel case or transfer context",
          "The relation held in this case; check it with new values while keeping the same target.",
        ),
        makeBranch(
          "placed_chosen",
          ["place_chosen"],
          "incorrect",
          "The board stays in place and shows the cost belongs to the option left behind; the first answer is preserved.",
          "Opportunity cost points to the best option you gave up.",
          "needs_condition",
          "concept_trace",
          "repair",
          "Place it again in a parallel case",
          "A single answer points at the chosen option, so repair keeps the same board and asks for a fresh placement.",
        ),
        makeBranch(
          "corrected_marker",
          ["change_answer"],
          "any",
          "The marker moves in place while the first placement stays in the session evidence.",
          "Your first answer stays on record while you move the marker.",
          "explicit",
          "stated_intent",
          "repair",
          "Move the marker to the option you mean",
          "Learner correction updates the interpretation without changing the scenario or losing the first answer.",
        ),
        makeBranch(
          "unsure_preview",
          ["not_sure"],
          "skipped",
          "Shows one use as unavailable and asks a smaller question without treating uncertainty as a miss.",
          "Not sure yet is fine. Here is a preview of what became unavailable.",
          "tentative",
          "inferred_intent",
          "reinforce",
          "Try a smaller placement or continue",
          "Uncertainty stays open and calls for a smaller evidence request, not a miss.",
        ),
        makeBranch(
          "other_choice",
          ["try_other_choice"],
          "any",
          "Updates the chosen and left-behind options, then asks for a fresh marker placement.",
          "The underlying choice changed; both sides of the board updated.",
          "explicit",
          "stated_intent",
          "repair",
          "Place the marker again for the updated choice",
          "Changing the hour choice is a separate action from revising the opportunity-cost answer.",
        ),
      ],
      evidence: {
        purpose: "Session-local comparison evidence and explicit revision of an interpretation; never a trait label from one answer.",
        channels: ["concept_trace", "stated_intent", "inferred_intent", "engagement"],
        outputs: [
          { channel: "concept_trace", description: "Marker destination and consequence for the chosen/forgone comparison." },
          { channel: "stated_intent", description: "Explicit correction or separate change of the hour choice." },
          { channel: "inferred_intent", description: "Tentative reading of uncertainty when the learner chooses Not sure yet." },
          { channel: "engagement", description: "Remains unknown; no inference from speed, clicks or time." },
        ],
      },
      provenance: {
        sourceRefs,
        claims: [
          {
            id: "opportunity-cost-definition",
            text: "Opportunity cost is the value of the best option you gave up when making a choice.",
            kind: "factual",
            grounded: true,
            sourceRefs,
          },
          {
            id: "scenario-note",
            text: "The one-hour and lunch examples are illustrative scenarios.",
            kind: "hypothetical",
            grounded: false,
            sourceRefs,
          },
        ],
      },
      accessibility: {
        keyboard: [
          "Tab to the opportunity-cost marker or either option card.",
          "Left and Right arrows move the marker between the chosen and left-behind options.",
          "Enter or Space places the marker on the focused option; Change my first answer keeps the first placement on record.",
        ],
        focusOrder: ["case-context", "board-chosen", "board-alternative", "marker", "feedback", "controls"],
        stateAnnouncements: [
          "Announces the marker's current destination, the chosen/left-behind labels, and the consequence in one sentence.",
          "Announces route reasons and corrections without moving focus away from the board.",
        ],
        textEquivalent:
          "A board with two options: CHOSEN and LEFT BEHIND. A movable opportunity-cost marker can be placed on either. Opportunity cost is the value of the option left behind. Move the marker, then read the consequence or expand the full idea.",
        reducedMotion: {
          behavior: "Marker placement and feedback update immediately with no travelling animation.",
          immediateStateChange: true,
          decorativeMotionRequired: false,
        },
      },
      lifecycle: {
        reset: "Start over returns to the hour choice without erasing earlier prototype answers from the page log.",
        back: "Change my first answer keeps the scenario and moves the same marker; Try the other choice updates the underlying scenario separately.",
        skip: {
          allowed: true,
          penalty: false,
          behavior: "Not sure yet shows a low-commitment preview and is not treated as a miss.",
        },
        resume: "State stays in the same board; a reload starts over because the prototype is non-persistent.",
        correction: {
          allowed: true,
          preservesFirstResponse: true,
          behavior: "Moving the marker after an answer updates the contrast in place and keeps the first answer.",
        },
        failure: {
          copy: ARTIFACT_FAILURE_COPY,
          logEvent: "activity.failed",
          fallback: "The prototype is isolated and non-persistent; no learner session or gate is changed.",
        },
      },
      authority: {
        grading: "host",
        progression: "host",
        persistence: "host",
        security: "host",
        routeChange: "host_only",
      },
      runtimeRef: { kind: "slice", key: "opportunity-cost" },
      verification: { status: "pending", checks: [] },
    },
    ["schema/security audit", "branch/evidence", "provenance", "accessibility", "reduced motion"],
  );
}
