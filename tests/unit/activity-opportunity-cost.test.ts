import { describe, expect, it } from "vitest";

import {
  INITIAL_OPPORTUNITY_STATE,
  OPPORTUNITY_COST_CASE_ORDER,
  OPPORTUNITY_FULL_EXPLANATION,
  buildOpportunityCostActivity,
  currentOpportunityCase,
  describeOpportunityActionKey,
  isOpportunityEvidenceAction,
  opportunityActionEnvelopeId,
  opportunityActionKey,
  opportunityBranchIdForState,
  opportunityCaseFor,
  opportunityCostHandoff,
  opportunityPlacementFirstResponse,
  opportunityReducer,
  parseOpportunityActionKey,
  type OpportunityEvidenceAction,
  type OpportunityState,
} from "@/lib/activity/opportunity-cost";
import { opportunityCostEntryForNode } from "@/lib/activity/opportunity-cost-entry";
import { verifyActivityEnvelope } from "@/lib/activity/verify";
import type { LessonPackage, PathNode, Scope } from "@/lib/domain/schemas";

function startTask(): OpportunityState {
  return opportunityReducer(INITIAL_OPPORTUNITY_STATE, { type: "choose_use", choice: "task" });
}

describe("opportunity-cost marker slice", () => {
  it("starts with an explicit choice and a same-board comparison", () => {
    expect(INITIAL_OPPORTUNITY_STATE.stage).toBe("choose");
    expect(opportunityReducer(INITIAL_OPPORTUNITY_STATE, { type: "place_marker", marker: "chosen" })).toBe(
      INITIAL_OPPORTUNITY_STATE,
    );
    const compare = startTask();
    expect(compare.stage).toBe("compare");
    expect(compare.choice).toBe("task");
    expect(compare.marker).toBeNull();
    expect(currentOpportunityCase(compare).chosen.title).toContain("design task");
    expect(currentOpportunityCase(compare).alternative.title).toContain("Maya");
    expect(compare.responses).toEqual([]);
  });

  it("keeps the first answer on record during correction", () => {
    const first = opportunityReducer(startTask(), { type: "place_marker", marker: "chosen" });
    expect(first.marker).toBe("chosen");
    expect(first.firstMarker).toBe("chosen");
    expect(first.firstAnswerByCase.initial).toBe("chosen");
    expect(first.consequenceMarker).toBe("alternative");
    expect(first.feedback).toContain("best option you gave up");
    expect(first.responses).toHaveLength(1);
    expect(first.responses[0]).toMatchObject({
      seq: 1,
      caseId: "initial",
      marker: "chosen",
      firstForCase: true,
      correctedFrom: null,
    });

    const correcting = opportunityReducer(first, { type: "change_first_answer" });
    expect(correcting.correctionMode).toBe(true);
    expect(correcting.marker).toBe("chosen");
    expect(correcting.feedback).toContain("first placement stays on record");
    expect(correcting.routeReason).toContain("does not change the underlying hour choice");

    const corrected = opportunityReducer(correcting, { type: "place_marker", marker: "alternative" });
    expect(corrected.marker).toBe("alternative");
    expect(corrected.firstMarker).toBe("chosen");
    expect(corrected.firstAnswerByCase.initial).toBe("chosen");
    expect(corrected.consequenceMarker).toBeNull();
    expect(corrected.routeReason).toContain("first answer stays on record");
    expect(corrected.responses).toHaveLength(2);
    expect(corrected.responses[1]).toMatchObject({
      seq: 2,
      marker: "alternative",
      firstForCase: false,
      correctedFrom: "chosen",
    });

    // Re-placing the same destination with no change does not add a duplicate trace.
    expect(opportunityReducer(corrected, { type: "place_marker", marker: "alternative" })).toBe(
      corrected,
    );
  });

  it("ignores correction, other-choice and case actions that have no available state yet", () => {
    expect(
      opportunityReducer(INITIAL_OPPORTUNITY_STATE, { type: "change_first_answer" }),
    ).toBe(INITIAL_OPPORTUNITY_STATE);
    expect(
      opportunityReducer(INITIAL_OPPORTUNITY_STATE, {
        type: "try_other_choice",
        choice: "maya",
      }),
    ).toBe(INITIAL_OPPORTUNITY_STATE);
    const chosen = opportunityReducer(startTask(), { type: "choose_use", choice: "task" });
    expect(opportunityReducer(chosen, { type: "next_case", caseId: "parallel" })).toBe(chosen);
    expect(opportunityReducer(chosen, { type: "change_first_answer" })).toBe(chosen);
  });

  it("treats Not sure yet as a preview that records no miss and stays open", () => {
    const preview = opportunityReducer(INITIAL_OPPORTUNITY_STATE, { type: "not_sure" });
    expect(preview).toMatchObject({
      stage: "compare",
      skipped: true,
      preview: true,
      marker: null,
    });
    expect(preview.responses).toEqual([]);
    expect(preview.routeReason).toContain("without treating uncertainty as a miss");

    const placed = opportunityReducer(preview, { type: "place_marker", marker: "alternative" });
    expect(placed.preview).toBe(false);
    expect(placed.skipped).toBe(false);
    expect(placed.feedback).toBe("You found the option left behind.");
    expect(placed.responses).toHaveLength(1);
  });

  it("starts the marker fresh when trying the other hour choice while keeping the log", () => {
    const first = opportunityReducer(startTask(), { type: "place_marker", marker: "chosen" });
    const other = opportunityReducer(first, { type: "try_other_choice", choice: "maya" });
    expect(other.choice).toBe("maya");
    expect(other.marker).toBeNull();
    expect(other.firstMarker).toBeNull();
    expect(other.firstAnswerByCase).toEqual({});
    expect(other.responses).toHaveLength(1);
    expect(other.routeReason).toContain("earlier answers stay in the session log");
    expect(currentOpportunityCase(other).chosen.title).toContain("Maya");

    const noop = opportunityReducer(other, { type: "try_other_choice", choice: "maya" });
    expect(noop).toBe(other);

    const second = opportunityReducer(other, { type: "place_marker", marker: "chosen" });
    expect(second.responses).toHaveLength(2);
    expect(second.responses[1]?.seq).toBe(2);
    expect(second.firstAnswerByCase.initial).toBe("chosen");
  });

  it("moves through parallel and transfer cases without reusing prior first answers", () => {
    expect(OPPORTUNITY_COST_CASE_ORDER).toEqual(["initial", "parallel", "transfer"]);
    const first = opportunityReducer(startTask(), { type: "place_marker", marker: "alternative" });
    expect(first.routeReason).toContain("value given up");

    const parallel = opportunityReducer(first, { type: "next_case", caseId: "parallel" });
    expect(parallel.caseId).toBe("parallel");
    expect(parallel.marker).toBeNull();
    expect(parallel.firstAnswerByCase.parallel).toBeUndefined();
    expect(currentOpportunityCase(parallel)).toMatchObject({
      context: expect.stringContaining("$20 lunch budget"),
      chosen: { title: "Café lunch" },
      alternative: { title: "$12 lunch and keep $8" },
    });
    expect(parallel.routeReason).toContain("new values");
    expect(opportunityReducer(parallel, { type: "next_case", caseId: "parallel" })).toBe(parallel);

    const parallelPlaced = opportunityReducer(parallel, {
      type: "place_marker",
      marker: "alternative",
    });
    expect(parallelPlaced.firstAnswerByCase).toMatchObject({
      initial: "alternative",
      parallel: "alternative",
    });

    const transfer = opportunityReducer(parallelPlaced, { type: "next_case", caseId: "transfer" });
    expect(currentOpportunityCase(transfer)).toMatchObject({
      context: "One hour can go to one task, not both.",
      chosen: { title: "$30 design task" },
      alternative: { title: "$12 task" },
    });
    expect(transfer.firstAnswerByCase.transfer).toBeUndefined();
  });

  it("supports visual/text formats, explanation toggles, reset and immediate state changes", () => {
    const text = opportunityReducer(INITIAL_OPPORTUNITY_STATE, {
      type: "set_view",
      viewMode: "text",
    });
    expect(text.viewMode).toBe("text");
    expect(opportunityReducer(text, { type: "toggle_why" }).showWhy).toBe(true);
    expect(
      opportunityReducer(text, { type: "toggle_full_explanation" }).showFullExplanation,
    ).toBe(true);
    expect(opportunityReducer(text, { type: "toggle_condition" }).showCondition).toBe(true);
    expect(OPPORTUNITY_FULL_EXPLANATION).toContain("best alternative you give up");

    const reset = opportunityReducer(
      { ...text, marker: "chosen", responses: [firstRecord()] },
      { type: "reset" },
    );
    expect(reset).toEqual({ ...INITIAL_OPPORTUNITY_STATE, viewMode: "text" });
  });

  it("keeps cases deterministic and the envelope verified with safe lifecycle", () => {
    expect(opportunityCaseFor("initial", "task")).toEqual(opportunityCaseFor("initial", "task"));
    expect(opportunityCaseFor("initial", "maya").chosen.title).toContain("Maya");

    const envelope = buildOpportunityCostActivity();
    expect(verifyActivityEnvelope(envelope)).toMatchObject({ ok: true, failures: [] });
    expect(envelope.pattern).toBe("compare_mark_match");
    expect(envelope.lifecycle.skip).toMatchObject({ allowed: true, penalty: false });
    expect(envelope.lifecycle.correction).toMatchObject({
      allowed: true,
      preservesFirstResponse: true,
    });
    expect(envelope.accessibility.reducedMotion).toMatchObject({
      immediateStateChange: true,
      decorativeMotionRequired: false,
    });
    expect(envelope.branches.every((branch) => branch.nextMove.changesRequiredGate === false)).toBe(
      true,
    );
    const actionIds = new Set(envelope.response.actions.map((action) => action.id));
    for (const branch of envelope.branches) {
      for (const actionId of branch.when.actionIds) {
        expect(actionIds.has(actionId)).toBe(true);
      }
      expect(branch.evidence.length).toBeGreaterThan(0);
    }
  });

  it("maps every host evidence action to an advertised envelope action and verified handoff branch", () => {
    const envelope = buildOpportunityCostActivity();
    const advertised = new Set(envelope.response.actions.map((action) => action.id));
    const actions: OpportunityEvidenceAction[] = [
      { type: "choose_use", choice: "task" },
      { type: "choose_use", choice: "maya" },
      { type: "not_sure" },
      { type: "place_marker", marker: "chosen" },
      { type: "place_marker", marker: "alternative" },
      { type: "change_first_answer" },
      { type: "try_other_choice", choice: "maya" },
      { type: "next_case", caseId: "parallel" },
      { type: "next_case", caseId: "transfer" },
      { type: "next_case", caseId: "initial" },
    ];
    for (const action of actions) {
      expect(isOpportunityEvidenceAction(action)).toBe(true);
      const key = opportunityActionKey(action);
      expect(parseOpportunityActionKey(key)).toEqual(action);
      expect(describeOpportunityActionKey(key).length).toBeGreaterThan(4);
      expect(advertised.has(opportunityActionEnvelopeId(action))).toBe(true);

      // Every replayed state selects a verified branch whose recommendation never moves a gate.
      const state = opportunityReducer(
        opportunityReducer(INITIAL_OPPORTUNITY_STATE, { type: "choose_use", choice: "task" }),
        action,
      );
      const handoff = opportunityCostHandoff(state, envelope);
      expect(handoff.branchId).toBe(opportunityBranchIdForState(state));
      expect(
        envelope.branches.some(
          (branch) =>
            branch.id === handoff.branchId &&
            branch.nextMove.kind === handoff.kind &&
            branch.nextMove.changesRequiredGate === false,
        ),
      ).toBe(true);
      expect(handoff.changesRequiredGate).toBe(false);
    }
    expect(isOpportunityEvidenceAction({ type: "set_view", viewMode: "text" })).toBe(false);
    expect(parseOpportunityActionKey("place_marker:somewhere")).toBeNull();
  });

  it("derives repair, transfer and continuation handoffs from the current state", () => {
    const envelope = buildOpportunityCostActivity();
    const chosen = opportunityCostHandoff(
      opportunityReducer(startTask(), { type: "place_marker", marker: "chosen" }),
      envelope,
    );
    expect(chosen).toMatchObject({
      branchId: "placed_chosen",
      kind: "repair",
      changesRequiredGate: false,
    });
    expect(chosen.consequence).toContain("cost belongs to the option left behind");

    const alternative = opportunityReducer(startTask(), {
      type: "place_marker",
      marker: "alternative",
    });
    const transfer = opportunityCostHandoff(alternative, envelope);
    expect(transfer).toMatchObject({
      branchId: "placed_alternative",
      kind: "transfer",
      changesRequiredGate: false,
    });
    expect(transfer.routeReason).toContain("check it with new values");

    const chosenState = opportunityReducer(startTask(), {
      type: "place_marker",
      marker: "chosen",
    });
    const corrected = opportunityReducer(
      opportunityReducer(chosenState, { type: "change_first_answer" }),
      { type: "place_marker", marker: "alternative" },
    );
    expect(opportunityCostHandoff(corrected, envelope)).toMatchObject({
      branchId: "placed_alternative",
      kind: "transfer",
    });
    expect(corrected.firstAnswerByCase.initial).toBe("chosen");
    expect(corrected.responses[1]).toMatchObject({
      marker: "alternative",
      firstForCase: false,
      correctedFrom: "chosen",
    });
    expect(corrected.consequenceMarker).toBeNull();

    const continued = opportunityCostHandoff(
      opportunityReducer(INITIAL_OPPORTUNITY_STATE, { type: "choose_use", choice: "maya" }),
      envelope,
    );
    expect(continued).toMatchObject({ branchId: "choose_use", kind: "continue" });
    expect(opportunityPlacementFirstResponse(corrected, "initial", "chosen")).toContain(
      "CHOSEN: Finish the paid design task",
    );
    expect(opportunityPlacementFirstResponse(corrected, "initial", "alternative")).toContain(
      "LEFT BEHIND: Meet Maya",
    );
  });
});

