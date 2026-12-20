import type { ModelGateway, ModelMessage } from "@/lib/model/types";
import {
  ArtifactBuildSchema,
  type InstrumentBrief,
} from "@/lib/artifact/spec";

export interface ArtifactRequest {
  brief: InstrumentBrief;
  model: string;
  /** Exact failures from the previous verification, if this is a repair. */
  failures?: string[];
  signal?: AbortSignal;
}

export function artifactMessages({ brief, failures }: ArtifactRequest): ModelMessage[] {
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
          probe.direction === "changes" ? "differ from" : probe.direction === "increases" ? "be greater than" : "be less than"
        } the first.`,
    )
    .join("\n");

  const repair =
    failures && failures.length > 0
      ? [
          "",
          "The previous attempt failed automated checks. Fix every item below, keep the rest working, and return the whole document again:",
          ...failures.map((failure) => `- ${failure}`),
        ].join("\n")
      : "";

  return [
    {
      role: "system",
      content: [
        "You build one self-contained interactive teaching instrument as a single HTML document.",
        "It will run inside an opaque-origin iframe with no network access.",
        "",
        "Hard rules:",
        "- One document. All CSS and JavaScript inline. No external files, fonts, images, libraries or embeds.",
        "- No fetch, XMLHttpRequest, WebSocket, EventSource, import(), localStorage, cookies or navigation.",
        "- No Math.random and no Date-based state. Two resets must produce identical state.",
        "- No console output. No uncaught errors.",
        "- Works at 380px and at 1024px wide without horizontal scrolling.",
        "- The instrument must be usable by keyboard: real <input type=\"range\">, <button>, or <select> elements with <label for>.",
        "",
        `Expose exactly this API on window.${"__alphalearn"}:`,
        "- reset(): return to the initial state and redraw.",
        "- setParam(name, value): set a named parameter and redraw without advancing time.",
        "- step(): advance the simulation by one fixed increment and redraw.",
        "- getState(): return a plain object of JSON-serialisable numbers and strings that describes the current state.",
        "",
        "The verification script drives those four functions directly. They must not require a click first.",
        "",
        "Workspace design (follow the interactive-artifact skill structure):",
        "- Build a compact interactive lab, not a wall of text: header, workspace grid, live readout tiles, prediction card, worked relation with numbered steps, and a state strip.",
        "- Header: small uppercase kicker, <h1> naming the concept, one sentence stating the causal claim, and a small status pill.",
        "- Workspace: two-column grid at >= 760px (primary SVG/Canvas stage on the left, control panel on the right) that stacks in that order below 760px. Never overflow horizontally.",
        "- Control panel: one real <input type=\"range\"> per brief parameter with <label for>, live numeric value and unit; a Step button, a Reset button and, if useful, a Compare control. Every control calls the harness-backed internal functions.",
        "- Live readout tiles: 2-4 metric tiles with monospace numbers that update on every change. Include every probe key from the brief as a visible numeric readout.",
        "- Prediction card: show the brief's prediction question before or beside the controls and reveal a plain one-line consequence after the first change or step. Never gate the controls behind an answer.",
        "- Worked relation: one compact equation or recurrence in Unicode/HTML math (no LaTeX/KaTeX/MathJax), plus 2-4 numbered steps explaining which variable changes what. Highlight the manipulated variable.",
        "- What to notice: one or two neutral sentences describing the relationship just observed; update them after a step when practical. No hype, exclamation marks or scores.",
        "- State strip: a compact monospace readout or trace of the last action for inspection.",
        "",
        "Visual rules:",
        "- Use the host palette so the artifact belongs on the page: canvas #121117, panel #1f1e23, raised #2e2d33, ink #f7f6f3, muted #a8a6b0, faint #85838e, accent #d7b56d, success #52b788, warning #e3aa5f, danger #e37b76, hairline borders rgba(255,255,255,0.08) and rgba(255,255,255,0.16).",
        "- Sans-serif body, strong heading, monospace labels and numbers; radius 10-14px panels and 8px controls; subtle border, no heavy shadows, no gradients, no emoji, no decorative illustration.",
        "- Every control has a visible value. Every prediction moment is a plain sentence.",
        "- Prefer SVG or Canvas for the visual. Use simple CSS transitions only for value changes and respect prefers-reduced-motion.",
        repair,
        "",
        "Return one JSON object with a single `html` string containing the complete document.",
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
        "Controls:",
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
        "Design the page as a compact interactive lab following the workspace layout: stage, labelled controls with live values, readout tiles for the probe keys, prediction card, worked relation and what-to-notice line.",
      ].join("\n"),
    },
  ];
}

export async function buildArtifact(
  gateway: ModelGateway,
  request: ArtifactRequest,
): Promise<string> {
  const result = await gateway.generateJson({
    model: request.model,
    messages: artifactMessages(request),
    schema: ArtifactBuildSchema,
    schemaName: "teaching_artifact",
    maxOutputTokens: 12_000,
    temperature: 0.4,
    signal: request.signal,
  });
  return result.value.html;
}
