import { describe, expect, it } from "vitest";

import {
  INITIAL_OPPORTUNITY_STATE,
  OPPORTUNITY_COST_CASE_ORDER,
  OPPORTUNITY_FULL_EXPLANATION,
  buildOpportunityCostActivity,
  currentOpportunityCase,
  opportunityCaseFor,
  opportunityReducer,
  type OpportunityState,
} from "@/lib/activity/opportunity-cost";
import { verifyActivityEnvelope } from "@/lib/activity/verify";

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
