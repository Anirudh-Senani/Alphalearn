import { EXPLAIN_HARNESS_GLOBAL, type ExplainModule } from "@/lib/artifact/explain-spec";
import type { InstrumentBrief } from "@/lib/artifact/spec";

export const EXPLAIN_SHELL_VERSION = "explain-shell-1";

export interface ExplainShellOptions {
  /** Stable identity stored alongside the document for cache inspection. */
  key?: string;
}

export const EXPLAIN_CSP = [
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

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function safeJson(value: unknown): string {
  return JSON.stringify(value)
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
}

const HOST_CSS = `
:root {
  color-scheme: dark;
  --bg: #121117;
  --surface: #1f1e23;
  --surface-strong: #2e2d33;
  --ink: #f7f6f3;
  --ink-muted: #a8a6b0;
  --ink-faint: #85838e;
  --accent: #d7b56d;
  --success: #52b788;
  --warning: #e3aa5f;
  --danger: #e37b76;
  --border: rgba(255, 255, 255, 0.08);
  --border-strong: rgba(255, 255, 255, 0.16);
  --radius: 10px;
  --font-body: Inter, ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif;
  --font-mono: "Geist Mono", "SFMono-Regular", ui-monospace, Menlo, Consolas, monospace;
}
* { box-sizing: border-box; }
html, body {
  margin: 0;
  background: var(--bg);
  color: var(--ink);
  font-family: var(--font-body);
  font-size: 16px;
  line-height: 1.5;
  -webkit-font-smoothing: antialiased;
}
button, input { font: inherit; }
.game-shell { width: 100%; max-width: 62rem; margin: 0 auto; padding: 0.875rem; }
.game-card {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
  min-width: 0;
  padding: 1rem;
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: 14px;
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.03);
}
.kicker {
  margin: 0;
  font-family: var(--font-mono);
  font-size: 0.625rem;
  font-weight: 600;
  letter-spacing: 0.12em;
  text-transform: uppercase;
  color: var(--ink-faint);
}
.game-head { display: flex; flex-direction: column; gap: 0.4rem; min-width: 0; }
.title {
  margin: 0;
  font-size: clamp(1.15rem, 1.2vw + 0.85rem, 1.5rem);
  font-weight: 600;
  letter-spacing: -0.025em;
  line-height: 1.2;
  color: var(--ink);
  overflow-wrap: anywhere;
}
.subtitle { margin: 0; max-width: 46rem; font-size: 0.875rem; line-height: 1.5; color: var(--ink-muted); overflow-wrap: anywhere; }
.hud { display: flex; flex-wrap: wrap; align-items: center; gap: 0.4rem; margin-top: 0.15rem; }
.pill {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  padding: 0.2rem 0.55rem;
  border: 1px solid var(--border-strong);
  border-radius: 999px;
  background: rgba(18, 17, 23, 0.45);
  font-family: var(--font-mono);
  font-size: 0.625rem;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--ink-muted);
}
.pill[data-state="won"] { color: var(--success); border-color: rgba(82, 183, 136, 0.4); }
.pill[data-state="lost"] { color: var(--warning); border-color: rgba(227, 170, 95, 0.4); }
.pill[data-state="playing"], .pill[data-state="ready"] { color: var(--accent); border-color: rgba(215, 181, 109, 0.35); }
.pill:focus { outline: 2px solid var(--accent); outline-offset: 2px; }
.goal {
  margin: 0;
  padding: 0.55rem 0.7rem;
  border-left: 2px solid rgba(215, 181, 109, 0.55);
  background: rgba(18, 17, 23, 0.35);
  border-radius: 0 8px 8px 0;
  font-size: 0.8125rem;
  line-height: 1.5;
  color: var(--ink-muted);
  overflow-wrap: anywhere;
}
.goal strong { color: var(--ink); font-weight: 600; }
.stage-wrap {
  min-width: 0;
  padding: 0.65rem;
  border: 1px solid var(--border);
  border-radius: var(--radius);
  background: var(--bg);
}
.stage {
  width: 100%;
  min-width: 0;
  min-height: 13.5rem;
  color: var(--ink);
  overflow: hidden;
}
.stage svg, .stage canvas { max-width: 100%; height: auto; display: block; }
.stage img { max-width: 100%; height: auto; }
.live {
  margin: 0;
  min-height: 1.25rem;
  font-size: 0.8125rem;
  line-height: 1.5;
  color: var(--ink-muted);
  overflow-wrap: anywhere;
}
.reset {
  align-self: center;
  padding: 0.55rem 0.8rem;
  border: 1px solid var(--border);
  border-radius: 8px;
  background: transparent;
  color: var(--ink-muted);
  font-size: 0.8125rem;
  cursor: pointer;
}
.reset:hover { border-color: var(--border-strong); color: var(--ink); }
.reset.primary {
  border-color: rgba(215, 181, 109, 0.45);
  background: rgba(215, 181, 109, 0.12);
  color: var(--ink);
}
.reset:focus-visible, input[type="range"]:focus-visible, details summary:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 2px;
}
.foot {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  justify-content: space-between;
  gap: 0.35rem 1rem;
  border-top: 1px solid var(--border);
  padding-top: 0.55rem;
  font-size: 0.75rem;
  color: var(--ink-faint);
}
.foot details { min-width: 0; }
.foot summary { cursor: pointer; color: var(--ink-muted); font-family: var(--font-mono); font-size: 0.625rem; letter-spacing: 0.08em; text-transform: uppercase; }
.foot p { margin: 0.35rem 0 0; max-width: 44rem; line-height: 1.5; color: var(--ink-muted); overflow-wrap: anywhere; }
.offline { font-family: var(--font-mono); font-size: 0.5625rem; letter-spacing: 0.08em; text-transform: uppercase; }
[hidden] { display: none !important; }

.explain-workspace {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 0.8rem;
  min-width: 0;
}
.explain-stage-col, .explain-side {
  display: flex;
  flex-direction: column;
  gap: 0.7rem;
  min-width: 0;
}
.side-panel {
  display: flex;
  flex-direction: column;
  gap: 0.7rem;
  min-width: 0;
  padding: 0.75rem;
  border: 1px solid var(--border);
  border-radius: var(--radius);
  background: rgba(18, 17, 23, 0.35);
}
.controls { display: flex; flex-direction: column; gap: 0.7rem; min-width: 0; }
.control { display: flex; flex-direction: column; gap: 0.3rem; min-width: 0; }
.control-head { display: flex; align-items: baseline; justify-content: space-between; gap: 0.5rem; min-width: 0; }
.control label { font-size: 0.8125rem; color: var(--ink); overflow-wrap: anywhere; }
.control output {
  font-family: var(--font-mono);
  font-size: 0.75rem;
  color: var(--accent);
  white-space: nowrap;
}
.control input[type="range"] {
  width: 100%;
  min-width: 0;
  accent-color: var(--accent);
  cursor: pointer;
}
.button-row { display: flex; flex-wrap: wrap; gap: 0.5rem; align-items: stretch; }
.button-row .reset { flex: 1 1 7rem; align-self: stretch; }
.readout-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(7rem, 1fr));
  gap: 0.5rem;
  min-width: 0;
}
.tile {
  display: flex;
  flex-direction: column;
  gap: 0.15rem;
  min-width: 0;
  padding: 0.55rem 0.65rem;
  border: 1px solid var(--border);
  border-radius: 8px;
  background: var(--surface-strong);
}
.tile-label {
  font-family: var(--font-mono);
  font-size: 0.5625rem;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--ink-faint);
  overflow-wrap: anywhere;
}
.tile-value {
  font-family: var(--font-mono);
  font-size: 1.05rem;
  font-variant-numeric: tabular-nums;
  line-height: 1.25;
  color: var(--ink);
  overflow-wrap: anywhere;
}
.tile-value small { font-size: 0.6875rem; color: var(--ink-muted); margin-left: 0.2rem; }
.section-card {
  display: flex;
  flex-direction: column;
  gap: 0.45rem;
  min-width: 0;
  padding: 0.75rem 0.85rem;
  border: 1px solid var(--border);
  border-radius: var(--radius);
  background: rgba(18, 17, 23, 0.25);
}
.section-card p { margin: 0; }
.prediction-q { font-size: 0.875rem; color: var(--ink); overflow-wrap: anywhere; }
.prediction-a {
  padding-top: 0.45rem;
  border-top: 1px solid var(--border);
  font-size: 0.8125rem;
  color: var(--ink-muted);
  overflow-wrap: anywhere;
}
.relation-steps { margin: 0; padding-left: 1.1rem; display: flex; flex-direction: column; gap: 0.35rem; }
.relation-steps li { padding-left: 0.25rem; font-size: 0.8125rem; line-height: 1.5; color: var(--ink-muted); overflow-wrap: anywhere; }
.relation-steps li::marker { color: var(--accent); font-family: var(--font-mono); font-size: 0.6875rem; }
.notice { margin: 0; font-size: 0.8125rem; line-height: 1.55; color: var(--ink-muted); overflow-wrap: anywhere; }

@media (min-width: 720px) {
  .game-shell { padding: 1.1rem; }
  .game-card { padding: 1.15rem 1.35rem 1rem; gap: 0.8rem; }
  .explain-workspace { grid-template-columns: minmax(0, 1.65fr) minmax(14rem, 0.85fr); align-items: start; }
}
@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after {
    animation-duration: 0.001ms !important;
    animation-iteration-count: 1 !important;
    transition-duration: 0.001ms !important;
    scroll-behavior: auto !important;
  }
}
`.trim();

const HOST_RUNTIME = String.raw`
var RULES = (function () { "use strict"; return (__RULES__); })();
var RENDER = (__RENDER__);
var META = __META__;
var PARAMS = __PARAMS__;

var stage = document.getElementById("explain-stage");
var statusEl = document.getElementById("explain-status");
var stepEl = document.getElementById("explain-step");
var liveEl = document.getElementById("explain-live");
var predictionEl = document.getElementById("explain-prediction-result");
var readoutsEl = document.getElementById("explain-readouts");
var stepBtn = document.getElementById("explain-step-btn");
var resetBtn = document.getElementById("explain-reset-btn");

var state = null;
var values = {};
var steps = 0;
var changed = false;
var lastAction = "reset";

function clone(value) {
  return value === undefined || value === null ? value : JSON.parse(JSON.stringify(value));
}
function fail(message) {
  throw new Error(message);
}
function checkState(candidate) {
  if (!candidate || typeof candidate !== "object" || Array.isArray(candidate)) {
    fail("rules produced a state that is not a plain object");
  }
  var serialised;
  try { serialised = JSON.stringify(candidate); }
  catch (error) { fail("rules state is not JSON-serialisable"); }
  if (typeof serialised !== "string") fail("rules state is not JSON-serialisable");
  if (serialised.length > 120000) fail("rules state is too large");
  return candidate;
}
function clampParam(name, value) {
  var spec = PARAMS[name];
  if (!spec) return null;
  var numeric = Number(value);
  if (!Number.isFinite(numeric)) numeric = spec.initial;
  numeric = Math.max(spec.min, Math.min(spec.max, numeric));
  return numeric;
}
function initialValues() {
  var out = {};
  for (var name in PARAMS) {
    if (Object.prototype.hasOwnProperty.call(PARAMS, name)) out[name] = PARAMS[name].initial;
  }
  return out;
}
function syncControls() {
  for (var name in values) {
    if (!Object.prototype.hasOwnProperty.call(values, name)) continue;
    var input = document.getElementById("param-" + name);
    var output = document.getElementById("param-value-" + name);
    var spec = PARAMS[name];
    if (input) input.value = String(values[name]);
    if (output) {
      var text = formatNumber(values[name]);
      output.textContent = spec && spec.unit ? text + " " + spec.unit : text;
    }
  }
}
function getPublicState() {
  if (typeof RULES.getState !== "function") fail("rules.getState is missing");
  var raw = RULES.getState(clone(state));
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return {};
  }
  try { return JSON.parse(JSON.stringify(raw)); }
  catch (error) { return {}; }
}
function formatNumber(value) {
  var numeric = Number(value);
  if (!Number.isFinite(numeric)) return String(value);
  if (Number.isInteger(numeric)) return String(numeric);
  return String(Number(numeric.toFixed(3)));
}
function updateReadouts(publicState) {
  for (var index = 0; index < META.readouts.length; index++) {
    var readout = META.readouts[index];
    var tile = document.getElementById("readout-" + readout.key);
    if (!tile) continue;
    var value = publicState[readout.key];
    var text = "—";
    if (typeof value === "number") text = formatNumber(value);
    else if (typeof value === "string") text = value;
    else if (typeof value === "boolean") text = value ? "yes" : "no";
    tile.textContent = text;
  }
}
function describeState() {
  if (typeof RULES.describe !== "function") return "";
  var text = RULES.describe(clone(state));
  return typeof text === "string" ? text.slice(0, 300) : "";
}
function draw() {
  var publicState = getPublicState();
  stage.replaceChildren();
  RENDER(stage, clone(state), {
    steps: steps,
    parameters: clone(values),
    lastAction: lastAction
  });
  updateReadouts(publicState);
  statusEl.textContent = changed ? (lastAction === "step" ? "Stepped" : "Adjusted") : "Ready";
  statusEl.setAttribute("data-state", changed ? "playing" : "ready");
  stepEl.textContent = "Step " + steps;
  var live = describeState();
  liveEl.textContent = live;
  liveEl.hidden = live === "";
  predictionEl.hidden = !changed;
}
function reset() {
  if (!RULES || typeof RULES.init !== "function") fail("rules.init is missing");
  state = checkState(clone(RULES.init()));
  values = initialValues();
  for (var name in values) {
    if (!Object.prototype.hasOwnProperty.call(values, name)) continue;
    if (typeof RULES.setParam === "function") {
      state = checkState(clone(RULES.setParam(clone(state), name, values[name])));
    }
  }
  steps = 0;
  changed = false;
  lastAction = "reset";
  syncControls();
  draw();
}
function setParam(name, value) {
  var key = String(name);
  if (!Object.prototype.hasOwnProperty.call(PARAMS, key)) return false;
  var numeric = clampParam(key, value);
  if (numeric === null) return false;
  if (typeof RULES.setParam !== "function") fail("rules.setParam is missing");
  var next = RULES.setParam(clone(state), key, numeric);
  state = checkState(clone(next === undefined ? state : next));
  values[key] = numeric;
  lastAction = "set-param";
  changed = true;
  syncControls();
  draw();
  return true;
}
function step() {
  if (typeof RULES.step !== "function") fail("rules.step is missing");
  var next = RULES.step(clone(state));
  state = checkState(clone(next === undefined ? state : next));
  steps += 1;
  if (steps > 120) fail("the instrument stepped past 120 increments");
  lastAction = "step";
  changed = true;
  draw();
}

var api = {
  version: 1,
  reset: function () { reset(); },
  setParam: function (name, value) { return setParam(name, value); },
  step: function () { step(); },
  getState: function () { return getPublicState(); }
};
Object.freeze(api);
Object.defineProperty(window, "__ALPHALEARN_EXPLAIN_GLOBAL__", {
  value: api,
  writable: false,
  configurable: false,
  enumerable: true
});

Object.keys(PARAMS).forEach(function (name) {
  var input = document.getElementById("param-" + name);
  if (!input) return;
  input.addEventListener("input", function () {
    setParam(name, input.value);
  });
});
stepBtn.addEventListener("click", function () { step(); });
resetBtn.addEventListener("click", function () { reset(); });

reset();
`.trim();

function parameterDefaults(
  brief: InstrumentBrief,
): Record<string, { min: number; max: number; step: number; initial: number; unit?: string }> {
  const defaults: Record<
    string,
    { min: number; max: number; step: number; initial: number; unit?: string }
  > = {};
  for (const parameter of brief.parameters) {
    const raw = (parameter.min + parameter.max) / 2;
    const stepped =
      parameter.step > 0
        ? parameter.min + Math.round((raw - parameter.min) / parameter.step) * parameter.step
        : raw;
    const initial = Math.max(parameter.min, Math.min(parameter.max, Number(stepped.toFixed(6))));
    defaults[parameter.name] = {
      min: parameter.min,
      max: parameter.max,
      step: parameter.step,
      initial,
      ...(parameter.unit ? { unit: parameter.unit } : {}),
    };
  }
  return defaults;
}

/**
 * Wrap a model-authored explain module in the host-owned card, controls,
 * readout tiles, worked relation, harness API and warm-dark theme shared with
 * the game shell. The model never supplies markup, CSS or scripts.
 */
export function buildExplainHtml(
  module: ExplainModule,
  brief: InstrumentBrief,
  options: ExplainShellOptions = {},
): string {
  const metadata = {
    shell: EXPLAIN_SHELL_VERSION,
    key: options.key ?? null,
    copy: module.copy,
    readouts: module.readouts,
  };
  const defaults = parameterDefaults(brief);
  const runtime = HOST_RUNTIME.replace("__RULES__", () => module.rules)
    .replace("__RENDER__", () => module.render)
    .replace("__META__", () => safeJson(metadata))
    .replace("__PARAMS__", () => safeJson(defaults))
    .replaceAll("__ALPHALEARN_EXPLAIN_GLOBAL__", () => EXPLAIN_HARNESS_GLOBAL);

  const controls = brief.parameters
    .map((parameter) => {
      const id = `param-${parameter.name}`;
      const value = defaults[parameter.name]?.initial ?? parameter.min;
      const unit = parameter.unit ? ` ${parameter.unit}` : "";
      return `<div class="control">
          <div class="control-head">
            <label for="${escapeHtml(id)}">${escapeHtml(parameter.label)}</label>
            <output id="param-value-${escapeHtml(parameter.name)}" for="${escapeHtml(id)}">${escapeHtml(String(value))}${escapeHtml(unit)}</output>
          </div>
          <input id="${escapeHtml(id)}" type="range" min="${parameter.min}" max="${parameter.max}" step="${parameter.step}" value="${value}" />
        </div>`;
    })
    .join("\n        ");

  const readoutTiles = module.readouts
    .map(
      (readout) => `<div class="tile">
            <span class="tile-label">${escapeHtml(readout.label)}</span>
            <span class="tile-value" id="readout-${escapeHtml(readout.key)}">—</span>
          </div>`,
    )
    .join("\n          ");

  const relationSteps = module.copy.relationSteps
    .map((step) => `<li>${escapeHtml(step)}</li>`)
    .join("\n            ");

  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="${EXPLAIN_CSP}">
<title>${escapeHtml(module.copy.title)}</title>
<style data-alphalearn-explain>${HOST_CSS}</style>
</head>
<body>
<main class="game-shell explain-shell">
  <section class="game-card" aria-labelledby="explain-title">
    <header class="game-head">
      <p class="kicker">Interactive model</p>
      <h1 class="title" id="explain-title">${escapeHtml(module.copy.title)}</h1>
      <p class="subtitle">${escapeHtml(module.copy.subtitle)}</p>
      <div class="hud">
        <span class="pill" id="explain-status" data-state="ready" role="status" aria-live="polite">Ready</span>
        <span class="pill" id="explain-step">Step 0</span>
      </div>
    </header>
    <p class="goal"><strong>Claim</strong> ${escapeHtml(brief.causalClaim)}</p>
    <div class="explain-workspace">
      <div class="explain-stage-col">
        <div class="stage-wrap">
          <div id="explain-stage" class="stage" role="img" aria-label="${escapeHtml(module.copy.title)}"></div>
        </div>
        <p class="live" id="explain-live" aria-live="polite"></p>
      </div>
      <aside class="explain-side">
        <div class="side-panel">
          <div class="controls">
        ${controls}
          </div>
          <div class="button-row">
            <button type="button" class="reset primary" id="explain-step-btn">Step</button>
            <button type="button" class="reset" id="explain-reset-btn">Reset</button>
          </div>
        </div>
        <div class="readout-grid" aria-label="Live readouts">
          ${readoutTiles}
        </div>
      </aside>
    </div>
    <section class="section-card prediction" aria-labelledby="explain-predict-label">
      <p class="kicker" id="explain-predict-label">Predict</p>
      <p class="prediction-q">${escapeHtml(brief.predictionQuestion)}</p>
      <p class="prediction-a" id="explain-prediction-result" hidden>${escapeHtml(module.copy.predictionResult)}</p>
    </section>
    <section class="section-card relation" aria-labelledby="explain-relation-label">
      <p class="kicker" id="explain-relation-label">${escapeHtml(module.copy.relationTitle)}</p>
      <ol class="relation-steps">
            ${relationSteps}
      </ol>
    </section>
    <p class="notice">${escapeHtml(module.copy.notice)}</p>
    <footer class="foot">
      <details>
        <summary>How to use</summary>
        <p>Move a control to change the model, or press Step to advance one increment. What you change is not graded.</p>
      </details>
      <span class="offline">Runs offline in a sandbox</span>
    </footer>
  </section>
</main>
<script>
${runtime}
</script>
</body>
</html>`;

  return `${html}\n`;
}

export { EXPLAIN_HARNESS_GLOBAL };
