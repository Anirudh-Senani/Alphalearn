import { describe, expect, it } from "vitest";

import { AssessmentItemSchema, type AssessmentItem } from "@/lib/domain/schemas";
import {
  canSkip,
  initialDiagnosticState,
  MAX_CONSECUTIVE_SKIPS,
  MAX_NUMERIC_ITEMS,
  MAX_WRITTEN_ITEMS,
  recordResult,
  recordSkip,
  selectNextItem,
  tierFor,
  type DiagnosticState,
} from "@/lib/diagnostic/scheduler";

function item(
  strandId: string,
  tier: number,
  options: { seconds?: number; type?: "mcq" | "written" | "numeric"; id?: string } = {},
): AssessmentItem {
  const base = {
    version: 1 as const,
    id: options.id ?? `itm_${strandId}_${tier}_${options.type ?? "mcq"}_${options.seconds ?? 75}`,
    conceptIds: ["cpt_topic"],
    strandId,
    capability: "compute" as const,
    tier,
    prompt: `${strandId} tier ${tier}`,
    expectedSeconds: options.seconds,
  };
  if (options.type === "written") {
    return AssessmentItemSchema.parse({
      ...base,
      type: "written",
      rubric: ["Names the update term.", "Explains the consequence."],
      wordLimit: 300,
    });
  }
  if (options.type === "numeric") {
    return AssessmentItemSchema.parse({
      ...base,
      type: "numeric",
      numericAnswer: 2,
      tolerance: 0.01,
    });
  }
  return AssessmentItemSchema.parse({
    ...base,
    type: "mcq",
    options: [
      { id: "a", label: "Right" },
      { id: "b", label: "Wrong" },
    ],
    correctOptionId: "a",
  });
}

function answered(state: DiagnosticState, bank: AssessmentItem[], id: string, score: number): DiagnosticState {
  const target = bank.find((entry) => entry.id === id);
  if (!target) throw new Error(`Unknown item ${id}`);
  return recordResult(state, {
    itemId: target.id,
    strandId: target.strandId,
    tier: target.tier,
    score,
  });
}

const remaining = { remainingSeconds: 900 };

describe("initial selection", () => {
  it("starts at an accessible tier on the first strand", () => {
    const bank = [item("a", 1), item("a", 2), item("b", 2)];
    const selection = selectNextItem(initialDiagnosticState(), bank, remaining);
    expect(selection.kind).toBe("item");
    if (selection.kind === "item") {
      expect(selection.item.strandId).toBe("a");
      expect(selection.item.tier).toBe(1);
    }
  });

  it("reports exhaustion when every item is served", () => {
    const bank = [item("a", 2)];
    let state = recordSkip(initialDiagnosticState(), bank[0]!);
    const selection = selectNextItem(state, bank, remaining);
    expect(selection).toEqual({ kind: "done", reason: "exhausted" });
  });
});

describe("adaptive climb", () => {
  it("raises the tier after a correct answer on the same strand", () => {
    const bank = [item("a", 2), item("a", 3), item("b", 2)];
    let state = initialDiagnosticState();
    state = answered(state, bank, "itm_a_2_mcq_75", 1);

    const selection = selectNextItem(state, bank, remaining);
    expect(selection.kind === "item" && selection.item.id).toBe("itm_a_3_mcq_75");
  });

  it("prefers the higher tier on an equal-distance tie after a hit", () => {
    const bank = [item("a", 1, { id: "itm_lowcopy" }), item("a", 3, { id: "itm_high" })];
    let state = initialDiagnosticState();
    state = recordResult(state, { itemId: "itm_served", strandId: "a", tier: 1, score: 1 });
    const selection = selectNextItem(state, bank, remaining);
    expect(selection.kind === "item" && selection.item.id).toBe("itm_high");
  });

  it("lowers the tier after a miss", () => {
    const bank = [item("a", 1), item("a", 3)];
    let state = initialDiagnosticState();
    state = answered(state, bank, "itm_a_3_mcq_75", 0);

    const selection = selectNextItem(state, bank, remaining);
    expect(selection.kind === "item" && selection.item.tier).toBe(1);
  });

  it("switches to the least-covered strand every second result", () => {
    const bank = [item("a", 2), item("a", 3), item("b", 2), item("c", 2)];
    let state = initialDiagnosticState();
    state = answered(state, bank, "itm_a_2_mcq_75", 1);
    state = answered(state, bank, "itm_a_3_mcq_75", 1);

    const selection = selectNextItem(state, bank, remaining);
    expect(selection.kind === "item" && selection.item.strandId).toBe("b");
    expect(selection.kind === "item" && selection.item.tier).toBe(2);
  });

  it("falls back to another strand rather than jumping several tiers", () => {
    const bank = [item("a", 5), item("b", 2)];
    let state = initialDiagnosticState();
    state = answered(state, bank, "itm_b_2_mcq_75", 0);
    // Strand a is the least-served strand but only has a tier-5 item.
    state = recordResult(state, {
      itemId: "itm_a_5_mcq_75",
      strandId: "c",
      tier: 2,
      score: 1,
    });
    const selection = selectNextItem(state, [bank[0]!, item("c", 3)], { remainingSeconds: 900 });
    expect(selection.kind === "item" && selection.item.strandId).toBe("c");
  });

  it("computes the desired tier per strand", () => {
    const results = [
      { itemId: "1", strandId: "a", tier: 2, score: 1, skipped: false },
      { itemId: "2", strandId: "a", tier: 3, score: 1, skipped: false },
      { itemId: "3", strandId: "b", tier: 2, score: 0, skipped: false },
    ];
    expect(tierFor("a", results)).toBe(4);
    expect(tierFor("b", results)).toBe(1);
    expect(tierFor("c", results)).toBe(1);
  });

  it("never climbs above the maximum tier", () => {
    const results = [{ itemId: "1", strandId: "a", tier: 5, score: 1, skipped: false }];
    expect(tierFor("a", results)).toBe(5);
  });
});

