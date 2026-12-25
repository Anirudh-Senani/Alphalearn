import { createServer, type Server } from "node:http";
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";

import { expect, test, type Page } from "@playwright/test";

import { open } from "./helpers";

const PORT = 4321;
const BASE_URL = `http://127.0.0.1:${PORT}/v1`;

let server: Server;
let failGameForgeFor: string | null = null;

const scopeProposal = {
  verdict: "accepted",
  goal: "be able to predict how momentum changes a descent path",
  strands: [
    { id: "strand_1", label: "The update rule", description: "Velocity and gradient." },
    { id: "strand_2", label: "Why it helps", description: "Damping and oscillation." },
    { id: "strand_3", label: "Choosing beta", description: "Ranges and failure modes." },
  ],
  prerequisites: ["gradients"],
  depth: "Working predictions.",
};

function option(label: string, misconception: string) {
  return { label, misconception };
}

function mcq(strandId: string, tier: number) {
  return {
    strandId,
    capability: "interpret",
    tier,
    type: "mcq",
    prompt: `${strandId} tier ${tier}: pick the statement that holds.`,
    options: [
      option(`Right answer for ${strandId} ${tier}`, ""),
      option(`Wrong answer for ${strandId} ${tier}`, "Confuses velocity with position."),
      option(`Another wrong answer for ${strandId} ${tier}`, "Ignores damping."),
    ],
    correctIndex: 0,
    rubric: [],
    expectedSeconds: 45,
  };
}

const blueprintProposal = {
  items: [
    mcq("strand_1", 1),
    {
      ...mcq("strand_1", 1),
      prompt: "strand_1 tier 1 second: pick the statement that holds.",
    },
    {
      strandId: "strand_1",
      capability: "explain",
      tier: 3,
      type: "written",
      prompt: "Explain how the velocity term changes the next step.",
      options: [],
      rubric: ["Names the velocity term.", "Explains damping."],
      wordLimit: 300,
      expectedSeconds: 240,
    },
    mcq("strand_1", 4),
    mcq("strand_2", 1),
    mcq("strand_2", 2),
    mcq("strand_2", 3),
    mcq("strand_2", 4),
    mcq("strand_3", 1),
    mcq("strand_3", 2),
    mcq("strand_3", 3),
    mcq("strand_3", 4),
  ],
};

const lessonProposal = {
  reading: {
    title: "Velocity carries across steps",
    paragraphs: [
      "Momentum keeps a running `velocity` and adds a fraction of the previous velocity to each update: $v_t = \\beta v_{t-1} + \\eta g_t$.",
      "The `coefficient` controls how much of the old direction survives a new gradient.",
    ],
    keyPoints: [
      "Momentum is a running average of past gradients.",
      "A larger `coefficient` remembers more of the previous direction.",
    ],
    equations: [
      {
        title: "Velocity update",
        expression: "v_t = beta * v_{t-1} + lr * grad",
        latex: "v_t = \\beta v_{t-1} + \\eta g_t",
        steps: [
          {
            expression: "v_t = beta * v_{t-1}",
            latex: "\\beta v_{t-1}",
            note: "Carry a fraction beta of the previous velocity forward.",
          },
          {
            expression: "v_t = beta * v_{t-1} + lr * grad",
            latex: "\\beta v_{t-1} + \\eta g_t",
            note: "Add the new gradient step to the carried velocity.",
          },
        ],
        variables: [
          { symbol: "beta", latex: "\\beta", meaning: "How much of the previous direction survives." },
          { symbol: "lr", latex: "\\eta", meaning: "Learning rate." },
        ],
      },
    ],
    keyTerms: [
      { term: "velocity", meaning: "A running average of past gradients." },
      { term: "coefficient", meaning: "How much of the old direction is kept." },
    ],
  },
  checks: [
    {
      type: "mcq",
      capability: "interpret",
      prompt: "Which quantity does momentum carry from one step to the next?",
      options: [
        { label: "The previous velocity" },
        { label: "The previous loss", misconception: "Confuses loss with velocity." },
        { label: "The learning rate", misconception: "Treats a setting as state." },
      ],
      correctIndex: 0,
      explanation: "Momentum adds a fraction of the previous velocity, not the loss.",
    },
    {
      type: "numeric",
      capability: "compute",
      prompt: "With beta 0.9 and a previous velocity of 10, what is the carried term?",
      answer: 9,
      explanation: "The carried term is beta times the previous velocity.",
    },
  ],
  repair: "Separate the state (velocity) from the settings (beta, learning rate).",
};

const artifactBrief = {
  concept: "Momentum and the carried velocity",
  objective: "See how the coefficient changes what one step carries forward.",
  causalClaim: "A higher coefficient carries more of the previous velocity into the next step.",
  parameters: [{ name: "beta", label: "Coefficient", min: 0, max: 0.99, step: 0.01 }],
  predictionQuestion: "What happens to the carried velocity as the coefficient rises?",
  misconception: "Momentum adds the loss, not the previous velocity, to the next step.",
  successCriteria: [
    "The velocity readout responds to the coefficient in one step.",
    "The direction of the change is visible without reading a table.",
  ],
  probes: [{ param: "beta", from: 0.1, to: 0.9, key: "velocity", direction: "increases" }],
};

const artifactModule = {
  copy: {
    title: "Carried velocity",
    subtitle: "See how the coefficient sets what one step carries forward.",
    predictionResult: "A higher coefficient carries a larger velocity forward.",
    relationTitle: "How the coefficient sets carried velocity",
    relationSteps: [
      "The coefficient beta keeps that fraction of the previous velocity.",
      "One step multiplies beta by a previous velocity of 10.",
    ],
    notice: "Raising the coefficient raises the carried velocity in one step.",
  },
  readouts: [{ key: "velocity", label: "Carried velocity" }],
  rules: [
    "({",
    "  init: function () { return { beta: 0.5, velocity: 0 }; },",
    "  setParam: function (state, name, value) {",
    '    if (name !== "beta") return state;',
    "    return { beta: value, velocity: state.velocity };",
    "  },",
    "  step: function (state) { return { beta: state.beta, velocity: state.beta * 10 }; },",
    "  getState: function (state) { return { velocity: state.velocity }; },",
    '  describe: function (state) { return "Carried velocity " + state.velocity.toFixed(2) + "."; },',
    "})",
  ].join("\n"),
  render: [
    "function (stage, state) {",
    '  var NS = "http://www.w3.org/2000/svg";',
    '  var svg = document.createElementNS(NS, "svg");',
    '  svg.setAttribute("viewBox", "0 0 640 380");',
    '  svg.setAttribute("width", "100%");',
    "  function add(parent, tag, attrs, text) {",
    "    var node = document.createElementNS(NS, tag);",
    "    Object.keys(attrs).forEach(function (key) { node.setAttribute(key, String(attrs[key])); });",
    "    if (text !== undefined) node.textContent = text;",
    "    parent.appendChild(node);",
    "    return node;",
    "  }",
    '  var scene = document.createElementNS(NS, "g");',
    '  scene.setAttribute("data-alphalearn-role", "scene");',
    "  svg.appendChild(scene);",
    '  add(scene, "rect", { x: 16, y: 16, width: 608, height: 240, rx: 12, fill: "#1f1e23", stroke: "#2e2d33" });',
    '  add(scene, "text", { x: 40, y: 56, fill: "#f7f6f3", "font-family": "Inter, sans-serif", "font-size": 18 }, "Carried velocity");',
    '  add(scene, "text", { x: 40, y: 100, fill: "#a8a6b0", "font-family": "Inter, sans-serif", "font-size": 13 }, "Coefficient sets carried velocity");',
    '  add(scene, "rect", { x: 40, y: 120, width: 40 + state.beta * 480, height: 28, rx: 6, fill: "#d7b56d" });',
    '  add(scene, "rect", { x: 40, y: 180, width: 520, height: 1, fill: "#2e2d33" });',
    '  add(scene, "text", { x: 40, y: 216, fill: "#85838e", "font-family": "Inter, sans-serif", "font-size": 12 }, "One step ahead");',
    '  var readouts = document.createElementNS(NS, "g");',
    '  readouts.setAttribute("data-alphalearn-role", "readouts");',
    "  svg.appendChild(readouts);",
    '  add(readouts, "rect", { x: 16, y: 272, width: 608, height: 84, rx: 10, fill: "#1f1e23", stroke: "#2e2d33" });',
    '  add(readouts, "text", { x: 40, y: 304, fill: "#85838e", "font-family": "Inter, sans-serif", "font-size": 12 }, "Carried velocity");',
    '  add(readouts, "text", { x: 40, y: 336, fill: "#d7b56d", "font-family": "monospace", "font-size": 20 }, state.velocity.toFixed(2));',
    "  stage.appendChild(svg);",
    "}",
  ].join("\n"),
};

