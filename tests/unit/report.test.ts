import { describe, expect, it } from "vitest";

import type { Profile } from "@/lib/domain/schemas";
import {
  isReviewDue,
  needsWarmUp,
  reviewDueAt,
} from "@/lib/review/schedule";
import { profileShifts, renderReportMarkdown, type ReportModel } from "@/lib/report/build";

const now = "2026-12-16T12:00:00.000Z";

function profile(status: "held" | "gap", confidence: number, generatedAt: string): Profile {
  return {
    version: 1,
    sessionId: "ses_test",
    generatedAt,
    beliefs: [
      {
        version: 1,
        id: "bel_1",
        conceptId: "cpt_strand_1",
        capability: "interpret",
        status,
        confidence,
        evidenceIds: [],
        updatedAt: generatedAt,
      },
    ],
    hypotheses: [],
    unknowns: [],
  };
}

describe("review schedule", () => {
  it("surfaces a completed topic seven days after completion", () => {
    expect(reviewDueAt("2026-12-01T00:00:00.000Z")).toBe("2026-12-08T00:00:00.000Z");
    expect(isReviewDue("2026-12-01T00:00:00.000Z", new Date("2026-12-07T23:59:59.000Z"))).toBe(
      false,
    );
    expect(isReviewDue("2026-12-01T00:00:00.000Z", new Date("2026-12-08T00:00:00.000Z"))).toBe(
      true,
    );
  });

  it("offers a warm-up only after a full idle day", () => {
    expect(needsWarmUp("2026-12-15T12:00:01.000Z", new Date(now))).toBe(false);
    expect(needsWarmUp("2026-12-15T12:00:00.000Z", new Date(now))).toBe(true);
  });
});

describe("report shifts", () => {
  it("compares the first and latest profile and marks the direction", () => {
    const labels = new Map([["cpt_strand_1", "The update rule"]]);
    const shifts = profileShifts(
      profile("gap", 0.3, "2026-12-01T00:00:00.000Z"),
      profile("held", 0.85, now),
      labels,
    );
    expect(shifts).toHaveLength(1);
    expect(shifts[0]).toMatchObject({
      label: "The update rule",
      beforeStatus: "gap",
      afterStatus: "held",
      direction: "up",
    });
  });

  it("marks an unmeasured first profile", () => {
    const shifts = profileShifts(null, profile("held", 0.8, now), new Map());
    expect(shifts[0]?.beforeStatus).toBeNull();
    expect(shifts[0]?.label).toBe("Unlabelled strand");
  });
});

describe("report markdown", () => {
  it("always carries the profile, node and uncertainty sections", () => {
    const report: ReportModel = {
      session: {
        version: 1,
        id: "ses_test",
        title: "Gradient descent with momentum",
        topic: "momentum",
        phase: "report",
        status: "active",
        createdAt: now,
        updatedAt: now,
        lastActivityAt: now,
        memoryPolicy: { mode: "carry", persistSession: true },
        stats: {
          attempts: 0,
          gradedAttempts: 0,
          criticalNodesCleared: 0,
          criticalNodesTotal: 0,
        },
      },
      scope: null,
      path: null,
      review: null,
      passed: true,
      completedAt: now,
      before: null,
      after: null,
      shifts: [],
      nodes: [],
      uncertainties: [],
      unknowns: [],
      evidence: [],
      generatedAt: now,
    };
    const markdown = renderReportMarkdown(report);
    expect(markdown).toContain("# Gradient descent with momentum");
    expect(markdown).toContain("## Profile, before and after");
    expect(markdown).toContain("## Nodes and final evidence");
    expect(markdown).toContain("## Remaining uncertainty");
    expect(markdown).toContain("Outcome: passed the final review");
  });
});
