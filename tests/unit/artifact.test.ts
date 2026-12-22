import { describe, expect, it } from "vitest";

import { artifactMessages } from "@/lib/ai/artifact";
import { briefMessages } from "@/lib/ai/brief";
import { auditExplainModule } from "@/lib/artifact/explain-audit";
import { buildExplainHtml } from "@/lib/artifact/explain-shell";
import { ExplainModuleSchema, type ExplainModule } from "@/lib/artifact/explain-spec";
import {
  artifactKey,
  forgeArtifact,
  normalizeBrief,
  type VerificationResult,
} from "@/lib/artifact/forge";
import { auditShellHtml } from "@/lib/artifact/game-audit";
import {
  InstrumentBriefSchema,
  type InstrumentBrief,
} from "@/lib/artifact/spec";
import { verifyArtifact } from "@/lib/artifact/verify";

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

export const explainRules = `({
  init: function () {
    return { beta: 0.5, step: 0.75, velocity: 1.5, steps: 0 };
  },
  setParam: function (state, name, value) {
    var next = JSON.parse(JSON.stringify(state));
    if (name === "beta") {
      next.beta = value;
      next.step = 0.5 + value * 0.5;
      next.velocity = next.step * 2;
    }
    return next;
  },
  step: function (state) {
    var next = JSON.parse(JSON.stringify(state));
    next.steps += 1;
    next.step = next.step + 0.05;
    next.velocity = next.step * 2;
    return next;
  },
  getState: function (state) {
    return { step: state.step, velocity: state.velocity, steps: state.steps, beta: state.beta };
  },
  describe: function (state) {
    return "The carried step is " + state.step.toFixed(2) + ".";
  }
})`;