const gameModule = {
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
  rules: [
    "({",
    "  init: function (seed) {",
    "    return { turn: 0, stability: 2, seed: seed, finish: null };",
    "  },",
    "  actions: function (state) {",
    "    if (state.finish) return [];",
    "    if (state.turn === 0) return [",
    '      { id: "tune", label: "Tune beta", detail: "Choose a moderate coefficient" },',
    '      { id: "crank", label: "Crank beta", detail: "Push the coefficient high" }',
    "    ];",
    "    if (state.turn === 1) return [",
    '      { id: "lower_lr", label: "Lower lr", detail: "Give the step more room" },',
    '      { id: "raise_lr", label: "Raise lr", detail: "Push the learning rate up" }',
    "    ];",
    "    return [",
    '      { id: "hold", label: "Hold course", detail: "Keep the settings steady" },',
    '      { id: "push", label: "Push harder", detail: "Increase the step again" }',
    "    ];",
    "  },",
    "  apply: function (state, actionId) {",
    "    var next = JSON.parse(JSON.stringify(state));",
    "    next.turn += 1;",
    '    if (actionId === "tune") next.stability += 2;',
    '    if (actionId === "crank") next.stability -= 2;',
    '    if (actionId === "lower_lr") next.stability += 2;',
    '    if (actionId === "raise_lr") next.stability -= 2;',
    '    if (actionId === "hold") next.stability += 1;',
    '    if (actionId === "push") next.stability -= 2;',
    '    if (next.turn >= 3) next.finish = next.stability >= 5 ? "won" : "lost";',
    "    return next;",
    "  },",
    "  status: function (state) {",
    '    if (!state.finish) return "playing";',
    "    return state.finish;",
    "  },",
    "  tags: function (state, actionId) {",
    "    if (state.turn === 0) {",
    '      return actionId === "tune" ? ["K1:follow"] : actionId === "crank" ? ["K1:violate"] : [];',
    "    }",
    "    if (state.turn === 1) {",
    '      return actionId === "lower_lr" ? ["K2:follow"] : actionId === "raise_lr" ? ["K2:violate"] : [];',
    "    }",
    '    return actionId === "hold"',
    '      ? ["K1:follow", "K2:follow"]',
    '      : actionId === "push"',
    '        ? ["K1:violate", "K2:violate"]',
    "        : [];",
    "  },",
    "  progress: function (state) { return Math.min(1, state.turn / 3); },",
    '  phase: function (state) { return state.turn === 0 ? "Set" : state.turn === 1 ? "Correct" : "Hold"; },',
    "  describe: function (state) {",
    '    return "Stability is " + state.stability + " after " + state.turn + " decisions.";',
    "  }",
    "})",
  ].join("\n"),
  render: [
    "function (stage, state, view) {",
    "  var doc = stage.ownerDocument;",
    '  var ns = "http://www.w3.org/2000/svg";',
    '  var svg = doc.createElementNS(ns, "svg");',
    '  svg.setAttribute("viewBox", "0 0 640 380");',
    '  svg.setAttribute("role", "img");',
    '  svg.setAttribute("aria-label", "Stability stage");',
    '  var scene = doc.createElementNS(ns, "g");',
    '  scene.setAttribute("data-alphalearn-role", "scene");',
    '  var panel = doc.createElementNS(ns, "rect");',
    '  panel.setAttribute("x", "16");',
    '  panel.setAttribute("y", "16");',
    '  panel.setAttribute("width", "608");',
    '  panel.setAttribute("height", "240");',
    '  panel.setAttribute("rx", "12");',
    '  panel.setAttribute("fill", "#1f1e23");',
    '  panel.setAttribute("stroke", "#2e2d33");',
    "  scene.appendChild(panel);",
    '  var title = doc.createElementNS(ns, "text");',
    '  title.setAttribute("x", "36");',
    '  title.setAttribute("y", "52");',
    '  title.setAttribute("fill", "#f7f6f3");',
    '  title.setAttribute("font-size", "22");',
    '  title.textContent = "Stability " + state.stability + " · decision " + state.turn;',
    "  scene.appendChild(title);",
    '  var bar = doc.createElementNS(ns, "rect");',
    '  bar.setAttribute("x", "36");',
    '  bar.setAttribute("y", "110");',
    '  bar.setAttribute("height", "36");',
    '  bar.setAttribute("width", String(Math.min(480, Math.max(24, state.stability * 60))));',
    '  bar.setAttribute("fill", state.stability >= 5 ? "#52b788" : "#d7b56d");',
    "  scene.appendChild(bar);",
    '  var note = doc.createElementNS(ns, "text");',
    '  note.setAttribute("x", "36");',
    '  note.setAttribute("y", "214");',
    '  note.setAttribute("fill", "#a8a6b0");',
    '  note.setAttribute("font-size", "16");',
    '  note.textContent = view.turn === 0 ? "Choose a first move." : "Decision " + view.turn + " · " + view.phase;',
    "  scene.appendChild(note);",
    "  svg.appendChild(scene);",
    '  var readouts = doc.createElementNS(ns, "g");',
    '  readouts.setAttribute("data-alphalearn-role", "readouts");',
    '  var band = doc.createElementNS(ns, "rect");',
    '  band.setAttribute("x", "16");',
    '  band.setAttribute("y", "272");',
    '  band.setAttribute("width", "608");',
    '  band.setAttribute("height", "92");',
    '  band.setAttribute("rx", "12");',
    '  band.setAttribute("fill", "#1f1e23");',
    '  band.setAttribute("stroke", "#2e2d33");',
    "  readouts.appendChild(band);",
    '  var legend = doc.createElementNS(ns, "text");',
    '  legend.setAttribute("x", "36");',
    '  legend.setAttribute("y", "304");',
    '  legend.setAttribute("fill", "#a8a6b0");',
    '  legend.setAttribute("font-size", "14");',
    '  legend.textContent = "Stability";',
    "  readouts.appendChild(legend);",
    '  var gauge = doc.createElementNS(ns, "rect");',
    '  gauge.setAttribute("x", "160");',
    '  gauge.setAttribute("y", "290");',
    '  gauge.setAttribute("width", "360");',
    '  gauge.setAttribute("height", "14");',
    '  gauge.setAttribute("rx", "7");',
    '  gauge.setAttribute("fill", "#2e2d33");',
    "  readouts.appendChild(gauge);",
    '  var gaugeFill = doc.createElementNS(ns, "rect");',
    '  gaugeFill.setAttribute("x", "160");',
    '  gaugeFill.setAttribute("y", "290");',
    '  gaugeFill.setAttribute("width", String(Math.min(360, Math.max(12, state.stability * 60))));',
    '  gaugeFill.setAttribute("height", "14");',
    '  gaugeFill.setAttribute("rx", "7");',
    '  gaugeFill.setAttribute("fill", state.stability >= 5 ? "#52b788" : "#d7b56d");',
    "  readouts.appendChild(gaugeFill);",
    '  var readoutNote = doc.createElementNS(ns, "text");',
    '  readoutNote.setAttribute("x", "36");',
    '  readoutNote.setAttribute("y", "344");',
    '  readoutNote.setAttribute("fill", "#85838e");',
    '  readoutNote.setAttribute("font-size", "13");',
    '  readoutNote.textContent = "Decision " + view.turn;',
    "  readouts.appendChild(readoutNote);",
    "  svg.appendChild(readouts);",
    "  stage.appendChild(svg);",
    "}",
  ].join("\n"),
};

