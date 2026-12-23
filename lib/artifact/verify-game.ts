import "server-only";

import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

import { chromium, type Browser } from "playwright";

import {
  GAME_HARNESS_GLOBAL,
  GAME_HARNESS_METHODS,
  GameTraceEntrySchema,
  type GameModule,
  type GameOutcome,
  type GameTraceEntry,
} from "@/lib/artifact/game-spec";
import { deriveGameInsight } from "@/lib/artifact/insight";
import { inspectStageLayout } from "@/lib/artifact/stage-layout";

export interface GameVerifyOptions {
  html: string;
  module: GameModule;
  blind?: boolean;
  /** Optional directory under which desktop and narrow screenshots are written. */
  screenshotDir?: string;
}

export interface GameVerificationResult {
  ok: boolean;
  failures: string[];
  warnings: string[];
  runMs: number;
  networkRequests: string[];
  consoleErrors: string[];
  screenshots: Array<{ name: string; png: Buffer }>;
  /** Replayed policy evidence when the harness could be driven. */
  runs?: {
    informed: { outcome: GameOutcome; trace: GameTraceEntry[] };
    misconception: { outcome: GameOutcome; trace: GameTraceEntry[] };
  };
}

const DESKTOP = { width: 1024, height: 760 };
const NARROW = { width: 380, height: 760 };
const GAME_REPLAY_BUDGET_MS = 900;
const DETERMINISM_SEEDS = [1, 2, 17];
const TAG_PATTERN = /^(K[1-9]\d?):(follow|violate)$/;

interface BrowserReplayResult {
  ok: boolean;
  error?: string;
  status: string;
  trace: unknown;
  state?: unknown;
  progress?: number;
  phase?: string;
  ms: number;
}

interface BrowserGameApi {
  reset(seed?: number): void;
  state(): unknown;
  legalActions(): Array<{ id?: unknown }>;
  step(actionId: string): boolean;
  actionTags(actionId: string): unknown;
  status(): string;
  progress(): number;
  phase(): string;
  trace(): unknown;
}

function parseTrace(raw: unknown): GameTraceEntry[] | null {
  const parsed = GameTraceEntrySchema.array().max(12).safeParse(raw);
  return parsed.success ? parsed.data : null;
}

function traceLabel(trace: GameTraceEntry[]): string {
  const ids = trace.map((entry) => entry.id).join(" -> ");
  return ids ? `trace: ${ids}` : "empty trace";
}

function stateLabel(state: unknown): string {
  if (state === undefined) return "";
  try {
    const serialized = JSON.stringify(state);
    if (!serialized) return "";
    return `; final state: ${serialized.length > 400 ? `${serialized.slice(0, 400)}...` : serialized}`;
  } catch {
    return "";
  }
}

function displayOutcome(status: GameOutcome): string {
  return status === "won" ? "met the goal" : status === "lost" ? "fell short" : "stayed in progress";
}

/**
 * Drive a host-wrapped decision game in a real browser before a learner sees it.
 *
 * The verifier owns the seeds, the policy replay and the insight check. The
 * game cannot skip a decision or mark its own trace: the host shell supplies
 * the kernel and the browser only observes legal actions, status and tags.
 */
