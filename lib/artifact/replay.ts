import "server-only";

import vm from "node:vm";

import type {
  GameModule,
  GameOutcome,
  GameTraceEntry,
} from "@/lib/artifact/game-spec";

export interface GameReplaySuccess {
  ok: true;
  outcome: GameOutcome;
  trace: GameTraceEntry[];
  progress: number;
  phase: string;
}

export interface GameReplayFailure {
  ok: false;
  error: string;
}

export type GameReplayResult = GameReplaySuccess | GameReplayFailure;

interface RulesApi {
  init(seed: number): unknown;
  actions(state: unknown): Array<{ id?: unknown; label?: unknown; detail?: unknown }>;
  apply(state: unknown, actionId: string): unknown;
  status(state: unknown): unknown;
  tags?(state: unknown, actionId: string): unknown;
  progress?(state: unknown): unknown;
  phase?(state: unknown): unknown;
}

function clone<T>(value: T): T {
  return value === undefined || value === null ? value : (JSON.parse(JSON.stringify(value)) as T);
}

function plainState(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function loadRules(module: GameModule): RulesApi {
  const sandbox = Object.create(null) as Record<string, unknown>;
  const context = vm.createContext(sandbox, {
    codeGeneration: { strings: false, wasm: false },
  });
  const rules = vm.runInContext(`"use strict"; (${module.rules})`, context, {
    timeout: 200,
  }) as Partial<RulesApi>;
  if (!rules || typeof rules !== "object") throw new Error("The rules expression is not an object.");
  for (const name of ["init", "actions", "apply", "status"] as const) {
    if (typeof rules[name] !== "function") throw new Error(`rules.${name} is missing.`);
  }
  return rules as RulesApi;
}

function cleanActions(state: unknown, rules: RulesApi): Array<{ id: string; label: string }> {
  const raw = rules.actions(clone(state));
  if (!Array.isArray(raw)) throw new Error("rules.actions did not return an array.");
  return raw.slice(0, 6).map((entry) => {
    const id = String(entry?.id ?? "").trim().slice(0, 80);
    if (!id) throw new Error("rules.actions returned an action without an id.");
    const label = String(entry?.label ?? id).trim().slice(0, 160) || id;
    return { id, label };
  });
}

function readTags(state: unknown, actionId: string, rules: RulesApi): string[] {
  if (typeof rules.tags !== "function") return [];
  const raw = rules.tags(clone(state), actionId);
  if (!Array.isArray(raw)) return [];
  return raw.slice(0, 12).map((tag) => String(tag).trim().slice(0, 40));
}

function readStatus(state: unknown, rules: RulesApi): GameOutcome {
  const value = rules.status(clone(state));
  if (value !== "playing" && value !== "won" && value !== "lost") {
    throw new Error("rules.status returned an unknown value.");
  }
  return value;
}

function readNumber(value: unknown, fallback: number): number {
  const number = Number(value);
  return Number.isFinite(number) ? Math.max(0, Math.min(1, number)) : fallback;
}

/**
 * Replay a learner's action sequence against the stored, verified game module.
 * The host never trusts the frame: the canonical trace, tags and outcome come
 * from the pure rules, executed in a locked-down context with no host globals.
 */
export function replayGame(
  module: GameModule,
  seed: number,
  actionIds: string[],
): GameReplayResult {
  try {
    if (!Number.isFinite(seed) || seed < 0) return { ok: false, error: "The seed is invalid." };
    const actions = actionIds.slice(0, 12);
    for (const action of actions) {
      if (typeof action !== "string" || action.trim() === "" || action.length > 80) {
        return { ok: false, error: "The trace contains an invalid action id." };
      }
    }
    const rules = loadRules(module);
    let state = clone(rules.init(Math.floor(seed)));
    if (!plainState(state)) return { ok: false, error: "rules.init did not return a plain state." };
    const trace: GameTraceEntry[] = [];
    let outcome = readStatus(state, rules);

    for (let index = 0; index < actions.length; index += 1) {
      if (outcome !== "playing") {
        return { ok: false, error: `The game ended before decision ${index + 1}.` };
      }
      const legal = cleanActions(state, rules);
      const chosen = legal.find((action) => action.id === actions[index]);
      if (!chosen) {
        return { ok: false, error: `Action "${actions[index]}" was not offered at decision ${index + 1}.` };
      }
      const tags = readTags(state, chosen.id, rules);
      const working = clone(state);
      const next = rules.apply(working, chosen.id);
      state = clone(next === undefined ? working : next);
      if (!plainState(state)) return { ok: false, error: "rules.apply did not return a plain state." };
      trace.push({ turn: index + 1, id: chosen.id, label: chosen.label, tags });
      outcome = readStatus(state, rules);
    }

    const progress =
      typeof rules.progress === "function"
        ? readNumber(rules.progress(clone(state)), outcome === "won" ? 1 : Math.min(1, trace.length / 4))
        : outcome === "won"
          ? 1
          : Math.min(1, trace.length / 4);
    const phase =
      typeof rules.phase === "function"
        ? String(rules.phase(clone(state)) ?? "all").slice(0, 40) || "all"
        : "all";
    return { ok: true, outcome, trace, progress, phase };
  } catch (error) {
    const message =
      error && typeof error === "object" && "message" in error && typeof error.message === "string"
        ? error.message
        : typeof error === "string"
          ? error
          : "The game rules failed.";
    return {
      ok: false,
      error: message.slice(0, 300),
    };
  }
}

/** Replay one named policy (used for the same-seed informed counterfactual). */
export function replayPolicy(
  module: GameModule,
  seed: number,
  policy: "informed" | "misconception",
): GameReplayResult {
  return replayGame(module, seed, module.policies[policy]);
}