const finalProposal = {
  items: [
    {
      strandId: "strand_1",
      capability: "interpret",
      tier: 3,
      type: "mcq",
      prompt: "Final item: which quantity carries across a step?",
      options: [
        { label: "The previous velocity", misconception: "" },
        { label: "The previous loss", misconception: "Confuses loss with velocity." },
      ],
      correctIndex: 0,
      rubric: [],
      expectedSeconds: 60,
    },
    {
      strandId: "strand_1",
      capability: "transfer",
      tier: 3,
      type: "mcq",
      prompt: "Final transfer: a new system with the same rule will do what?",
      options: [
        { label: "Keep moving along the old direction", misconception: "" },
        { label: "Reset on every step", misconception: "Treats momentum as a setting." },
      ],
      correctIndex: 0,
      rubric: [],
      expectedSeconds: 60,
    },
    {
      strandId: "strand_2",
      capability: "interpret",
      tier: 3,
      type: "mcq",
      prompt: "Final item: why does momentum reduce oscillation?",
      options: [
        { label: "It averages out opposing gradients", misconception: "" },
        { label: "It removes the gradient", misconception: "Confuses damping with removal." },
      ],
      correctIndex: 0,
      rubric: [],
      expectedSeconds: 60,
    },
    {
      strandId: "strand_2",
      capability: "transfer",
      tier: 3,
      type: "numeric",
      prompt: "Final transfer: with beta 0.8 and a previous velocity of 5, what is carried?",
      options: [],
      numericAnswer: 4,
      tolerance: 0.01,
      rubric: [],
      expectedSeconds: 90,
    },
    {
      strandId: "strand_3",
      capability: "interpret",
      tier: 3,
      type: "mcq",
      prompt: "Final item: what does a larger coefficient do?",
      options: [
        { label: "Carries more of the previous velocity", misconception: "" },
        { label: "Removes the gradient", misconception: "Confuses damping with removal." },
      ],
      correctIndex: 0,
      rubric: [],
      expectedSeconds: 60,
    },
    {
      strandId: "strand_3",
      capability: "transfer",
      tier: 3,
      type: "written",
      prompt: "Final written: explain how the coefficient damps oscillation.",
      options: [],
      rubric: ["Names the coefficient.", "Links it to oscillation."],
      wordLimit: 300,
      expectedSeconds: 240,
    },
  ],
};

const warmUpProposal = {
  items: [
    {
      strandIds: ["strand_1"],
      capability: "interpret",
      tier: 3,
      type: "mcq",
      prompt: "Warm-up: which quantity carries across a step?",
      options: [
        { label: "The previous velocity", misconception: "" },
        { label: "The previous loss", misconception: "Confuses loss with velocity." },
        { label: "The learning rate", misconception: "Treats a setting as state." },
      ],
      correctIndex: 0,
      expectedSeconds: 60,
    },
    {
      strandIds: ["strand_2"],
      capability: "interpret",
      tier: 3,
      type: "mcq",
      prompt: "Warm-up: why does momentum reduce oscillation?",
      options: [
        { label: "It averages opposing gradients", misconception: "" },
        { label: "It removes the gradient", misconception: "Confuses damping with removal." },
        { label: "It raises the learning rate", misconception: "Confuses velocity with step size." },
      ],
      correctIndex: 0,
      expectedSeconds: 60,
    },
    {
      strandIds: ["strand_3"],
      capability: "compute",
      tier: 3,
      type: "numeric",
      prompt: "Warm-up: with beta 0.8 and previous velocity 5, what is carried?",
      options: [],
      numericAnswer: 4,
      tolerance: 0.01,
      expectedSeconds: 90,
    },
  ],
};

const reviewProposal = {
  items: [
    {
      strandIds: ["strand_1"],
      capability: "interpret",
      tier: 2,
      type: "mcq",
      prompt: "Review: which quantity carries across a step?",
      options: [
        { label: "The previous velocity", misconception: "" },
        { label: "The previous loss", misconception: "Confuses loss with velocity." },
        { label: "The learning rate", misconception: "Treats a setting as state." },
      ],
      correctIndex: 0,
      expectedSeconds: 60,
    },
    {
      strandIds: ["strand_2"],
      capability: "interpret",
      tier: 2,
      type: "mcq",
      prompt: "Review: why does momentum reduce oscillation?",
      options: [
        { label: "It averages opposing gradients", misconception: "" },
        { label: "It removes the gradient", misconception: "Confuses damping with removal." },
        { label: "It raises the learning rate", misconception: "Confuses velocity with step size." },
      ],
      correctIndex: 0,
      expectedSeconds: 60,
    },
    {
      strandIds: ["strand_3"],
      capability: "compute",
      tier: 2,
      type: "numeric",
      prompt: "Review: with beta 0.8 and previous velocity 5, what is carried?",
      options: [],
      numericAnswer: 4,
      tolerance: 0.01,
      expectedSeconds: 90,
    },
  ],
};

test.beforeAll(async () => {
  server = createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on("data", (chunk: Buffer) => chunks.push(chunk));
    req.on("end", () => {
      const body = Buffer.concat(chunks).toString("utf8");
      let content: string;
      if (body.includes("You author the items")) {
        content = JSON.stringify(blueprintProposal);
      } else if (body.includes("You design the smallest goal-conditioned learning path")) {
        content = JSON.stringify({
          nodes: [
            {
              strandId: "strand_1",
              kind: "critical",
              targetTier: 3,
              reason: "Two independent misses on the update rule left a gap the goal depends on.",
              requiresStrandIds: [],
              activityTypes: ["mcq", "written"],
            },
            {
              strandId: "strand_3",
              kind: "verify",
              targetTier: 3,
              reason: "The beta evidence is thin, so one probe settles it.",
              requiresStrandIds: ["strand_1"],
              activityTypes: ["numeric"],
            },
          ],
        });
      } else if (body.includes("You write one short lesson step")) {
        content = JSON.stringify(lessonProposal);
      } else if (body.includes("You author an unseen, timed final review")) {
        content = JSON.stringify(finalProposal);
      } else if (body.includes("You write an untimed warm-up pop quiz")) {
        content = JSON.stringify(warmUpProposal);
      } else if (body.includes("You write an untimed review quiz")) {
        content = JSON.stringify(reviewProposal);
      } else if (body.includes("You design one small interactive teaching instrument")) {
        content = JSON.stringify(artifactBrief);
      } else if (body.includes("You author one interactive teaching model as a JSON module")) {
        content = JSON.stringify(artifactModule);
      } else if (body.includes("You author one short, deterministic decision game")) {
        const failed =
          failGameForgeFor !== null && body.includes(`Game context: ${failGameForgeFor}`);
        content = JSON.stringify(failed ? { broken: true } : gameModule);
      } else if (body.includes("You grade one short written answer")) {
        content = JSON.stringify({
          criterionScores: [
            { criterion: "Names the velocity term.", score: 1 },
            { criterion: "Explains damping.", score: 0.6 },
          ],
          rationale: "The velocity term is named and damping is mostly explained.",
        });
      } else {
        content = JSON.stringify(scopeProposal);
      }

      res.writeHead(200, { "content-type": "application/json" });
      res.end(
        JSON.stringify({
          model: "mock-diag-model",
          choices: [{ message: { content } }],
          usage: { prompt_tokens: 120, completion_tokens: 200, total_tokens: 320 },
        }),
      );
    });
  });
  await new Promise<void>((resolve) => server.listen(PORT, "127.0.0.1", resolve));
});

test.afterAll(async () => {
  await new Promise<void>((resolve, reject) =>
    server.close((error) => (error ? reject(error) : resolve())),
  );
});

test.beforeEach(() => {
  failGameForgeFor = null;
});

async function configureProvider(page: Page, model = "mock-diag-model") {
  await open(page, "/settings");
  const removeKey = page.getByRole("button", { name: "Remove stored key" });
  if (await removeKey.count()) await removeKey.click();
  await page.getByLabel("Base URL").fill(BASE_URL);
  await page.getByLabel("Authoring model").fill(model);
  await page.getByLabel("API key").fill("sk-e2e-diagnostic-key");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Settings and key saved.")).toBeVisible();
}

