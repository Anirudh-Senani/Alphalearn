import { describe, expect, it } from "vitest";

import {
  artifactKey,
  forgeArtifact,
  normalizeBrief,
  type VerificationResult,
} from "@/lib/artifact/forge";
import {
  InstrumentBriefSchema,
  fallbackArtifactHtml,
  sanitizeArtifactHtml,
  type InstrumentBrief,
} from "@/lib/artifact/spec";
import { artifactMessages } from "@/lib/ai/artifact";
import { briefMessages } from "@/lib/ai/brief";

const now = "2026-12-16T10:00:00.000Z";

const brief: InstrumentBrief = InstrumentBriefSchema.parse({
  concept: "Momentum in gradient descent",
  objective: "Show how a velocity term keeps moving through a shallow valley.",
  causalClaim: "A larger momentum coefficient makes the step along a consistent direction grow.",
  parameters: [
    { name: "beta", label: "Momentum coefficient", min: 0, max: 0.95, step: 0.05 },
  ],
  predictionQuestion: "If beta rises, does the step size along a consistent direction grow or shrink?",
  misconception: "Momentum is just a larger learning rate.",
  successCriteria: [
    "The step along a consistent direction grows as beta rises.",
    "The instrument reports its state as numbers.",
  ],
  probes: [{ param: "beta", from: 0.1, to: 0.9, key: "step", direction: "increases" }],
});

const document = `<!doctype html>
<html>
<head><title>Momentum</title></head>
<body>
  <label for="beta">Momentum coefficient</label>
  <input id="beta" type="range" min="0" max="0.95" step="0.05" value="0" />
  <button onclick="window.__alphalearn.step()">Step</button>
  <script>
    const control = document.getElementById("beta");
    let position = 0, velocity = 0, step = 0;
    const api = {
      reset() { position = 0; velocity = 0; step = 0; },
      setParam(name, value) { if (name === "beta") control.value = String(value); },
      step() { velocity = Number(control.value) * 0.5 + 0.5; position += velocity; step = velocity; },
      getState() { return { position, velocity, step }; },
    };
    window.__alphalearn = api;
  </script>
</body>
</html>`;

function verification(ok: boolean, failures: string[] = []): VerificationResult {
  return {
    ok,
    failures,
    warnings: [],
    runMs: 12,
    networkRequests: [],
    consoleErrors: [],
  };
}

describe("artifact sanitizer", () => {
  it("rejects documents that reach for the network", () => {
    expect(sanitizeArtifactHtml(document.replace("</body>", '<img src="https://example.com/x.png"></body>'))).toHaveProperty(
      "error",
    );
    expect(sanitizeArtifactHtml(document.replace("<title>", "<script src=\"https://example.com/a.js\"></script><title>"))).toHaveProperty(
      "error",
    );
    expect(sanitizeArtifactHtml(document.replace("</body>", "<script>fetch('/x')</script></body>"))).toHaveProperty(
      "error",
    );
  });

  it("injects the policy once and hashes the exact bytes it returns", () => {
    const sanitized = sanitizeArtifactHtml(document);
    if ("error" in sanitized) throw new Error(sanitized.error);
    expect(sanitized.html).toContain("Content-Security-Policy");
    expect(sanitized.html.match(/Content-Security-Policy/g)).toHaveLength(1);
    expect(sanitized.html).toContain("connect-src 'none'");
    expect(sanitized.hash).toMatch(/^[a-f0-9]{64}$/);

    const again = sanitizeArtifactHtml(document);
    if ("error" in again) throw new Error(again.error);
    expect(again.hash).toBe(sanitized.hash);
  });

  it("wraps a fragment in a complete document", () => {
    const sanitized = sanitizeArtifactHtml(`<main>${"A plain fragment. ".repeat(20)}</main>`);
    if ("error" in sanitized) throw new Error(sanitized.error);
    expect(sanitized.html).toContain("<!doctype html>");
    expect(sanitized.html).toContain("<main>");
  });
});

describe("fallback artifact", () => {
  it("is a self-contained static diagram that survives the sanitizer", () => {
    const sanitized = sanitizeArtifactHtml(fallbackArtifactHtml(brief));
    if ("error" in sanitized) throw new Error(sanitized.error);
    expect(sanitized.html).toContain("Static diagram");
    expect(sanitized.html).toContain("Momentum in gradient descent");
    expect(sanitized.html).toContain("The interactive version could not be verified");
    expect(sanitized.html).not.toContain("__alphalearn");
    expect(sanitized.html).toContain("#121117");
    expect(sanitized.html).toContain("#1f1e23");
  });
});

describe("artifact prompts", () => {
  it("codifies the interactive lab structure and offline hard rules", () => {
    const messages = artifactMessages({ brief, model: "mock" });
    const system = messages[0]!.content;
    expect(system).toContain("compact interactive lab");
    expect(system).toContain("Workspace");
    expect(system).toContain("readout tiles");
    expect(system).toContain("prediction card");
    expect(system).toContain("numbered steps");
    expect(system).toContain("#121117");
    expect(system).toContain("No external files");
    expect(system).not.toContain("cdn");
  });

  it("asks the brief for one manipulable causal relationship but no quiz or rewards", () => {
    const messages = briefMessages({
      node: {
        id: "nod_1",
        conceptId: "cpt_strand_1",
        label: "The update rule",
        kind: "critical",
        status: "current",
        targetTier: 3,
        reason: "It carries the goal.",
        activityTypes: ["mcq"],
        requires: [],
      },
      scope: {
        version: 1,
        goal: "be able to predict momentum",
        strands: [{ id: "strand_1", label: "The update rule" }],
        prerequisites: [],
        verdict: "accepted",
        diagnosticBudgetSeconds: 1200,
      },
      profile: { beliefs: [] } as never,
      model: "mock",
    });
    const system = messages[0]!.content;
    expect(system).toContain("compact interactive lab");
    expect(system).toContain("No quiz questions, scores, badges");
    expect(system).toContain("predictionQuestion");
  });
});

