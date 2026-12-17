import { describe, expect, it } from "vitest";

import type { Profile, SessionEvent } from "@/lib/domain/schemas";
import {
  isReviewDue,
  isSkipReviewOverdue,
  needsWarmUp,
  reviewDueAt,
  skipReviewState,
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

  it("schedules a review after three consecutive diagnostic skips", () => {
    let seq = 0;
    const at = (minute: number) =>
      new Date(Date.parse("2026-12-01T10:00:00.000Z") + minute * 60_000).toISOString();
    const attempt = (minute: number, skipped: boolean) =>
      ({
        version: 1,
        id: `evt_${++seq}`,
        sessionId: "ses_test",
        seq,
        at: at(minute),
        type: "attempt.recorded",
        payload: {
          attempt: { submittedAt: at(minute), telemetry: { skipped } },
        },
      }) as unknown as SessionEvent;

    expect(skipReviewState([attempt(0, true), attempt(1, true)])).toBeNull();
    // A real answer breaks the streak.
    expect(
      skipReviewState([
        attempt(0, true),
        attempt(1, true),
        attempt(2, false),
        attempt(3, true),
        attempt(4, true),
      ]),
    ).toBeNull();

    const state = skipReviewState([
      attempt(0, true),
      attempt(1, true),
      attempt(2, true),
    ]);
    expect(state).toMatchObject({
      triggeredAt: at(2),
      dueAt: at(2 + 72 * 60),
      resolved: false,
    });
    const overdueBy = 72 * 60 * 60 * 1000;
    expect(
      isSkipReviewOverdue(state, new Date(Date.parse(at(2)) + overdueBy - 1)),
    ).toBe(false);
    expect(isSkipReviewOverdue(state, new Date(Date.parse(at(2)) + overdueBy))).toBe(true);
  });

  it("resolves a skip-triggered review only when a review is completed or declined", () => {
    const trigger = "2026-12-01T10:02:00.000Z";
    const base: SessionEvent[] = [
      {
        version: 1,
        id: "evt_1",
        sessionId: "ses_test",
        seq: 0,
        at: trigger,
        type: "attempt.recorded",
        payload: {
          attempt: { submittedAt: trigger, telemetry: { skipped: true } },
        },
      } as unknown as SessionEvent,
      {
        version: 1,
        id: "evt_2",
        sessionId: "ses_test",
        seq: 1,
        at: trigger,
        type: "attempt.recorded",
        payload: {
          attempt: { submittedAt: trigger, telemetry: { skipped: true } },
        },
      } as unknown as SessionEvent,
      {
        version: 1,
        id: "evt_3",
        sessionId: "ses_test",
        seq: 2,
        at: trigger,
        type: "attempt.recorded",
        payload: {
          attempt: { submittedAt: trigger, telemetry: { skipped: true } },
        },
      } as unknown as SessionEvent,
    ];
    const refreshEvent = (id: string, type: "refresh.completed" | "refresh.skipped", kind: string, at: string) =>
      ({
        version: 1,
        id,
        sessionId: "ses_test",
        seq: 3,
        at,
        type,
        payload: { kind },
      }) as unknown as SessionEvent;

    expect(
      skipReviewState([
        ...base,
        refreshEvent("evt_4", "refresh.completed", "warm_up", "2026-12-02T10:00:00.000Z"),
      ])?.resolved,
    ).toBe(false);
    expect(
      skipReviewState([
        ...base,
        refreshEvent("evt_5", "refresh.completed", "review", "2026-12-02T10:00:00.000Z"),
      ])?.resolved,
    ).toBe(true);
    expect(
      skipReviewState([
        ...base,
        refreshEvent("evt_6", "refresh.skipped", "review", "2026-12-02T10:00:00.000Z"),
      ])?.resolved,
    ).toBe(true);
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