async function reachDiagnostic(page: Page, model?: string) {
  await configureProvider(page, model);
  await open(page, "/");
  await page.getByLabel("Topic").fill("gradient descent with momentum");
  await page.getByRole("button", { name: "Begin scope" }).click();
  await expect(page).toHaveURL(/\/sessions\/ses_/);

  await page.getByRole("button", { name: "Propose scope" }).click();
  await expect(page.getByText("The update rule")).toBeVisible();
  await page.getByRole("radio", { name: "15 minutes" }).check();
  await page.getByRole("button", { name: "Accept scope & start diagnostic" }).click();
  await expect(
    page.getByRole("heading", { name: "Which part should frame your first example?" }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Not sure yet — go to the diagnostic" })
    .click();
  await expect(
    page.getByRole("heading", { name: "Let's see what's already there", level: 2 }),
  ).toBeVisible();
}

async function playGame(
  page: Page,
  options: { blind: boolean; waitForReading?: boolean },
): Promise<void> {
  const iframe = page.locator('iframe[title^="Decision game:"]').first();
  await expect(iframe).toBeVisible({ timeout: 30_000 });
  const frame = iframe.contentFrame();
  await frame.getByRole("button", { name: /Tune beta/ }).click();
  await frame.getByRole("button", { name: /Lower lr/ }).click();
  await frame.getByRole("button", { name: /Hold course/ }).click();
  await expect(frame.getByRole("button", { name: /Tune beta/ })).toHaveCount(0);
  await page
    .getByRole("button", { name: options.blind ? "Check my choices" : "Record this run" })
    .click();
  if (options.waitForReading !== false) {
    await expect(page.getByText("Reading this run")).toBeVisible({ timeout: 20_000 });
  }
}

async function playLosingGame(page: Page, expectedRuns: number): Promise<void> {
  const iframe = page.locator('iframe[title^="Decision game:"]').first();
  await expect(iframe).toBeVisible({ timeout: 30_000 });
  const frame = iframe.contentFrame();
  await frame.getByRole("button", { name: /Crank beta/ }).click();
  await frame.getByRole("button", { name: /Raise lr/ }).click();
  await frame.getByRole("button", { name: /Push harder/ }).click();
  await expect(frame.getByRole("button", { name: /Crank beta/ })).toHaveCount(0);
  await page.getByRole("button", { name: "Record this run" }).click();
  await expect(
    page.getByText(`${expectedRuns} run${expectedRuns === 1 ? "" : "s"} recorded`),
  ).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText("Reading this run")).toBeVisible({ timeout: 20_000 });
}

async function resetGame(page: Page): Promise<void> {
  const frame = page.locator('iframe[title^="Decision game:"]').first().contentFrame();
  await frame.getByRole("button", { name: "Start over" }).click();
  await expect(frame.getByRole("button", { name: /Tune beta/ })).toBeVisible();
}

test("runs an adaptive diagnostic, captures telemetry and grades written answers", async ({ page }) => {
  await reachDiagnostic(page);

  await page.getByRole("button", { name: "Start the diagnostic" }).click();
  await expect(page.getByText("strand_1 tier 1: pick the statement that holds.")).toBeVisible();
  await expect(page.getByRole("timer")).toHaveText("15:00");

  // Answer the first MCQ correctly so the scheduler climbs to the written tier.
  await page.getByRole("radio").first().check();
  await page.getByRole("button", { name: "Submit answer" }).click();

  await expect(
    page.getByText("Explain how the velocity term changes the next step."),
  ).toBeVisible();
  await page.getByLabel("Answer").fill("The velocity term carries prior steps into the next one; beta damps it.");
  await page.getByRole("button", { name: "Submit answer" }).click();

  await expect(page.getByText("strand_2 tier 1: pick the statement that holds.")).toBeVisible();

  // Three consecutive skips must disable Skip for the rest of the sitting.
  for (let index = 0; index < 3; index++) {
    await page.getByRole("button", { name: "Skip / not sure" }).click();
    await expect(page.getByRole("timer")).toBeVisible();
  }
  await expect(page.getByRole("button", { name: "Skip / not sure" })).toBeDisabled();
  await expect(page.getByText("Skip is off after three in a row.")).toBeVisible();

  await page.getByRole("button", { name: "Finish" }).click();
  await expect(page.getByText("Unanswered items are recorded as unanswered.")).toBeVisible();
  await page.getByRole("button", { name: "Finish now" }).click();

  await expect(
    page.getByRole("heading", { name: "That's the diagnostic done" }),
  ).toBeVisible();
  await expect(page.getByText("Ended early")).toBeVisible();

  // The written answer is graded during close and folded into the record.
  const eventsRaw = await readFile(
    path.join(
      process.cwd(),
      ".tmp-e2e",
      "sessions",
      page.url().split("/sessions/")[1]!.split("?")[0]!,
      "events.jsonl",
    ),
    "utf8",
  );
  const events = eventsRaw
    .split("\n")
    .filter(Boolean)
    .map((line) => JSON.parse(line) as { type: string; payload: Record<string, unknown> });
  const types = events.map((entry) => entry.type);
  expect(types).toContain("diagnostic.blueprint");
  expect(types).toContain("diagnostic.item_served");
  expect(types).toContain("attempt.graded");
  expect(types).toContain("diagnostic.completed");

  const attempts = events
    .filter((entry) => entry.type === "attempt.recorded")
    .map((entry) => entry.payload.attempt as { answer: { kind: string }; telemetry: { totalMs: number; selectionTrace: unknown[] } });
  expect(attempts).toHaveLength(6);
  const mcqAttempt = attempts.find((attempt) => attempt.answer.kind === "mcq");
  expect(mcqAttempt?.telemetry.totalMs).toBeGreaterThan(0);
  expect(mcqAttempt?.telemetry.selectionTrace.length).toBeGreaterThan(0);
  expect(attempts.filter((attempt) => attempt.answer.kind === "unanswered")).toHaveLength(4);

  const completed = events.find((entry) => entry.type === "diagnostic.completed")!.payload as {
    reason: string;
    answeredCount: number;
    unansweredCount: number;
  };
  expect(completed.reason).toBe("finished");
  expect(completed.answeredCount).toBe(2);
  expect(completed.unansweredCount).toBe(4);

  await playGame(page, { blind: true });
  await page.getByRole("button", { name: "Build the profile" }).click();
  await expect(page.getByRole("heading", { name: "What we noticed", level: 2 })).toBeVisible();
  await expect(page.getByText("Working theory")).toBeVisible();
  await expect(page.getByText("No checkpoint needed")).toBeVisible();
  await expect(page.getByRole("button", { name: "Build the route" })).toBeVisible();
});

test("turns a repeated miss into a calibration checkpoint before planning", async ({ page }) => {
  await reachDiagnostic(page);
  await page.getByRole("button", { name: "Start the diagnostic" }).click();
  await expect(page.getByText("strand_1 tier 1: pick the statement that holds.")).toBeVisible();

  // Two independent misses on the same strand and capability.
  await page.getByRole("radio").nth(1).check();
  await page.getByRole("button", { name: "Submit answer" }).click();
  await expect(
    page.getByText("strand_1 tier 1 second: pick the statement that holds."),
  ).toBeVisible();
  await page.getByRole("radio").nth(2).check();
  await page.getByRole("button", { name: "Submit answer" }).click();
  await expect(page.getByText("strand_2 tier 1: pick the statement that holds.")).toBeVisible();

  await page.getByRole("button", { name: "Finish" }).click();
  await page.getByRole("button", { name: "Finish now" }).click();
  await expect(page.getByRole("heading", { name: "That's the diagnostic done" })).toBeVisible();
  await playGame(page, { blind: true });
  await page.getByRole("button", { name: "Build the profile" }).click();

  await expect(page.getByRole("heading", { name: "Is this reading right?" })).toBeVisible();
  await expect(page.getByText("The update rule", { exact: false }).first()).toBeVisible();
  await expect(page.getByText("Based on")).toBeVisible();

  await page.getByRole("radio", { name: "Partly" }).check();
  await page
    .getByLabel("What did it miss or get right?")
    .fill("I was thinking about position, not velocity.");
  await page.getByRole("button", { name: "Save checkpoint" }).click();

  await expect(page.getByRole("heading", { name: "Checkpoint answered" })).toBeVisible();
  await expect(page.getByText("You said: Partly")).toBeVisible();
  await expect(page.getByText("I was thinking about position, not velocity.")).toBeVisible();

  // The route builds in one click after the checkpoint settles.
  await page.getByRole("button", { name: "Build the route" }).click();
  await expect(page.getByText("Revision 1")).toBeVisible();
  await expect(page.getByText("The update rule", { exact: true })).toBeVisible();
  await expect(page.getByText("Why it helps", { exact: true })).toBeVisible();
  await expect(page.getByText("Choosing beta", { exact: true })).toBeVisible();
  await expect(page.getByText("Two independent misses on the update rule")).toBeVisible();
  await expect(page.getByText("3 nodes")).toBeVisible();

  await page.getByRole("button", { name: "Start learning" }).click();
  await expect(
    page.getByRole("heading", { name: "Let's improve them one by one", level: 2 }),
  ).toBeVisible();
});

async function reachLesson(page: Page, model?: string) {
  await reachDiagnostic(page, model);
  await page.getByRole("button", { name: "Start the diagnostic" }).click();
  await expect(page.getByText("strand_1 tier 1: pick the statement that holds.")).toBeVisible();
  await page.getByRole("radio").first().check();
  await page.getByRole("button", { name: "Submit answer" }).click();
  await expect(
    page.getByText("Explain how the velocity term changes the next step."),
  ).toBeVisible();
  await page.getByLabel("Answer").fill("The velocity term carries prior steps into the next one.");
  await page.getByRole("button", { name: "Submit answer" }).click();

  await page.getByRole("button", { name: "Finish" }).click();
  await page.getByRole("button", { name: "Finish now" }).click();
  await expect(page.getByRole("heading", { name: "That's the diagnostic done" })).toBeVisible();
  await playGame(page, { blind: true });
  await page.getByRole("button", { name: "Build the profile" }).click();

  await expect(page.getByText("No checkpoint needed")).toBeVisible();
  await page.getByRole("button", { name: "Build the route" }).click();
  await expect(page.getByText("Revision 1")).toBeVisible();
  await page.getByRole("button", { name: "Start learning" }).click();

  await expect(page.getByText("Why it helps", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Start this lesson" }).click();
  await expect(page.getByText("Velocity carries across steps")).toBeVisible();
}

test("forges an interactive that passes verification and serves it sandboxed", async ({ page }) => {
  await reachLesson(page);
  await page.getByRole("button", { name: "Build the interactive" }).click();

  const iframe = page.locator('iframe[title^="Interactive:"]');
  await expect(iframe).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText("Verified interactive", { exact: true })).toBeVisible();

  const src = await iframe.getAttribute("src");
  expect(src).toMatch(/^\/api\/artifacts\/[a-f0-9]{64}$/);

  await expect(
    iframe.contentFrame().getByText("Carried velocity", { exact: true }).first(),
  ).toBeVisible();

  const response = await page.request.get(src!);
  expect(response.status()).toBe(200);
  const headers = response.headers();
  expect(headers["content-security-policy"]).toContain("sandbox allow-scripts");
  expect(headers["content-security-policy"]).toContain("default-src 'none'");
  const body = await response.text();
  expect(body).toContain("__alphalearn");
  expect(body.replaceAll("http://www.w3.org/2000/svg", "")).not.toMatch(/https?:\/\//);
});

test("teaches a node, repairs misses and clears it", async ({ page }) => {
  await reachLesson(page);

  await expect(page.getByText("Which quantity does momentum carry")).toBeVisible();
  await expect(page.getByRole("button", { name: "Build the interactive" })).toBeVisible();

  await playGame(page, { blind: false });

  // The check's answer key and explanation stay on the server.
  const before = await page.content();
  expect(before).not.toContain("correctOptionId");
  expect(before).not.toContain("beta times the previous velocity");

  await page.getByRole("radio").nth(1).check();
  await page.getByRole("button", { name: "Submit check" }).click();
  await expect(page.getByText("Not yet")).toBeVisible();
  await expect(page.getByText("Separate the state")).toBeVisible();
  await expect(page.getByText("With beta 0.9")).toBeVisible();

  await page.getByLabel("Your answer").fill("10");
  await page.getByRole("button", { name: "Submit check" }).click();
  await expect(page.getByText("Every check in this lesson has been tried.")).toBeVisible();

  await page.getByRole("button", { name: "Build a fresh set" }).click();
  await expect(page.getByText("Which quantity does momentum carry")).toBeVisible();
  await page.getByRole("radio").first().check();
  await page.getByRole("button", { name: "Submit check" }).click();
  await expect(page.getByText("That check passed")).toBeVisible();
  await expect(page.getByText("With beta 0.9")).toBeVisible();
  await page.getByLabel("Your answer").fill("9");
  await page.getByRole("button", { name: "Submit check" }).click();
  await expect(page.getByText("Every check for this node is right")).toBeVisible();

  const extension = page.locator('section[aria-label="Optional lesson extension"]');
  await expect(extension).toBeVisible();
  await extension.getByRole("button", { name: "No idea yet — continue" }).click();
  await expect(extension.locator('[tabindex="-1"]').filter({ hasText: "Skipped." })).toBeFocused();
  await extension.getByRole("button", { name: "Share a connection after all" }).click();
  const connection = extension.getByRole("textbox", { name: /Your connection to/ });
  await expect(connection).toBeFocused();
  await connection.fill(
    "Momentum carries the previous velocity forward, so it keeps a running average of past gradients.",
  );
  await extension.getByRole("button", { name: "Share connection" }).click();
  await expect(
    extension.getByRole("heading", { name: "A connection to carry forward" }),
  ).toBeFocused();
  await expect(extension.getByRole("heading", { name: "Supported by the lesson" })).toBeVisible();

  const sessionId = page.url().split("/sessions/")[1]!.split("?")[0]!;
  const eventsRaw = await readFile(
    path.join(process.cwd(), ".tmp-e2e", "sessions", sessionId, "events.jsonl"),
    "utf8",
  );
  const types = eventsRaw
    .split("\n")
    .filter(Boolean)
    .map((line) => (JSON.parse(line) as { type: string }).type);
  expect(types.filter((type) => type === "lesson.package").length).toBe(2);
  expect(types.filter((type) => type === "lesson.check.answered").length).toBe(4);
  expect(types).toContain("lesson.step.completed");
  expect(types).toContain("evidence.recorded");

  await page.getByRole("button", { name: "Continue", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "The next piece builds on that", level: 2 }),
  ).toBeVisible();
  await expect(page.getByText("Choosing beta", { exact: true })).toBeVisible();
});

test("keeps the profile available when the diagnostic game fails to build", async ({ page }) => {
  failGameForgeFor = "diagnostic";
  await reachDiagnostic(page, "mock-diag-fail-diagnostic");
  await page.getByRole("button", { name: "Start the diagnostic" }).click();
  await expect(page.getByText("strand_1 tier 1: pick the statement that holds.")).toBeVisible();
  await page.getByRole("button", { name: "Finish" }).click();
  await page.getByRole("button", { name: "Finish now" }).click();

  await expect(page.getByRole("heading", { name: "That's the diagnostic done" })).toBeVisible();
  await expect(
    page.getByText(
      "We couldn't build an interaction for this lesson. We'll fix this in the next version and get back to you.",
    ),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "Build the profile" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Let the checks decide" })).toHaveCount(0);

  const sessionId = page.url().split("/sessions/")[1]!.split("?")[0]!;
  const events = (
    await readFile(
      path.join(process.cwd(), ".tmp-e2e", "sessions", sessionId, "events.jsonl"),
      "utf8",
    )
  )
    .split("\n")
    .filter(Boolean)
    .map(
      (line) =>
        JSON.parse(line) as {
          type: string;
          payload: { context?: string; failures?: string[] };
        },
    );
  const failed = events.find(
    (event) => event.type === "game.failed" && event.payload.context === "diagnostic",
  );
  expect(failed?.payload.failures?.length).toBeGreaterThan(0);

  await page.getByRole("button", { name: "Build the profile" }).click();
  await expect(page.getByRole("heading", { name: "What we noticed", level: 2 })).toBeVisible();
});

test("shows the exact failure copy when a lesson game fails and clears on checks", async ({
  page,
}) => {
  failGameForgeFor = "lesson";
  await reachLesson(page, "mock-diag-fail-lesson");

  await expect(
    page.getByText(
      "We couldn't build an interaction for this lesson. We'll fix this in the next version and get back to you.",
    ),
  ).toBeVisible({ timeout: 30_000 });
  await expect(page.locator('iframe[title^="Decision game:"]')).toHaveCount(0);
  await expect(page.getByText("Not built", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Let the checks decide" })).toHaveCount(0);

  const sessionId = page.url().split("/sessions/")[1]!.split("?")[0]!;
  const events = (
    await readFile(
      path.join(process.cwd(), ".tmp-e2e", "sessions", sessionId, "events.jsonl"),
      "utf8",
    )
  )
    .split("\n")
    .filter(Boolean)
    .map(
      (line) =>
        JSON.parse(line) as {
          type: string;
          payload: { context?: string; nodeId?: string; failures?: string[] };
        },
    );
  const failed = events.find(
    (event) =>
      event.type === "game.failed" &&
      event.payload.context === "lesson" &&
      typeof event.payload.nodeId === "string",
  );
  expect(failed?.payload.failures?.length).toBeGreaterThan(0);

  await page.getByRole("radio").first().check();
  await page.getByRole("button", { name: "Submit check" }).click();
  await expect(page.getByText("That check passed")).toBeVisible();
  await page.getByLabel("Your answer").fill("9");
  await page.getByRole("button", { name: "Submit check" }).click();
  await expect(
    page.getByText("Every check for this node is right and the game requirement is settled"),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "Continue", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Let the checks decide" })).toHaveCount(0);
});

test("replays a failed game run, then confirms and corrects the reading", async ({ page }) => {
  await reachLesson(page);
  await playLosingGame(page, 1);
  await expect(
    page.getByText("This run fell short of the goal. Use the game's reset button for another attempt."),
  ).toBeVisible();

  await page.getByRole("button", { name: "Confirm this reading" }).click();
  await expect(page.getByText("Confirmed", { exact: true })).toBeVisible();
  await expect(
    page.getByText("Repair plan: on the next run, check each decision against this reading"),
  ).toBeVisible();

  await resetGame(page);
  const frame = page.locator('iframe[title^="Decision game:"]').first().contentFrame();
  await frame.getByRole("button", { name: /Tune beta/ }).click();
  await frame.getByRole("button", { name: /Lower lr/ }).click();
  await frame.getByRole("button", { name: /Hold course/ }).click();
  await page.getByRole("button", { name: "Record this run" }).click();
  await expect(page.getByText("Goal met", { exact: true })).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText("Reading this run")).toBeVisible();

  const reading = page.locator("#game-insight-reading");
  await reading.fill("I had the coefficient direction backwards.");
  await page.getByRole("button", { name: "Save correction" }).click();
  await expect(page.getByText("Corrected", { exact: true })).toBeVisible();
  await expect(
    page.getByText(
      "Repair plan: target this correction on the next run — I had the coefficient direction backwards.",
    ),
  ).toBeVisible();
});

test("lets the checks decide after three failed lesson runs", async ({ page }) => {
  await reachLesson(page);
  await page.getByRole("radio").first().check();
  await page.getByRole("button", { name: "Submit check" }).click();
  await expect(page.getByText("That check passed")).toBeVisible();
  await page.getByLabel("Your answer").fill("9");
  await page.getByRole("button", { name: "Submit check" }).click();
  await expect(
    page.getByText("Every check in this lesson is right. The decision game goal is still open"),
  ).toBeVisible();

  await playLosingGame(page, 1);
  await expect(page.getByRole("button", { name: "Let the checks decide" })).toHaveCount(0);
  await resetGame(page);
  await playLosingGame(page, 2);
  await expect(page.getByRole("button", { name: "Let the checks decide" })).toHaveCount(0);
  await resetGame(page);
  await playLosingGame(page, 3);

  await expect(page.getByRole("button", { name: "Let the checks decide" })).toBeVisible();
  await expect(
    page.getByText("Three runs have not met the goal. You can play again, or let the checks decide."),
  ).toBeVisible();
  await page.getByRole("button", { name: "Let the checks decide" }).click();
  await expect(
    page.getByText("Every check for this node is right and the game requirement is settled"),
  ).toBeVisible({ timeout: 20_000 });
  await expect(page.getByRole("button", { name: "Continue", exact: true })).toBeVisible();

  const sessionId = page.url().split("/sessions/")[1]!.split("?")[0]!;
  const types = (
    await readFile(
      path.join(process.cwd(), ".tmp-e2e", "sessions", sessionId, "events.jsonl"),
      "utf8",
    )
  )
    .split("\n")
    .filter(Boolean)
    .map((line) => (JSON.parse(line) as { type: string }).type);
  expect(types).toContain("game.decided");

  await page.getByRole("button", { name: "Continue", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "The next piece builds on that", level: 2 }),
  ).toBeVisible();
});

async function clearCurrentNode(page: Page) {
  const reading = page.getByText("Velocity carries across steps");
  if ((await reading.count()) === 0) {
    await page.getByRole("button", { name: "Start this lesson" }).click();
  }
  await expect(reading).toBeVisible();
  await playGame(page, { blind: false });
  await page.getByRole("radio").first().check();
  await page.getByRole("button", { name: "Submit check" }).click();
  await expect(page.getByText("That check passed")).toBeVisible();
  await expect(page.getByText("With beta 0.9")).toBeVisible();
  await page.getByLabel("Your answer").fill("9");
  await page.getByRole("button", { name: "Submit check" }).click();
  await expect(page.getByText("Every check for this node is right")).toBeVisible();
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  await expect(
    page
      .getByRole("button", { name: "Start this lesson" })
      .or(
        page.getByRole("heading", {
          name: "You've finished all the required material",
          level: 2,
        }),
      ),
  ).toBeVisible({ timeout: 20_000 });
}

async function reachFinal(page: Page) {
  await reachLesson(page);
  for (let index = 0; index < 6; index += 1) {
    const start = page.getByRole("button", { name: "Start this lesson" });
    const finalHeading = page.getByRole("heading", {
      name: "You've finished all the required material",
      level: 2,
    });
    if ((await finalHeading.count()) > 0) break;
    if ((await start.count()) === 0 && (await page.getByText("Velocity carries across steps").count()) === 0) {
      await expect(start.or(finalHeading)).toBeVisible();
      continue;
    }
    await clearCurrentNode(page);
  }
  await expect(
    page.getByRole("heading", {
      name: "You've finished all the required material",
      level: 2,
    }),
  ).toBeVisible();
}

async function idleSession(page: Page, hours: number): Promise<string> {
  const sessionId = page.url().split("/sessions/")[1]!.split("?")[0]!;
  const manifestPath = path.join(process.cwd(), ".tmp-e2e", "sessions", sessionId, "session.json");
  const manifest = JSON.parse(await readFile(manifestPath, "utf8")) as {
    lastActivityAt: string;
    updatedAt: string;
  };
  const past = new Date(Date.now() - hours * 60 * 60 * 1000).toISOString();
  manifest.lastActivityAt = past;
  manifest.updatedAt = past;
  await writeFile(manifestPath, JSON.stringify(manifest), "utf8");
  return sessionId;
}

test("runs a warm-up after a day idle and reopens only the missed node", async ({ page }) => {
  await reachFinal(page);
  const sessionId = await idleSession(page, 48);

  await page.goto("/");
  await expect(page.getByText("Resume with warm-up")).toBeVisible();
  await page.goto(`/sessions/${sessionId}`);
  await expect(page.getByRole("heading", { name: "Warm-up" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Resume without the warm-up" })).toBeVisible();

  await page.getByRole("button", { name: "Start the warm-up" }).click();
  await expect(page.getByText("Warm-up: which quantity carries across a step?")).toBeVisible();
  await page.getByRole("radio").first().check();
  await page.getByRole("button", { name: "Submit answer" }).click();

  await expect(page.getByText("Warm-up: why does momentum reduce oscillation?")).toBeVisible();
  await page.getByRole("radio").nth(1).check();
  await page.getByRole("button", { name: "Submit answer" }).click();

  await expect(page.getByText("Warm-up: with beta 0.8")).toBeVisible();
  await page.getByLabel("Answer").fill("4");
  await page.getByRole("button", { name: "Submit and see the report" }).click();

  await expect(page.getByRole("heading", { name: "Warm-up complete" })).toBeVisible({
    timeout: 20_000,
  });
  await expect(page.getByText("2 of 3 held")).toBeVisible();
  await expect(page.getByText("Why it helps", { exact: true })).toBeVisible();

  const eventsRaw = await readFile(
    path.join(process.cwd(), ".tmp-e2e", "sessions", sessionId, "events.jsonl"),
    "utf8",
  );
  const events = eventsRaw
    .split("\n")
    .filter(Boolean)
    .map((line) => JSON.parse(line) as { type: string; payload: Record<string, unknown> });
  const types = events.map((event) => event.type);
  expect(types).toContain("refresh.package");
  expect(types.filter((type) => type === "refresh.item.answered")).toHaveLength(3);
  expect(types).toContain("refresh.completed");
  expect(types).toContain("path.updated");
  const completed = events.find((event) => event.type === "refresh.completed")!.payload as {
    correctCount: number;
    needsRefreshNodeIds: string[];
  };
  expect(completed.correctCount).toBe(2);
  expect(completed.needsRefreshNodeIds).toHaveLength(1);

  await page.getByRole("button", { name: "Continue to Learn" }).click();
  await expect(
    page.getByRole("heading", { name: "The next piece builds on that", level: 2 }),
  ).toBeVisible();
  await expect(page.getByText("Why it helps", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Start this lesson" })).toBeVisible();
});

test("lets a learner resume past the warm-up and records the choice", async ({ page }) => {
  await reachFinal(page);
  const sessionId = await idleSession(page, 48);

  await page.goto(`/sessions/${sessionId}`);
  await expect(page.getByRole("heading", { name: "Warm-up" })).toBeVisible();
  await page.getByRole("button", { name: "Resume without the warm-up" }).click();

  await expect(
    page.getByRole("heading", { name: "You've finished all the required material", level: 2 }),
  ).toBeVisible();
  const eventsRaw = await readFile(
    path.join(process.cwd(), ".tmp-e2e", "sessions", sessionId, "events.jsonl"),
    "utf8",
  );
  const skipped = eventsRaw
    .split("\n")
    .filter(Boolean)
    .map((line) => JSON.parse(line) as { type: string; payload: { reason?: string; kind?: string } })
    .find((event) => event.type === "refresh.skipped");
  expect(skipped?.payload.kind).toBe("warm_up");
  expect(skipped?.payload.reason).toBe("learner_declined");

  await page.goto("/");
  await expect(
    page
      .locator("section", { hasText: "Resume with warm-up" })
      .locator(`a[href="/sessions/${sessionId}"]`),
  ).toHaveCount(0);
});

test("runs a timed final review, grades the written answer and passes", async ({ page }) => {
  await reachFinal(page);
  await expect(page.getByText("5:00 on the clock")).toBeVisible();
  await page.getByRole("button", { name: "Start the final review" }).click();

  await expect(page.getByText("Final item: which quantity carries across a step?")).toBeVisible();
  await expect(page.getByRole("timer")).toHaveText("05:00");
  await page.getByRole("radio").first().check();
  await page.getByRole("button", { name: "Submit answer" }).click();

  await expect(page.getByText("Final transfer: a new system with the same rule")).toBeVisible();
  await page.getByRole("radio").first().check();
  await page.getByRole("button", { name: "Submit answer" }).click();

  await expect(page.getByText("Final item: why does momentum reduce oscillation?")).toBeVisible();
  await page.getByRole("radio").first().check();
  await page.getByRole("button", { name: "Submit answer" }).click();
  await expect(page.getByText("Final transfer: with beta 0.8")).toBeVisible();
  await page.getByLabel("Answer").fill("4");
  await page.getByRole("button", { name: "Submit answer" }).click();

  await expect(page.getByText("Final item: what does a larger coefficient do?")).toBeVisible();
  await page.getByRole("radio").first().check();
  await page.getByRole("button", { name: "Submit answer" }).click();

  await expect(page.getByText("Final written: explain how the coefficient damps")).toBeVisible();
  await page
    .getByLabel("Answer")
    .fill("The coefficient keeps a share of the previous velocity, so swings shrink instead of growing.");
  await page.getByRole("button", { name: "Submit answer" }).click();

  await expect(
    page.getByRole("heading", { name: "One decision game across the critical nodes", level: 2 }),
  ).toBeVisible({ timeout: 20_000 });
  await playGame(page, { blind: false, waitForReading: false });

  await expect(
    page.getByRole("heading", { name: "Before and after", level: 2 }),
  ).toBeVisible({ timeout: 20_000 });

  const sessionId = page.url().split("/sessions/")[1]!.split("?")[0]!;
  const eventsRaw = await readFile(
    path.join(process.cwd(), ".tmp-e2e", "sessions", sessionId, "events.jsonl"),
    "utf8",
  );
  const types = eventsRaw
    .split("\n")
    .filter(Boolean)
    .map((line) => (JSON.parse(line) as { type: string; payload?: { passed?: boolean } }).type);
  expect(types).toContain("final.completed");
  expect(types).toContain("final.attempt.graded");
  const completed = eventsRaw
    .split("\n")
    .filter(Boolean)
    .map((line) => JSON.parse(line) as { type: string; payload: { passed?: boolean } })
    .find((event) => event.type === "final.completed");
  expect(completed?.payload.passed).toBe(true);

  // The report is also written to disk, then exploration opens.
  const reportRaw = await readFile(
    path.join(process.cwd(), ".tmp-e2e", "sessions", sessionId, "report.md"),
    "utf8",
  );
  expect(reportRaw).toContain("## Profile, before and after");
  expect(reportRaw).toContain("## Nodes and final evidence");
  expect(reportRaw).toContain("The update rule");

  await expect(page.getByText("Final review passed")).toBeVisible();
  await page.getByRole("button", { name: "Choose what comes next" }).click();
  await expect(
    page.getByRole("heading", { name: "Where to go from here", level: 2 }),
  ).toBeVisible();

  // Open the deeper side quest and clear it with the same mock lesson.
  await page.getByRole("button", { name: "Open the deeper side quest" }).click();
  await expect(page.getByText("Velocity carries across steps")).toBeVisible({ timeout: 20_000 });
  await expect(page.getByRole("heading", { name: "Deeper: The update rule" })).toBeVisible();
  await playGame(page, { blind: false });
  await page.getByRole("radio").first().check();
  await page.getByRole("button", { name: "Submit check" }).click();
  await expect(page.getByText("That check passed")).toBeVisible();
  await expect(page.getByText("With beta 0.9")).toBeVisible();
  await page.getByLabel("Your answer").fill("9");
  await page.getByRole("button", { name: "Submit check" }).click();
  await expect(page.getByText("Every check for this node is right")).toBeVisible();
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  await expect(page.getByText("Side quest cleared: Go deeper")).toBeVisible({ timeout: 20_000 });

  await page.getByRole("button", { name: "Complete the session" }).click();
  await expect(page.getByRole("heading", { name: "Complete", level: 2 })).toBeVisible();
  await expect(
    page.getByRole("main").getByText("Completed", { exact: true }).first(),
  ).toBeVisible();

  // Review reminders live on Home only, after the seven-day interval.
  const manifestPath = path.join(
    process.cwd(),
    ".tmp-e2e",
    "sessions",
    sessionId,
    "session.json",
  );
  const manifest = JSON.parse(await readFile(manifestPath, "utf8")) as {
    updatedAt: string;
    lastActivityAt: string;
  };
  const eightDaysAgo = new Date(Date.now() - 8 * 24 * 60 * 60 * 1000).toISOString();
  manifest.updatedAt = eightDaysAgo;
  manifest.lastActivityAt = eightDaysAgo;
  await writeFile(manifestPath, JSON.stringify(manifest), "utf8");

  await page.goto("/");
  const dueSection = page
    .locator("section")
    .filter({ has: page.getByText("Reviews due", { exact: true }) });
  await expect(dueSection).toBeVisible();
  const dueLink = dueSection.getByRole("link", { name: /Gradient descent with momentum/ });
  await expect(dueLink).toBeVisible();

  // Open the completed-topic review, miss one idea and see it marked needs refresh.
  await dueLink.click();
  await expect(page).toHaveURL(new RegExp(`/sessions/${sessionId}/review$`));
  await expect(page.getByRole("heading", { name: "Completed-topic review" })).toBeVisible();
  await page.getByRole("button", { name: "Start the review" }).click();

  await expect(page.getByText("Review: which quantity carries across a step?")).toBeVisible();
  await expect(page.getByText("Review · item 1 of 3")).toBeVisible();
  await page.getByRole("radio").first().check();
  await page.getByRole("button", { name: "Submit answer" }).click();

  await expect(page.getByText("Review: why does momentum reduce oscillation?")).toBeVisible();
  await page.getByRole("radio").nth(1).check();
  await page.getByRole("button", { name: "Submit answer" }).click();

  await expect(page.getByText("Review: with beta 0.8 and previous velocity 5")).toBeVisible();
  await page.getByLabel("Answer").fill("4");
  await page.getByRole("button", { name: "Submit and see the report" }).click();

  await expect(page.getByRole("heading", { name: "Review complete" })).toBeVisible({
    timeout: 20_000,
  });
  await expect(page.getByText("2 of 3 held")).toBeVisible();
  const reviewEvents = (
    await readFile(
      path.join(process.cwd(), ".tmp-e2e", "sessions", sessionId, "events.jsonl"),
      "utf8",
    )
  )
    .split("\n")
    .filter(Boolean)
    .map((line) => JSON.parse(line) as { type: string; payload: Record<string, unknown> });
  expect(reviewEvents.some((event) => event.type === "refresh.package" && (event.payload.quiz as { kind: string }).kind === "review")).toBe(true);
  const reviewCompleted = reviewEvents.find(
    (event) => event.type === "refresh.completed" && event.payload.kind === "review",
  );
  expect(reviewCompleted).toBeTruthy();
  expect((reviewCompleted!.payload.needsRefreshNodeIds as string[]).length).toBeGreaterThan(0);
  expect(reviewEvents.some((event) => event.type === "path.updated")).toBe(true);

  await page.getByRole("button", { name: "Continue to Review" }).click();
  await expect(page.getByRole("heading", { name: "Review recorded" })).toBeVisible();
  await page.goto("/");
  await expect(page.getByText("Reviews due", { exact: true })).toHaveCount(0);
});

test("reopens only the failed node and returns to learn", async ({ page }) => {
  await reachFinal(page);
  await page.getByRole("button", { name: "Start the final review" }).click();

  await expect(page.getByText("Final item: which quantity carries across a step?")).toBeVisible();
  await page.getByRole("radio").first().check();
  await page.getByRole("button", { name: "Submit answer" }).click();

  await expect(page.getByText("Final transfer: a new system with the same rule")).toBeVisible();
  await page.getByRole("radio").nth(1).check();
  await page.getByRole("button", { name: "Submit answer" }).click();

  await expect(page.getByText("Final item: why does momentum reduce oscillation?")).toBeVisible();
  await page.getByRole("radio").first().check();
  await page.getByRole("button", { name: "Submit answer" }).click();

  await expect(page.getByText("Final transfer: with beta 0.8")).toBeVisible();
  await page.getByLabel("Answer").fill("4");
  await page.getByRole("button", { name: "Submit answer" }).click();

  await expect(page.getByText("Final item: what does a larger coefficient do?")).toBeVisible();
  await page.getByRole("radio").first().check();
  await page.getByRole("button", { name: "Submit answer" }).click();

  await expect(page.getByText("Final written: explain how the coefficient damps")).toBeVisible();
  await page
    .getByLabel("Answer")
    .fill("The coefficient keeps a share of the previous velocity, so swings shrink instead of growing.");
  await page.getByRole("button", { name: "Submit answer" }).click();

  await expect(
    page.getByRole("heading", { name: "One decision game across the critical nodes", level: 2 }),
  ).toBeVisible({ timeout: 20_000 });
  await playGame(page, { blind: false, waitForReading: false });

  await expect(page.getByRole("heading", { name: "Some nodes did not hold" })).toBeVisible({
    timeout: 20_000,
  });
  await expect(page.getByText("No correct application or transfer")).toBeVisible();

  const sessionId = page.url().split("/sessions/")[1]!.split("?")[0]!;
  const manifest = JSON.parse(
    await readFile(
      path.join(process.cwd(), ".tmp-e2e", "sessions", sessionId, "session.json"),
      "utf8",
    ),
  ) as { stats: { criticalNodesCleared: number; criticalNodesTotal: number } };
  expect(manifest.stats.criticalNodesCleared).toBe(1);
  expect(manifest.stats.criticalNodesTotal).toBe(2);

  await page.getByRole("button", { name: "Return to the learn step" }).click();

  await expect(
    page.getByRole("heading", { name: "The next piece builds on that", level: 2 }),
  ).toBeVisible();
  await expect(page.getByText("The update rule", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Start this lesson" }).click();
  await expect(page.getByText("Velocity carries across steps")).toBeVisible();
});

test("surfaces a skip-triggered review as overdue and returns to the diagnostic", async ({ page }) => {
  await reachDiagnostic(page);
  await page.getByRole("button", { name: "Start the diagnostic" }).click();
  await expect(page.getByText("strand_1 tier 1: pick the statement that holds.")).toBeVisible();

  for (let index = 0; index < 3; index++) {
    await page.getByRole("button", { name: "Skip / not sure" }).click();
    await expect(page.getByRole("timer")).toBeVisible();
  }
  await expect(page.getByText("Skip is off after three in a row.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Skip / not sure" })).toBeDisabled();
  const sessionId = page.url().split("/sessions/")[1]!.split("?")[0]!;

  // Move the three skipped attempts past the 72-hour overdue window.
  const eventsPath = path.join(process.cwd(), ".tmp-e2e", "sessions", sessionId, "events.jsonl");
  const fourDaysAgo = new Date(Date.now() - 4 * 24 * 60 * 60 * 1000).toISOString();
  const rewritten = (await readFile(eventsPath, "utf8"))
    .split("\n")
    .filter(Boolean)
    .map((line) => {
      const event = JSON.parse(line) as {
        type: string;
        at: string;
        payload: { attempt?: { telemetry?: { skipped?: boolean }; submittedAt?: string } };
      };
      if (event.type === "attempt.recorded" && event.payload.attempt?.telemetry?.skipped) {
        event.at = fourDaysAgo;
        event.payload.attempt.submittedAt = fourDaysAgo;
      }
      return JSON.stringify(event);
    })
    .join("\n");
  await writeFile(eventsPath, `${rewritten}\n`, "utf8");

  await page.goto("/");
  const overdue = page
    .locator("section")
    .filter({ has: page.getByText("Overdue review", { exact: true }) });
  await expect(overdue).toBeVisible();
  await overdue.getByRole("link", { name: /Gradient descent with momentum/ }).click();

  await expect(page.getByRole("heading", { name: "Scheduled review" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Resume without the review" })).toBeVisible();
  await page.getByRole("button", { name: "Start the scheduled review" }).click();

  await expect(page.getByText("Review: which quantity carries across a step?")).toBeVisible({
    timeout: 20_000,
  });
  await page.getByRole("radio").first().check();
  await page.getByRole("button", { name: "Submit answer" }).click();
  await expect(page.getByText("Review: why does momentum reduce oscillation?")).toBeVisible();
  await page.getByRole("radio").first().check();
  await page.getByRole("button", { name: "Submit answer" }).click();
  await expect(page.getByText("Review: with beta 0.8 and previous velocity 5")).toBeVisible();
  await page.getByLabel("Answer").fill("4");
  await page.getByRole("button", { name: "Submit and see the report" }).click();

  await expect(page.getByRole("heading", { name: "Review complete" })).toBeVisible({
    timeout: 20_000,
  });
  await expect(page.getByText("3 of 3 held")).toBeVisible();
  const events = (await readFile(eventsPath, "utf8"))
    .split("\n")
    .filter(Boolean)
    .map((line) => JSON.parse(line) as { type: string; payload: { kind?: string } });
  expect(
    events.some(
      (event) =>
        event.type === "refresh.package" &&
        (event.payload as { quiz?: { kind?: string } }).quiz?.kind === "review",
    ),
  ).toBe(true);
  expect(events.some((event) => event.type === "refresh.completed" && event.payload.kind === "review")).toBe(true);

  await page.getByRole("button", { name: "Continue to Diagnostic" }).click();
  await expect(page.getByText("Diagnostic · item 1")).toBeVisible();
  await expect(page.getByRole("timer")).toBeVisible();

  await page.goto("/");
  await expect(page.getByText("Overdue review", { exact: true })).toHaveCount(0);
});

test("never exposes answer keys in the timed page", async ({ page }) => {
  await reachDiagnostic(page);
  await page.getByRole("button", { name: "Start the diagnostic" }).click();
  await expect(page.getByText("strand_1 tier 1: pick the statement that holds.")).toBeVisible();

  const html = await page.content();
  expect(html).not.toContain("correctOptionId");
  expect(html).not.toContain("Confuses velocity with position.");
  expect(html).not.toContain("Ignores damping.");
});
