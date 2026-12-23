import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

import { chromium } from "playwright";
import { afterEach, describe, expect, it } from "vitest";

import { auditGameHtml, auditGameModule } from "@/lib/artifact/game-audit";
import { buildGameBrief } from "@/lib/artifact/game-brief";
import { buildGameHtml, GAME_SHELL_VERSION } from "@/lib/artifact/game-shell";
import {
  GameBriefSchema,
  GameModuleSchema,
  GameTraceEntrySchema,
  type GameBrief,
  type GameModule,
  type GameTraceEntry,
} from "@/lib/artifact/game-spec";
import {
  artifactKey,
  forgeGame,
  gameArtifactKey,
  type GameForgeHooks,
} from "@/lib/artifact/forge";
import { deriveGameInsight } from "@/lib/artifact/insight";
import {
  readStoredArtifact,
  readStoredArtifactHtml,
  writeStoredArtifact,
} from "@/lib/artifact/store";
import { verifyGame } from "@/lib/artifact/verify-game";
import { LessonPackageSchema, PathNodeSchema } from "@/lib/domain/schemas";

export const rulesSource = `({
  init: function (seed) {
    return { turn: 0, stability: 2, seed: seed, finish: null };
  },
  actions: function (state) {
    if (state.finish) return [];
    if (state.turn === 0) return [
      { id: "tune", label: "Tune beta", detail: "Choose a moderate coefficient" },
      { id: "crank", label: "Crank beta", detail: "Push the coefficient high" }
    ];
    if (state.turn === 1) return [
      { id: "lower_lr", label: "Lower lr", detail: "Give the step more room" },
      { id: "raise_lr", label: "Raise lr", detail: "Push the learning rate up" }
    ];
    return [
      { id: "hold", label: "Hold course", detail: "Keep the settings steady" },
      { id: "push", label: "Push harder", detail: "Increase the step again" }
    ];
  },
  apply: function (state, actionId) {
    var next = JSON.parse(JSON.stringify(state));
    next.turn += 1;
    if (actionId === "tune") next.stability += 2;
    if (actionId === "crank") next.stability -= 2;
    if (actionId === "lower_lr") next.stability += 2;
    if (actionId === "raise_lr") next.stability -= 2;
    if (actionId === "hold") next.stability += 1;
    if (actionId === "push") next.stability -= 2;
    if (next.turn >= 3) next.finish = next.stability >= 5 ? "won" : "lost";
    return next;
  },
  status: function (state) {
    if (!state.finish) return "playing";
    return state.finish;
  },
  tags: function (state, actionId) {
    if (state.turn === 0) {
      return actionId === "tune" ? ["K1:follow"] : actionId === "crank" ? ["K1:violate"] : [];
    }
    if (state.turn === 1) {
      return actionId === "lower_lr" ? ["K2:follow"] : actionId === "raise_lr" ? ["K2:violate"] : [];
    }
    return actionId === "hold"
      ? ["K1:follow", "K2:follow"]
      : actionId === "push"
        ? ["K1:violate", "K2:violate"]
        : [];
  },
  progress: function (state) { return Math.min(1, state.turn / 3); },
  phase: function (state) { return state.turn === 0 ? "Set" : state.turn === 1 ? "Correct" : "Hold"; },
  describe: function (state) {
    return "Stability is " + state.stability + " after " + state.turn + " decisions.";
  }
})`;

