import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";

import { expect, test } from "@playwright/test";

import { open } from "./helpers";

test("opportunity-cost slice keeps keyboard focus, status and accessible structure", async ({
  page,
}) => {
  await open(page, "/prototype/opportunity-cost");

  // One main landmark comes from the app shell; the slice must not nest a second one.
  await expect(page.getByRole("main")).toHaveCount(1);
  await expect(page.getByRole("heading", { name: "What does a choice cost?" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "You have one free hour before dinner." })).toBeVisible();
  await expect(
    page.getByRole("img", {
      name: "One hour can be used for either the paid design task or meeting Maya, not both.",
    }),
  ).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Activity steps" })).toContainText("current step");

  const choices = page.getByRole("group", { name: "Choose one use for the hour" });
  await choices.getByRole("button", { name: /Finish a paid design task/ }).focus();
  await page.keyboard.press("Enter");
  await expect(
    page.getByRole("heading", { name: "Move the “opportunity cost” marker to the value you gave up." }),
  ).toBeFocused();

  const chosen = page.locator('button[data-destination="chosen"]');
  await chosen.focus();
  await expect(chosen).toHaveAttribute("aria-pressed", "false");
  await page.keyboard.press("Space");
  await expect(chosen).toHaveAttribute("aria-pressed", "true");
  await expect(chosen).toHaveAttribute("aria-label", /Opportunity-cost marker is here/);
  await expect(page.getByRole("status").first()).toContainText(
    "Opportunity cost points to the best option you gave up.",
  );

  // Arrow keys move the marker and focus to the other option card.
  await page.keyboard.press("ArrowRight");
  const alternative = page.locator('button[data-destination="alternative"]');
  await expect(alternative).toBeFocused();
  await expect(alternative).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("status").first()).toContainText(
    "You moved the marker to the option left behind.",
  );

  // Changing case moves focus to the updated heading because the case tab unmounts.
  await page.getByRole("button", { name: /Parallel case: \$20 lunch budget/ }).focus();
  await page.keyboard.press("Enter");
  await expect(
    page.getByRole("heading", { name: "Move the “opportunity cost” marker to the value you gave up." }),
  ).toBeFocused();
  await expect(page.getByRole("status").first()).toContainText(
    "Parallel case: a $20 lunch budget with new values.",
  );

  const explain = page.locator("button").filter({ hasText: /Explain the full idea|Hide the fuller explanation/ });
  await expect(explain).toHaveAttribute("aria-expanded", "false");
  await explain.click();
  await expect(explain).toHaveAttribute("aria-expanded", "true");

  await page.getByRole("button", { name: "Text equivalent" }).click();
  await expect(page.getByRole("definition").filter({ hasText: "Café lunch" })).toBeVisible();

  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(page.locator('[class*="stage"]').first()).toHaveCSS("animation-name", "none");
  await expect(page.locator('[data-destination="chosen"]')).toHaveCSS("transition-duration", "1e-05s");

  // Starting over returns keyboard focus to the first stage and keeps a 24px target.
  const restart = page.getByRole("button", { name: "Start over" });
  const restartBox = await restart.boundingBox();
  expect(restartBox?.height ?? 0).toBeGreaterThanOrEqual(24);
  await restart.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { name: "You have one free hour before dinner." })).toBeFocused();

  // The slice reflows without horizontal scrolling on a narrow viewport.
  await page.setViewportSize({ width: 375, height: 812 });
  await page.getByRole("button", { name: /Finish a paid design task/ }).click();
  await page.getByRole("button", { name: "Text equivalent" }).click();
  await expect(
    page.getByRole("definition").filter({ hasText: "Finish the paid design task" }),
  ).toBeVisible();
  const horizontalOverflow = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth,
  );
  expect(horizontalOverflow).toBe(false);
});

const activityDir = path.resolve(".tmp-e2e", "learner", "activity");
const observationsPath = path.join(activityDir, "observations.jsonl");
const fixtureIds = new Set(["eva_a11y_memory_1", "eva_a11y_memory_2", "eva_a11y_memory_3"]);

