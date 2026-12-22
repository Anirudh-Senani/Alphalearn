import { createHash } from "node:crypto";

import { auditExplainModule } from "@/lib/artifact/explain-audit";
import { buildExplainHtml } from "@/lib/artifact/explain-shell";
import {
  ExplainModuleSchema,
  type ExplainModule,
} from "@/lib/artifact/explain-spec";
import { auditGameHtml, auditGameModule, auditShellHtml } from "@/lib/artifact/game-audit";
import { buildGameHtml } from "@/lib/artifact/game-shell";
import {
  GameBriefSchema,
  GameModuleSchema,
  type GameBrief,
  type GameModule,
} from "@/lib/artifact/game-spec";
import { InstrumentBriefSchema, hashHtml, type CausalProbe, type InstrumentBrief } from "@/lib/artifact/spec";

export const FORGE_VERSION = "forge-3";
export const MAX_FORGE_ATTEMPTS = 3;

export interface VerificationResult {
  ok: boolean;
  failures: string[];
  warnings: string[];
  runMs: number;
  networkRequests: string[];
  consoleErrors: string[];
}

export interface ForgeAttempt {
  index: number;
  outcome: "verified" | "failed" | "rejected";
  failures: string[];
  runMs: number;
}

interface ForgeOutcomeBase {
  key: string;
  /** Verified outcomes carry a document; failed outcomes carry none. */
  status: "verified" | "failed";
  html: string | null;
  htmlHash: string | null;
  model: string;
  promptVersion: string;
  attempts: ForgeAttempt[];
  verification: VerificationResult | null;
  /** Exact failures from the last attempt when status is failed. */
  failure: string[];
  createdAt: string;
}

export interface ExplainForgeOutcome extends ForgeOutcomeBase {
  kind: "explain";
  brief: InstrumentBrief;
  module: ExplainModule | null;
}

export interface GameForgeOutcome extends ForgeOutcomeBase {
  kind: "game";
  brief: GameBrief;
  module: GameModule | null;
  blind: boolean;
}

export type ForgeOutcome = ExplainForgeOutcome | GameForgeOutcome;

export interface ForgeHooks {
  build(request: {
    brief: InstrumentBrief;
    failures: string[];
    /** The last rejected module or raw payload, so a repair can change it. */
    previous?: unknown;
  }): Promise<ExplainModule>;
  verify(request: {
    html: string;
    module: ExplainModule;
    probes: CausalProbe[];
  }): Promise<VerificationResult>;
}

export interface GameForgeHooks {
  build(request: {
    brief: GameBrief;
    failures: string[];
    /** The last rejected module or raw payload, so a repair can change it. */
    previous?: unknown;
  }): Promise<GameModule>;
  verify(request: {
    html: string;
    module: GameModule;
    blind: boolean;
  }): Promise<VerificationResult>;
}

export interface ForgeInput {
  brief: InstrumentBrief;
  model: string;
  promptVersion: string;
  createdAt: string;
  maxAttempts?: number;
}

export interface GameForgeInput {
  brief: GameBrief;
  model: string;
  promptVersion: string;
  createdAt: string;
  blind?: boolean;
  maxAttempts?: number;
}

/**
 * Forge one explain instrument: build a module, audit it, wrap it in the shared
 * host shell, then drive it in a browser and repair failures. Only a verified
 * host document is returned; there is no static substitute.
 */
export async function forgeArtifact(
  input: ForgeInput,
  hooks: ForgeHooks,
): Promise<ExplainForgeOutcome> {
  const brief = normalizeBrief(input.brief);
  const key = artifactKey(brief, input.model, input.promptVersion);
  const attempts: ForgeAttempt[] = [];
  const cap = Math.max(1, Math.min(input.maxAttempts ?? MAX_FORGE_ATTEMPTS, 5));
  let failures: string[] = [];
  let lastVerification: VerificationResult | null = null;
  let previous: unknown;

  for (let index = 1; index <= cap; index += 1) {
    let rawModule: unknown;
    try {
      rawModule = await hooks.build({ brief, failures, previous });
    } catch (error) {
      failures = [
        `The builder did not return a module (${error instanceof Error ? error.message.slice(0, 300) : "unknown error"}).`,
      ];
      attempts.push({ index, outcome: "failed", failures, runMs: 0 });
      continue;
    }

    const parsed = ExplainModuleSchema.safeParse(rawModule);
    if (!parsed.success) {
      previous = rawModule;
      failures = parsed.error.issues.slice(0, 6).map((issue) => {
        const where = issue.path.length > 0 ? `${issue.path.join(".")}: ` : "";
        return `The explain module did not match the contract (${where}${issue.message}).`;
      });
      attempts.push({ index, outcome: "rejected", failures, runMs: 0 });
      continue;
    }

    const auditFailures = auditExplainModule(parsed.data);
    if (auditFailures.length > 0) {
      previous = parsed.data;
      failures = auditFailures;
      attempts.push({ index, outcome: "rejected", failures, runMs: 0 });
      continue;
    }

    const html = buildExplainHtml(parsed.data, brief, { key });
    const htmlError = auditShellHtml(html);
    if (htmlError) {
      previous = parsed.data;
      failures = [htmlError];
      attempts.push({ index, outcome: "rejected", failures, runMs: 0 });
      continue;
    }

    const verification = await hooks.verify({
      html,
      module: parsed.data,
      probes: brief.probes,
    });
    lastVerification = verification;
    attempts.push({
      index,
      outcome: verification.ok ? "verified" : "failed",
      failures: verification.failures,
      runMs: verification.runMs,
    });

    if (verification.ok) {
      return {
        kind: "explain",
        key,
        status: "verified",
        html,
        htmlHash: hashHtml(html),
        brief,
        model: input.model,
        promptVersion: input.promptVersion,
        attempts,
        verification,
        failure: [],
        createdAt: input.createdAt,
        module: parsed.data,
      };
    }
    previous = parsed.data;
    failures = verification.failures;
  }

  return {
    kind: "explain",
    key,
    status: "failed",
    html: null,
    htmlHash: null,
    brief,
    model: input.model,
    promptVersion: input.promptVersion,
    attempts,
    verification: lastVerification,
    failure: failures,
    createdAt: input.createdAt,
    module: null,
  };
}