export const renderSource = `function (stage, state, view) {
  var doc = stage.ownerDocument;
  var ns = "http://www.w3.org/2000/svg";
  var svg = doc.createElementNS(ns, "svg");
  svg.setAttribute("viewBox", "0 0 640 380");
  svg.setAttribute("role", "img");
  svg.setAttribute("aria-label", "Stability stage");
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
  title.textContent = "Stability " + state.stability + " · decision " + state.turn;
  scene.appendChild(title);
  var bar = doc.createElementNS(ns, "rect");
  bar.setAttribute("x", "36");
  bar.setAttribute("y", "110");
  bar.setAttribute("height", "36");
  bar.setAttribute("width", String(Math.min(480, Math.max(24, state.stability * 60))));
  bar.setAttribute("fill", state.stability >= 5 ? "#52b788" : "#d7b56d");
  scene.appendChild(bar);
  var note = doc.createElementNS(ns, "text");
  note.setAttribute("x", "36");
  note.setAttribute("y", "214");
  note.setAttribute("fill", "#a8a6b0");
  note.setAttribute("font-size", "16");
  note.textContent = view.turn === 0 ? "Choose a first move." : "Decision " + view.turn + " · " + view.phase;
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
  var legend = doc.createElementNS(ns, "text");
  legend.setAttribute("x", "36");
  legend.setAttribute("y", "304");
  legend.setAttribute("fill", "#a8a6b0");
  legend.setAttribute("font-size", "14");
  legend.textContent = "Stability";
  readouts.appendChild(legend);
  var gauge = doc.createElementNS(ns, "rect");
  gauge.setAttribute("x", "160");
  gauge.setAttribute("y", "290");
  gauge.setAttribute("width", "360");
  gauge.setAttribute("height", "14");
  gauge.setAttribute("rx", "7");
  gauge.setAttribute("fill", "#2e2d33");
  readouts.appendChild(gauge);
  var gaugeFill = doc.createElementNS(ns, "rect");
  gaugeFill.setAttribute("x", "160");
  gaugeFill.setAttribute("y", "290");
  gaugeFill.setAttribute("width", String(Math.min(360, Math.max(12, state.stability * 60))));
  gaugeFill.setAttribute("height", "14");
  gaugeFill.setAttribute("rx", "7");
  gaugeFill.setAttribute("fill", state.stability >= 5 ? "#52b788" : "#d7b56d");
  readouts.appendChild(gaugeFill);
  var readoutNote = doc.createElementNS(ns, "text");
  readoutNote.setAttribute("x", "36");
  readoutNote.setAttribute("y", "344");
  readoutNote.setAttribute("fill", "#85838e");
  readoutNote.setAttribute("font-size", "13");
  readoutNote.textContent = "Decision " + view.turn;
  readouts.appendChild(readoutNote);
  svg.appendChild(readouts);
  stage.appendChild(svg);
}`;

export const gameModule: GameModule = GameModuleSchema.parse({
  copy: {
    title: "Tune the step",
    subtitle: "Balance the momentum coefficient and the learning rate.",
    goal: "Reach three decisions with stability at 5 or more.",
    howTo: "Pick one offered action at each decision. The bar shows the current stability.",
    resultWon: "The run ended with the goal met.",
    resultLost: "The run ended short of the goal.",
  },
  knowledge: [
    {
      id: "K1",
      statement: "A moderate momentum coefficient keeps the effective step controlled.",
      source: "Course notes on momentum",
    },
    {
      id: "K2",
      statement: "Lowering the learning rate compensates for a high momentum coefficient.",
    },
  ],
  policies: {
    informed: ["tune", "lower_lr", "hold"],
    misconception: ["crank", "raise_lr", "push"],
  },
  rules: rulesSource,
  render: renderSource,
});

const brief: GameBrief = GameBriefSchema.parse({
  concept: "Hyperparameter effects",
  objective: "See how momentum and learning rate interact on a descent step.",
  nodeReason: "Tuning the learning rate against the momentum coefficient is part of the goal.",
  capability: "interpret",
  targetTier: 3,
  lessonTitle: "How the Momentum Coefficient and Learning Rate Interact",
  keyPoints: [
    "Sustained gradients are amplified by roughly 1 / (1 - beta).",
    "Divergence usually calls for a lower learning rate first.",
  ],
  checks: [
    {
      type: "mcq",
      capability: "interpret",
      tier: 3,
      prompt: "With beta = 0.95, roughly what effective step size does the velocity approach?",
      answer: "About 20x the learning rate",
      explanation: "1 / (1 - 0.95) = 20.",
      misconceptions: ["Confuses beta with a plain multiplier."],
    },
  ],
});