const opportunityScope: Scope = {
  version: 1,
  goal: "be able to explain the opportunity cost of a choice",
  strands: [
    {
      id: "strand_1",
      label: "Chosen use and forgone value",
      description: "Opportunity cost is the value of the next-best alternative given up.",
    },
    { id: "strand_2", label: "Everyday trade-offs" },
  ],
  prerequisites: [],
  verdict: "accepted",
  diagnosticBudgetSeconds: 900,
};

const opportunityNode: PathNode = {
  id: "nod_1",
  conceptId: "cpt_strand_1",
  label: "Chosen use and forgone value",
  kind: "critical",
  status: "current",
  targetTier: 3,
  reason: "One diagnostic miss left the distinction open.",
  activityTypes: ["mcq"],
  requires: [],
};

const opportunityLesson: LessonPackage = {
  version: 1,
  nodeId: "nod_1",
  reading: {
    title: "Chosen use and value left behind",
    paragraphs: [
      "Opportunity cost is the value of the best alternative you give up when you choose.",
      "Keeping both uses visible shows the chosen use and the option left behind.",
    ],
    keyPoints: [
      "Opportunity cost points to the best option given up.",
      "The chosen option is not itself the opportunity cost.",
    ],
    equations: [],
    keyTerms: [
      {
        term: "opportunity cost",
        meaning: "The value of the next-best alternative forgone.",
      },
    ],
  },
  checks: [
    {
      item: {
        version: 1,
        id: "itm_opp_1",
        conceptIds: ["cpt_strand_1"],
        strandId: "strand_1",
        capability: "interpret",
        tier: 2,
        type: "mcq",
        prompt: "Which option is the opportunity cost of a choice?",
        options: [
          { id: "a", label: "The best alternative you gave up", misconception: "" },
          { id: "b", label: "The option you chose", misconception: "Confuses chosen value with cost." },
        ],
        correctOptionId: "a",
        rubric: [],
        sourceIds: [],
      },
      explanation: "Opportunity cost points to the best alternative left behind.",
    },
  ],
  repair: "Point the marker at the option left behind, not option chosen.",
  createdAt: "2026-12-20T10:00:00.000Z",
  model: "mock",
};