describe("time awareness", () => {
  it("skips items that cannot be attempted in the remaining time", () => {
    const bank = [item("a", 2, { seconds: 180 }), item("a", 2, { seconds: 30 })];
    const selection = selectNextItem(initialDiagnosticState(), bank, { remainingSeconds: 60 });
    expect(selection.kind === "item" && selection.item.expectedSeconds).toBe(30);
  });

  it("ends when nothing fits", () => {
    const bank = [item("a", 2, { seconds: 180 })];
    const selection = selectNextItem(initialDiagnosticState(), bank, { remainingSeconds: 20 });
    expect(selection).toEqual({ kind: "done", reason: "time" });
  });
});

describe("skip limits", () => {
  it("disables skipping after three consecutive skips", () => {
    const bank = [item("a", 2), item("a", 3), item("b", 2), item("b", 3)];
    let state = initialDiagnosticState();
    expect(canSkip(state)).toBe(true);

    for (let index = 0; index < MAX_CONSECUTIVE_SKIPS; index++) {
      const selection = selectNextItem(state, bank, remaining);
      if (selection.kind !== "item") throw new Error("expected an item");
      state = recordSkip(state, selection.item);
    }

    expect(state.consecutiveSkips).toBe(MAX_CONSECUTIVE_SKIPS);
    expect(state.skipsDisabled).toBe(true);
    expect(canSkip(state)).toBe(false);
  });

  it("resets the consecutive counter on an answer but keeps skipping disabled", () => {
    const bank = [item("a", 2), item("a", 3), item("b", 2), item("b", 3)];
    let state = initialDiagnosticState();
    for (let index = 0; index < MAX_CONSECUTIVE_SKIPS; index++) {
      const selection = selectNextItem(state, bank, remaining);
      if (selection.kind !== "item") throw new Error("expected an item");
      state = recordSkip(state, selection.item);
    }
    state = answered(state, bank, "itm_a_3_mcq_75", 1);
    expect(state.consecutiveSkips).toBe(0);
    expect(state.skipsDisabled).toBe(true);
  });
});


describe("item type caps", () => {
  it("ration written items per sitting even when a matching tier is unserved", () => {
    const written = Array.from({ length: MAX_WRITTEN_ITEMS + 1 }, (_, index) =>
      item("a", 1, { type: "written", id: `itm_w${index}` }),
    );
    const bank = [...written, item("a", 1, { type: "mcq", id: "itm_m1" })];
    let state = initialDiagnosticState();
    for (const entry of written.slice(0, MAX_WRITTEN_ITEMS)) {
      state = recordResult(state, {
        itemId: entry.id,
        strandId: "a",
        tier: 1,
        score: 0,
      });
    }
    const selection = selectNextItem(state, bank, remaining);
    expect(selection.kind === "item" && selection.item.id).toBe("itm_m1");
  });

  it("rations numeric items and ends when only capped types remain", () => {
    const numeric = Array.from({ length: MAX_NUMERIC_ITEMS }, (_, index) =>
      item("a", 1, { type: "numeric", id: `itm_n${index}` }),
    );
    const bank = [...numeric, item("a", 1, { type: "mcq", id: "itm_m1" })];
    let state = initialDiagnosticState();
    for (const entry of numeric) {
      state = recordResult(state, { itemId: entry.id, strandId: "a", tier: 1, score: 0 });
    }
    const selection = selectNextItem(state, bank, remaining);
    expect(selection.kind === "item" && selection.item.id).toBe("itm_m1");

    const served = selectNextItem(state, numeric, remaining);
    expect(served).toEqual({ kind: "done", reason: "exhausted" });
  });
});