const now = "2026-12-21T10:00:00.000Z";

function traces(): { informed: GameTraceEntry[]; misconception: GameTraceEntry[] } {
  return {
    informed: [
      GameTraceEntrySchema.parse({ turn: 1, id: "tune", label: "Tune beta", tags: ["K1:follow"] }),
      GameTraceEntrySchema.parse({
        turn: 2,
        id: "lower_lr",
        label: "Lower lr",
        tags: ["K2:follow"],
      }),
      GameTraceEntrySchema.parse({
        turn: 3,
        id: "hold",
        label: "Hold course",
        tags: ["K1:follow", "K2:follow"],
      }),
    ],
    misconception: [
      GameTraceEntrySchema.parse({
        turn: 1,
        id: "crank",
        label: "Crank beta",
        tags: ["K1:violate"],
      }),
      GameTraceEntrySchema.parse({
        turn: 2,
        id: "raise_lr",
        label: "Raise lr",
        tags: ["K2:violate"],
      }),
      GameTraceEntrySchema.parse({
        turn: 3,
        id: "push",
        label: "Push harder",
        tags: ["K1:violate", "K2:violate"],
      }),
    ],
  };
}

describe("game brief", () => {
  it("builds a host-owned brief from the lesson reading and checks", () => {
    const node = PathNodeSchema.parse({
      id: "nod_1",
      conceptId: "cpt_1",
      label: "Hyperparameter effects",
      kind: "critical",
      status: "current",
      targetTier: 3,
      reason: "Tuning the learning rate against the momentum coefficient is part of the goal.",
      activityTypes: ["mcq", "numeric"],
      requires: [],
    });
    const lesson = LessonPackageSchema.parse({
      version: 1,
      nodeId: "nod_1",
      createdAt: now,
      model: "mock",
      reading: {
        title: "How the two settings interact",
        paragraphs: ["First paragraph.", "Second paragraph."],
        keyPoints: [
          "Sustained gradients are amplified by roughly 1 / (1 - beta).",
          "Divergence usually calls for a lower learning rate first.",
        ],
        equations: [
          {
            title: "Amplification",
            expression: "A = 1/(1-beta)",
            steps: [
              { expression: "A = 1/(1-beta)", note: "The steady-state multiplier." },
              { expression: "A = 10", note: "At beta = 0.9." },
            ],
            variables: [{ symbol: "beta", meaning: "Momentum coefficient." }],
          },
        ],
        keyTerms: [
          { term: "velocity", meaning: "Running sum of past gradients." },
          { term: "learning rate", meaning: "Scale on each gradient step." },
        ],
      },
      checks: [
        {
          item: {
            version: 1,
            id: "itm_1",
            conceptIds: ["cpt_1"],
            strandId: "strand_1",
            capability: "interpret",
            tier: 3,
            type: "mcq",
            prompt: "What does beta = 0.95 approach?",
            options: [
              { id: "opt_1", label: "About 20x" },
              {
                id: "opt_2",
                label: "About 2x",
                misconception: "Treats beta as a plain multiplier.",
              },
              { id: "opt_3", label: "About 1x" },
            ],
            correctOptionId: "opt_1",
          },
          explanation: "1 / (1 - 0.95) = 20.",
        },
        {
          item: {
            version: 1,
            id: "itm_2",
            conceptIds: ["cpt_1"],
            strandId: "strand_1",
            capability: "compute",
            tier: 3,
            type: "numeric",
            prompt: "What factor drops the amplification from 10x to 5x?",
            numericAnswer: 2,
            tolerance: 0.05,
          },
          explanation: "Halve the effective step.",
        },
      ],
      repair: "Lower the learning rate before reducing beta.",
    });

    const built = buildGameBrief({ node, lesson });
    expect(built.mode).toBe("lesson");
    expect(buildGameBrief({ node: { ...node, kind: "optional" }, lesson }).mode).toBe("quest");
    expect(built.concept).toBe("Hyperparameter effects");
    expect(built.lessonTitle).toBe("How the two settings interact");
    expect(built.checks).toHaveLength(2);
    expect(built.checks[0]).toMatchObject({
      type: "mcq",
      answer: "About 20x",
      misconceptions: ["About 2x: Treats beta as a plain multiplier."],
    });
    expect(built.checks[1]).toMatchObject({
      type: "numeric",
      answer: "Numeric answer: 2 (within ±0.05)",
    });
  });
});