export const explainRender = `function (stage, state, view) {
  var doc = stage.ownerDocument;
  var ns = "http://www.w3.org/2000/svg";
  var svg = doc.createElementNS(ns, "svg");
  svg.setAttribute("viewBox", "0 0 640 380");
  svg.setAttribute("width", "100%");
  svg.setAttribute("role", "img");
  svg.setAttribute("aria-label", "Carried step");
  var scene = doc.createElementNS(ns, "g");
  scene.setAttribute("data-alphalearn-role", "scene");
  var panel = doc.createElementNS(ns, "rect");
  panel.setAttribute("x", "16");
  panel.setAttribute("y", "16");
  panel.setAttribute("width", "608");
  panel.setAttribute("height", "240");
  panel.setAttribute("rx", "12");
  panel.setAttribute("fill", "#1f1e23");
  panel.setAttribute("stroke", "#2e2d33");
  scene.appendChild(panel);
  var title = doc.createElementNS(ns, "text");
  title.setAttribute("x", "36");
  title.setAttribute("y", "52");
  title.setAttribute("fill", "#f7f6f3");
  title.setAttribute("font-size", "22");
  title.textContent = "Carried step grows with beta";
  scene.appendChild(title);
  var value = doc.createElementNS(ns, "text");
  value.setAttribute("x", "36");
  value.setAttribute("y", "92");
  value.setAttribute("fill", "#d7b56d");
  value.setAttribute("font-size", "18");
  value.textContent = "step " + state.step.toFixed(2) + " · beta " + state.beta.toFixed(2);
  scene.appendChild(value);
  var track = doc.createElementNS(ns, "rect");
  track.setAttribute("x", "36");
  track.setAttribute("y", "132");
  track.setAttribute("width", "460");
  track.setAttribute("height", "18");
  track.setAttribute("rx", "9");
  track.setAttribute("fill", "#2e2d33");
  scene.appendChild(track);
  var fill = doc.createElementNS(ns, "rect");
  fill.setAttribute("x", "36");
  fill.setAttribute("y", "132");
  fill.setAttribute("width", String(Math.min(460, Math.max(12, state.step * 300))));
  fill.setAttribute("height", "18");
  fill.setAttribute("rx", "9");
  fill.setAttribute("fill", "#d7b56d");
  scene.appendChild(fill);
  var note = doc.createElementNS(ns, "text");
  note.setAttribute("x", "36");
  note.setAttribute("y", "214");
  note.setAttribute("fill", "#a8a6b0");
  note.setAttribute("font-size", "15");
  note.textContent = "Set beta and press Step to watch the carried step change.";
  scene.appendChild(note);
  svg.appendChild(scene);
  var readouts = doc.createElementNS(ns, "g");
  readouts.setAttribute("data-alphalearn-role", "readouts");
  var band = doc.createElementNS(ns, "rect");
  band.setAttribute("x", "16");
  band.setAttribute("y", "272");
  band.setAttribute("width", "608");
  band.setAttribute("height", "92");
  band.setAttribute("rx", "12");
  band.setAttribute("fill", "#1f1e23");
  band.setAttribute("stroke", "#2e2d33");
  readouts.appendChild(band);
  var label = doc.createElementNS(ns, "text");
  label.setAttribute("x", "36");
  label.setAttribute("y", "304");
  label.setAttribute("fill", "#a8a6b0");
  label.setAttribute("font-size", "14");
  label.textContent = "Carried step";
  readouts.appendChild(label);
  var gauge = doc.createElementNS(ns, "rect");
  gauge.setAttribute("x", "180");
  gauge.setAttribute("y", "290");
  gauge.setAttribute("width", "360");
  gauge.setAttribute("height", "14");
  gauge.setAttribute("rx", "7");
  gauge.setAttribute("fill", "#2e2d33");
  readouts.appendChild(gauge);
  var gaugeFill = doc.createElementNS(ns, "rect");
  gaugeFill.setAttribute("x", "180");
  gaugeFill.setAttribute("y", "290");
  gaugeFill.setAttribute("width", String(Math.min(360, Math.max(12, state.step * 200))));
  gaugeFill.setAttribute("height", "14");
  gaugeFill.setAttribute("rx", "7");
  gaugeFill.setAttribute("fill", "#52b788");
  readouts.appendChild(gaugeFill);
  var increment = doc.createElementNS(ns, "text");
  increment.setAttribute("x", "36");
  increment.setAttribute("y", "344");
  increment.setAttribute("fill", "#85838e");
  increment.setAttribute("font-size", "13");
  increment.textContent = "Increment " + state.steps + " · " + view.lastAction;
  readouts.appendChild(increment);
  svg.appendChild(readouts);
  stage.appendChild(svg);
}`;

export const explainModule: ExplainModule = ExplainModuleSchema.parse({
  copy: {
    title: "Momentum in gradient descent",
    subtitle: "See how the momentum coefficient grows the carried step.",
    predictionResult: "A higher coefficient carries more of the previous step into the next one.",
    relationTitle: "Carried velocity",
    relationSteps: [
      "Velocity v is updated as v = beta * v + (1 - beta) * step.",
      "A higher beta keeps more of the previous velocity in v.",
    ],
    notice: "Raising beta grows the carried step along a consistent direction.",
  },
  readouts: [
    { key: "step", label: "Carried step" },
    { key: "velocity", label: "Velocity" },
  ],
  rules: explainRules,
  render: explainRender,
});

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

