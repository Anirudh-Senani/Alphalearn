import { createHash } from "node:crypto";

import {
  fallbackArtifactHtml,
  sanitizeArtifactHtml,
  type CausalProbe,
  type InstrumentBrief,
} from "@/lib/artifact/spec";

export const FORGE_VERSION = "forge-1";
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

export interface ForgeOutcome {
  key: string;
  status: "verified" | "fallback";
  html: string;
  htmlHash: string;
  brief: InstrumentBrief;
  model: string;
  promptVersion: string;
  attempts: ForgeAttempt[];
  verification: VerificationResult | null;
  createdAt: string;
}

export interface ForgeHooks {
  build(request: { brief: InstrumentBrief; failures: string[] }): Promise<string>;
  verify(request: { html: string; probes: CausalProbe[] }): Promise<VerificationResult>;
}

export interface ForgeInput {
  brief: InstrumentBrief;
  model: string;
  promptVersion: string;
  createdAt: string;
  maxAttempts?: number;
}

/**
 * Forge one instrument: build, sanitize, drive, repair.
 *
 * The builder is untrusted. Every document is sanitized by the host before it
 * is verified, failures are handed back verbatim, and an unverified document is
 * replaced by the host's static fallback. Nothing reaches the learner unproven.
 */
export async function forgeArtifact(
  input: ForgeInput,
  hooks: ForgeHooks,
): Promise<ForgeOutcome> {
  const brief = normalizeBrief(input.brief);
  const key = artifactKey(brief, input.model, input.promptVersion);
  const attempts: ForgeAttempt[] = [];
  const cap = Math.max(1, Math.min(input.maxAttempts ?? MAX_FORGE_ATTEMPTS, 5));
  let failures: string[] = [];
  let lastVerification: VerificationResult | null = null;

  for (let index = 1; index <= cap; index += 1) {
    let html: string;
    try {
      html = await hooks.build({ brief, failures });
    } catch (error) {
      failures = [
        `The builder did not return a document (${error instanceof Error ? error.message.slice(0, 300) : "unknown error"}).`,
      ];
      attempts.push({ index, outcome: "failed", failures, runMs: 0 });
      continue;
    }

    const sanitized = sanitizeArtifactHtml(html);
    if ("error" in sanitized) {
      failures = [sanitized.error];
      attempts.push({ index, outcome: "rejected", failures, runMs: 0 });
      continue;
    }

    const verification = await hooks.verify({ html: sanitized.html, probes: brief.probes });
    lastVerification = verification;
    attempts.push({
      index,
      outcome: verification.ok ? "verified" : "failed",
      failures: verification.failures,
      runMs: verification.runMs,
    });

    if (verification.ok) {
      return {
        key,
        status: "verified",
        html: sanitized.html,
        htmlHash: sanitized.hash,
        brief,
        model: input.model,
        promptVersion: input.promptVersion,
        attempts,
        verification,
        createdAt: input.createdAt,
      };
    }
    failures = verification.failures;
  }

  const fallback = sanitizeArtifactHtml(fallbackArtifactHtml(brief));
  if ("error" in fallback) {
    throw new Error(`The fallback artifact was rejected: ${fallback.error}`);
  }

  return {
    key,
    status: "fallback",
    html: fallback.html,
    htmlHash: fallback.hash,
    brief,
    model: input.model,
    promptVersion: input.promptVersion,
    attempts,
    verification: lastVerification,
    createdAt: input.createdAt,
  };
}

/**
 * Reject probes that do not name a real parameter or fall outside its range.
 * A brief with no usable probe cannot be verified, so it is refused here rather
 * than silently shown.
 */
export function normalizeBrief(brief: InstrumentBrief): InstrumentBrief {
  const byName = new Map(brief.parameters.map((parameter) => [parameter.name, parameter]));
  if (byName.size !== brief.parameters.length) {
    throw new Error("The brief reuses a parameter name.");
  }
  for (const parameter of brief.parameters) {
    if (!Number.isFinite(parameter.min) || !Number.isFinite(parameter.max) || parameter.min >= parameter.max) {
      throw new Error(`The brief's parameter "${parameter.name}" has no usable range.`);
    }
  }

  const probes = brief.probes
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
    throw new Error("The brief named no parameter the verifier can drive.");
  }

  return { ...brief, probes };
}

/** Stable identity for a cached forge: the same brief, model and prompt reuse one result. */
export function artifactKey(
  brief: InstrumentBrief,
  model: string,
  promptVersion: string,
): string {
  const canonical = stableStringify({
    forge: FORGE_VERSION,
    prompt: promptVersion,
    model,
    brief,
  });
  return createHash("sha256").update(canonical, "utf8").digest("hex");
}

function stableStringify(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(",")}]`;
  const entries = Object.keys(value as Record<string, unknown>)
    .sort()
    .map((key) => `${JSON.stringify(key)}:${stableStringify((value as Record<string, unknown>)[key])}`);
  return `{${entries.join(",")}}`;
}