describe("game audit", () => {
  it("accepts the pure module and host shell", () => {
    expect(auditGameModule(gameModule)).toEqual([]);
    const html = buildGameHtml(gameModule, { key: "a".repeat(64) });
    expect(html).toContain("Content-Security-Policy");
    expect(html).toContain("connect-src 'none'");
    expect(html).not.toContain("__BLIND__");
    expect(html).toContain(gameModule.copy.title);
    expect(auditGameHtml(html)).toBeNull();
  });

  it("accepts layout roles set through attribute objects", () => {
    const helperRender = renderSource
      .replace('scene.setAttribute("data-alphalearn-role", "scene");', 'scene.setAttribute("data-alphalearn-role", "scene");')
      .replace('readouts.setAttribute("data-alphalearn-role", "readouts");', 'readouts.setAttribute("data-alphalearn-role", "readouts");');
    expect(auditGameModule({ ...gameModule, render: helperRender })).toEqual([]);
    const objectRender = renderSource
      .replace('scene.setAttribute("data-alphalearn-role", "scene");', 'el("g", { "data-alphalearn-role": "scene" });')
      .replace('readouts.setAttribute("data-alphalearn-role", "readouts");', 'el("g", { \'data-alphalearn-role\': \'readouts\' });');
    expect(auditGameModule({ ...gameModule, render: objectRender })).toEqual([]);
  });

  it("rejects nondeterminism, network access, controls and document breakouts", () => {
    const picky = (overrides: Partial<GameModule>) =>
      auditGameModule({ ...gameModule, ...overrides }).join(" | ");

    expect(picky({ rules: rulesSource.replace("state.turn / 3", "Math.random()") })).toContain(
      "Math.random",
    );
    expect(picky({ rules: rulesSource.replace("seed: seed", "seed: Date.now()") })).toContain(
      "Date",
    );
    expect(
      picky({ render: renderSource.replace("stage.appendChild(svg);", "fetch('/x'); stage.appendChild(svg);") }),
    ).toContain("network");
    expect(
      picky({
        render: renderSource.replace(
          "stage.appendChild(svg);",
          'stage.appendChild(doc.createElement("button"));',
        ),
      }),
    ).toContain("controls");
    expect(
      picky({
        render: renderSource.replace(
          "stage.appendChild(svg);",
          'stage.appendChild(doc.createElement("script"));',
        ),
      }),
    ).toContain("active, form or external media element");
    expect(
      picky({
        render: renderSource.replace(
          "stage.appendChild(svg);",
          'stage.innerHTML = "<button>Go</button>";',
        ),
      }),
    ).toContain("controls");
    expect(picky({ rules: `${rulesSource}</script><script>alert(1)</script>` })).toContain(
      "closing script tag",
    );
    expect(
      picky({ render: renderSource.replace("http://www.w3.org/2000/svg", "https://cdn.example.com/x.js") }),
    ).toContain("external URL");
    expect(
      auditGameModule({
        ...gameModule,
        copy: { ...gameModule.copy, title: "<b>Tune</b>" },
      }).join(" | "),
    ).toContain("HTML markup");
    const html = buildGameHtml(gameModule, { key: "a".repeat(64) });
    expect(auditGameHtml(html.replace("Runs offline", "https://evil.example/x"))).toContain(
      "external resource",
    );
  });

  it("escapes copy in the shell and leaves no model-authored controls", () => {
    const html = buildGameHtml(
      { ...gameModule, copy: { ...gameModule.copy, title: "Tune & check" } },
      { blind: true },
    );
    expect(html).toContain("Tune &amp; check");
    expect(html).toContain("var BLIND = true;");
    expect(html.match(/<button\b/g)?.length).toBe(1);
    expect(html).toContain('id="game-reset"');
    expect(html).toContain(GAME_SHELL_VERSION);
  });
});