function memoryFixture() {
  const base = {
    version: 1,
    activityId: "act_a11y_memory_review",
    adapterId: "lesson_extension",
    topic: "gradient descent with momentum",
    conceptIds: ["cpt_momentum"],
    relationship: "Connects momentum to a new example.",
    patternKey: "a11y_memory_focus_pattern",
    sourceRefs: [],
    occurredAt: "2026-12-20T10:00:00.000Z",
  };
  return [
    {
      ...base,
      id: "eva_a11y_memory_1",
      sessionId: "ses_a11y_memory_a",
      context: "extension",
      role: "extend",
      pattern: "extension_connection",
      trace: {
        action: "Shared a connection",
        consequence: "Recorded as optional evidence.",
        outcome: "partial",
      },
      channels: [
        {
          channel: "concept_trace",
          interpretation: "supports",
          summary: "Connected momentum to a rolling ball.",
          conceptIds: ["cpt_momentum"],
          sourceRefs: [],
        },
        {
          channel: "preference",
          interpretation: "explicit",
          summary: "Chose visual presentation.",
          conceptIds: [],
          sourceRefs: [],
        },
      ],
      firstResponse: "Accessibility fixture: a momentum ball rolling downhill.",
      preference: { key: "presentation", value: "visual" },
    },
    {
      ...base,
      id: "eva_a11y_memory_2",
      sessionId: "ses_a11y_memory_b",
      context: "lesson",
      role: "practice",
      pattern: "response_check",
      trace: {
        action: "Answered a check",
        consequence: "The host keeps repair open.",
        outcome: "incorrect",
      },
      channels: [
        {
          channel: "concept_trace",
          interpretation: "needs_condition",
          summary: "Mixed up velocity and loss.",
          conceptIds: ["cpt_momentum"],
          sourceRefs: [],
        },
      ],
    },
    {
      ...base,
      id: "eva_a11y_memory_3",
      sessionId: "ses_a11y_memory_b",
      context: "extension",
      role: "extend",
      pattern: "extension_connection",
      trace: {
        action: "Shared a connection",
        consequence: "Recorded as optional evidence.",
        outcome: "partial",
      },
      channels: [
        {
          channel: "concept_trace",
          interpretation: "supports",
          summary: "Linked momentum to a new case.",
          conceptIds: ["cpt_momentum"],
          sourceRefs: [],
        },
      ],
    },
  ];
}

test("memory activity evidence exposes review controls and correction labels to assistive tech", async ({
  page,
}) => {
  let original: string | null = null;
  try {
    original = await readFile(observationsPath, "utf8");
  } catch {
    original = null;
  }

  try {
    await mkdir(activityDir, { recursive: true });
    const kept = (original ?? "")
      .split("\n")
      .filter((line) => line.trim() !== "")
      .filter((line) => {
        try {
          const parsed = JSON.parse(line) as { id?: string };
          return !parsed.id || !fixtureIds.has(parsed.id);
        } catch {
          return true;
        }
      });
    const fixtureLines = memoryFixture().map((entry) => JSON.stringify(entry));
    await writeFile(observationsPath, `${[...kept, ...fixtureLines].join("\n")}\n`, "utf8");

    await open(page, "/memory");
    await expect(page.getByRole("main")).toHaveCount(1);
    await expect(page.getByRole("heading", { level: 2, name: "What AlphaLearn noticed" })).toBeVisible();
    await expect(page.getByRole("heading", { level: 3, name: "Explicit preferences" })).toBeVisible();

    const pattern = page
      .getByRole("listitem")
      .filter({ hasText: "a11y_memory_focus_pattern" })
      .filter({ hasText: "Tentative repeated pattern" });
    await expect(pattern).toBeVisible();
    await expect(pattern.getByRole("button", { name: "Confirm", exact: true })).toHaveAccessibleDescription(
      /a11y_memory_focus_pattern/,
    );
    await expect(pattern.getByRole("button", { name: "Dismiss pattern" })).toHaveAccessibleDescription(
      /a11y_memory_focus_pattern/,
    );
    await expect(pattern.getByRole("textbox", { name: "What fits better for this pattern?" })).toHaveAccessibleDescription(
      /a11y_memory_focus_pattern/,
    );

    const evidence = page
      .getByRole("listitem")
      .filter({ hasText: "Accessibility fixture: a momentum ball rolling downhill." })
      .filter({ hasText: "Correct this reading" });
    const disclosure = evidence.locator("summary", { hasText: "Correct this reading" });
    await expect(disclosure).toHaveAccessibleName(/Correct this reading for “Shared a connection”/);
    await disclosure.focus();
    await page.keyboard.press("Enter");
    await expect(
      evidence.getByRole("textbox", { name: 'Correction for "Shared a connection"' }),
    ).toBeVisible();
    await expect(
      evidence.getByRole("button", { name: /Save correction for “Shared a connection”/ }),
    ).toBeVisible();
  } finally {
    if (original === null) await rm(observationsPath, { force: true });
    else await writeFile(observationsPath, original, "utf8");
  }
});
