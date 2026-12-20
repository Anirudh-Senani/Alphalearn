import { describe, expect, it } from "vitest";

import { diagnosticInsights, publicItemView } from "@/lib/diagnostic/view";
import type {
  AssessmentItem,
  Attempt,
  DiagnosticBlueprint,
  Scope,
} from "@/lib/domain/schemas";

const scope: Scope = {
  version: 1,
  goal: "be able to predict momentum",
  strands: [
    { id: "strand_1", label: "The update rule" },
    { id: "strand_2", label: "Why it helps" },
  ],
  prerequisites: [],
  verdict: "accepted",
  diagnosticBudgetSeconds: 1200,
};

function item(id: string, strandId: string, tier: number): AssessmentItem {
  return {
    version: 1,
    id,
    type: "mcq",
    conceptIds: [`cpt_${strandId}`],
    strandId,
    capability: "interpret",
    tier,
    prompt: `Prompt ${id}`,
    options: [
      { id: "a", label: "Right" },
      { id: "b", label: "Wrong", misconception: "Secret distractor note." },
    ],
    correctOptionId: "a",
    rubric: [],
    sourceIds: [],
  };
}

function attempt(
  itemId: string,
  overrides: {
    kind?: "mcq" | "written";
    totalMs?: number;
    skipped?: boolean;
    score?: number;
  } = {},
): Attempt {
  const at = "2026-12-19T10:00:00.000Z";
  return {
    version: 1,
    id: `att_${itemId}`,
    sessionId: "ses_test",
    itemId,
    conceptIds: ["cpt_strand_1"],
    capability: "interpret",
    tier: 1,
    startedAt: at,
    submittedAt: at,
    answer:
      overrides.kind === "written"
        ? { kind: "written", text: "A written answer." }
        : overrides.skipped
          ? { kind: "unanswered" }
          : { kind: "mcq", optionId: "a" },
    telemetry: {
      totalMs: overrides.totalMs ?? 30_000,
      selectionTrace: [],
      revisionCount: 0,
      rewriteCount: 0,
      skipped: overrides.skipped ?? false,
    },
    grading:
      overrides.kind === "written"
        ? undefined
        : {
            status: overrides.skipped
              ? "unanswered"
              : (overrides.score ?? 1) >= 0.8
                ? "correct"
                : "incorrect",
            score: overrides.score ?? 1,
            rationale: "Because.",
            criterionScores: [],
            grader: "deterministic",
            gradedAt: at,
          },
  };
}

describe("diagnostic insights", () => {
  const blueprint: DiagnosticBlueprint = {
    version: 1,
    id: "bp_1",
    sessionId: "ses_test",
    createdAt: "2026-12-19T10:00:00.000Z",
    items: [
      item("itm_1", "strand_1", 1),
      item("itm_2", "strand_2", 1),
      item("itm_3", "strand_1", 2),
      item("itm_4", "strand_2", 2),
      item("itm_5", "strand_1", 3),
      item("itm_6", "strand_2", 3),
      item("itm_7", "strand_1", 4),
      item("itm_8", "strand_2", 4),
    ],
  };

  it("reports pacing, skipped/unanswered and written handling without correctness", () => {
    const attempts = [
      attempt("itm_1", { totalMs: 40_000 }),
      attempt("itm_2", { totalMs: 110_000 }),
      attempt("itm_3", { skipped: true }),
      attempt("itm_4", { kind: "written", totalMs: 120_000 }),
    ];
    const insights = diagnosticInsights({ attempts, blueprint, scope });
    expect(insights.length).toBeGreaterThanOrEqual(3);
    const joined = insights.join(" ");
    expect(joined).toContain("averaging");
    expect(joined).toContain("Most of your time went to");
    expect(joined).toContain("unanswered, not wrong");
    expect(joined).toContain("graded after the timer closed");
    expect(joined).not.toMatch(/correct|incorrect|right|wrong answer|score/i);
    expect(joined).not.toContain("Secret distractor note");
  });

  it("keeps answer keys out of the public item view", () => {
    const view = publicItemView(item("itm_1", "strand_1", 2), scope);
    expect(view).not.toBeNull();
    expect(JSON.stringify(view)).not.toContain("correctOptionId");
    expect(JSON.stringify(view)).not.toContain("Secret distractor note");
    expect(view?.strandLabel).toBe("The update rule");
  });
});