describe("game blind channel", () => {
  it(
    "keeps the blind postMessage status neutral and strips trace tags until grading",
    async () => {
      const html = buildGameHtml(gameModule, { key: "d".repeat(64), blind: true });
      const browser = await chromium.launch();
      try {
        const page = await browser.newPage();
        await page.setContent(
          `<script>window.__messages = []; window.addEventListener("message", function (event) { if (event.data && event.data.type === "alphalearn:game") window.__messages.push(event.data); });</script><iframe id="game"></iframe>`,
        );
        await page.evaluate((markup) => {
          (document.getElementById("game") as HTMLIFrameElement).srcdoc = markup;
        }, html);
        const frame = page.frameLocator("#game");
        await frame.getByRole("button", { name: /Crank beta/ }).click();
        await frame.getByRole("button", { name: /Raise lr/ }).click();
        await frame.getByRole("button", { name: /Push harder/ }).click();
        await page.waitForFunction(
          () =>
            ((window as unknown as { __messages?: unknown[] }).__messages?.length ?? 0) >= 3,
        );
        const messages = await page.evaluate(
          () =>
            (window as unknown as {
              __messages: Array<{
                status: string;
                ready: boolean;
                trace: Array<{ tags: string[] }>;
              }>;
            }).__messages,
        );
        expect(messages).toHaveLength(3);
        for (const message of messages) {
          expect(message.status).toBe("playing");
          expect(message.trace.every((entry) => entry.tags.length === 0)).toBe(true);
        }
        expect(messages.slice(0, 2).every((message) => message.ready === false)).toBe(true);
        expect(messages[2]!.ready).toBe(true);
        const visible = await frame.locator("body").innerText();
        expect(visible).not.toContain(gameModule.copy.resultLost);
        expect(visible).not.toContain("Not met");
      } finally {
        await browser.close();
      }
    },
    30_000,
  );
});

describe("game forge", () => {
  it("returns a verified game and hands the verifier the built shell", async () => {
    const seen: Array<{ html: string; blind: boolean }> = [];
    const outcome = await forgeGame(
      { brief, model: "mock", promptVersion: "g1", createdAt: now },
      {
        build: async ({ failures }) => {
          expect(failures).toEqual([]);
          return gameModule;
        },
        verify: async ({ html, blind }) => {
          seen.push({ html, blind });
          return {
            ok: true,
            failures: [],
            warnings: [],
            runMs: 10,
            networkRequests: [],
            consoleErrors: [],
            screenshots: [],
          };
        },
      },
    );

    expect(outcome.status).toBe("verified");
    expect(outcome.kind).toBe("game");
    expect(outcome.htmlHash).toMatch(/^[a-f0-9]{64}$/);
    expect(seen[0]!.html).toContain("Content-Security-Policy");
    expect(seen[0]!.blind).toBe(false);
  });

  it("rejects a bad module without spending a browser run and fails cleanly at the cap", async () => {
    let verifierCalls = 0;
    const failures: string[][] = [];
    const hooks: GameForgeHooks = {
      build: async ({ failures: previous }) => {
        failures.push([...previous]);
        return { ...gameModule, render: `${renderSource} fetch('/x');` };
      },
      verify: async () => {
        verifierCalls += 1;
        return {
          ok: true,
          failures: [],
          warnings: [],
          runMs: 1,
          networkRequests: [],
          consoleErrors: [],
          screenshots: [],
        };
      },
    };
    const outcome = await forgeGame(
      { brief, model: "mock", promptVersion: "g1", createdAt: now, maxAttempts: 2 },
      hooks,
    );
    expect(verifierCalls).toBe(0);
    expect(outcome.status).toBe("failed");
    expect(outcome.html).toBeNull();
    expect(outcome.module).toBeNull();
    expect(failures[1]!.join(" ")).toContain("network");
  });

  it("feeds verifier failures back and stops once a repair passes", async () => {
    let calls = 0;
    const seen: string[][] = [];
    const outcome = await forgeGame(
      { brief, model: "mock", promptVersion: "g1", createdAt: now },
      {
        build: async ({ failures }) => {
          seen.push([...failures]);
          return gameModule;
        },
        verify: async () => {
          calls += 1;
          return {
            ok: calls > 1,
            failures: calls > 1 ? [] : ["The informed policy should meet the goal, but ended with status \"lost\"."],
            warnings: [],
            runMs: 5,
            networkRequests: [],
            consoleErrors: [],
            screenshots: [],
          };
        },
      },
    );
    expect(outcome.status).toBe("verified");
    expect(seen[1]).toEqual([
      'The informed policy should meet the goal, but ended with status "lost".',
    ]);
  });
});

