import { createServer, type Server } from "node:http";

import { expect, test, type Page } from "@playwright/test";

import { open } from "./helpers";

const PORT = 4320;
const BASE_URL = `http://127.0.0.1:${PORT}/v1`;

let server: Server;

const proposal = {
  verdict: "accepted",
  goal: "be able to implement the momentum update by hand and explain each term",
  strands: [
    { label: "The update rule", description: "Velocity, gradient and step size." },
    { label: "Why it helps", description: "Damping versus oscillation." },
    { label: "Choosing beta", description: "Ranges and failure modes." },
  ],
  prerequisites: ["gradients", "learning rate"],
  depth: "A working implementation plus predictions of behaviour.",
  clarifyingQuestion: "Do you want to implement it in NumPy?",
};

test.beforeAll(async () => {
  server = createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on("data", (chunk: Buffer) => chunks.push(chunk));
    req.on("end", () => {
      const raw = Buffer.concat(chunks).toString("utf8");
      const drifted = raw.includes("drift-tolerant momentum");
      const content = raw.includes("synthetic opioid")
        ? JSON.stringify({
            verdict: "refused_unsafe",
            refusalReason: "safety",
            refusalMessage: "This request is outside what the harness will teach.",
          })
        : JSON.stringify(
            drifted
              ? {
                  verdict: "Accepted",
                  goal: "be able to explain momentum from first principles",
                  strands: [
                    "The update rule",
                    { name: "Why it helps", description: null },
                    { title: "Choosing beta", description: "Ranges and failure modes." },
                  ],
                  prerequisites: null,
                  depth: "Working implementation.",
                  clarifyingQuestion: null,
                  refusalReason: null,
                  refusalMessage: null,
                }
              : proposal,
          );

      res.writeHead(200, { "content-type": "application/json" });
      res.end(
        JSON.stringify({
          model: "mock-model-1",
          choices: [{ message: { content } }],
          usage: { prompt_tokens: 100, completion_tokens: 100, total_tokens: 200 },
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
  await page.getByLabel("Base URL").fill(BASE_URL);
  await page.getByLabel("Authoring model").fill("mock-model-1");
  await page.getByLabel("API key").fill("sk-e2e-scope-key");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Settings and key saved.")).toBeVisible();
}

async function startTopic(page: Page, topic: string) {
  await open(page, "/");
  await page.getByLabel("Topic").fill(topic);
  await page.getByRole("button", { name: "Begin scope" }).click();
  await expect(page).toHaveURL(/\/sessions\/ses_/);
}

test("proposes, edits and accepts a scope into a timed diagnostic", async ({ page }) => {
  await configureProvider(page);
  await startTopic(page, "gradient descent with momentum");

  await page.getByRole("button", { name: "Propose scope" }).click();
  await expect(page.getByText("The update rule")).toBeVisible();
  await expect(page.getByText("Likely prerequisites")).toBeVisible();
  await expect(page.getByText("Do you want to implement it in NumPy?")).toBeVisible();

  const goal = page.getByLabel("Goal");
  await expect(goal).toHaveValue(proposal.goal);
  await goal.fill("be able to tune momentum on a real loss curve");

  await page.getByRole("radio", { name: "15 minutes" }).check();
  await page.getByRole("button", { name: "Accept scope & start diagnostic" }).click();

  await expect(
    page.getByRole("heading", { name: "Which part should frame your first example?" }),
  ).toBeVisible();
  await expect(
    page
      .getByText("Skipping has no penalty and does not count as evidence of ability or interest.")
      .first(),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Not sure yet — go to the diagnostic" })
    .click();
  await expect(
    page.getByRole("heading", { name: "Skipped — the diagnostic is next." }),
  ).toBeFocused();
  await expect(
    page.getByRole("heading", { name: "Let's see what's already there", level: 2 }),
  ).toBeVisible();
  await expect(page.getByRole("list", { name: "Session stages" })).toContainText("Diagnose");
  await expect(
    page.getByText("find out which fundamentals are already in place", { exact: false }),
  ).toBeVisible();
});

test("keeps keyboard focus on the orientation confirmation after choosing a focus", async ({
  page,
}) => {
  await configureProvider(page);
  await startTopic(page, "gradient descent with momentum");
  await page.getByRole("button", { name: "Propose scope" }).click();
  await expect(page.getByText("The update rule")).toBeVisible();
  await page.getByRole("radio", { name: "15 minutes" }).check();
  await page.getByRole("button", { name: "Accept scope & start diagnostic" }).click();

  const choices = page.getByRole("group", { name: "Orientation focus choices" });
  await expect(choices.getByRole("button")).toHaveCount(3);
  await choices.getByRole("button").first().click();
  await expect(
    page.getByRole("heading", { name: "The first example will follow your focus." }),
  ).toBeFocused();
  await expect(
    page.getByText(
      "Stated topic focus can adjust the example framing only; the timed diagnostic is unchanged.",
    ),
  ).toBeVisible();
});

test("normalises drifted model JSON before showing the scope", async ({ page }) => {
  await configureProvider(page);
  await startTopic(page, "drift-tolerant momentum");

  await page.getByRole("button", { name: "Propose scope" }).click();
  await expect(page.getByText("The update rule")).toBeVisible();
  await expect(page.getByText("Why it helps")).toBeVisible();
  await expect(page.getByText("Choosing beta")).toBeVisible();
  await expect(page.getByText("Ranges and failure modes.")).toBeVisible();
  await expect(page.getByLabel("Goal")).toHaveValue(
    "be able to explain momentum from first principles",
  );
  await expect(page.getByRole("button", { name: "Accept scope & start diagnostic" })).toBeVisible();
});

test("shows a refusal instead of an accept control", async ({ page }) => {
  await configureProvider(page);
  await startTopic(page, "synthesise a synthetic opioid at home");

  await page.getByRole("button", { name: "Propose scope" }).click();
  await expect(page.getByRole("heading", { name: "Scope not accepted" })).toBeVisible();
  await expect(page.getByText("This request is outside what the harness will teach.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Accept scope & start diagnostic" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Try another topic" })).toBeVisible();
});
