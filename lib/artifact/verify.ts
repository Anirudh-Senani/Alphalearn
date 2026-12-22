import "server-only";

import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

import { chromium, type Browser } from "playwright";

import {
  HARNESS_GLOBAL,
  HARNESS_METHODS,
  type CausalProbe,
} from "@/lib/artifact/spec";
import { inspectStageLayout } from "@/lib/artifact/stage-layout";

export interface VerifyOptions {
  html: string;
  probes: CausalProbe[];
  /** Kept for callers that carry the authored module; geometry is checked in DOM. */
  module?: unknown;
  /** Optional directory under which desktop and narrow screenshots are written. */
  screenshotDir?: string;
}

export interface VerificationResult {
  ok: boolean;
  failures: string[];
  warnings: string[];
  runMs: number;
  networkRequests: string[];
  consoleErrors: string[];
  screenshots: Array<{ name: string; png: Buffer }>;
}

const DESKTOP = { width: 1024, height: 760 };
const NARROW = { width: 380, height: 760 };
const STEP_BUDGET_MS = 900;
const STEP_COUNT = 60;

/**
 * Drive the artifact in a real browser before the learner ever sees it.
 *
 * Everything here is host-owned: the widget cannot skip a probe, and no probe
 * decides correctness. This only establishes that the instrument renders,
 * responds to its controls in the claimed direction, and stays offline.
 */
