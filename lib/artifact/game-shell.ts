import {
  GAME_HARNESS_GLOBAL,
  type GameModule,
} from "@/lib/artifact/game-spec";
import { hashHtml } from "@/lib/artifact/spec";

export const GAME_SHELL_VERSION = "game-shell-1";

export interface GameShellOptions {
  /** Hide win/loss outcome copy and status until the host grades the run. */
  blind?: boolean;
  /** Stable identity stored alongside the document for cache inspection. */
  key?: string;
}

const GAME_CSP = [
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
button { font: inherit; }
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
.pill[data-state="playing"] { color: var(--accent); border-color: rgba(215, 181, 109, 0.35); }
.pill:focus { outline: 2px solid var(--accent); outline-offset: 2px; }
.progress {
  height: 3px;
  width: 100%;
  overflow: hidden;
  border-radius: 999px;
  background: var(--border);
}
.progress-fill {
  height: 100%;
  width: 0%;
  border-radius: 999px;
  background: var(--accent);
  transition: width 300ms cubic-bezier(0.4, 0, 0.2, 1);
}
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
.action-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: stretch;
  gap: 0.5rem;
  min-width: 0;
}
.choices {
  display: grid;
  flex: 1 1 100%;
  gap: 0.5rem;
  min-width: 0;
  grid-template-columns: 1fr;
}
.choice {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  justify-content: center;
  gap: 0.15rem;
  min-width: 0;
  min-height: 2.75rem;
  padding: 0.6rem 0.75rem;
  border: 1px solid var(--border-strong);
  border-radius: 8px;
  background: var(--surface-strong);
  color: var(--ink);
  text-align: left;
  line-height: 1.35;
  cursor: pointer;
  transition: border-color 220ms cubic-bezier(0.4, 0, 0.2, 1), background-color 220ms cubic-bezier(0.4, 0, 0.2, 1);
}
.choice:hover { border-color: var(--accent); background: rgba(215, 181, 109, 0.08); }
.choice:focus-visible, .reset:focus-visible, details summary:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 2px;
}
.choice-label { font-size: 0.875rem; font-weight: 500; overflow-wrap: anywhere; }
.choice .detail { font-size: 0.75rem; color: var(--ink-muted); line-height: 1.4; overflow-wrap: anywhere; }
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
@media (min-width: 720px) {
  .game-shell { padding: 1.1rem; }
  .game-card { padding: 1.15rem 1.35rem 1rem; gap: 0.8rem; }
  .action-bar { flex-wrap: nowrap; }
  .choices { flex: 1 1 auto; grid-template-columns: repeat(auto-fit, minmax(10.5rem, 1fr)); }
  .reset { align-self: stretch; }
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

/**
 * The trusted runtime embedded in every game document.
 *
 * It owns the seeded kernel, action bar, focus handling, outcome copy and the
 * parent-frame bridge. The model's rules/render are called only through the
 * closures built here.
 */
const HOST_RUNTIME = String.raw`
var RULES = (function () { "use strict"; return (__RULES__); })();
var RENDER = (__RENDER__);
var META = __META__;
var BLIND = __BLIND__;

var stage = document.getElementById("game-stage");
var actionsEl = document.getElementById("game-actions");
var statusEl = document.getElementById("game-status");
var progressEl = document.getElementById("game-progress");
var progressBar = document.getElementById("game-progress-fill");
var phaseEl = document.getElementById("game-phase");
var liveEl = document.getElementById("game-live");
var resetBtn = document.getElementById("game-reset");

var state = null;
var seed = 1;
var trace = [];
var turn = 0;
var statusValue = "playing";
var progressValue = 0;
var phaseValue = "all";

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
function statusOf(candidate) {
  var value = RULES.status(candidate);
  if (value !== "playing" && value !== "won" && value !== "lost") {
    fail("rules.status must return playing, won or lost");
  }
  return value;
}
function actionsFor(candidate) {
  if (!RULES || typeof RULES.actions !== "function") fail("rules.actions is missing");
  var list = RULES.actions(clone(candidate));
  if (!Array.isArray(list)) fail("rules.actions must return an array");
  if (list.length > 6) fail("rules.actions returned more than six actions");
  var seen = {};
  return list.map(function (entry, index) {
    if (!entry || typeof entry !== "object") fail("rules.actions entry " + index + " is not an object");
    var id = String(entry.id == null ? "" : entry.id).trim();
    if (!id) fail("rules.actions entry " + index + " has no id");
    if (id.length > 80) fail("action id is too long: " + id.slice(0, 40));
    if (Object.prototype.hasOwnProperty.call(seen, id)) fail("rules.actions repeated action id " + id);
    seen[id] = true;
    var label = String(entry.label == null ? id : entry.label).trim().slice(0, 160);
    if (!label) label = id;
    var detail = entry.detail == null ? "" : String(entry.detail).trim().slice(0, 240);
    return { id: id, label: label, detail: detail };
  });
}
function legalActions() {
  if (!state || statusValue !== "playing") return [];
  return actionsFor(state);
}
function tagsFor(actionId) {
  if (!state || typeof RULES.tags !== "function") return [];
  var raw = RULES.tags(clone(state), actionId);
  if (!Array.isArray(raw)) fail("rules.tags must return an array of strings");
  var out = [];
  for (var index = 0; index < raw.length && out.length < 12; index++) {
    out.push(String(raw[index]).trim().slice(0, 40));
  }
  return out;
}
function describeState() {
  if (typeof RULES.describe !== "function") return "";
  var text = RULES.describe(clone(state));
  return typeof text === "string" ? text.slice(0, 300) : "";
}
function computeProgress() {
  if (typeof RULES.progress === "function") {
    var value = Number(RULES.progress(clone(state)));
    if (!Number.isFinite(value)) fail("rules.progress must return a finite number");
    return Math.max(0, Math.min(1, value));
  }
  if (statusValue === "won") return 1;
  return Math.max(0, Math.min(1, turn / 4));
}
function computePhase() {
  if (typeof RULES.phase !== "function") return "all";
  var value = RULES.phase(clone(state));
  return String(value == null ? "all" : value).slice(0, 40) || "all";
}
function notify() {
  if (window.parent === window) return;
  var outTrace = clone(trace);
  if (BLIND) {
    outTrace = outTrace.map(function (entry) {
      return { turn: entry.turn, id: entry.id, label: entry.label, tags: [] };
    });
  }
  try {
    window.parent.postMessage({
      type: "alphalearn:game",
      version: 1,
      seed: seed,
      status: BLIND ? "playing" : statusValue,
      ready: statusValue !== "playing",
      progress: progressValue,
      phase: phaseValue,
      trace: outTrace
    }, "*");
  } catch (error) {
    // A closed host or non-frame context simply receives nothing.
  }
}
function refresh() {
  statusValue = statusOf(state);
  progressValue = computeProgress();
  phaseValue = computePhase();
  var currentActions = statusValue === "playing" ? actionsFor(state) : [];
  var active = document.activeElement;
  var hadFocusInActions = active && actionsEl.contains(active);

  var visibleStatus = BLIND ? "playing" : statusValue;
  stage.replaceChildren();
  RENDER(stage, clone(state), {
    turn: turn,
    status: visibleStatus,
    progress: progressValue,
    phase: phaseValue,
    lastActionId: trace.length ? trace[trace.length - 1].id : "",
    lastActionLabel: trace.length ? trace[trace.length - 1].label : ""
  });

  statusEl.textContent = statusValue === "playing" ? "Playing" : BLIND ? "Recorded" : statusValue === "won" ? "Goal met" : "Not met";
  statusEl.setAttribute("data-state", visibleStatus);
  progressEl.textContent = "Decision " + (statusValue === "playing" ? Math.min(turn + 1, 5) : turn);
  progressBar.style.width = Math.round(progressValue * 1000) / 10 + "%";
  phaseEl.hidden = phaseValue === "all";
  phaseEl.textContent = phaseValue === "all" ? "" : phaseValue;

  var live = "";
  if (BLIND) {
    live = statusValue === "playing" ? "" : "Choices recorded.";
  } else if (statusValue === "won" || statusValue === "lost") {
    live = statusValue === "won" ? META.copy.resultWon : META.copy.resultLost;
  } else {
    live = describeState();
  }
  liveEl.textContent = live;
  liveEl.hidden = live === "";

  actionsEl.replaceChildren();
  if (statusValue === "playing") {
    currentActions.forEach(function (action) {
      var button = document.createElement("button");
      button.type = "button";
      button.className = "choice";
      button.dataset.actionId = action.id;
      var label = document.createElement("span");
      label.className = "choice-label";
      label.textContent = action.label;
      button.appendChild(label);
      if (action.detail) {
        var detail = document.createElement("span");
        detail.className = "detail";
        detail.textContent = action.detail;
        button.appendChild(detail);
      }
      button.addEventListener("click", function () { step(action.id); });
      actionsEl.appendChild(button);
    });
  }
  resetBtn.hidden = turn === 0 && statusValue === "playing";
  if (hadFocusInActions) {
    var first = actionsEl.querySelector("button");
    if (first) first.focus();
    else statusEl.focus();
  }
}
function reset(nextSeed, silent) {
  var requested = nextSeed === undefined || nextSeed === null ? seed : Number(nextSeed);
  if (!Number.isFinite(requested)) requested = 1;
  seed = Math.max(0, Math.floor(requested)) >>> 0;
  if (seed === 0) seed = 1;
  if (!RULES || typeof RULES.init !== "function") fail("rules.init is missing");
  state = checkState(clone(RULES.init(seed)));
  trace = [];
  turn = 0;
  statusValue = statusOf(state);
  refresh();
  if (!silent) notify();
}
function step(actionId) {
  if (!state) return false;
  if (statusOf(state) !== "playing") return false;
  var actions = actionsFor(state);
  var chosen = null;
  for (var index = 0; index < actions.length; index++) {
    if (actions[index].id === actionId) chosen = actions[index];
  }
  if (!chosen) return false;
  if (typeof RULES.apply !== "function") fail("rules.apply is missing");
  var tags = tagsFor(chosen.id);
  var working = clone(state);
  var next = RULES.apply(working, chosen.id);
  state = checkState(clone(next === undefined ? working : next));
  turn += 1;
  if (turn > 12) fail("the game ran past twelve turns without ending");
  trace.push({ turn: turn, id: chosen.id, label: chosen.label, tags: tags });
  statusValue = statusOf(state);
  refresh();
  notify();
  return true;
}

var api = {
  version: 1,
  reset: function (nextSeed) { reset(nextSeed, false); },
  state: function () { return clone(state); },
  legalActions: function () { return legalActions(); },
  step: function (actionId) { return step(String(actionId)); },
  actionTags: function (actionId) { return tagsFor(String(actionId)); },
  status: function () { return statusOf(state); },
  progress: function () { return computeProgress(); },
  phase: function () { return computePhase(); },
  trace: function () { return clone(trace); }
};
Object.freeze(api);
Object.defineProperty(window, "__ALPHALEARN_GAME_GLOBAL__", {
  value: api,
  writable: false,
  configurable: false,
  enumerable: true
});

window.addEventListener("message", function (event) {
  if (event.source !== window.parent) return;
  var data = event.data;
  if (data && data.type === "alphalearn:game:reset" && typeof data.seed === "number") {
    reset(data.seed, false);
  }
});
resetBtn.addEventListener("click", function () { reset(seed, false); });

var initialSeed = 1;
try {
  var params = new URLSearchParams(window.location.search);
  var rawSeed = params.get("seed");
  if (rawSeed !== null && rawSeed.trim() !== "" && Number.isFinite(Number(rawSeed))) {
    initialSeed = Math.max(0, Math.floor(Number(rawSeed)));
  }
} catch (error) {
  initialSeed = 1;
}
reset(initialSeed, true);
`.trim();

/**
 * Wrap a model-authored game module in the host-owned card, stage, HUD,
 * action buttons, accessibility shell and seeded kernel.
 */
export function buildGameHtml(module: GameModule, options: GameShellOptions = {}): string {
  const metadata = {
    shell: GAME_SHELL_VERSION,
    key: options.key ?? null,
    copy: module.copy,
    knowledge: module.knowledge,
    policies: module.policies,
  };
  const runtime = HOST_RUNTIME.replace("__RULES__", () => module.rules)
    .replace("__RENDER__", () => module.render)
    .replace("__META__", () => safeJson(metadata))
    .replace("__BLIND__", () => (options.blind ? "true" : "false"))
    .replaceAll("__ALPHALEARN_GAME_GLOBAL__", () => GAME_HARNESS_GLOBAL);

  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="${GAME_CSP}">
<title>${escapeHtml(module.copy.title)}</title>
<style data-alphalearn-game>${HOST_CSS}</style>
</head>
<body>
<main class="game-shell">
  <section class="game-card" aria-labelledby="game-title">
    <header class="game-head">
      <p class="kicker">Decision game</p>
      <h1 class="title" id="game-title">${escapeHtml(module.copy.title)}</h1>
      <p class="subtitle">${escapeHtml(module.copy.subtitle)}</p>
      <div class="hud">
        <span class="pill" id="game-status" data-state="playing" tabindex="-1" role="status" aria-live="polite">Playing</span>
        <span class="pill" id="game-progress">Decision 1</span>
        <span class="pill" id="game-phase" hidden></span>
      </div>
    </header>
    <div class="progress" aria-hidden="true"><div class="progress-fill" id="game-progress-fill"></div></div>
    <p class="goal"><strong>Goal</strong> ${escapeHtml(module.copy.goal)}</p>
    <div class="stage-wrap">
      <div id="game-stage" class="stage" role="img" aria-label="${escapeHtml(module.copy.title)}"></div>
    </div>
    <p class="live" id="game-live" aria-live="polite"></p>
    <div class="action-bar">
      <div class="choices" id="game-actions" role="group" aria-label="Choices"></div>
      <button type="button" class="reset" id="game-reset" hidden>Start over</button>
    </div>
    <footer class="foot">
      <details>
        <summary>How to play</summary>
        <p>${escapeHtml(module.copy.howTo)}</p>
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

export function gameHtmlHash(html: string): string {
  return hashHtml(html);
}
