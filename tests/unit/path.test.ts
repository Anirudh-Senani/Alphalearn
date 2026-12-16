import { describe, expect, it } from "vitest";
import { z } from "zod";

import { PlanProposalSchema, planMessages } from "@/lib/ai/planner";
import type { IdPrefix } from "@/lib/domain/ids";
import {
  BeliefSchema,
  HypothesisSchema,
  LearningPathSchema,
  type Belief,
  type LearningPath,
  type PathNode,
  type Profile,
  type Scope,
} from "@/lib/domain/schemas";
import { diffPaths } from "@/lib/path/diff";
import { PathError, materializePath } from "@/lib/path/plan";

const now = "2026-12-16T09:00:00.000Z";

const scope: Scope = {
  version: 1,
  goal: "be able to predict how momentum changes a descent path",
  strands: [
    { id: "strand_1", label: "The update rule" },
    { id: "strand_2", label: "Why it helps" },
    { id: "strand_3", label: "Choosing beta" },
  ],
  prerequisites: ["gradients"],
  verdict: "accepted",
  diagnosticBudgetSeconds: 900,
} as Scope;

function idFactory() {
  let index = 0;
  return (prefix: IdPrefix) => `${prefix}_${++index}`;
}

function belief(conceptId: string, status: Belief["status"], confidence = 0.6): Belief {
  return BeliefSchema.parse({
    version: 1,
    id: "blf_1",
    conceptId,
    capability: "interpret",
    status,
    confidence,
    evidenceIds: ["evd_1"],
    updatedAt: now,
  });
}

function profile(beliefs: Belief[], unknowns: string[] = []): Profile {
  return {
    version: 1,
    sessionId: "ses_test",
    generatedAt: now,
    beliefs,
    hypotheses: [
      HypothesisSchema.parse({
        version: 1,
        id: "hyp_1",
        sessionId: "ses_test",
        conceptId: "cpt_strand_1",
        capability: "interpret",
        kind: "likely_gap",
        summary: "Independent misses on The update rule.",
        confidence: 0.6,
        evidenceIds: ["evd_1"],
        alternatives: ["A prerequisite was never checked."],
        disambiguator: "Two fresh items.",
        createdAt: now,
      }),
    ],
    unknowns,
  };
}

function proposal(): z.infer<typeof PlanProposalSchema> {
  return PlanProposalSchema.parse({
    nodes: [
      {
        strandId: "strand_1",
        kind: "critical",
        targetTier: 3,
        reason: "Two independent misses left a gap the goal depends on.",
        requiresStrandIds: [],
        activityTypes: ["mcq", "written"],
      },
      {
        strandId: "strand_3",
        kind: "verify",
        targetTier: 3,
        reason: "The beta evidence is thin.",
        requiresStrandIds: ["strand_1"],
        activityTypes: ["numeric"],
      },
    ],
  });
}

function build(overrides: {
  proposal?: z.infer<typeof PlanProposalSchema>;
  profile?: Profile;
  previous?: LearningPath | null;
} = {}) {
  return materializePath(overrides.proposal ?? proposal(), {
    sessionId: "ses_test",
    scope,
    profile:
      overrides.profile ??
      profile([belief("cpt_strand_1", "gap"), belief("cpt_strand_3", "fragile")]),
    previous: overrides.previous ?? null,
    now,
    generateId: idFactory(),
  });
}

