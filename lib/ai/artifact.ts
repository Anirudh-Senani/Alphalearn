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
        "Visual rules:",
        "- Dark background #14120f, ink #ece6da, muted #a89f8f, accent #c9a227, hairline borders #3a352c.",
        "- Serif headings, monospace labels, no gradients, no emoji, no decorative illustration.",
        "- Every control has a visible value. Every prediction moment is a plain sentence.",
        "- Prefer SVG or Canvas for the visual, and keep motion minimal.",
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
        "Build the instrument.",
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
