import { createServer, type Server } from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";

import { expect, test } from "@playwright/test";

import { open } from "./helpers";

const PORT = 4319;
const BASE_URL = `http://127.0.0.1:${PORT}/v1`;

let server: Server;
const requests: Array<{ url: string; auth?: string; body: string }> = [];

test.beforeAll(async () => {
  server = createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on("data", (chunk: Buffer) => chunks.push(chunk));
    req.on("end", () => {
      const body = Buffer.concat(chunks).toString("utf8");
      requests.push({ url: req.url ?? "", auth: req.headers.authorization, body });

      if (req.url?.endsWith("/chat/completions")) {
        res.writeHead(200, { "content-type": "application/json" });
        res.end(
          JSON.stringify({
            model: "mock-model-1",
            choices: [{ message: { content: "ready" } }],
            usage: { prompt_tokens: 4, completion_tokens: 1, total_tokens: 5 },
          }),
        );
        return;
      }
      res.writeHead(404, { "content-type": "application/json" });
      res.end('{"error":"not found"}');
    });
  });
  await new Promise<void>((resolve) => server.listen(PORT, "127.0.0.1", resolve));
});

test.afterAll(async () => {
  await new Promise<void>((resolve, reject) =>
    server.close((error) => (error ? reject(error) : resolve())),
  );
});

test("configures, tests, saves and clears a provider without leaking the key", async ({ page }) => {
  await open(page, "/settings");
  const removeKey = page.getByRole("button", { name: "Remove stored key" });
  if (await removeKey.count()) {
    await removeKey.click();
  }
  await expect(page.getByText("Not configured")).toBeVisible();

  await page.getByLabel("Base URL").fill(BASE_URL);
  await page.getByLabel("Authoring model").fill("mock-model-1");
  await page.getByLabel("API key").fill("sk-e2e-secret-value");

  await page.getByRole("button", { name: "Test connection" }).click();
  await expect(page.getByText(/Connected in \d+ ms/)).toBeVisible();
  await expect(page.getByText("Model replied as mock-model-1.")).toBeVisible();
  expect(requests.at(-1)?.auth).toBe("Bearer sk-e2e-secret-value");

  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Settings and key saved.")).toBeVisible();
  await expect(page.getByText("Configured")).toBeVisible();

  await page.reload();
  await expect(page.getByText("Configured")).toBeVisible();
  await expect(page.getByLabel("API key")).toHaveValue("");
  await expect(page.getByText(/Stored: .*••••/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Remove stored key" })).toBeVisible();

  const settingsFile = path.join(process.cwd(), ".tmp-e2e", "settings.json");
  const raw = await readFile(settingsFile, "utf8");
  expect(raw).not.toContain("sk-e2e-secret-value");
  expect(raw).toContain("mock-model-1");

  await page.getByRole("button", { name: "Remove stored key" }).click();
  await expect(page.getByText("Not configured")).toBeVisible();
  await expect(page.getByRole("button", { name: "Remove stored key" })).toHaveCount(0);
});

test("rejects an unreachable provider with a specific message", async ({ page }) => {
  await open(page, "/settings");
  await page.getByLabel("Base URL").fill("http://127.0.0.1:4999/v1");
  await page.getByLabel("Authoring model").fill("mock-model-1");
  await page.getByLabel("API key").fill("sk-anything");
  await page.getByRole("button", { name: "Test connection" }).click();
  await expect(page.getByText(/Could not reach the provider/)).toBeVisible();
});
