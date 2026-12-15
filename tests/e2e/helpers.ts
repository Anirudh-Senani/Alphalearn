import { expect, type Page } from "@playwright/test";

/** Navigate and wait until the app's client components have hydrated. */
export async function open(page: Page, path: string): Promise<void> {
  await page.goto(path);
  await expect(page.locator("html[data-hydrated='true']")).toBeAttached();
}
