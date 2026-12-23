import { mkdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";

import { expect, test } from "@playwright/test";

import { open } from "./helpers";

const advancedDir = path.resolve(".tmp-e2e", "learner", "advanced");
const reportId = "adv_ui_review_test";
const hypothesisId = "hyp_0123456789abcdef";

test.afterEach(async () => {
  await rm(path.join(advancedDir, `${reportId}.md`), { force: true });
  await rm(path.join(advancedDir, `${reportId}.json`), { force: true });
  await rm(path.resolve(".tmp-e2e", "learner", "preferences.json"), { force: true });
});

test("advanced hypotheses can be confirmed, dismissed and reopened", async ({ page }) => {
  await mkdir(advancedDir, { recursive: true });
  await writeFile(
    path.join(advancedDir, `${reportId}.md`),
    "# Advanced analysis\n\nThese are hypotheses to review.",
    "utf8",
  );
  await writeFile(
    path.join(advancedDir, `${reportId}.json`),
    JSON.stringify([
      {
        id: hypothesisId,
        summary: "Momentum appears to have consolidated across sessions.",
        confidence: 0.72,
        alternative: "Later questions may have been easier.",
        disambiguator: "Try a delayed transfer item.",
        citations: [
          {
            sessionId: "ses_memory_review",
            sessionTitle: "Momentum review",
            evidenceIds: ["evd_memory_review"],
          },
        ],
      },
    ]),
    "utf8",
  );

  await open(page, "/memory");
  const hypothesis = page
    .getByRole("listitem")
    .filter({ hasText: "Momentum appears to have consolidated across sessions." });
  await hypothesis.getByRole("button", { name: "This fits" }).click();
  await expect(hypothesis.getByText("Confirmed by you", { exact: true })).toBeVisible();

  await hypothesis.getByRole("button", { name: "Reopen for review" }).click();
  await expect(hypothesis.getByText("Review", { exact: true })).toBeVisible();

  await hypothesis.getByRole("button", { name: "Dismiss" }).click();
  await expect(hypothesis.getByText("Dismissed", { exact: true })).toBeVisible();
  await hypothesis.getByRole("button", { name: "Reopen for review" }).click();
  await expect(hypothesis.getByText("Review", { exact: true })).toBeVisible();
});
