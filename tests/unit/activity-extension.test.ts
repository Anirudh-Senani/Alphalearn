import { describe, expect, it } from "vitest";

import { analyzeLessonExtension } from "@/lib/activity/extension";
import type { LessonPackage, PathNode } from "@/lib/domain/schemas";

const sessionId = "ses_extension";
const node: PathNode = {
  id: "nod_1",
  conceptId: "cpt_opportunity_cost",
  label: "Opportunity cost",
  kind: "critical",
  status: "cleared",
  targetTier: 2,
  reason: "The goal depends on it.",
  activityTypes: ["written"],
  requires: [],
};
const lesson: LessonPackage = {
  version: 1,
  nodeId: node.id,
  reading: {
    title: "Opportunity cost",
    paragraphs: [
      "Opportunity cost is the value of the best alternative you give up when choosing.",
      "A limited hour or budget can be used only once.",
    ],
    keyPoints: [
      "Opportunity cost is the value of the best alternative forgone.",
      "Only one use fits a limited resource.",
    ],
    equations: [],
    keyTerms: [
      { term: "opportunity cost", meaning: "The best alternative given up in a choice." },
    ],
  },
  checks: [
    {
      item: {
        version: 1,
        id: "itm_1",
        conceptIds: [node.conceptId],
        strandId: "strand_1",
        capability: "interpret",
        tier: 2,
        type: "mcq",
        prompt: "Which option is left behind?",
        options: [
          { id: "a", label: "The best alternative given up", misconception: "" },
          { id: "b", label: "The chosen option", misconception: "Points at the chosen option." },
        ],
        correctOptionId: "a",
        rubric: [],
        sourceIds: [],
      },
      explanation: "Opportunity cost names the best alternative forgone.",
    },
  ],
  repair: "Separate the chosen option from the alternative given up.",
  createdAt: "2026-12-20T10:00:00.000Z",
  model: "mock",
};

function analyze(response: string) {
  return analyzeLessonExtension({ sessionId, node, lesson, response });
}

describe("lesson extension grounding", () => {
  it("separates supported ideas, conditions and open connections with lesson sources", () => {
    const result = analyze(
      "Opportunity cost is the value of the best alternative forgone. If the hour is limited, only one use fits a limited resource.",
    );
    expect(result.hasSupportedLink).toBe(true);
    expect(result.feedback.supported.length).toBeGreaterThan(0);
    expect(result.feedback.needsCondition).toEqual([]);
    expect(result.feedback.newConnection.length).toBeGreaterThan(0);
    expect(result.feedback.newConnection[0]?.open).toBe(true);
    expect(result.feedback.newConnection[0]?.groundedIn).toEqual([]);
    expect(result.feedback.supported[0]?.groundedIn).toEqual([
      { kind: "concept", id: "cpt_opportunity_cost" },
      { kind: "lesson", id: `${sessionId}:nod_1` },
    ]);
    expect(result.feedback.supported[0]?.localPhrase.length).toBeGreaterThan(0);
    expect(result.interpretedConceptLinks).toEqual([
      { kind: "concept", id: "cpt_opportunity_cost" },
    ]);
    expect(result.feedback.sourceNote).toContain("feedback cite this lesson");
  });

  it("flags an absolute claim as needing a condition or test", () => {
    const result = analyze("Opportunity cost is always the value of the best alternative forgone.");
    expect(result.feedback.supported.length).toBeGreaterThan(0);
    expect(result.needsCondition).toBe(true);
    expect(result.feedback.needsCondition[0]?.text).toContain('removes a condition');
    expect(result.feedback.needsCondition[0]?.groundedIn.length).toBe(2);
  });

  it("does not treat a word containing a cue as an absolute claim", () => {
    const result = analyze(
      "If a small choice is made, opportunity cost is the value of the best alternative forgone.",
    );
    expect(result.feedback.supported.length).toBeGreaterThan(0);
    expect(result.feedback.needsCondition).toEqual([]);
  });

  it("leaves an unsupported extension open and testable without inventing a correction", () => {
    const result = analyze("A vortex always cancels a debt because of lunch queues.");
    expect(result.hasSupportedLink).toBe(false);
    expect(result.feedback.supported).toEqual([]);
    expect(result.needsCondition).toBe(true);
    expect(result.feedback.needsCondition[0]?.text).toContain("not yet tied to an accepted idea");
    expect(result.feedback.needsCondition[0]?.groundedIn.length).toBe(2);
    expect(result.openConnection).toBe(true);
    expect(result.feedback.newConnection[0]).toMatchObject({
      open: true,
      groundedIn: [],
    });
    expect(result.interpretedConceptLinks).toEqual([]);
    expect(result.feedback.groundedIn).toEqual([
      { kind: "concept", id: "cpt_opportunity_cost" },
      { kind: "lesson", id: `${sessionId}:nod_1` },
    ]);
  });

  it("treats an empty or skipped response as an optional open state", () => {
    const result = analyze("");
    expect(result.feedback.supported).toEqual([]);
    expect(result.feedback.needsCondition).toEqual([]);
    expect(result.feedback.newConnection).toHaveLength(1);
    expect(result.feedback.sourceNote).toContain("skipping is normal");
    expect(result.feedback.newConnection[0]?.text).toContain("skip");
  });

  it("caps supported feedback and always keeps a source note", () => {
    const result = analyze(
      "Opportunity cost is the value of the best alternative forgone. Only one use fits a limited resource. A limited hour or budget can be used only once.",
    );
    expect(result.feedback.supported.length).toBeLessThanOrEqual(3);
    expect(result.feedback.supported.length).toBeGreaterThan(0);
    expect(result.feedback.sourceNote.length).toBeGreaterThan(0);
  });
});
