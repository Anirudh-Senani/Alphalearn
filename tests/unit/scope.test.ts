import { describe, expect, it } from "vitest";

import { scopeMessages, proposeScope } from "@/lib/ai/scope";
import { editScope, ScopeProposalSchema, scopeFromProposal } from "@/lib/domain/scope";
import type { JsonRequest, ModelGateway } from "@/lib/model/types";

const accepted = ScopeProposalSchema.parse({
  verdict: "accepted",
  goal: "be able to implement momentum by hand and explain each term",
  strands: [
    { label: "The update rule", description: "Position, velocity and the gradient." },
    { label: "Why it helps", description: "Damping and oscillation." },
    { label: "Choosing beta", description: "Typical ranges and failure modes." },
  ],
  prerequisites: ["gradients", "learning rate"],
  depth: "Working implementation plus prediction of behaviour.",
  clarifyingQuestion: "Do you want to implement it in NumPy or in pure Python?",
});

describe("scope proposal", () => {
  it("assigns strand ids and a host-controlled budget", () => {
    const scope = scopeFromProposal(accepted);
    expect(scope.strands.map((strand) => strand.id)).toEqual(["strand_1", "strand_2", "strand_3"]);
    expect(scope.goal).toContain("be able to");
    expect(scope.diagnosticBudgetSeconds).toBe(900);
    expect(scope.clarification?.question).toContain("NumPy");
    expect(scope.clarification?.answer).toBeUndefined();
  });

  it("accepts a clarification answer without losing the question", () => {
    const scope = scopeFromProposal(accepted, { clarificationAnswer: "NumPy" });
    expect(scope.clarification).toEqual({
      question: accepted.clarifyingQuestion,
      answer: "NumPy",
    });
  });

  it("honours an explicit diagnostic budget", () => {
    expect(scopeFromProposal(accepted, { diagnosticBudgetSeconds: 1200 }).diagnosticBudgetSeconds).toBe(1200);
  });

  it("keeps refusals explicit and empty", () => {
    const refusal = ScopeProposalSchema.parse({
      verdict: "refused_unsafe",
      refusalReason: "safety",
      refusalMessage: "This request is outside what the harness will teach.",
    });
    const scope = scopeFromProposal(refusal);
    expect(scope.verdict).toBe("refused_unsafe");
    expect(scope.refusalReason).toBe("safety");
    expect(scope.strands).toEqual([]);
  });

  it("rejects an accepted scope without strands", () => {
    const empty = ScopeProposalSchema.parse({ verdict: "accepted", goal: "be able to do it" });
    expect(() => scopeFromProposal(empty)).toThrow(/strand/);
  });

  it("rejects an accepted scope without a goal", () => {
    const noGoal = ScopeProposalSchema.parse({
      verdict: "accepted",
      goal: "  ",
      strands: [{ label: "One" }],
    });
    expect(() => scopeFromProposal(noGoal)).toThrow(/goal/);
  });
});

describe("learner edits", () => {
  it("changes only editable fields", () => {
    const scope = scopeFromProposal(accepted);
    const edited = editScope(scope, {
      goal: "be able to tune beta on a real loss curve",
      depth: "Applied tuning only.",
      clarificationAnswer: "Pure Python",
      diagnosticBudgetSeconds: 600,
    });

    expect(edited.goal).toBe("be able to tune beta on a real loss curve");
    expect(edited.depth).toBe("Applied tuning only.");
    expect(edited.diagnosticBudgetSeconds).toBe(600);
    expect(edited.clarification?.answer).toBe("Pure Python");
    expect(edited.strands).toEqual(scope.strands);
    expect(edited.verdict).toBe("accepted");
  });

  it("falls back to the proposed goal when the edit is blank", () => {
    const scope = scopeFromProposal(accepted);
    expect(editScope(scope, { goal: "   " }).goal).toBe(scope.goal);
  });
});

describe("scope prompt", () => {
  it("carries the topic, goal and refusal rules", () => {
    const messages = scopeMessages({ topic: "momentum", goal: "ship an optimizer", model: "m" });
    expect(messages[0]!.content).toMatch(/refused_unsupported/);
    expect(messages[1]!.content).toContain("momentum");
    expect(messages[1]!.content).toContain("ship an optimizer");
  });

  it("asks for a JSON scope through the gateway", async () => {
    const requests: Array<JsonRequest<unknown>> = [];
    const gateway: ModelGateway = {
      generateJson: async <T>(request: JsonRequest<T>) => {
        requests.push(request as JsonRequest<unknown>);
        return {
          value: accepted as T,
          raw: JSON.stringify(accepted),
          usage: {},
          model: "m",
          attempts: 1,
        };
      },
      probe: async (model: string) => ({ latencyMs: 1, model }),
    };

    const proposal = await proposeScope(gateway, { topic: "momentum", model: "m" });
    expect(proposal.goal).toContain("be able to");
    expect(requests[0]!.schemaName).toBe("scope_proposal");
    expect(requests[0]!.maxOutputTokens).toBe(1800);
  });
});