/**
 * Forge one decision game: build a module, audit it, wrap it in the host
 * shell, then replay both policies in a browser. Only a verified host
 * document is returned; a failed module never becomes a fallback diagram.
 */
export async function forgeGame(
  input: GameForgeInput,
  hooks: GameForgeHooks,
): Promise<GameForgeOutcome> {
  const brief = GameBriefSchema.parse(input.brief);
  const blind = input.blind === true;
  const key = gameArtifactKey(brief, input.model, input.promptVersion, blind);
  const attempts: ForgeAttempt[] = [];
  const cap = Math.max(1, Math.min(input.maxAttempts ?? MAX_FORGE_ATTEMPTS, 5));
  let failures: string[] = [];
  let lastVerification: VerificationResult | null = null;
  let previous: unknown;

  for (let index = 1; index <= cap; index += 1) {
    let rawModule: unknown;
    try {
      rawModule = await hooks.build({ brief, failures, previous });
    } catch (error) {
      failures = [
        `The game builder did not return a module (${error instanceof Error ? error.message.slice(0, 300) : "unknown error"}).`,
      ];
      attempts.push({ index, outcome: "failed", failures, runMs: 0 });
      continue;
    }

    const parsed = GameModuleSchema.safeParse(rawModule);
    if (!parsed.success) {
      previous = rawModule;
      failures = parsed.error.issues.slice(0, 6).map((issue) => {
        const where = issue.path.length > 0 ? `${issue.path.join(".")}: ` : "";
        return `The game module did not match the contract (${where}${issue.message}).`;
      });
      attempts.push({ index, outcome: "rejected", failures, runMs: 0 });
      continue;
    }

    const auditFailures = auditGameModule(parsed.data);
    if (auditFailures.length > 0) {
      previous = parsed.data;
      failures = auditFailures;
      attempts.push({ index, outcome: "rejected", failures, runMs: 0 });
      continue;
    }

    const html = buildGameHtml(parsed.data, { blind, key });
    const htmlError = auditGameHtml(html);
    if (htmlError) {
      previous = parsed.data;
      failures = [htmlError];
      attempts.push({ index, outcome: "rejected", failures, runMs: 0 });
      continue;
    }

    const verification = await hooks.verify({ html, module: parsed.data, blind });
    lastVerification = verification;
    attempts.push({
      index,
      outcome: verification.ok ? "verified" : "failed",
      failures: verification.failures,
      runMs: verification.runMs,
    });

    if (verification.ok) {
      return {
        kind: "game",
        key,
        status: "verified",
        html,
        htmlHash: hashHtml(html),
        brief,
        model: input.model,
        promptVersion: input.promptVersion,
        attempts,
        verification,
        failure: [],
        createdAt: input.createdAt,
        module: parsed.data,
        blind,
      };
    }
    previous = parsed.data;
    failures = verification.failures;
  }

  return {
    kind: "game",
    key,
    status: "failed",
    html: null,
    htmlHash: null,
    brief,
    model: input.model,
    promptVersion: input.promptVersion,
    attempts,
    verification: lastVerification,
    failure: failures,
    createdAt: input.createdAt,
    module: null,
    blind,
  };
}

/**
 * Reject probes that do not name a real parameter or fall outside its range.
 * A brief with no usable probe cannot be verified, so it is refused here rather
 * than silently shown.
 */
export function normalizeBrief(brief: InstrumentBrief): InstrumentBrief {
  const parsed = InstrumentBriefSchema.parse(brief);
  const byName = new Map(parsed.parameters.map((parameter) => [parameter.name, parameter]));
  if (byName.size !== parsed.parameters.length) {
    throw new Error("The brief reuses a parameter name.");
  }
  for (const parameter of parsed.parameters) {
    if (!Number.isFinite(parameter.min) || !Number.isFinite(parameter.max) || parameter.min >= parameter.max) {
      throw new Error(`The brief's parameter "${parameter.name}" has no usable range.`);
    }
  }

  const probes = parsed.probes
    .map((probe) => {
      const parameter = byName.get(probe.param);
      if (!parameter) return null;
      const clamp = (value: number) => Math.min(parameter.max, Math.max(parameter.min, value));
      const from = clamp(probe.from);
      const to = clamp(probe.to);
      if (from === to) return null;
      return { ...probe, from, to };
    })
    .filter((probe): probe is CausalProbe => probe !== null);

  if (probes.length === 0) {
    throw new Error("The brief has no usable causal probe inside its parameter ranges.");
  }

  return { ...parsed, probes };
}

export function artifactKey(
  brief: InstrumentBrief,
  model: string,
  promptVersion: string,
): string {
  return createHash("sha256")
    .update(
      JSON.stringify({
        forge: FORGE_VERSION,
        kind: "explain",
        brief,
        model,
        promptVersion,
        shell: "explain-shell-1",
      }),
    )
    .digest("hex");
}

export function gameArtifactKey(
  brief: GameBrief,
  model: string,
  promptVersion: string,
  blind = false,
): string {
  return createHash("sha256")
    .update(
      JSON.stringify({
        forge: FORGE_VERSION,
        kind: "game",
        brief,
        model,
        promptVersion,
        shell: "game-shell-1",
        blind,
      }),
    )
    .digest("hex");
}