describe("artifact prompts", () => {
  it("describes the host-owned explain shell, module contract and layout", () => {
    const messages = artifactMessages({ brief, model: "mock" });
    const system = messages[0]!.content;
    expect(system).toContain("same warm-dark card");
    expect(system).toContain("readouts");
    expect(system).toContain("relationSteps");
    expect(system).toContain("data-alphalearn-role");
    expect(system).toContain("never overlap the scene");
    expect(system).toContain("#121117");
    expect(system).toContain("No external fonts");
    expect(system).not.toContain("single HTML document");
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

describe("explain audit and shell", () => {
  it("accepts the pure module and host shell", () => {
    expect(auditExplainModule(explainModule)).toEqual([]);
    const html = buildExplainHtml(explainModule, brief, { key: "a".repeat(64) });
    expect(html).toContain("Content-Security-Policy");
    expect(html).toContain("connect-src 'none'");
    expect(html).toContain("game-shell explain-shell");
    expect(html).toContain("game-card");
    expect(html).toContain("Interactive model");
    expect(html).toContain("explain-stage");
    expect(html).toContain('window, "__alphalearn"');
    expect(auditShellHtml(html)).toBeNull();
  });

  it("escapes copy and rejects forbidden code or missing layout roles", () => {
    const escaped = buildExplainHtml(
      {
        ...explainModule,
        copy: { ...explainModule.copy, title: "Momentum & <check>" },
      },
      brief,
    );
    expect(escaped).toContain("Momentum &amp; &lt;check&gt;");
    expect(escaped).not.toContain("<check>");

    const audit = (overrides: Partial<ExplainModule>) =>
      auditExplainModule({ ...explainModule, ...overrides }).join(" | ");
    expect(audit({ rules: explainRules.replace("state.step", "Math.random()") })).toContain(
      "Math.random",
    );
    expect(
      audit({ render: explainRender.replace("stage.appendChild(svg);", "fetch('/x'); stage.appendChild(svg);") }),
    ).toContain("network");
    expect(
      audit({
        render: explainRender.replace(
          'scene.setAttribute("data-alphalearn-role", "scene");',
          "",
        ),
      }),
    ).toContain("scene and readout bands");
    expect(
      audit({
        render: explainRender.replace("stage.appendChild(svg);", "stage.appendChild(doc.createElement('script'));"),
      }),
    ).toContain("active, form or external media element");
    expect(audit({ render: `${explainRender}</script><script>alert(1)</script>` })).toContain(
      "closing script tag",
    );
    expect(
      audit({
        copy: { ...explainModule.copy, subtitle: "<b>Bold</b>" },
      }),
    ).toContain("HTML markup");
    expect(
      audit({
        render: explainRender.replace("http://www.w3.org/2000/svg", "https://cdn.example.com/x.js"),
      }),
    ).toContain("external URL");
  });
});

describe("explain forge", () => {
  it("returns a verified explain document and hands the verifier the host shell", async () => {
    const seen: Array<{ html: string; module: ExplainModule }> = [];
    const outcome = await forgeArtifact(
      { brief, model: "mock", promptVersion: "p1", createdAt: now },
      {
        build: async ({ failures }) => {
          expect(failures).toEqual([]);
          return explainModule;
        },
        verify: async ({ html, module }) => {
          seen.push({ html, module });
          return verification(true);
        },
      },
    );

    expect(outcome.status).toBe("verified");
    expect(outcome.kind).toBe("explain");
    expect(outcome.module).toEqual(explainModule);
    expect(outcome.htmlHash).toMatch(/^[a-f0-9]{64}$/);
    expect(outcome.key).toMatch(/^[a-f0-9]{64}$/);
    expect(seen[0]!.html).toContain("Content-Security-Policy");
    expect(seen[0]!.html).toContain('window, "__alphalearn"');
    expect(seen[0]!.module.copy.title).toBe(explainModule.copy.title);
  });

  it("feeds verification failures back with the rejected module and repairs", async () => {
    const seen: string[][] = [];
    const previousSeen: unknown[] = [];
    const outcome = await forgeArtifact(
      { brief, model: "mock", promptVersion: "p1", createdAt: now },
      {
        build: async ({ failures, previous }) => {
          seen.push([...failures]);
          previousSeen.push(previous);
          return explainModule;
        },
        verify: async () =>
          seen.length === 1
            ? verification(false, ["Changing beta did not increase step (0.1 → 0.9)."])
            : verification(true),
      },
    );

    expect(outcome.status).toBe("verified");
    expect(outcome.attempts.map((attempt) => attempt.outcome)).toEqual(["failed", "verified"]);
    expect(seen[1]).toEqual(["Changing beta did not increase step (0.1 → 0.9)."]);
    expect(previousSeen[1]).toEqual(explainModule);
  });

  it("rejects a bad module without spending a browser run", async () => {
    let verifierCalls = 0;
    const outcome = await forgeArtifact(
      { brief, model: "mock", promptVersion: "p1", createdAt: now, maxAttempts: 2 },
      {
        build: async () => ({ ...explainModule, rules: `${explainRules} fetch('/steal');` }),
        verify: async () => {
          verifierCalls += 1;
          return verification(true);
        },
      },
    );

    expect(verifierCalls).toBe(0);
    expect(outcome.status).toBe("failed");
    expect(outcome.html).toBeNull();
    expect(outcome.module).toBeNull();
    expect(outcome.attempts.every((attempt) => attempt.outcome === "rejected")).toBe(true);
    expect(outcome.failure.join(" ")).toContain("network");
  });

  it("fails after the attempt cap, keeping the exact last failures and no document", async () => {
    let calls = 0;
    const outcome = await forgeArtifact(
      { brief, model: "mock", promptVersion: "p1", createdAt: now, maxAttempts: 2 },
      {
        build: async () => {
          calls += 1;
          return explainModule;
        },
        verify: async () => verification(false, [`Failure ${calls}.`]),
      },
    );

    expect(calls).toBe(2);
    expect(outcome.status).toBe("failed");
    expect(outcome.attempts).toHaveLength(2);
    expect(outcome.verification?.failures).toEqual(["Failure 2."]);
    expect(outcome.failure).toEqual(["Failure 2."]);
    expect(outcome.html).toBeNull();
    expect(outcome.htmlHash).toBeNull();
  });

  it("keys by brief, model and prompt version", () => {
    const first = artifactKey(brief, "model-a", "p1");
    expect(artifactKey(InstrumentBriefSchema.parse({ ...brief }), "model-a", "p1")).toBe(first);
    expect(artifactKey(brief, "model-b", "p1")).not.toBe(first);
    expect(artifactKey(brief, "model-a", "p2")).not.toBe(first);
  });

  it("rejects probes outside the parameter ranges", () => {
    const normalized = normalizeBrief({
      ...brief,
      probes: [{ ...brief.probes[0]!, from: -5, to: 5 }],
    });
    expect(normalized.probes[0]).toMatchObject({ from: 0, to: 0.95 });
  });
});

describe("explain browser verifier", () => {
  it(
    "passes the valid host shell with separate scene and readouts",
    async () => {
      const html = buildExplainHtml(explainModule, brief);
      const result = await verifyArtifact({ html, probes: brief.probes });
      expect(result.failures).toEqual([]);
      expect(result.ok).toBe(true);
    },
    60_000,
  );

  it(
    "fails when the readout band overlaps the scene",
    async () => {
      const overlapping = explainRender
        .replace('band.setAttribute("y", "272");', 'band.setAttribute("y", "180");')
        .replace('gauge.setAttribute("y", "290");', 'gauge.setAttribute("y", "198");')
        .replace('gaugeFill.setAttribute("y", "290");', 'gaugeFill.setAttribute("y", "198");')
        .replace('label.setAttribute("y", "304");', 'label.setAttribute("y", "212");')
        .replace('increment.setAttribute("y", "344");', 'increment.setAttribute("y", "252");');
      const html = buildExplainHtml({ ...explainModule, render: overlapping }, brief);
      const result = await verifyArtifact({ html, probes: brief.probes });
      expect(result.ok).toBe(false);
      expect(result.failures.join(" ")).toMatch(/spills outside the scene background panel|overlaps the scene/);
    },
    60_000,
  );
});