describe("forge", () => {
  it("returns the first verified document and hands the verifier sanitized html", async () => {
    const built: string[] = [];
    const verified: string[] = [];
    const outcome = await forgeArtifact(
      { brief, model: "mock", promptVersion: "p1", createdAt: now },
      {
        build: async ({ failures }) => {
          expect(failures).toEqual([]);
          built.push("once");
          return document;
        },
        verify: async ({ html }) => {
          verified.push(html);
          return verification(true);
        },
      },
    );

    expect(outcome.status).toBe("verified");
    expect(outcome.attempts).toEqual([
      { index: 1, outcome: "verified", failures: [], runMs: 12 },
    ]);
    expect(built).toHaveLength(1);
    expect(verified[0]).toContain("Content-Security-Policy");
    expect(outcome.htmlHash).toMatch(/^[a-f0-9]{64}$/);
    expect(outcome.key).toMatch(/^[a-f0-9]{64}$/);
  });

  it("feeds verification failures back and stops when a repair passes", async () => {
    const seen: string[][] = [];
    const outcome = await forgeArtifact(
      { brief, model: "mock", promptVersion: "p1", createdAt: now },
      {
        build: async ({ failures }) => {
          seen.push([...failures]);
          return document;
        },
        verify: async () =>
          seen.length === 1
            ? verification(false, ["Changing beta did not increase step (0.1 → 0.2)."])
            : verification(true),
      },
    );

    expect(outcome.status).toBe("verified");
    expect(outcome.attempts.map((attempt) => attempt.outcome)).toEqual(["failed", "verified"]);
    expect(seen[1]).toEqual(["Changing beta did not increase step (0.1 → 0.2)."]);
  });

  it("rejects a sanitized document without spending a browser run", async () => {
    let verifierCalls = 0;
    const outcome = await forgeArtifact(
      { brief, model: "mock", promptVersion: "p1", createdAt: now, maxAttempts: 2 },
      {
        build: async () => document.replace("</body>", "<script>fetch('/steal')</script></body>"),
        verify: async () => {
          verifierCalls += 1;
          return verification(true);
        },
      },
    );

    expect(verifierCalls).toBe(0);
    expect(outcome.status).toBe("fallback");
    expect(outcome.attempts.every((attempt) => attempt.outcome === "rejected")).toBe(true);
    expect(outcome.html).toContain("Static diagram");
  });

  it("falls back after the attempt cap, keeping the exact last failures", async () => {
    let calls = 0;
    const outcome = await forgeArtifact(
      { brief, model: "mock", promptVersion: "p1", createdAt: now, maxAttempts: 2 },
      {
        build: async () => {
          calls += 1;
          return document;
        },
        verify: async () => verification(false, [`Failure ${calls}.`]),
      },
    );

    expect(calls).toBe(2);
    expect(outcome.status).toBe("fallback");
    expect(outcome.attempts).toHaveLength(2);
    expect(outcome.verification?.failures).toEqual(["Failure 2."]);
    expect(outcome.html).toContain("Static diagram");
  });

  it("keeps building when the builder itself throws", async () => {
    let calls = 0;
    const outcome = await forgeArtifact(
      { brief, model: "mock", promptVersion: "p1", createdAt: now, maxAttempts: 2 },
      {
        build: async () => {
          calls += 1;
          if (calls === 1) throw new Error("provider returned prose");
          return document;
        },
        verify: async () => verification(true),
      },
    );
    expect(outcome.status).toBe("verified");
    expect(outcome.attempts[0]!.failures[0]).toContain("provider returned prose");
  });
});

describe("brief normalization", () => {
  it("clamps probes into range and drops probes with no effect", () => {
    const normalized = normalizeBrief({
      ...brief,
      probes: [
        { param: "beta", from: -1, to: 4, key: "step", direction: "increases" },
        { param: "missing", from: 0, to: 1, key: "step", direction: "increases" },
        { param: "beta", from: 0.5, to: 0.5, key: "step", direction: "changes" },
      ],
    });
    expect(normalized.probes).toEqual([
      { param: "beta", from: 0, to: 0.95, key: "step", direction: "increases" },
    ]);
  });

  it("refuses a brief the verifier cannot drive", () => {
    expect(() =>
      normalizeBrief({
        ...brief,
        probes: [{ param: "missing", from: 0, to: 1, key: "step", direction: "increases" }],
      }),
    ).toThrow(/no parameter/);
  });

  it("refuses duplicate or empty parameter ranges", () => {
    expect(() =>
      normalizeBrief({
        ...brief,
        parameters: [brief.parameters[0]!, brief.parameters[0]!],
      }),
    ).toThrow(/reuses/);
    expect(() =>
      normalizeBrief({
        ...brief,
        parameters: [{ ...brief.parameters[0]!, min: 1, max: 1 }],
      }),
    ).toThrow(/range/);
  });
});

describe("artifact key", () => {
  it("is stable for the same brief, model and prompt version", () => {
    const first = artifactKey(brief, "model-a", "p1");
    const second = artifactKey(InstrumentBriefSchema.parse({ ...brief }), "model-a", "p1");
    expect(first).toBe(second);
    expect(artifactKey(brief, "model-b", "p1")).not.toBe(first);
    expect(artifactKey(brief, "model-a", "p2")).not.toBe(first);
  });
});
