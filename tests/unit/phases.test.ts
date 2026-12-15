import { describe, expect, it } from "vitest";

import {
  assertTransition,
  canTransition,
  IllegalTransitionError,
  isTerminal,
  LEGAL_TRANSITIONS,
  phaseProgress,
  PHASE_ORDER,
} from "@/lib/domain/phases";
import type { SessionPhase } from "@/lib/domain/schemas";

describe("phase machine", () => {
  it("walks the documented happy path", () => {
    const path: SessionPhase[] = [
      "scope",
      "diagnostic",
      "profile",
      "plan",
      "learn",
      "final",
      "report",
      "explore",
      "complete",
    ];
    for (let i = 0; i < path.length - 1; i++) {
      expect(canTransition(path[i]!, path[i + 1]!), `${path[i]} -> ${path[i + 1]}`).toBe(true);
    }
  });

  it("requires a profile before the plan", () => {
    expect(canTransition("diagnostic", "plan")).toBe(false);
    expect(canTransition("scope", "learn")).toBe(false);
  });

  it("allows the assumption loop without skipping the update", () => {
    expect(canTransition("learn", "assumption")).toBe(true);
    expect(canTransition("assumption", "update")).toBe(true);
    expect(canTransition("assumption", "final")).toBe(false);
    expect(canTransition("update", "final")).toBe(true);
  });

  it("can go back to learning after an update", () => {
    expect(canTransition("update", "learn")).toBe(true);
  });

  it("treats complete as terminal", () => {
    expect(isTerminal("complete")).toBe(true);
    for (const phase of PHASE_ORDER) {
      if (phase === "complete") continue;
      expect(canTransition(phase, "complete")).toBe(phase === "report" || phase === "explore");
    }
  });

  it("never leaves the report without an acknowledgement path", () => {
    expect(LEGAL_TRANSITIONS.report).toEqual(["explore", "complete"]);
  });

  it("throws a typed error for an illegal transition", () => {
    expect(() => assertTransition("scope", "final")).toThrow(IllegalTransitionError);
    try {
      assertTransition("scope", "final");
    } catch (error) {
      expect(error).toMatchObject({ from: "scope", to: "final" });
    }
  });

  it("reports completion progress", () => {
    expect(phaseProgress("scope")).toBe(0);
    expect(phaseProgress("complete")).toBe(100);
    expect(phaseProgress("final")).toBeGreaterThan(phaseProgress("learn"));
    expect(phaseProgress("learn")).toBeGreaterThan(phaseProgress("plan"));
  });
});
