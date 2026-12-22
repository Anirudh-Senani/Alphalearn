import type { ModelGateway, ModelMessage } from "@/lib/model/types";
import { ExplainModuleSchema, type ExplainModule } from "@/lib/artifact/explain-spec";
import type { InstrumentBrief } from "@/lib/artifact/spec";
import { STAGE_LAYOUT_PROMPT } from "@/lib/artifact/stage-layout";

export interface ArtifactRequest {
  brief: InstrumentBrief;
  model: string;
  /** Exact failures from the previous verification, if this is a repair. */
  failures?: string[];
  /** The last module or raw payload, so a repair patches it. */
  previous?: unknown;
  signal?: AbortSignal;
}

export function artifactMessages({
  brief,
  failures,
  previous,
}: ArtifactRequest): ModelMessage[] {
  const parameters = brief.parameters
    .map(
      (parameter) =>
        `- ${parameter.name} (${parameter.label}): ${parameter.min} to ${parameter.max}, step ${parameter.step}${
          parameter.unit ? `, unit ${parameter.unit}` : ""
        }`,
    )
    .join("\n");

  const probes = brief.probes
    .map(
      (probe) =>
        `- Set ${probe.param} to ${probe.from}, step once, read state.${probe.key}. Set ${probe.param} to ${probe.to}, step once, read state.${probe.key}. The second value must ${
          probe.direction === "changes"
            ? "differ from"
            : probe.direction === "increases"
              ? "be greater than"
              : "be less than"
        } the first.`,
    )
    .join("\n");

  const previousJson =
    failures && failures.length > 0 && previous !== undefined
      ? (() => {
          const serialized = JSON.stringify(previous, null, 2);
          return serialized.length > 18_000
            ? `${serialized.slice(0, 18_000)}\n... (truncated)`
            : serialized;
        })()
      : null;

  const repair =
    failures && failures.length > 0
      ? [
          "The previous module failed automated verification. Fix every listed failure, keep the rest working, and return the complete module again:",
          ...failures.map((failure) => `- ${failure}`),
          ...(previousJson
            ? [
                "",
                "Previous module that failed:",
                "```json",
                previousJson,
                "```",
                "",
                "Change the module enough to make every failure pass; do not repeat the failed module unchanged. Keep the same parameter names, state keys, deterministic behavior and layout contract while adjusting the rules, readouts, render geometry or copy that caused the failure.",
              ]
            : []),
        ].join("\n")
      : "";

  const messages: ModelMessage[] = [
    {
      role: "system",
      content: [
        "You author one interactive teaching model as a JSON module for AlphaLearn.",
        "A host wraps your module in the same warm-dark card, header, parameter controls, Step and Reset buttons, live readout tiles, prediction card, worked relation, footer and sandboxed shell used by decision games. You supply only the JSON fields described here.",
        "",
        "Return one JSON object with exactly these keys:",
        '- "copy": { title, subtitle, predictionResult, relationTitle, relationSteps, notice }',
        '  - title: short concept name (max 120 chars)',
        '  - subtitle: one plain sentence naming what the model makes visible',
        '  - predictionResult: one plain sentence revealing the consequence after the first change or step; shown only after the learner interacts',
        '  - relationTitle: short heading for the worked relation (e.g. "How the step responds")',
        '  - relationSteps: array of 2 to 4 numbered plain-text steps explaining which variable changes what',
        '  - notice: one or two neutral sentences describing the relation to notice',
        '- "readouts": [ { "key": "stateKey", "label": "Readout label", "unit": "optional" }, ... ] (1 to 4 entries; include every probe key from the brief)',
        '- "rules": a JavaScript expression string evaluating to the pure state object described below',
        '- "render": a JavaScript function expression string that draws the SVG stage',
        "",
        "`rules` and `render` are JavaScript source strings, not nested JSON objects. Escape quotes and newlines as JSON requires.",
        "",
        "COPY RULES",
        "- Plain text only: no HTML tags, Markdown, URLs, emoji, exclamation marks, scores, badges, streaks, hype or shaming.",
        "- Do not call choices right or wrong in visible copy. No quiz questions.",
        "",
        "RULES STRING CONTRACT",
        "Return a JS expression that evaluates to an object with these methods:",
        "({",
        "  init() { ... return state; },",
        "  setParam(state, name, value) { ... return nextState; },",
        "  step(state) { ... return nextState; },",
        "  getState(state) { ... return { numericReadout: 0, ... }; },",
        "  describe(state) { ... return \"one neutral sentence\"; } // optional",
        "})",
        "- init() returns a plain JSON-serialisable state object under 120 KB with everything render needs. The host then calls setParam(state, name, midpoint) once for each brief parameter, so state keeps the parameter values.",
        "- setParam(state, name, value) and step(state) are pure: copy or construct a new state and return it, never mutate external state or rely on wall-clock time.",
        "- getState(state) returns a plain object whose keys include every readout key and every probe key from the brief, as finite numbers. It is used by the host readout tiles and the automated probes.",
        "- describe(state) returns one neutral sentence about what the state shows, without win/loss or right/wrong language.",
        "- The rules string must be completely pure: no window, document, globalThis, self, navigator, DOM, network, fetch, XMLHttpRequest, WebSocket, EventSource, timers, requestAnimationFrame, Math.random, Date, performance.now, localStorage, sessionStorage, cookies, console, eval, Function, WebAssembly, dynamic import, require, process, exports, postMessage, addEventListener or external URLs.",
        "",
        "RENDER STRING CONTRACT",
        "Return a JS function expression with this signature:",
        "function (stage, state, view) { ... }",
        "- The host calls render after every reset, parameter change and step with a cleared `stage` element, a plain snapshot of `state`, and `view = { steps, parameters, lastAction }`.",
        "- Draw one responsive inline SVG built with document.createElementNS(\"http://www.w3.org/2000/svg\", \"svg\") (or static SVG markup via innerHTML), with viewBox \"0 0 640 380\" and width \"100%\".",
        "- The learner must see the visual change immediately when a parameter moves or a step advances. Prefer a clean plot, diagram, bars or trajectory that makes the causal relationship obvious, with short labels and clear marks.",
        "- The host owns all controls. Render must not create or draw button, input, select, textarea or contenteditable elements, must not attach listeners, and must not navigate or post messages.",
        "- Use only the warm-dark palette: canvas #121117, panel #1f1e23, raised #2e2d33, ink #f7f6f3, muted #a8a6b0, faint #85838e, accent #d7b56d, success #52b788, warning #e3aa5f, danger #e37b76. Use system fonts. No external fonts, images, URLs, scripts, stylesheets or libraries.",
        "- Keep text readable at 380px and 1024px wide with no horizontal overflow. Use a viewBox and avoid fixed pixel widths. No `window`, `globalThis`, `location`, `history`, `console`, timers, `Math.random`, `Date`, `fetch`, `eval`, `Function`, `postMessage` or `addEventListener`.",
        "",
        STAGE_LAYOUT_PROMPT,
        "",
        "VERIFICATION CHECKLIST",
        "- Two resets must produce identical state. 60 steps must finish under 900ms.",
        "- For each brief probe, reset, set the parameter to the low value, step once, and read the state key; then repeat with the high value. The claimed direction (increases, decreases or changes) must hold.",
        "- Probe keys must be finite numbers in every case. Never use 0 as a failure or divergence sentinel for a quantity whose direction a probe checks; return a large finite cap such as 999 instead so the increase or decrease is visible.",
        "- The module is audited for forbidden APIs, external URLs, HTML in copy, controls in render and `</script>`.",
        "- The page must fit without horizontal scrolling at 1024px and 380px, with no console errors or network requests, including under reduced motion.",
        "- The geometry check requires the scene group inside its background panel and the readouts band completely separate from the scene.",
        "",
        "Return one JSON object with keys copy, readouts, rules, render.",
      ]
        .filter((line) => line !== undefined)
        .join("\n"),
    },
    {
      role: "user",
      content: [
        `Concept: ${brief.concept}`,
        `Objective: ${brief.objective}`,
        `Causal claim to make visible: ${brief.causalClaim}`,
        "",
        "Parameters the host controls will offer (the host starts each at the midpoint of its range):",
        parameters,
        "",
        `Learner prediction: ${brief.predictionQuestion}`,
        `Misconception to expose: ${brief.misconception}`,
        "",
        "Success criteria:",
        ...brief.successCriteria.map((criterion) => `- ${criterion}`),
        "",
        "Automated probes:",
        probes,
        "",
        "Design the explain module now. Include every probe key as a numeric field of getState and as a readout, draw a clear scene in the panel with a separate readout band below it, and keep every element inside its bounds.",
      ].join("\n"),
    },
  ];
  if (repair) messages.push({ role: "user", content: repair });
  return messages;
}

export async function buildArtifact(
  gateway: ModelGateway,
  request: ArtifactRequest,
): Promise<ExplainModule> {
  const result = await gateway.generateJson({
    model: request.model,
    messages: artifactMessages(request),
    schema: ExplainModuleSchema,
    schemaName: "explain_module",
    maxOutputTokens: 12_000,
    temperature: 0.35,
    signal: request.signal,
  });
  return ExplainModuleSchema.parse(result.value);
}