export async function verifyArtifact(options: VerifyOptions): Promise<VerificationResult> {
  const started = Date.now();
  const failures: string[] = [];
  const warnings: string[] = [];
  const networkRequests: string[] = [];
  const consoleErrors: string[] = [];
  const screenshots: Array<{ name: string; png: Buffer }> = [];

  let browser: Browser | null = null;
  try {
    browser = await chromium.launch();
  } catch (error) {
    return {
      ok: false,
      failures: [
        `A browser could not be started to check the artifact (${error instanceof Error ? error.message : "unknown error"}). Run "npx playwright install chromium".`,
      ],
      warnings,
      runMs: Date.now() - started,
      networkRequests,
      consoleErrors,
      screenshots,
    };
  }

  try {
    const context = await browser.newContext({ viewport: DESKTOP });
    await context.route("**/*", (route) => {
      const url = route.request().url();
      if (!url.startsWith("data:") && !url.startsWith("about:")) networkRequests.push(url.slice(0, 200));
      void route.abort();
    });
    const page = await context.newPage();
    page.on("console", (message) => {
      if (message.type() === "error") consoleErrors.push(message.text().slice(0, 300));
    });
    page.on("pageerror", (error) => consoleErrors.push(error.message.slice(0, 300)));

    await page.setContent(options.html, { waitUntil: "load", timeout: 15_000 });
    await page.waitForTimeout(120);

    const visible = await page.evaluate(
      () => (document.body?.innerText ?? "").trim().length > 0 || document.body?.querySelector("canvas, svg") !== null,
    );
    if (!visible) failures.push("The artifact rendered no visible content.");

    failures.push(...(await inspectStageLayout(page, "#explain-stage")));

    const harness = await page.evaluate((names) => {
      const global = globalThis as unknown as Record<string, unknown>;
      const candidate = global.__alphalearn as Record<string, unknown> | undefined;
      if (!candidate || typeof candidate !== "object") return { ok: false, missing: names };
      const missing = names.filter((name) => typeof candidate[name] !== "function");
      return { ok: missing.length === 0, missing };
    }, HARNESS_METHODS as unknown as string[]);
    if (!harness.ok) {
      failures.push(
        `The artifact did not expose the harness API (missing: ${harness.missing.join(", ")}).`,
      );
    }

    if (harness.ok) {
      const deterministic = await page.evaluate((name) => {
        type Harness = {
          reset: () => void;
          getState: () => unknown;
        };
        const harness = (globalThis as unknown as Record<string, Harness>)[name]!;
        harness.reset();
        const first = JSON.stringify(harness.getState());
        harness.reset();
        const second = JSON.stringify(harness.getState());
        return { equal: first === second, first: first.slice(0, 300), second: second.slice(0, 300) };
      }, HARNESS_GLOBAL);
      if (!deterministic.equal) {
        failures.push("The artifact produced different state after two resets, so it is not deterministic.");
      }

      const budget = await page.evaluate(
        ({ name, count }) => {
          type Harness = { step: () => void };
          const harness = (globalThis as unknown as Record<string, Harness>)[name]!;
          const start = performance.now();
          for (let index = 0; index < count; index += 1) harness.step();
          return performance.now() - start;
        },
        { name: HARNESS_GLOBAL, count: STEP_COUNT },
      );
      if (budget > STEP_BUDGET_MS) {
        failures.push(
          `${STEP_COUNT} steps took ${Math.round(budget)}ms; the budget is ${STEP_BUDGET_MS}ms.`,
        );
      }

      for (const probe of options.probes) {
        const outcome = await page.evaluate(
          ({ name, parameter, from, to, key }) => {
            type Harness = {
              reset: () => void;
              setParam: (name: string, value: number) => void;
              step: () => void;
              getState: () => Record<string, unknown> | null;
            };
            const harness = (globalThis as unknown as Record<string, Harness>)[name]!;
            const read = (value: number) => {
              harness.reset();
              harness.setParam(parameter, value);
              harness.step();
              const state = harness.getState();
              return state && typeof state === "object" ? state[key] : undefined;
            };
            return { low: read(from), high: read(to) };
          },
          { name: HARNESS_GLOBAL, parameter: probe.param, from: probe.from, to: probe.to, key: probe.key },
        );
        if (typeof outcome.low !== "number" || typeof outcome.high !== "number") {
          failures.push(
            `The state key "${probe.key}" was not a number after setting "${probe.param}", so the claim could not be checked.`,
          );
          continue;
        }
        const holds =
          probe.direction === "increases"
            ? outcome.high > outcome.low
            : probe.direction === "decreases"
              ? outcome.high < outcome.low
              : outcome.high !== outcome.low;
        if (!holds) {
          failures.push(
            `Changing "${probe.param}" from ${probe.from} to ${probe.to} did not ${probe.direction === "changes" ? "change" : probe.direction.slice(0, -1)} "${probe.key}" (${outcome.low} → ${outcome.high}).`,
          );
        }
      }
    }

    const desktopShot = await page.screenshot({ type: "png" });
    screenshots.push({ name: "desktop", png: desktopShot });
    const desktopLayout = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      clientWidth: document.documentElement.clientWidth,
    }));
    if (desktopLayout.scrollWidth > desktopLayout.clientWidth + 2) {
      failures.push(`The artifact is wider than its frame at ${DESKTOP.width}px.`);
    }

    await page.setViewportSize(NARROW);
    await page.waitForTimeout(120);
    failures.push(...(await inspectStageLayout(page, "#explain-stage")));
    const narrowShot = await page.screenshot({ type: "png" });
    screenshots.push({ name: "narrow", png: narrowShot });
    const narrowLayout = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      clientWidth: document.documentElement.clientWidth,
    }));
    if (narrowLayout.scrollWidth > narrowLayout.clientWidth + 2) {
      failures.push(`The artifact scrolls horizontally at ${NARROW.width}px.`);
    }

    const errorsBeforeReducedMotion = consoleErrors.length;
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.waitForTimeout(80);
    if (consoleErrors.length > errorsBeforeReducedMotion) {
      warnings.push("The artifact logged errors while reduced motion was requested.");
    }

    await context.close();
  } catch (error) {
    failures.push(
      `The artifact could not be driven in the browser (${error instanceof Error ? error.message.slice(0, 300) : "unknown error"}).`,
    );
  } finally {
    await browser.close().catch(() => undefined);
  }

  if (networkRequests.length > 0) {
    failures.push(`The artifact requested a network resource (${networkRequests[0]}).`);
  }
  if (consoleErrors.length > 0) {
    failures.push(`The artifact logged a console error: ${consoleErrors[0]}.`);
  }

  if (options.screenshotDir && screenshots.length > 0) {
    await mkdir(options.screenshotDir, { recursive: true });
    await Promise.all(
      screenshots.map((shot) =>
        writeFile(path.join(options.screenshotDir!, `${shot.name}.png`), shot.png),
      ),
    );
  }

  return {
    ok: failures.length === 0,
    failures,
    warnings,
    runMs: Date.now() - started,
    networkRequests,
    consoleErrors,
    screenshots,
  };
}
