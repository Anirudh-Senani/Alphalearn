import { createHash } from "node:crypto";
import { z } from "zod";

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

/** A host-authored substitute that is always showable when forging fails. */
export function fallbackArtifactHtml(brief: InstrumentBrief): string {
  const parameters = brief.parameters
    .map(
      (parameter) =>
        `<li><code>${escape(parameter.label)}</code> ranges from ${parameter.min} to ${parameter.max}${
          parameter.unit ? ` ${escape(parameter.unit)}` : ""
        }.</li>`,
    )
    .join("");

  return `<!doctype html>
<html lang="en">
<head><title>${escape(brief.concept)} — static diagram</title></head>
<body>
  <main>
    <p class="kicker">Static diagram</p>
    <h1>${escape(brief.concept)}</h1>
    <p class="claim">${escape(brief.causalClaim)}</p>
    <div class="diagram" role="img" aria-label="A static schematic of the relationship described below">
      <svg viewBox="0 0 320 120" width="100%" height="120" aria-hidden="true">
        <defs>
          <marker id="arrow" markerWidth="8" markerHeight="8" refX="6" refY="3" orient="auto">
            <path d="M0,0 L6,3 L0,6 z" fill="#d7b56d"></path>
          </marker>
        </defs>
        <rect x="8" y="42" width="86" height="36" rx="6" fill="none" stroke="#2e2d33"></rect>
        <text x="51" y="64" text-anchor="middle" fill="#f7f6f3" font-size="11">parameter</text>
        <line x1="98" y1="60" x2="204" y2="60" stroke="#d7b56d" stroke-width="1.5" marker-end="url(#arrow)"></line>
        <rect x="210" y="42" width="100" height="36" rx="6" fill="none" stroke="#2e2d33"></rect>
        <text x="260" y="64" text-anchor="middle" fill="#f7f6f3" font-size="11">behaviour</text>
      </svg>
    </div>
    <p class="objective">${escape(brief.objective)}</p>
    <ul class="parameters">${parameters}</ul>
    <p class="question">${escape(brief.predictionQuestion)}</p>
    <p class="note">The interactive version could not be verified, so this substitute shows the same relationship without controls. Nothing here is graded.</p>
  </main>
  <style>
    ${ELEMENT_RULE}
    main { max-width: 46rem; margin: 0 auto; padding: 2rem 1.25rem 3rem; }
    .kicker { font: 600 0.65rem/1.4 ui-monospace, monospace; letter-spacing: 0.14em; text-transform: uppercase; color: #a8a6b0; margin: 0; }
    h1 { font-size: 1.5rem; margin: 0.4rem 0 0.75rem; }
    .claim { font-size: 1rem; line-height: 1.6; color: #f7f6f3; }
    .diagram { margin: 1.25rem 0; border: 1px solid #2e2d33; border-radius: 10px; padding: 0.5rem; background: #1f1e23; }
    .objective, .question { font-size: 0.9rem; line-height: 1.6; color: #a8a6b0; }
    .parameters { font-size: 0.85rem; line-height: 1.7; color: #85838e; padding-left: 1.1rem; }
    .note { font-size: 0.8rem; line-height: 1.6; color: #85838e; border-left: 2px solid #2e2d33; padding-left: 0.75rem; }
    code { font-family: ui-monospace, monospace; color: #d7b56d; }
  </style>
</body>
</html>`;
}

function escape(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}