describe("opportunity-cost integration entry condition", () => {
  it("enters only when the accepted scope and active lesson target the same opportunity-cost concept", () => {
    const entry = opportunityCostEntryForNode({
      session: { topic: "choosing how to spend one free hour" },
      scope: opportunityScope,
      node: opportunityNode,
      lesson: opportunityLesson,
    });
    expect(entry).not.toBeNull();
    expect(entry).toMatchObject({
      conceptId: "cpt_strand_1",
      conceptLabel: "Chosen use and forgone value",
    });
    expect(entry?.topic).toContain("choosing how to spend one free hour");
    expect(entry?.relationship).toContain("best option left behind");
    expect(entry?.sourceRefs).toEqual(
      expect.arrayContaining([
        { kind: "concept", id: "cpt_strand_1" },
        { kind: "lesson", id: "nod_1" },
        { kind: "scope", id: "scope:strand_1" },
      ]),
    );

    const envelope = buildOpportunityCostActivity(entry!);
    expect(verifyActivityEnvelope(envelope)).toMatchObject({ ok: true, failures: [] });
    expect(envelope.target).toMatchObject({
      conceptIds: ["cpt_strand_1"],
      conceptLabel: "Chosen use and forgone value",
      context: "lesson",
      acceptedPhase: "learn",
      gate: "lesson_clear",
    });
    expect(envelope.provenance.sourceRefs).toEqual(entry!.sourceRefs);
    expect(envelope.branches.every((branch) => branch.nextMove.changesRequiredGate === false)).toBe(
      true,
    );
  });

  it("never launches for unrelated topics, mismatched concepts, optional nodes or unaccepted scopes", () => {
    const momentumScope: Scope = {
      ...opportunityScope,
      goal: "predict how momentum changes a descent path",
      strands: [
        { id: "strand_1", label: "The update rule", description: "Velocity and gradient." },
      ],
    };
    const momentumLesson: LessonPackage = {
      ...opportunityLesson,
      reading: {
        ...opportunityLesson.reading,
        title: "Velocity carries across steps",
        paragraphs: [
          "Momentum carries a running velocity forward.",
          "The coefficient controls how much prior direction survives.",
        ],
      },
    };
    // A wrong answer alone (represented by a miss on an unrelated scope/node)
    // never causes the opportunity-cost board to launch.
    expect(
      opportunityCostEntryForNode({
        session: { topic: "gradient descent with momentum" },
        scope: momentumScope,
        node: { ...opportunityNode, conceptId: "cpt_strand_1", label: "The update rule" },
        lesson: momentumLesson,
      }),
    ).toBeNull();
    // Even with an opportunity-cost lesson, an unrelated accepted scope blocks entry.
    expect(
      opportunityCostEntryForNode({
        session: { topic: "gradient descent with momentum" },
        scope: momentumScope,
        node: opportunityNode,
        lesson: opportunityLesson,
      }),
    ).toBeNull();
    // A matching scope does not leak the board onto a node absent from its strands.
    expect(
      opportunityCostEntryForNode({
        session: { topic: "gradient descent with momentum" },
        scope: opportunityScope,
        node: { ...opportunityNode, conceptId: "cpt_strand_99" },
        lesson: opportunityLesson,
      }),
    ).toBeNull();
    expect(
      opportunityCostEntryForNode({
        session: { topic: "choosing how to spend one free hour" },
        scope: opportunityScope,
        node: { ...opportunityNode, kind: "optional" },
        lesson: opportunityLesson,
      }),
    ).toBeNull();
    expect(
      opportunityCostEntryForNode({
        session: { topic: "choosing how to spend one free hour" },
        scope: { ...opportunityScope, verdict: "refused_unsupported" },
        node: opportunityNode,
        lesson: opportunityLesson,
      }),
    ).toBeNull();
    expect(
      opportunityCostEntryForNode({
        session: { topic: "choosing how to spend one free hour" },
        scope: opportunityScope,
        node: opportunityNode,
        lesson: null,
      }),
    ).toBeNull();

    // A lesson whose accepted scope and node merely mention cost without a
    // trade-off relationship is not enough to force the metaphor.
    const genericLesson: LessonPackage = {
      ...opportunityLesson,
      reading: {
        ...opportunityLesson.reading,
        title: "Compute the cost",
        paragraphs: [
          "Multiply the number of items by the unit price.",
          "Add the shipping fee to get the total cost.",
        ],
      },
    };
    expect(
      opportunityCostEntryForNode({
        session: { topic: "shopping arithmetic" },
        scope: {
          ...opportunityScope,
          goal: "add prices to find total cost",
          strands: [{ id: "strand_1", label: "Total cost" }],
        },
        node: { ...opportunityNode, conceptId: "cpt_strand_1", label: "Total cost" },
        lesson: genericLesson,
      }),
    ).toBeNull();

    // A generic "trade-off" in an unrelated subject never triggers the metaphor.
    expect(
      opportunityCostEntryForNode({
        session: { topic: "bias-variance tradeoff in model fitting" },
        scope: {
          ...opportunityScope,
          goal: "explain the bias-variance tradeoff",
          strands: [{ id: "strand_1", label: "Bias-variance tradeoff" }],
        },
        node: { ...opportunityNode, conceptId: "cpt_strand_1", label: "Bias-variance tradeoff" },
        lesson: {
          ...opportunityLesson,
          reading: {
            ...opportunityLesson.reading,
            title: "Bias-variance tradeoff",
            paragraphs: [
              "A more flexible model lowers bias and raises variance.",
              "Choose complexity to balance the tradeoff on new data.",
            ],
          },
        },
      }),
    ).toBeNull();
  });
});

function firstRecord() {
  return {
    seq: 1,
    caseId: "initial" as const,
    choice: "task" as const,
    marker: "chosen" as const,
    firstForCase: true,
    correctedFrom: null,
  };
}