describe("game insight", () => {
  it("derives a clean insight with no model call when the trace follows the informed line", () => {
    const { informed } = traces();
    const insight = deriveGameInsight({
      module: gameModule,
      trace: informed,
      outcome: "won",
      seed: 1,
      reference: informed,
    });
    expect(insight.kind).toBe("clean");
    expect(insight.ambiguous).toBe(false);
    expect(insight.pattern?.id).toBe("K1");
    expect(insight.summary).toContain("met its goal");
    expect(insight.summary).toContain("K1:");
    expect(insight.summary).toContain("agrees on every decision");
  });

  it("names the violation, the decisive move and the same-seed counterfactual", () => {
    const { informed, misconception } = traces();
    const insight = deriveGameInsight({
      module: gameModule,
      trace: misconception,
      outcome: "lost",
      seed: 1,
      reference: informed,
    });
    expect(insight.kind).toBe("multiple_violations");
    expect(insight.ambiguous).toBe(true);
    expect(insight.counterfactual).toMatchObject({
      turn: 1,
      actionId: "tune",
      label: "Tune beta",
    });
    expect(insight.counterfactual?.statement).toContain('instead of "Crank beta"');
    expect(insight.strongMove).toMatchObject({ turn: 1, id: "tune", fromReference: true });
    expect(insight.candidates.map((rule) => rule.id)).toEqual(["K1", "K2"]);
    expect(insight.summary).toContain("Two patterns appear");
  });

  it("single violation and untagged loss keep the candidate set constrained", () => {
    const { informed } = traces();
    const single = GameTraceEntrySchema.parse({
      turn: 1,
      id: "crank",
      label: "Crank beta",
      tags: ["K1:violate"],
    });
    const singleInsight = deriveGameInsight({
      module: gameModule,
      trace: [single],
      outcome: "lost",
      seed: 1,
      reference: informed,
    });
    expect(singleInsight.kind).toBe("single_violation");
    expect(singleInsight.pattern?.id).toBe("K1");
    expect(singleInsight.ambiguous).toBe(false);
    expect(singleInsight.question).toContain("pattern fit");

    const untagged = GameTraceEntrySchema.parse({
      turn: 1,
      id: "crank",
      label: "Crank beta",
      tags: [],
    });
    const untaggedInsight = deriveGameInsight({
      module: gameModule,
      trace: [untagged],
      outcome: "lost",
      seed: 1,
      reference: informed,
    });
    expect(untaggedInsight.kind).toBe("no_signal");
    expect(untaggedInsight.ambiguous).toBe(true);
    expect(untaggedInsight.candidates.map((rule) => rule.id)).toEqual(["K1", "K2"]);
    expect(untaggedInsight.summary).toContain("left open");
  });
});