describe("path materialization", () => {
  it("maps strand ids to nodes with labels, ids and acyclic requirements", () => {
    const path = build();
    expect(path.nodes).toHaveLength(3);
    expect(path.revision).toBe(1);
    const update = path.nodes.find((node) => node.conceptId === "cpt_strand_1")!;
    expect(update.label).toBe("The update rule");
    expect(update.kind).toBe("critical");
    expect(update.id).toMatch(/^nod_/);

    const beta = path.nodes.find((node) => node.conceptId === "cpt_strand_3")!;
    expect(beta.requires).toEqual([update.id]);
  });

  it("adds an unprobed strand the planner left out", () => {
    const path = build();
    const why = path.nodes.find((node) => node.conceptId === "cpt_strand_2")!;
    expect(why.kind).toBe("critical");
    expect(why.reason).toMatch(/did not probe/i);
  });

  it("marks a held strand cleared at tier 3 but not at tier 4", () => {
    const held = profile([belief("cpt_strand_1", "held", 0.8), belief("cpt_strand_3", "fragile")]);
    const atThree = build({ profile: held });
    expect(atThree.nodes.find((node) => node.conceptId === "cpt_strand_1")!.status).toBe(
      "cleared",
    );

    const proposalFour = proposal();
    proposalFour.nodes[0] = { ...proposalFour.nodes[0]!, targetTier: 4 };
    const atFour = build({ profile: held, proposal: proposalFour });
    expect(atFour.nodes.find((node) => node.conceptId === "cpt_strand_1")!.status).toBe(
      "pending",
    );
  });

  it("drops unknown strands and duplicate nodes", () => {
    const clean = proposal();
    clean.nodes.push({ ...clean.nodes[0]!, reason: "Duplicate." });
    clean.nodes.push({
      strandId: "strand_missing",
      kind: "critical",
      targetTier: 3,
      reason: "Unknown.",
      requiresStrandIds: [],
      activityTypes: [],
    });
    const path = build({ proposal: clean });
    expect(path.nodes.filter((node) => node.conceptId === "cpt_strand_1")).toHaveLength(1);
    expect(path.nodes.some((node) => node.conceptId === "cpt_strand_missing")).toBe(false);
  });

  it("promotes at least one critical node when the planner marks none", () => {
    const soft = PlanProposalSchema.parse({
      nodes: [
        {
          strandId: "strand_1",
          kind: "optional",
          targetTier: 3,
          reason: "Nice to have.",
          requiresStrandIds: [],
          activityTypes: [],
        },
      ],
    });
    const path = build({ proposal: soft });
    expect(path.nodes.some((node) => node.kind === "critical")).toBe(true);
  });

  it("refuses to plan when there is no strand to plan against", () => {
    const empty = PlanProposalSchema.parse({
      nodes: [
        {
          strandId: "strand_missing",
          kind: "critical",
          targetTier: 3,
          reason: "Unknown.",
          requiresStrandIds: [],
          activityTypes: [],
        },
      ],
    });
    expect(() =>
      materializePath(empty, {
        sessionId: "ses_test",
        scope: { ...scope, strands: [] } as Scope,
        profile: profile([]),
        previous: null,
        now,
        generateId: idFactory(),
      }),
    ).toThrow(PathError);
  });

  it("orders nodes by the scope rather than the proposal order", () => {
    const shuffled = PlanProposalSchema.parse({
      nodes: [
        {
          strandId: "strand_3",
          kind: "critical",
          targetTier: 3,
          reason: "Beta.",
          requiresStrandIds: ["strand_1"],
          activityTypes: [],
        },
        {
          strandId: "strand_1",
          kind: "critical",
          targetTier: 3,
          reason: "Update.",
          requiresStrandIds: [],
          activityTypes: [],
        },
      ],
    });
    const path = build({ proposal: shuffled });
    expect(path.nodes.map((node) => node.conceptId)).toEqual([
      "cpt_strand_1",
      "cpt_strand_2",
      "cpt_strand_3",
    ]);
    expect(path.nodes[2]!.requires).toEqual([path.nodes[0]!.id]);
  });

  it("increments the revision and keeps the original creation time", () => {
    const first = build();
    const second = build({ previous: first });
    expect(second.revision).toBe(2);
    expect(second.createdAt).toBe(first.createdAt);
  });

  it("rejects a path that requires itself", () => {
    const path = build();
    const broken = {
      ...path,
      nodes: path.nodes.map((node) => ({ ...node, requires: [node.id] })),
    };
    expect(() => LearningPathSchema.parse(broken)).toThrow(/requires itself/);
  });
});

describe("path diff", () => {
  function node(overrides: Partial<PathNode>): PathNode {
    return {
      id: "nod_1",
      conceptId: "cpt_strand_1",
      label: "The update rule",
      kind: "critical",
      status: "pending",
      targetTier: 3,
      reason: "Gap.",
      activityTypes: [],
      requires: [],
      ...overrides,
    };
  }

  function path(nodes: PathNode[], revision = 1): LearningPath {
    return { version: 1, sessionId: "ses_test", revision, createdAt: now, updatedAt: now, nodes };
  }

  it("reports additions, removals and typed changes", () => {
    const before = path([
      node({ id: "nod_1", conceptId: "cpt_strand_1", kind: "critical", targetTier: 3 }),
      node({ id: "nod_2", conceptId: "cpt_strand_2", label: "Why it helps", reason: "Thin." }),
    ]);
    const after = path(
      [
        node({
          id: "nod_1",
          conceptId: "cpt_strand_1",
          kind: "verify",
          targetTier: 4,
          status: "current",
        }),
        node({ id: "nod_3", conceptId: "cpt_strand_3", label: "Choosing beta" }),
      ],
      2,
    );

    const diff = diffPaths(before, after);
    expect(diff.added.map((entry) => entry.conceptId)).toEqual(["cpt_strand_3"]);
    expect(diff.removed.map((entry) => entry.conceptId)).toEqual(["cpt_strand_2"]);
    expect(diff.changed).toHaveLength(1);
    expect(diff.changed[0]!.changes).toEqual([
      "marked verify instead of critical",
      "target tier 3 → 4",
      "status pending → current",
    ]);
  });

  it("treats the first revision as all additions", () => {
    const diff = diffPaths(null, path([node({})]));
    expect(diff.added).toHaveLength(1);
    expect(diff.changed).toHaveLength(0);
  });
});

describe("planner prompt", () => {
  it("names the strands, the goal and the acyclic rule", () => {
    const content = planMessages({
      scope,
      profile: profile([belief("cpt_strand_1", "gap")], ["Not yet probed: compute."]),
      assumptions: [],
      model: "mock",
    })
      .map((message) => message.content)
      .join("\n");

    expect(content).toContain("strand_1");
    expect(content).toContain("strand_3");
    expect(content).toContain("be able to predict how momentum");
    expect(content).toMatch(/acyclic/i);
    expect(content).toContain("likely_gap");
  });
});
