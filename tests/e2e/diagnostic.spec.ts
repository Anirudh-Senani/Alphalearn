import { createServer, type Server } from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";

import { expect, test, type Page } from "@playwright/test";

import { open } from "./helpers";

const PORT = 4321;
const BASE_URL = `http://127.0.0.1:${PORT}/v1`;

let server: Server;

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
    mcq("strand_1", 2),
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
      "Momentum keeps a running velocity and adds a fraction of the previous velocity to each update.",
      "The coefficient controls how much of the old direction survives a new gradient.",
    ],
    keyPoints: [
      "Momentum is a running average of past gradients.",
      "A larger coefficient remembers more of the previous direction.",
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

const artifactHtml = [
  "<!doctype html>",
  '<html lang="en"><head><title>Momentum lab</title></head><body>',
  '<main><p class="kicker">Momentum lab</p>',
  "<h1>Carried velocity</h1>",
  '<label for="beta">Coefficient</label>',
  '<input id="beta" type="range" min="0" max="0.99" step="0.01" value="0.5">',
  '<p id="out">velocity 0.00</p></main>',
  "<style>body{margin:0;background:#14120f;color:#ece6da;font-family:Georgia,serif}",
  "main{max-width:100%;padding:24px}h1{font-size:20px;margin:8px 0}",
  "#out{font-family:ui-monospace,monospace}label{display:block;margin-top:16px}</style>",
  "<script>",
  "let beta = 0.5, velocity = 0;",
  'const out = document.getElementById("out");',
  'const slider = document.getElementById("beta");',
  'function render() { out.textContent = "velocity " + velocity.toFixed(2); }',
  'slider.addEventListener("input", () => { beta = Number(slider.value); render(); });',
  "globalThis.__alphalearn = {",
  '  reset() { beta = 0.5; velocity = 0; slider.value = "0.5"; render(); },',
  '  setParam(name, value) { if (name === "beta") beta = value; },',
  "  step() { velocity = beta * 10; render(); },",
  "  getState() { return { velocity }; },",
  "};",
  "globalThis.__alphalearn.reset();",
  "</script></body></html>",
].join("\n");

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
      } else if (body.includes("You design one small interactive teaching instrument")) {
        content = JSON.stringify(artifactBrief);
      } else if (body.includes("You build one self-contained interactive teaching instrument")) {
        content = JSON.stringify({ html: artifactHtml });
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

async function configureProvider(page: Page) {
  await open(page, "/settings");
  const removeKey = page.getByRole("button", { name: "Remove stored key" });
  if (await removeKey.count()) await removeKey.click();
  await page.getByLabel("Base URL").fill(BASE_URL);
  await page.getByLabel("Authoring model").fill("mock-diag-model");
  await page.getByLabel("API key").fill("sk-e2e-diagnostic-key");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Settings and key saved.")).toBeVisible();
}

async function reachDiagnostic(page: Page) {
  await configureProvider(page);
  await open(page, "/");
  await page.getByLabel("Topic").fill("gradient descent with momentum");
  await page.getByRole("button", { name: "Begin scope" }).click();
  await expect(page).toHaveURL(/\/sessions\/ses_/);

  await page.getByRole("button", { name: "Propose scope" }).click();
  await expect(page.getByText("The update rule")).toBeVisible();
  await page.getByRole("radio", { name: "10 minutes" }).check();
  await page.getByRole("button", { name: "Accept scope & start diagnostic" }).click();
  await expect(page.getByRole("heading", { name: "Diagnostic", level: 2 })).toBeVisible();
}

test("runs an adaptive diagnostic, captures telemetry and grades written answers", async ({ page }) => {
  await reachDiagnostic(page);

  await page.getByRole("button", { name: "Build diagnostic & start timer" }).click();
  await expect(page.getByText("strand_1 tier 2: pick the statement that holds.")).toBeVisible();
  await expect(page.getByRole("timer")).toHaveText("10:00");

  // Answer the first MCQ correctly so the scheduler climbs to the written tier.
  await page.getByRole("radio").first().check();
  await page.getByRole("button", { name: "Submit answer" }).click();

  await expect(
    page.getByText("Explain how the velocity term changes the next step."),
  ).toBeVisible();
  await page.getByLabel("Answer").fill("The velocity term carries prior steps into the next one; beta damps it.");
  await page.getByRole("button", { name: "Submit answer" }).click();

  await expect(page.getByText("strand_2 tier 2: pick the statement that holds.")).toBeVisible();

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

  await expect(page.getByRole("heading", { name: "Diagnostic closed" })).toBeVisible();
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

  await page.getByRole("button", { name: "Continue to profile" }).click();
  await expect(page.getByRole("heading", { name: "Profile", level: 2 })).toBeVisible();

  // With clean evidence and no contradiction, no checkpoint is invented.
  await page.getByRole("button", { name: "Build the profile" }).click();
  await expect(page.getByText("Working theory")).toBeVisible();
  await expect(page.getByText("No checkpoint needed")).toBeVisible();
  await expect(page.getByRole("button", { name: "Build the path" })).toBeVisible();
});

test("turns a repeated miss into a calibration checkpoint before planning", async ({ page }) => {
  await reachDiagnostic(page);
  await page.getByRole("button", { name: "Build diagnostic & start timer" }).click();
  await expect(page.getByText("strand_1 tier 2: pick the statement that holds.")).toBeVisible();

  // Two independent misses on the same strand and capability.
  await page.getByRole("radio").nth(1).check();
  await page.getByRole("button", { name: "Submit answer" }).click();
  await expect(page.getByText("strand_1 tier 1: pick the statement that holds.")).toBeVisible();
  await page.getByRole("radio").nth(2).check();
  await page.getByRole("button", { name: "Submit answer" }).click();
  await expect(page.getByText("strand_2 tier 2: pick the statement that holds.")).toBeVisible();

  await page.getByRole("button", { name: "Finish" }).click();
  await page.getByRole("button", { name: "Finish now" }).click();
  await page.getByRole("button", { name: "Continue to profile" }).click();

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

  await page.getByRole("button", { name: "Build the path" }).click();
  await expect(page.getByRole("heading", { name: "Path", level: 2 })).toBeVisible();

  // The path opens with the planner's nodes plus the unproven strand the host adds.
  await page.getByRole("button", { name: "Build the path" }).click();
  await expect(page.getByText("Revision 1")).toBeVisible();
  await expect(page.getByText("The update rule", { exact: true })).toBeVisible();
  await expect(page.getByText("Why it helps", { exact: true })).toBeVisible();
  await expect(page.getByText("Choosing beta", { exact: true })).toBeVisible();
  await expect(page.getByText("Two independent misses on the update rule")).toBeVisible();
  await expect(page.getByText("3 nodes")).toBeVisible();

  await page.getByRole("button", { name: "Start learning" }).click();
  await expect(page.getByRole("heading", { name: "Learn", level: 2 })).toBeVisible();
});

async function reachLesson(page: Page) {
  await reachDiagnostic(page);
  await page.getByRole("button", { name: "Build diagnostic & start timer" }).click();
  await expect(page.getByText("strand_1 tier 2: pick the statement that holds.")).toBeVisible();
  await page.getByRole("radio").first().check();
  await page.getByRole("button", { name: "Submit answer" }).click();
  await expect(
    page.getByText("Explain how the velocity term changes the next step."),
  ).toBeVisible();
  await page.getByLabel("Answer").fill("The velocity term carries prior steps into the next one.");
  await page.getByRole("button", { name: "Submit answer" }).click();

  await page.getByRole("button", { name: "Finish" }).click();
  await page.getByRole("button", { name: "Finish now" }).click();
  await page.getByRole("button", { name: "Continue to profile" }).click();

  await page.getByRole("button", { name: "Build the profile" }).click();
  await expect(page.getByText("No checkpoint needed")).toBeVisible();
  await page.getByRole("button", { name: "Build the path" }).click();
  await expect(page.getByRole("heading", { name: "Path", level: 2 })).toBeVisible();
  await page.getByRole("button", { name: "Build the path" }).click();
  await page.getByRole("button", { name: "Start learning" }).click();

  await expect(page.getByRole("heading", { name: "Learn", level: 2 })).toBeVisible();
  await expect(page.getByText("Why it helps", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Start this lesson" }).click();
  await expect(page.getByText("Velocity carries across steps")).toBeVisible();
}

test("forges an interactive that passes verification and serves it sandboxed", async ({ page }) => {
  await reachLesson(page);
  await page.getByRole("button", { name: "Build the interactive" }).click();

  const iframe = page.locator('iframe[title^="Interactive:"]');
  await expect(iframe).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText("Verified", { exact: true })).toBeVisible();

  const src = await iframe.getAttribute("src");
  expect(src).toMatch(/^\/api\/artifacts\/[a-f0-9]{64}$/);

  await expect(iframe.contentFrame().getByText("Carried velocity")).toBeVisible();

  const response = await page.request.get(src!);
  expect(response.status()).toBe(200);
  const headers = response.headers();
  expect(headers["content-security-policy"]).toContain("sandbox allow-scripts");
  expect(headers["content-security-policy"]).toContain("default-src 'none'");
  const body = await response.text();
  expect(body).toContain("__alphalearn");
  expect(body).not.toMatch(/https?:\/\//);
});

test("teaches a node, repairs misses and clears it", async ({ page }) => {
  await reachLesson(page);

  await expect(page.getByText("Which quantity does momentum carry")).toBeVisible();
  await expect(page.getByRole("button", { name: "Build the interactive" })).toBeVisible();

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
  expect(types.filter((type) => type === "lesson.check.answered").length).toBe(3);
  expect(types).toContain("lesson.step.completed");
  expect(types).toContain("evidence.recorded");

  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByRole("heading", { name: "Learn", level: 2 })).toBeVisible();
  await expect(page.getByText("Choosing beta", { exact: true })).toBeVisible();
});

test("never exposes answer keys in the timed page", async ({ page }) => {
  await reachDiagnostic(page);
  await page.getByRole("button", { name: "Build diagnostic & start timer" }).click();
  await expect(page.getByText("strand_1 tier 2: pick the statement that holds.")).toBeVisible();

  const html = await page.content();
  expect(html).not.toContain("correctOptionId");
  expect(html).not.toContain("Confuses velocity with position.");
  expect(html).not.toContain("Ignores damping.");
});