describe("game browser verifier", () => {
  it(
    "passes a valid host game and a blind shell",
    async () => {
      const html = buildGameHtml(gameModule, { key: "a".repeat(64) });
      const result = await verifyGame({ html, module: gameModule });
      expect(result.failures).toEqual([]);
      expect(result.ok).toBe(true);

      const blindHtml = buildGameHtml(gameModule, { key: "b".repeat(64), blind: true });
      const blind = await verifyGame({ html: blindHtml, module: gameModule, blind: true });
      expect(blind.failures).toEqual([]);
      expect(blind.ok).toBe(true);
    },
    60_000,
  );

  it(
    "fails a policy run that does not reach the announced outcome",
    async () => {
      const broken: GameModule = {
        ...gameModule,
        policies: { ...gameModule.policies, misconception: gameModule.policies.informed },
      };
      const html = buildGameHtml(broken, { key: "c".repeat(64) });
      const result = await verifyGame({ html, module: broken });
      expect(result.ok).toBe(false);
      expect(result.failures.join(" ")).toContain("misconception policy");
    },
    60_000,
  );
});

describe("game keys and storage", () => {
  const roots: string[] = [];
  afterEach(async () => {
    await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })));
  });

  it("keys by brief, model, prompt and blind mode, separate from explain keys", () => {
    const first = gameArtifactKey(brief, "model-a", "g1");
    expect(gameArtifactKey(GameBriefSchema.parse({ ...brief }), "model-a", "g1")).toBe(first);
    expect(gameArtifactKey(brief, "model-b", "g1")).not.toBe(first);
    expect(gameArtifactKey(brief, "model-a", "g2")).not.toBe(first);
    expect(gameArtifactKey(brief, "model-a", "g1", true)).not.toBe(first);
    expect(first).not.toBe(artifactKey(brief as never, "model-a", "g1"));
  });

  it("stores a verified game and never serves a failed game's HTML", async () => {
    const root = await mkdtemp(path.join(tmpdir(), "alphalearn-game-"));
    roots.push(root);
    const outcome = await forgeGame(
      { brief, model: "mock", promptVersion: "g1", createdAt: now },
      {
        build: async () => gameModule,
        verify: async () => ({
          ok: true,
          failures: [],
          warnings: [],
          runMs: 3,
          networkRequests: [],
          consoleErrors: [],
          screenshots: [],
        }),
      },
    );
    await writeStoredArtifact(root, outcome);
    const loaded = await readStoredArtifact(root, outcome.key);
    expect(loaded?.kind).toBe("game");
    expect(loaded?.status).toBe("verified");
    expect(loaded?.html).toContain("game-shell");
    const spec = JSON.parse(
      await readFile(path.join(root, "artifacts", outcome.key, "spec.json"), "utf8"),
    ) as { kind: string; module: GameModule };
    expect(spec.kind).toBe("game");
    expect(spec.module.knowledge).toHaveLength(2);
    expect(await readStoredArtifactHtml(root, outcome.key)).toContain("Content-Security-Policy");

    const failed = await forgeGame(
      { brief, model: "mock", promptVersion: "g2", createdAt: now },
      {
        build: async () => gameModule,
        verify: async () => ({
          ok: false,
          failures: ["The informed policy should meet the goal."],
          warnings: [],
          runMs: 3,
          networkRequests: [],
          consoleErrors: [],
          screenshots: [],
        }),
      },
    );
    await writeStoredArtifact(root, failed);
    expect(await readStoredArtifactHtml(root, failed.key)).toBeNull();
    const stored = await readStoredArtifact(root, failed.key);
    expect(stored?.status).toBe("failed");
    expect(stored?.html).toBeNull();
    expect(stored?.failure).toEqual(["The informed policy should meet the goal."]);
  });
});