export async function verifyGame(options: GameVerifyOptions): Promise<GameVerificationResult> {
  const started = Date.now();
  const failures: string[] = [];
  const warnings: string[] = [];
  const networkRequests: string[] = [];
  const consoleErrors: string[] = [];
  const screenshots: Array<{ name: string; png: Buffer }> = [];
  const { module } = options;
  let runs: GameVerificationResult["runs"];

  let browser: Browser | null = null;
  try {
    browser = await chromium.launch();
  } catch (error) {
    return {
      ok: false,
      failures: [
        `A browser could not be started to check the game (${error instanceof Error ? error.message : "unknown error"}). Run "npx playwright install chromium".`,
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
      () => (document.body?.innerText ?? "").trim().length > 0 || document.body?.querySelector("svg, canvas") !== null,
    );
    if (!visible) failures.push("The game rendered no visible content.");

    failures.push(...(await inspectStageLayout(page, "#game-stage")));

    const harness = await page.evaluate(
      ({ globalName, methods }) => {
        const api = (globalThis as unknown as Record<string, unknown>)[globalName];
        if (!api || typeof api !== "object") {
          return { ok: false, missing: [...methods] };
        }
        const record = api as Record<string, unknown>;
        const missing = methods.filter((method) => typeof record[method] !== "function");
        return { ok: missing.length === 0, missing };
      },
      { globalName: GAME_HARNESS_GLOBAL, methods: [...GAME_HARNESS_METHODS] },
    );
    if (!harness.ok) {
      failures.push(`The game did not expose the harness API (missing: ${harness.missing.join(", ")}).`);
    }

    let informedTrace: GameTraceEntry[] | null = null;
    let misconceptionTrace: GameTraceEntry[] | null = null;
    let informedStatus: string | null = null;
    let misconceptionStatus: string | null = null;

    if (harness.ok) {
      const determinism = await page.evaluate(
        ({ globalName, seeds }) => {
          const api = (globalThis as unknown as Record<string, unknown>)[globalName] as BrowserGameApi;
          const snapshot = () =>
            JSON.stringify({
              state: api.state(),
              actions: api.legalActions(),
              status: api.status(),
              progress: api.progress(),
              phase: api.phase(),
              trace: api.trace(),
            });
          return seeds.map((seed) => {
            api.reset(seed);
            const first = snapshot();
            api.reset(seed);
            const second = snapshot();
            return { seed, equal: first === second };
          });
        },
        { globalName: GAME_HARNESS_GLOBAL, seeds: DETERMINISM_SEEDS },
      );
      for (const entry of determinism) {
        if (!entry.equal) {
          failures.push(
            `The game produced different state after resetting seed ${entry.seed} twice, so it is not deterministic.`,
          );
        }
      }

      const replay = async (sequence: string[]): Promise<BrowserReplayResult> =>
        page.evaluate(
          ({ globalName, sequence: actions }) => {
            const api = (globalThis as unknown as Record<string, unknown>)[globalName] as BrowserGameApi;
            const startedAt = performance.now();
            api.reset(1);
            for (let index = 0; index < actions.length; index += 1) {
              const currentStatus = api.status();
              const elapsed = () => performance.now() - startedAt;
              if (currentStatus !== "playing") {
                return {
                  ok: false,
                  error: `the game ended (status "${currentStatus}") before decision ${index + 1} of ${actions.length}`,
                  status: currentStatus,
                  trace: api.trace(),
                  ms: elapsed(),
                };
              }
              const actionId = actions[index]!;
              const legal = api.legalActions()
                .map((action) => String(action.id ?? ""))
                .filter((id) => id !== "");
              if (!legal.includes(actionId)) {
                return {
                  ok: false,
                  error: `action "${actionId}" was not offered at decision ${index + 1} of ${actions.length} (offered: ${legal.join(", ") || "none"})`,
                  status: currentStatus,
                  trace: api.trace(),
                  ms: elapsed(),
                };
              }
              const accepted = api.step(actionId);
              if (accepted !== true) {
                return {
                  ok: false,
                  error: `action "${actionId}" was rejected at decision ${index + 1} of ${actions.length}`,
                  status: api.status(),
                  trace: api.trace(),
                  ms: elapsed(),
                };
              }
            }
            return {
              ok: true,
              status: api.status(),
              trace: api.trace(),
              state: api.state(),
              progress: api.progress(),
              phase: api.phase(),
              ms: performance.now() - startedAt,
            };
          },
          { globalName: GAME_HARNESS_GLOBAL, sequence },
        );

      const informed = await replay(modPolicies(module, "informed"));
      if (!informed.ok) {
        failures.push(`The informed policy could not be replayed: ${informed.error ?? "unknown replay error"}.`);
      } else {
        informedStatus = informed.status;
        const parsed = parseTrace(informed.trace);
        if (!parsed) {
          failures.push("The informed policy produced a malformed trace.");
        } else {
          informedTrace = parsed;
          if (informed.status !== "won") {
            failures.push(
              `The informed policy should meet the goal, but ended with status "${informed.status}" after ${parsed.length} decisions (${traceLabel(parsed)}${stateLabel(informed.state)}).`,
            );
          }
          if (informed.ms > GAME_REPLAY_BUDGET_MS) {
            failures.push(
              `The informed policy took ${Math.round(informed.ms)}ms to replay; the budget is ${GAME_REPLAY_BUDGET_MS}ms.`,
            );
          }
        }
      }

      const misconception = await replay(module.policies.misconception);
      if (!misconception.ok) {
        failures.push(
          `The misconception policy could not be replayed: ${misconception.error ?? "unknown replay error"}.`,
        );
      } else {
        misconceptionStatus = misconception.status;
        const parsed = parseTrace(misconception.trace);
        if (!parsed) {
          failures.push("The misconception policy produced a malformed trace.");
        } else {
          misconceptionTrace = parsed;
          if (misconception.status === "won") {
            failures.push(
              `The misconception policy should end short of the goal, but met it after ${parsed.length} decisions (${traceLabel(parsed)}${stateLabel(misconception.state)}).`,
            );
          } else if (misconception.status !== "lost") {
            failures.push(
              `The misconception policy should end short of the goal, but ended with status "${misconception.status}" after ${parsed.length} decisions (${traceLabel(parsed)}${stateLabel(misconception.state)}).`,
            );
          }
          if (misconception.ms > GAME_REPLAY_BUDGET_MS) {
            failures.push(
              `The misconception policy took ${Math.round(misconception.ms)}ms to replay; the budget is ${GAME_REPLAY_BUDGET_MS}ms.`,
            );
          }
        }
      }

      const knownRules = new Set(module.knowledge.map((rule) => rule.id));
      for (const [label, trace] of [
        ["informed", informedTrace],
        ["misconception", misconceptionTrace],
      ] as const) {
        if (!trace) continue;
        for (const entry of trace) {
          for (const tag of entry.tags) {
            const match = TAG_PATTERN.exec(tag);
            if (!match) {
              failures.push(`The ${label} trace contained an invalid knowledge tag "${tag}".`);
            } else if (!knownRules.has(match[1]!)) {
              failures.push(`The ${label} trace referenced unknown knowledge rule ${match[1]}.`);
            }
          }
        }
      }

      if (informedTrace && misconceptionTrace) {
        for (const rule of module.knowledge) {
          if (!informedTrace.some((entry) => entry.tags.includes(`${rule.id}:follow`))) {
            failures.push(
              `Knowledge rule ${rule.id} never appears as "follow" in the informed policy trace.`,
            );
          }
          if (!misconceptionTrace.some((entry) => entry.tags.includes(`${rule.id}:violate`))) {
            failures.push(
              `Knowledge rule ${rule.id} never appears as "violate" in the misconception policy trace.`,
            );
          }
        }

        const informedOutcome = (informedStatus ?? "playing") as GameOutcome;
        const misconceptionOutcome = (misconceptionStatus ?? "playing") as GameOutcome;
        const informedInsight = deriveGameInsight({
          module,
          trace: informedTrace,
          outcome: informedOutcome,
          seed: 1,
          reference: informedTrace,
        });
        const misconceptionInsight = deriveGameInsight({
          module,
          trace: misconceptionTrace,
          outcome: misconceptionOutcome,
          seed: 1,
          reference: informedTrace,
        });
        if (informedInsight.summary.trim() === "") {
          failures.push("The informed policy produced an empty insight summary.");
        }
        if (misconceptionInsight.summary.trim() === "") {
          failures.push("The misconception policy produced an empty insight summary.");
        }
        if (informedInsight.summary === misconceptionInsight.summary) {
          failures.push(
            `The informed and misconception runs produced the same insight summary, even though their outcomes were ${displayOutcome(informedOutcome)} and ${displayOutcome(misconceptionOutcome)}.`,
          );
        }
        if (
          (informedOutcome === "won" || informedOutcome === "lost" || informedOutcome === "playing") &&
          (misconceptionOutcome === "won" || misconceptionOutcome === "lost" || misconceptionOutcome === "playing")
        ) {
          runs = {
            informed: { outcome: informedOutcome, trace: informedTrace },
            misconception: { outcome: misconceptionOutcome, trace: misconceptionTrace },
          };
        }
      }
    }

    if (options.blind) {
      const leak = await page.evaluate(
        ({ resultWon, resultLost }) => {
          const statusEl = document.getElementById("game-status");
          const liveEl = document.getElementById("game-live");
          const body = document.body?.innerText ?? "";
          return {
            showsResultCopy: body.includes(resultWon) || body.includes(resultLost),
            state: statusEl?.getAttribute("data-state") ?? "",
            statusText: statusEl?.textContent ?? "",
            liveText: liveEl?.textContent ?? "",
          };
        },
        { resultWon: module.copy.resultWon, resultLost: module.copy.resultLost },
      );
      if (leak.showsResultCopy) {
        failures.push("The blind game showed its win or loss copy before grading closed.");
      }
      if (leak.state === "won" || leak.state === "lost") {
        failures.push("The blind game exposed its win or loss state before grading closed.");
      }
      if (/\bGoal met\b|\bNot met\b/i.test(leak.statusText)) {
        failures.push("The blind game showed a win or loss status before grading closed.");
      }
      if (/\bGoal met\b|\bNot met\b/i.test(leak.liveText)) {
        failures.push("The blind game announced its outcome before grading closed.");
      }
    }

    // Put the game back in a readable mid-run state for the layout evidence.
    await page.evaluate(
      ({ globalName, actionId }) => {
        const api = (globalThis as unknown as Record<string, unknown>)[globalName] as BrowserGameApi;
        api.reset(1);
        if (actionId) {
          const offered = api.legalActions().some((action) => String(action.id ?? "") === actionId);
          if (offered) api.step(actionId);
        }
      },
      { globalName: GAME_HARNESS_GLOBAL, actionId: module.policies.informed[0] ?? "" },
    );
    await page.waitForTimeout(100);

    const desktopShot = await page.screenshot({ type: "png" });
    screenshots.push({ name: "desktop", png: desktopShot });
    const desktopLayout = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      clientWidth: document.documentElement.clientWidth,
    }));
    if (desktopLayout.scrollWidth > desktopLayout.clientWidth + 2) {
      failures.push(`The game is wider than its frame at ${DESKTOP.width}px.`);
    }

    await page.setViewportSize(NARROW);
    await page.waitForTimeout(120);
    failures.push(...(await inspectStageLayout(page, "#game-stage")));
    const narrowShot = await page.screenshot({ type: "png" });
    screenshots.push({ name: "narrow", png: narrowShot });
    const narrowLayout = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      clientWidth: document.documentElement.clientWidth,
    }));
    if (narrowLayout.scrollWidth > narrowLayout.clientWidth + 2) {
      failures.push(`The game scrolls horizontally at ${NARROW.width}px.`);
    }

    const errorsBeforeReducedMotion = consoleErrors.length;
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.waitForTimeout(80);
    const animations = await page.evaluate(() => {
      if (typeof document.getAnimations !== "function") return [];
      return document.getAnimations().map((animation) => {
        const timing =
          animation.effect && typeof (animation.effect as KeyframeEffect).getComputedTiming === "function"
            ? (animation.effect as KeyframeEffect).getComputedTiming()
            : null;
        const duration = timing && typeof timing.duration === "number" ? timing.duration : 0;
        return { duration, playState: animation.playState };
      });
    });
    const longAnimation = animations.find(
      (animation) => animation.playState === "running" && animation.duration > 100,
    );
    if (longAnimation) {
      failures.push(
        `The game kept a ${Math.round(longAnimation.duration)}ms animation running under reduced motion.`,
      );
    }
    if (consoleErrors.length > errorsBeforeReducedMotion) {
      warnings.push("The game logged errors while reduced motion was requested.");
    }

    await context.close();
  } catch (error) {
    failures.push(
      `The game could not be driven in the browser (${error instanceof Error ? error.message.slice(0, 300) : "unknown error"}).`,
    );
  } finally {
    await browser.close().catch(() => undefined);
  }

  if (networkRequests.length > 0) {
    failures.push(`The game requested a network resource (${networkRequests[0]}).`);
  }
  if (consoleErrors.length > 0) {
    failures.push(`The game logged a console error: ${consoleErrors[0]}.`);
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
    ...(runs ? { runs } : {}),
  };
}

function modPolicies(module: GameModule, key: "informed" | "misconception"): string[] {
  return module.policies[key];
}
