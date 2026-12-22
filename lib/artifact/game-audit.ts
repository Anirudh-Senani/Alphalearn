import type { GameModule } from "@/lib/artifact/game-spec";
import { hasLayoutRole } from "@/lib/artifact/explain-audit";

const SVG_NAMESPACE = "http://www.w3.org/2000/svg";

const SHARED_FORBIDDEN: Array<{ pattern: RegExp; message: string }> = [
  { pattern: /\bMath\s*\.\s*random\b/, message: "uses Math.random" },
  { pattern: /\b(?:new\s+)?Date\b/, message: "uses Date" },
  { pattern: /\bperformance\s*\.\s*now\b/, message: "uses performance.now" },
  {
    pattern: /\b(setTimeout|setInterval|setImmediate|requestAnimationFrame|cancelAnimationFrame)\b/,
    message: "uses a timer or animation frame",
  },
  {
    pattern: /\b(fetch|XMLHttpRequest|WebSocket|EventSource|sendBeacon|importScripts)\b/,
    message: "uses network APIs",
  },
  { pattern: /\bimport\s*\(/, message: "uses dynamic import()" },
  { pattern: /\bnew\s+Function\b/, message: "uses dynamic code evaluation" },
  { pattern: /\beval\s*\(/, message: "uses dynamic code evaluation" },
  { pattern: /\bWebAssembly\b/, message: "uses dynamic code evaluation" },
  {
    pattern: /\b(localStorage|sessionStorage|indexedDB|document\s*\.\s*cookie|caches)\b/,
    message: "uses browser storage",
  },
  { pattern: /\bconsole\s*\./, message: "writes to the console" },
  {
    pattern: /<\/?script\b|<\/?link\b|<\/?iframe\b|<\/?object\b|<\/?embed\b|<\/?base\b|<\/?meta\b/i,
    message: "embeds an HTML document tag",
  },
  {
    pattern: /<\s*(?:img|image|video|audio|source|track|foreignObject)\b/i,
    message: "embeds external media",
  },
  { pattern: /@import\b/i, message: "imports external CSS" },
  { pattern: /\bjavascript\s*:/i, message: "uses a javascript: URL" },
  { pattern: /\bpostMessage\b/, message: "calls postMessage itself" },
  { pattern: /\b(process|require|module|exports)\b/, message: "uses Node APIs" },
  { pattern: /\baddEventListener\s*\(/, message: "attaches event listeners; the host owns input" },
  { pattern: /\bon(?:click|dblclick|load|error|input|change|submit|keydown|keyup|keypress|pointer\w+|mouse\w+|touch\w+)\s*=/i, message: "adds an inline event handler" },
];

const RULES_FORBIDDEN: Array<{ pattern: RegExp; message: string }> = [
  {
    pattern: /\b(document|window|globalThis|self|navigator|localStorage|sessionStorage|indexedDB)\b/,
    message: "touches the browser or host environment",
  },
];

const RENDER_FORBIDDEN: Array<{ pattern: RegExp; message: string }> = [
  {
    pattern: /\b(window|globalThis|navigator|opener|frameElement)\b/,
    message: "touches the browser or host environment",
  },
  {
    pattern: /\b(?:window|globalThis)\s*\.\s*(?:parent|top|opener|frameElement)\b/,
    message: "reaches the parent frame",
  },
  {
    pattern: /\b(?:location|history)\s*\.\s*(?:href|assign|replace|reload|back|forward|go|pushState|replaceState)\b/,
    message: "navigates the frame",
  },
  {
    pattern: /\blocation\s*=(?!=)/,
    message: "navigates the frame",
  },
  {
    pattern:
      /\bdocument\s*\.\s*(?:cookie|location|domain|defaultView|write|writeln|getElementById|querySelector|querySelectorAll|getElementsBy\w+|body|head|documentElement|forms|scripts|styleSheets)\b/,
    message: "reaches the host shell outside the stage",
  },
  { pattern: /\b__alphalearn(?:Game)?\b/, message: "reaches for the kernel or host API" },
  {
    pattern: /<(?:button|input|select|textarea)\b|contenteditable/i,
    message: "adds its own controls; the host owns the action bar",
  },
  {
    pattern: /createElement\s*\(\s*["'`](?:button|input|select|textarea)["'`]/i,
    message: "creates its own controls; the host owns the action bar",
  },
  {
    pattern:
      /createElement(?:NS)?\s*\([^)]*["'`](?:script|style|iframe|object|embed|link|meta|base|form|button|input|select|textarea|img|image|video|audio|source|track|foreignObject)["'`]/i,
    message: "creates an active, form or external media element",
  },
];

function stripJsComments(source: string): string {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, " ")
    .replace(/(^|[^:"'`])\/\/[^\n]*/g, "$1");
}

function findExternalUrl(source: string): string | null {
  const scrubbed = source.replaceAll(SVG_NAMESPACE, "");
  const direct = /\bhttps?:\/\/[^\s"'`<>)]+/i.exec(scrubbed);
  if (direct) return direct[0];
  const protocolRelative = /(?:src|href)\s*=\s*["']?\/\/[^\s"'<>]+/i.exec(scrubbed);
  if (protocolRelative) return protocolRelative[0];
  return null;
}

function scan(
  failures: string[],
  field: string,
  source: string,
  rules: Array<{ pattern: RegExp; message: string }>,
): void {
  for (const rule of rules) {
    if (rule.pattern.test(source)) {
      failures.push(`${field} ${rule.message}.`);
    }
  }
}

function compilesAsExpression(source: string): string | null {
  try {
    // Compile only; this never runs the model's code.
    new Function(`"use strict"; return (${source});`);
    return null;
  } catch (error) {
    return error instanceof Error ? error.message.slice(0, 160) : "unknown syntax error";
  }
}

/**
 * Audit the model-authored parts of a game before the host shell wraps them.
 * Security and determinism checks live here so a bad module never reaches a
 * browser or a learner.
 */
export function auditGameModule(module: GameModule): string[] {
  const failures: string[] = [];
  const knowledgeIds = new Set<string>();
  for (const rule of module.knowledge) {
    if (knowledgeIds.has(rule.id)) {
      failures.push(`Knowledge id "${rule.id}" is used twice.`);
    }
    knowledgeIds.add(rule.id);
    const external = findExternalUrl(`${rule.statement} ${rule.source ?? ""}`);
    if (external) failures.push(`Knowledge ${rule.id} references an external URL (${external.slice(0, 60)}).`);
  }

  for (const [name, value] of Object.entries(module.copy)) {
    const external = findExternalUrl(value);
    if (external) failures.push(`Copy field "${name}" references an external URL (${external.slice(0, 60)}).`);
    if (/<[a-z!/]/i.test(value)) failures.push(`Copy field "${name}" contains HTML markup.`);
  }

  const rulesSource = stripJsComments(module.rules);
  const renderSource = stripJsComments(module.render);

  for (const [field, raw, scrubbed] of [
    ["rules", module.rules, rulesSource],
    ["render", module.render, renderSource],
  ] as const) {
    if (/<\/script/i.test(raw)) failures.push(`${field} contains a closing script tag.`);
    const external = findExternalUrl(raw);
    if (external) failures.push(`${field} references an external URL (${external.slice(0, 60)}).`);
    scan(failures, field, scrubbed, SHARED_FORBIDDEN);

    const syntax = compilesAsExpression(raw);
    if (syntax) failures.push(`${field} is not a valid JS expression (${syntax}).`);
  }

  scan(failures, "rules", rulesSource, RULES_FORBIDDEN);
  scan(failures, "render", renderSource, RENDER_FORBIDDEN);
  if (/\bdocument\b/.test(rulesSource)) {
    failures.push("rules touches document; rules must be pure and state-only.");
  }
  if (!hasLayoutRole(renderSource, "scene") || !hasLayoutRole(renderSource, "readouts")) {
    failures.push(
      'render must label its scene and readout bands with data-alphalearn-role="scene" and data-alphalearn-role="readouts".',
    );
  }

  return [...new Set(failures)];
}

/**
 * Final check on the host-assembled document. The namespace literal is allowed
 * because it is not a request; every other external reference is refused.
 */
export function auditGameHtml(html: string): string | null {
  return auditShellHtml(html);
}

/** Generic audit for any host-assembled artifact document. */
export function auditShellHtml(html: string): string | null {
  if (html.length < 300) return "The game document was too short to be usable.";
  if (html.length > 300_000) return "The game document was too large to sandbox.";
  if (!html.includes("Content-Security-Policy")) {
    return "The host shell was missing its content security policy.";
  }
  const external = findExternalUrl(html);
  if (external) return `The game document referenced an external resource (${external.slice(0, 80)}).`;
  if (/<script[^>]+\bsrc\s*=/i.test(html)) return "The game document loaded an external script.";
  if (/@import\s+url/i.test(html)) return "The game document imported an external stylesheet.";
  if (/\b(fetch|XMLHttpRequest|WebSocket|EventSource)\s*\(/.test(html)) {
    return "The game document tried to use the network.";
  }
  return null;
}
