import { createHash } from "node:crypto";
import { z } from "zod";

export {
  ArtifactKindSchema,
  GameBriefSchema,
  GameModuleSchema,
  GameProposalSchema,
  type ArtifactKind,
  type GameBrief,
  type GameModule,
  type GameProposal,
} from "@/lib/artifact/game-spec";

/**
 * The contract between the host, the builder model and the verification probe.
 *
 * Widgets are untrusted: they run in an opaque-origin iframe and are never
 * responsible for grading. This API only lets the host drive them.
 */
export const HARNESS_GLOBAL = "__alphalearn";
export const HARNESS_METHODS = ["reset", "setParam", "step", "getState"] as const;

export const ProbeDirectionSchema = z.enum(["increases", "decreases", "changes"]);

export const CausalProbeSchema = z.object({
  param: z.string().trim().min(1).max(80),
  from: z.number().finite(),
  to: z.number().finite(),
  /** A key in the object returned by getState(). */
  key: z.string().trim().min(1).max(80),
  direction: ProbeDirectionSchema,
});

export type CausalProbe = z.infer<typeof CausalProbeSchema>;

export const InstrumentBriefSchema = z.object({
  concept: z.string().trim().min(1).max(200),
  objective: z.string().trim().min(1).max(600),
  causalClaim: z.string().trim().min(1).max(800),
  parameters: z
    .array(
      z.object({
        name: z.string().trim().min(1).max(40),
        label: z.string().trim().min(1).max(120),
        min: z.number().finite(),
        max: z.number().finite(),
        step: z.number().positive().max(100),
        unit: z.string().trim().max(20).optional(),
      }),
    )
    .min(1)
    .max(3),
  predictionQuestion: z.string().trim().min(1).max(500),
  misconception: z.string().trim().min(1).max(500),
  successCriteria: z.array(z.string().trim().min(1).max(400)).min(1).max(4),
  probes: z.array(CausalProbeSchema).min(1).max(3),
});

export type InstrumentBrief = z.infer<typeof InstrumentBriefSchema>;

export const ArtifactBuildSchema = z.object({
  html: z.string().min(200).max(300_000),
});

export type ArtifactBuild = z.infer<typeof ArtifactBuildSchema>;

export interface SanitizedArtifact {
  html: string;
  hash: string;
}

const CSP = [
  "default-src 'none'",
  "script-src 'unsafe-inline'",
  "style-src 'unsafe-inline'",
  "img-src data:",
  "font-src data:",
  "media-src data:",
  "connect-src 'none'",
  "frame-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
].join("; ");

const ELEMENT_RULE = `\n    html, body { margin: 0; background: #121117; color: #f7f6f3; font-family: ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif; }\n    * { box-sizing: border-box; }\n  `;

/**
 * Prepare a generated document for both the verifier and the sandboxed frame.
 *
 * Rejects anything that would reach the network. The host, not the model,
 * supplies the content-security policy and the base typography.
 */
export function sanitizeArtifactHtml(html: string): SanitizedArtifact | { error: string } {
  const trimmed = html.trim();
  if (trimmed.length < 200) return { error: "The document was too short to be a usable artifact." };
  if (trimmed.length > 300_000) return { error: "The document was too large to sandbox." };

  const external = trimmed.match(/\bhttps?:\/\/[^\s"'<>)]+/i);
  if (external) {
    return { error: `The document referenced an external resource (${external[0].slice(0, 80)}).` };
  }
  if (/<script[^>]+src\s*=/i.test(trimmed)) {
    return { error: "The document loaded an external script." };
  }
  if (/@import\s+url/i.test(trimmed)) {
    return { error: "The document imported an external stylesheet." };
  }
  if (/\b(fetch|XMLHttpRequest|WebSocket|EventSource)\s*\(/.test(trimmed)) {
    return { error: "The document tried to use the network." };
  }

  const policy = `<meta http-equiv="Content-Security-Policy" content="${CSP}">`;
  const style = `<style data-alphalearn>${ELEMENT_RULE}</style>`;
  const injection = `${policy}\n${style}`;

  let output: string;
  if (/<head[^>]*>/i.test(trimmed)) {
    output = trimmed.replace(/<head[^>]*>/i, (match) => `${match}\n${injection}`);
  } else if (/<html[^>]*>/i.test(trimmed)) {
    output = trimmed.replace(/<html[^>]*>/i, (match) => `${match}\n<head>${injection}</head>`);
  } else {
    output = `<!doctype html><html><head>${injection}</head><body>${trimmed}</body></html>`;
  }

  return { html: output, hash: hashHtml(output) };
}

export function hashHtml(html: string): string {
  return createHash("sha256").update(html, "utf8").digest("hex");
}
