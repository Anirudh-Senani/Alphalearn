import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { buildArtifact } from "@/lib/ai/artifact";
import { proposeBrief } from "@/lib/ai/brief";
import { authorBlueprint } from "@/lib/ai/diagnostic";
import { authorFinalReview } from "@/lib/ai/final";
import { gradeWritten } from "@/lib/ai/grading";
import { proposeLesson } from "@/lib/ai/lesson";
import { proposePath } from "@/lib/ai/planner";
import { authorRefreshQuiz } from "@/lib/ai/refresh";
import { proposeScope } from "@/lib/ai/scope";
import { forgeArtifact } from "@/lib/artifact/forge";
import { InstrumentBriefSchema } from "@/lib/artifact/spec";
import { verifyArtifact } from "@/lib/artifact/verify";
import { materializeBlueprint } from "@/lib/diagnostic/blueprint";
import { newId } from "@/lib/domain/ids";
import { ProfileSchema, type Scope } from "@/lib/domain/schemas";
import { scopeFromProposal } from "@/lib/domain/scope";
import { FinalReviewError, materializeFinalReview } from "@/lib/final/materialize";
import { OpenAICompatibleGateway } from "@/lib/model/openai";
import { materializePath } from "@/lib/path/plan";
import { RefreshQuizError, materializeRefreshQuiz } from "@/lib/refresh/materialize";

const live = process.env.ALPHALEARN_LIVE_PROVIDER === "1";

function providerConfig(): { baseUrl: string; model: string; apiKey: string } {
  const settings = JSON.parse(readFileSync("data/settings.json", "utf8")) as {
    provider: { baseUrl: string; authoringModel: string };
  };
  const apiKey = execFileSync(
    "/usr/bin/security",
    ["find-generic-password", "-s", "alphalearn", "-a", "provider-api-key", "-w"],
    { encoding: "utf8" },
  ).trim();
  return {
    baseUrl: settings.provider.baseUrl,
    model: settings.provider.authoringModel,
    apiKey,
  };
}

describe.runIf(live)("live provider generation smoke", () => {
  it("authors every generation module against the configured provider", async () => {
    const { baseUrl, model, apiKey } = providerConfig();
    const gateway = new OpenAICompatibleGateway({ baseUrl, apiKey, timeoutMs: 120_000 });
    const now = new Date().toISOString();
    const sessionId = "ses_live_smoke";

    const scopeProposal = await proposeScope(gateway, {
      topic: "Neural network regularization",
      goal: "I should be able to build these concept from first principles.",
      model,
    });
    const scope: Scope = scopeFromProposal(scopeProposal);
    console.log("scope:", scope.verdict, scope.strands.map((strand) => strand.label));
    expect(scope.verdict).toBe("accepted");
    expect(scope.strands.length).toBeGreaterThanOrEqual(1);

    const blueprintProposal = await authorBlueprint(gateway, { scope, model });
    const blueprint = materializeBlueprint(blueprintProposal, {
      sessionId,
      scope,
      createdAt: now,
      generateId: newId,
    });
    console.log("blueprint:", blueprint.items.length, "items");
    expect(blueprint.items.length).toBeGreaterThanOrEqual(8);

    const profile = ProfileSchema.parse({
      version: 1,
      sessionId,
      generatedAt: now,
      beliefs: [],
      hypotheses: [],
      unknowns: [],
    });

    const planProposal = await proposePath(gateway, {
      scope,
      profile,
      assumptions: [],
      model,
    });
    const path = materializePath(planProposal, {
      sessionId,
      scope,
      profile,
      previous: null,
      now,
      generateId: newId,
    });
    console.log("path:", path.nodes.length, "nodes");
    expect(path.nodes.length).toBeGreaterThanOrEqual(1);

    const node = path.nodes[0]!;
    const lesson = await proposeLesson(gateway, { node, scope, model });
    console.log("lesson:", lesson.checks.length, "checks");
    expect(lesson.checks.length).toBeGreaterThanOrEqual(2);

    const briefProposal = await proposeBrief(gateway, { node, scope, profile, model });
    const brief = InstrumentBriefSchema.parse(briefProposal);
    console.log("brief:", brief.concept);
    expect(brief.probes.length).toBeGreaterThanOrEqual(1);

    const outcome = await forgeArtifact(
      { brief, model, promptVersion: "live-smoke", createdAt: now },
      {
        build: async ({ brief: active, failures, previous }) =>
          buildArtifact(gateway, { brief: active, model, failures, previous }),
        verify: async ({ html, probes, module }) =>
          verifyArtifact({ html, probes, module }),
      },
    );
    console.log("artifact:", outcome.status, "attempts", outcome.attempts.length);
    expect(outcome.status).toBe("verified");

    const writtenItem = blueprint.items.find((item) => item.type === "written");
    expect(writtenItem).toBeDefined();
    const grading = await gradeWritten(gateway, {
      item: writtenItem!,
      answer:
        "Regularization constrains the model so it generalises instead of memorising the training data.",
      model,
    });
    console.log("grading:", grading.status, grading.score);
    expect(grading.criterionScores.length).toBeGreaterThan(0);

    const finalInput = { path, scope, profile, model };
    let finalProposal = await authorFinalReview(gateway, finalInput);
    try {
      const review = materializeFinalReview(finalProposal, {
        sessionId,
        path,
        scope,
        model,
        createdAt: now,
        generateId: newId,
      });
      console.log("final:", review.items.length, "items");
      expect(review.items.length).toBeGreaterThan(0);
    } catch (error) {
      if (!(error instanceof FinalReviewError) || !error.detail) throw error;
      console.log("final repair:", error.detail);
      finalProposal = await authorFinalReview(gateway, {
        ...finalInput,
        gaps: error.detail.split("; "),
      });
      const review = materializeFinalReview(finalProposal, {
        sessionId,
        path,
        scope,
        model,
        createdAt: now,
        generateId: newId,
      });
      console.log("final after repair:", review.items.length, "items");
      expect(review.items.length).toBeGreaterThan(0);
    }

    for (const kind of ["warm_up", "review"] as const) {
      const refreshInput = { kind, path, nodes: path.nodes, scope, profile, model };
      let refreshProposal = await authorRefreshQuiz(gateway, refreshInput);
      try {
        const quiz = materializeRefreshQuiz(refreshProposal, {
          kind,
          scope,
          nodes: path.nodes,
          model,
          createdAt: now,
          generateId: newId,
        });
        console.log(`${kind}:`, quiz.items.length, "items");
        expect(quiz.items.length).toBeGreaterThanOrEqual(3);
      } catch (error) {
        if (!(error instanceof RefreshQuizError) || !error.detail) throw error;
        console.log(`${kind} repair:`, error.detail);
        refreshProposal = await authorRefreshQuiz(gateway, {
          ...refreshInput,
          gaps: error.detail.split("; "),
        });
        const quiz = materializeRefreshQuiz(refreshProposal, {
          kind,
          scope,
          nodes: path.nodes,
          model,
          createdAt: now,
          generateId: newId,
        });
        console.log(`${kind} after repair:`, quiz.items.length, "items");
        expect(quiz.items.length).toBeGreaterThanOrEqual(3);
      }
    }
  }, 600_000);
});
