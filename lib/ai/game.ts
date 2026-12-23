import {
  GameModuleSchema,
  type GameBrief,
  type GameModule,
} from "@/lib/artifact/game-spec";
import { STAGE_LAYOUT_PROMPT } from "@/lib/artifact/stage-layout";
import type { ModelGateway, ModelMessage } from "@/lib/model/types";

export interface GameRequest {
  brief: GameBrief;
  model: string;
  /** Exact failures from the previous verification, if this is a repair. */
  failures?: string[];
  /** The last module or payload that failed, so a repair patches it. */
  previous?: unknown;
  signal?: AbortSignal;
}

/**
 * Prompt a model to author one deterministic decision game as a JSON module.
 * The host owns the shell, kernel, controls and verification; the model only
 * supplies copy, knowledge tags, two replayable policies, pure rules and a
 * stage renderer.
 */
export function gameMessages({ brief, failures, previous }: GameRequest): ModelMessage[] {
  const checks = brief.checks
    .map(
      (check, index) =>
        [
          `Check ${index + 1} (${check.type}, ${check.capability}, tier ${check.tier}): ${check.prompt}`,
          `  Expected answer: ${check.answer}`,
          `  Explanation: ${check.explanation}`,
          ...(check.misconceptions.length > 0
            ? ["  Misconceptions:", ...check.misconceptions.map((line) => `    - ${line}`)]
            : []),
        ].join("\n"),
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
                "Change the module enough to make every failure pass; do not repeat the failed module unchanged. In particular keep action IDs, order and tags consistent between the offered actions, the two policy sequences, and the final statuses. Fix any state values, thresholds, status conditions or render coordinates named by the failures, and do not introduce new policy actions that rules.actions does not offer at that decision. If a failure says rules.actions returned more than six actions, cut actions(state) down to at most six at every state (ideally two to four) by returning only the choices legal at the current state or by grouping options into a shorter sequence; if a settle or evaluate action is conditionally appended at a later step, remove or hide another option so the total never exceeds six there either. If a policy ended with the wrong status, read the final state values included in the failure, re-simulate that exact policy from init(1) using the actual action deltas and threshold, then change initial values, deltas or the threshold so every informed step stays playing and the final step wins while the misconception final step loses. Do not leave a threshold the informed trace misses or a policy action that early-ends the run.",
              ]
            : []),
        ].join("\n")
      : "";

  const messages: ModelMessage[] = [
    {
      role: "system",
      content: [
        "You author one short, deterministic decision game as a JSON module for AlphaLearn.",
        "A host wraps your module in the page shell, seeded kernel, action buttons, progress HUD and accessibility tree. You supply only the JSON fields described here.",
        "",
        "Return one JSON object with exactly these keys:",
        '- "copy": { title, subtitle, goal, howTo, resultWon, resultLost }',
        '- "knowledge": [ { id: "K1", statement, source? }, ... ] (1 to 4 rules)',
        '- "policies": { informed: ["action_id", ...], misconception: ["action_id", ...] }',
        '- "rules": a JavaScript expression string that evaluates to the pure rules object',
        '- "render": a JavaScript function expression string that draws the stage',
        "",
        "`rules` and `render` are JavaScript source strings, not nested JSON objects. Escape quotes and newlines as JSON requires.",
        "",
        "GAME DESIGN",
        "- The learner makes 3 to 5 decisions, taking roughly 60 to 120 seconds.",
        brief.mode === "diagnostic"
          ? "- This game closes a diagnostic sitting. It is blind: the shell hides win/loss until the host grades it, and copy must not announce the outcome during play."
          : brief.mode === "final"
            ? "- This is the composite final review game. Span the critical nodes named in the brief and implement the declared phases in rules.phase(state) and copy; the learner must meet the goal to pass."
            : brief.mode === "quest"
              ? "- This is an optional harder side quest one tier above the cleared node. Do not gate the main path or reopen the final."
              : "- This game is the lesson for one path node. Meeting its goal is required along with the lesson checks.",
        "- Teach the lesson brief's single idea through consequences: each choice changes the state, trajectory or remaining budget in a visible way.",
        "- `copy.goal` states the concrete win condition. `copy.howTo` explains how a decision works in one short plain-text paragraph.",
        "- `copy.resultWon` and `copy.resultLost` state the consequence in one neutral sentence each.",
        "- All copy is plain text: no HTML tags, Markdown, URLs, emoji, exclamation marks, scores, coins, streaks, badges, leaderboards, shaming or hype. Do not call choices correct or wrong in visible copy.",
        "- The game must be replayable, untimed, offline and deterministic. No timers, no wall-clock state.",
        "",
        "KNOWLEDGE RULES AND TAGS",
        "- Knowledge rule ids must be contiguous from K1: K1, K2, ... up to at most K4. Each statement is one learner-facing sentence naming the specific idea tested. `source` is optional, plain text, and never a URL.",
        "- Every knowledge rule must be tagged `Kx:follow` on at least one action of the informed policy and `Kx:violate` on at least one action of the misconception policy.",
        "- Tags are metadata for the host's insight; never show tags or a score in copy or in the rendered stage.",
        "",
        "POLICIES",
        "- `policies.informed` is the exact ordered list of 3 to 5 action IDs that plays the concept correctly. Every listed action must be offered by rules.actions at that decision. Status stays \"playing\" after every action except the last, and becomes \"won\" on the last action.",
        "- `policies.misconception` is the exact ordered list of 3 to 5 action IDs that plays the common misconception. Every listed action must be offered at that decision. Status stays \"playing\" after every action except the last, and becomes \"lost\" on the last action. A misconception line must never win.",
        "- Both policies are fixed action-id sequences chosen by the host verifier. Do not make an action depend on hidden random outcomes.",
        "",
        "RULES SELF-CONSISTENCY RECIPE (required)",
        "- Design the two policy sequences first, then make the rules match them. Trace both sequences by hand from init(1) before returning the module.",
        "- Use simple explicit state fields (for example step, progress, stability, oscillation, or a counter) updated only inside apply; cost/status must be computed from those exact fields, never from a separate formula that can disagree with them.",
        "- Reserve a final evaluation action (for example settle) that ends the run. Status must stay \"playing\" through every earlier policy action. On the final action, the informed trace must satisfy the win condition and the misconception trace must miss it. Use clear thresholds the informed trace crosses (for example stability >= 0.7) instead of narrow target windows you have not simulated.",
        "- Make every action id in each policy actually change the state in the direction that policy implies. Do not let a misconception action accidentally satisfy the win condition, and do not let an informed action trigger an early loss.",
        "- Prefer cumulative state fields that actions change directly (stability, progress, risk, overshoot, score) over recomputed physical formulas with narrow bands. Set the win threshold so the informed policy clears it with room to spare and the misconception policy misses it clearly.",
        "- Cover tags explicitly: every knowledge rule Kx must be tagged on at least one informed action as \"Kx:follow\" and on at least one misconception action as \"Kx:violate\". Verify each K1..Kn appears in both traces.",
        "",
        "WORKED CONSISTENCY EXAMPLE (follow this structure, not the concept)",
        "Suppose init(1) returns { step: 0, lr: 0.1, beta: 0.9, stability: 0.25, oscillation: 0.8, settled: false }.",
        "Suppose lower_lr halves lr and does stability += 0.30, oscillation -= 0.30; raise_beta adds beta and does stability -= 0.20, oscillation += 0.20; settle sets settled = true.",
        "status(state) returns \"playing\" whenever !state.settled, and once settled returns \"won\" when stability >= 0.70 and oscillation <= 0.30, else \"lost\".",
        "policies.informed = [\"lower_lr\", \"lower_lr\", \"settle\"]: stability 0.25 + 0.30 + 0.30 = 0.85 >= 0.70 and oscillation 0.8 - 0.30 - 0.30 = 0.20 <= 0.30, so status is playing, playing, won.",
        "policies.misconception = [\"raise_beta\", \"raise_beta\", \"settle\"]: stability 0.25 - 0.20 - 0.20 = -0.15 clamped to 0 and oscillation 0.8 + 0.20 + 0.20 = 1.2 clamped to 1, so status is playing, playing, lost.",
        "Tags: lower_lr returns [\"K1:follow\", \"K2:follow\"]; raise_beta returns [\"K1:violate\", \"K2:violate\"]; settle returns [\"K2:follow\"] on the informed run or whatever is needed so every K rule appears as follow in the informed trace and violate in the misconception trace. Remember the host checks both traces.",
        "Arithmetic like this must be true for your module from seed 1. Do the two traces on paper before returning.",
        "",
        "RULES STRING CONTRACT",
        "Return a JS expression that evaluates to an object with these methods:",
        "({",
        "  init(seed) { ... return state; },",
        "  actions(state) { ... return [{ id, label, detail }]; },",
        "  apply(state, actionId) { ... return nextState; },",
        "  status(state) { ... return \"playing\" | \"won\" | \"lost\"; },",
        "  tags(state, actionId) { ... return [\"K1:follow\"] or [\"K1:violate\"]; },",
        "  progress(state) { ... return 0..1; },",
        "  phase(state) { ... return \"short label\"; }, // optional",
        "  describe(state) { ... return \"one neutral sentence\"; } // optional",
        "})",
        "- init(seed) returns a plain JSON-serialisable object. Seed is a positive integer. If seed affects the scenario, derive variation only with deterministic arithmetic from seed (for example seed % 3). Never use Math.random or Date.",
        "- State must stay under 120 KB, include everything render needs, and include a turn or step counter.",
        "- actions(state) returns at most 6 legal actions as { id, label, detail }. IDs are stable lowercase snake_case. Offer only choices that make sense now; return [] when the game is over. Labels are short plain text; detail is optional plain text.",
        "- apply(state, actionId) is pure: copy or construct a new state, apply the chosen action's consequence, increment the counter, and return it. It must not mutate external state. Keep the game endable in at most 5 decisions along either policy and hard-stop after at most 12 turns.",
        "- status(state) returns \"playing\", \"won\" or \"lost\" from the state alone. It must be \"playing\" after every policy decision except the final one. The informed policy must end \"won\"; the misconception policy must end \"lost\".",
        "- tags(state, actionId) is called before apply with the current state and chosen action id. Return an array of knowledge tags of the form \"K1:follow\" or \"K1:violate\". Reference only declared rules. Tag each informed-policy action so every rule appears as follow; tag each misconception-policy action so every rule appears as violate. Other actions should return [] or an appropriate tag. Do not leave a knowledge rule untagged in either policy trace.",
        "- progress(state) returns a finite number in 0..1; phase(state) returns a short string; describe(state) returns a neutral sentence about what just happened. describe must not announce win/loss or use right/wrong language.",
        "- The rules string must be completely pure: no window, document, globalThis, self, navigator, DOM, network, fetch, XMLHttpRequest, WebSocket, EventSource, timers, requestAnimationFrame, Math.random, Date, performance.now, localStorage, sessionStorage, cookies, console, eval, Function, WebAssembly, dynamic import, require, process, exports, postMessage, addEventListener or external URLs.",
        "",
        "RENDER STRING CONTRACT",
        "Return a JS function expression with this signature:",
        "function (stage, state, view) { ... }",
        "- The host calls render after every reset and every step with a cleared `stage` element, a plain snapshot of `state`, and `view = { turn, status, progress, phase, lastActionId, lastActionLabel }`.",
        "- In blind mode the host masks view.status to \"playing\" and hides outcome copy; draw what the state shows, not win/loss banners.",
        "- Draw a readable visual consequence of the learner's decisions into `stage`: for example a trajectory/path diagram, bars or gauges, a step diagram, or a small state table. The learner should see why the last choice mattered and what is at stake next.",
        "- Prefer a responsive inline SVG built with `document.createElementNS(\"http://www.w3.org/2000/svg\", \"svg\")` and a viewBox of `0 0 640 380`, width 100%, or simple HTML elements created with `document.createElement`. Setting `stage.innerHTML` to static SVG markup is also allowed, but never include interactive controls or event-handler attributes.",
        "- The host owns all action buttons. Render must not create or draw button, input, select, textarea or contenteditable elements, must not attach click/pointer/keyboard listeners, and must not navigate or post messages.",
        "- Use only the warm-dark palette: canvas #121117, panel #1f1e23, raised #2e2d33, ink #f7f6f3, muted #a8a6b0, faint #85838e, accent #d7b56d, success #52b788, warning #e3aa5f, danger #e37b76. Use system fonts. No external fonts, images, URLs, scripts, stylesheets or libraries.",
        "- Keep the stage readable at 380px and at 1024px wide with no horizontal overflow. Use a viewBox and avoid fixed pixel widths. No `window`, `globalThis`, `location`, `history`, `console`, timers, `Math.random`, `Date`, `fetch`, `eval`, `Function`, `postMessage` or `addEventListener`.",
        "- Use short labels and clear marks; keep gauges, bars, legends and readout labels in the dedicated readout band, never over the main diagram. Avoid dense paragraphs. Transition/animation is optional and must not rely on timers; the host disables motion under prefers-reduced-motion.",
        "",
        STAGE_LAYOUT_PROMPT,
        "",
        "VERIFICATION CHECKLIST",
        "- The host replays `policies.informed` with seed 1: every action must be legal in order, the final status must be \"won\", and the replay must stay under 900ms.",
        "- The host replays `policies.misconception` with seed 1: every action must be legal in order, the final status must be \"lost\", and the replay must stay under 900ms.",
        "- Every knowledge rule Kx must appear as \"Kx:follow\" in the informed trace and \"Kx:violate\" in the misconception trace; every trace tag must be a valid Kx:follow/violate reference to a declared rule.",
        "- Two resets with the same seed must produce identical state. The module is audited for forbidden APIs, external URLs, controls in render and `</script>`.",
        "- The rendered page must fit without horizontal scrolling at 1024px and 380px, with no console errors or network requests, including under reduced motion.",
        "- The geometry check requires the scene group inside its background panel and the readouts band completely separate from the scene; paths or gauges that spill outside their panel fail verification.",
        "",
        "Return one JSON object with keys copy, knowledge, policies, rules, render.",
      ]
        .filter((line) => line !== undefined)
        .join("\n"),
    },
    {
      role: "user",
      content: [
        `Concept: ${brief.concept}`,
        `Objective: ${brief.objective}`,
        `Why this node is on the path: ${brief.nodeReason}`,
        `Capability focus: ${brief.capability}`,
        `Target tier: ${brief.targetTier}`,
        `Lesson title: ${brief.lessonTitle}`,
        `Game context: ${brief.mode}`,
        ...(brief.phases && brief.phases.length > 0
          ? ["Composite phases (use these in rules.phase and the scene):", ...brief.phases.map((phase) => `- ${phase}`)]
          : []),
        "",
        "Key points the lesson teaches:",
        ...brief.keyPoints.map((point) => `- ${point}`),
        "",
        "Checks the lesson asks (use them to ground the misconception and the win condition):",
        checks,
        "",
        "Design the game module now. Make both policies executable action sequences and tag every declared knowledge rule in both traces.",
      ].join("\n"),
    },
  ];
  if (repair) messages.push({ role: "user", content: repair });
  return messages;
}

export async function buildGame(
  gateway: ModelGateway,
  request: GameRequest,
): Promise<GameModule> {
  const result = await gateway.generateJson({
    model: request.model,
    messages: gameMessages(request),
    schema: GameModuleSchema,
    schemaName: "decision_game",
    maxOutputTokens: 12_000,
    temperature: request.failures && request.failures.length > 0 ? 0.6 : 0.35,
    signal: request.signal,
  });
  return GameModuleSchema.parse(result.value);
}
