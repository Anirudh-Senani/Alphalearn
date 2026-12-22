import { expect, test } from "@playwright/test";

import { open } from "./helpers";

const unique = () => `e2e ${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

async function startSession(page: import("@playwright/test").Page, topic: string) {
  await open(page, "/");
  await page.getByLabel("Topic").fill(topic);
  await page.getByRole("button", { name: "Begin scope" }).click();
  await expect(page).toHaveURL(/\/sessions\/ses_/);
  return page.url().split("/sessions/")[1]!;
}

test("home starts a session and lands on its workbench", async ({ page }) => {
  const topic = unique();
  const id = await startSession(page, topic);

  expect(id).toMatch(/^ses_/);
  await expect(page.getByRole("heading", { level: 1 })).toContainText("E2e");
  await expect(page.getByRole("list", { name: "Session stages" })).toContainText("Diagnose");
  await expect(page.getByText("Before anything is timed", { exact: false })).toBeVisible();

  await open(page, "/");
  await expect(page.getByRole("heading", { name: "Continue" })).toBeVisible();
  await expect(page.getByRole("link", { name: new RegExp(topic.slice(4), "i") }).first()).toBeVisible();
});

test("sidebar collapses, persists, and is keyboard operable", async ({ page }) => {
  await open(page, "/");
  const aside = page.locator('aside[aria-label="Workspace"]').first();
  await expect(aside).toHaveAttribute("data-collapsed", "false");

  await page.getByRole("button", { name: "Collapse sidebar" }).click();
  await expect(aside).toHaveAttribute("data-collapsed", "true");

  await page.reload();
  await expect(aside).toHaveAttribute("data-collapsed", "true");

  await page.locator("body").click({ position: { x: 5, y: 5 } });
  await page.keyboard.press("[");
  await expect(aside).toHaveAttribute("data-collapsed", "false");
});

test("mobile navigation opens and closes", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page, "/");
  await page.getByRole("button", { name: "Open navigation" }).click();
  await expect(page.getByRole("button", { name: "Close navigation" })).toBeVisible();
  await page.getByRole("link", { name: "Settings" }).click();
  await expect(page).toHaveURL(/\/settings$/);
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Local configuration");
});

test("archiving keeps the record and labels it archived", async ({ page }) => {
  const topic = unique();
  await startSession(page, topic);

  await page.getByRole("button", { name: "Archive" }).click();
  await expect(page).toHaveURL(/\/$/);

  const row = page.getByRole("link", { name: new RegExp(topic.slice(4), "i") }).first();
  await expect(row).toContainText("Archived");
});

test("unknown session ids render not-found", async ({ page }) => {
  const response = await page.goto("/sessions/ses_doesnotexist");
  expect(response?.status()).toBe(404);
});
