import { z } from "zod";

/**
 * The game contract, adapted from Game-Anything's deterministic browser kernel
 * and knowledge-tag protocol (MIT; see docs/adr/0003-licensing-and-reuse.md).
 *
 * A model authors one JSON module: copy, knowledge rules, two action policies,
 * a pure rules expression and a stage render function. The host owns the card,
 * the kernel, the action buttons, the HUD and the sandbox. The model can never
 * add a script tag, a network call, a control or harness code of its own.
 */

export const ArtifactKindSchema = z.enum(["explain", "game"]);
export type ArtifactKind = z.infer<typeof ArtifactKindSchema>;

export const GAME_HARNESS_GLOBAL = "__alphalearnGame";
export const GAME_HARNESS_METHODS = [
  "reset",
  "state",
  "legalActions",
  "step",
  "actionTags",
  "status",
  "progress",
  "phase",
  "trace",
] as const;

export const KnowledgeRuleSchema = z.object({
  /** K1, K2, ... referenced by action tags such as "K1:follow". */
  id: z.string().trim().regex(/^K[1-9]\d?$/),
  /** One learner-facing sentence naming the idea this rule tests. */
  statement: z.string().trim().min(1).max(400),
  /** Optional source note (textbook, paper); no URLs. */
  source: z.string().trim().min(1).max(240).optional(),
});
export type KnowledgeRule = z.infer<typeof KnowledgeRuleSchema>;

export const GamePoliciesSchema = z.object({
  /** Action ids, in order, that play the concept correctly from the start. */
  informed: z.array(z.string().trim().min(1).max(80)).min(3).max(5),
  /** Action ids, in order, that play the common misconception. */
  misconception: z.array(z.string().trim().min(1).max(80)).min(3).max(5),
});
export type GamePolicies = z.infer<typeof GamePoliciesSchema>;

export const GameCopySchema = z.object({
  title: z.string().trim().min(1).max(120),
  subtitle: z.string().trim().min(1).max(280),
  goal: z.string().trim().min(1).max(240),
  howTo: z.string().trim().min(1).max(600),
  /** Plain one-sentence consequence when the goal is met. */
  resultWon: z.string().trim().min(1).max(240),
  /** Plain one-sentence consequence when the goal is not met. */
  resultLost: z.string().trim().min(1).max(240),
});
export type GameCopy = z.infer<typeof GameCopySchema>;

export const GameProposalSchema = z.object({
  copy: GameCopySchema,
  knowledge: z.array(KnowledgeRuleSchema).min(1).max(4),
  policies: GamePoliciesSchema,
  /**
   * JS expression evaluating to the pure rules object:
   * { init(seed), actions(state), apply(state, actionId), status(state),
   *   tags(state, actionId), progress?(state), phase?(state), describe?(state) }.
   */
  rules: z.string().trim().min(120).max(18_000),
  /**
   * JS function expression render(stage, state, view) that redraws the stage.
   * It receives only the stage element and a plain snapshot of state.
   */
  render: z.string().trim().min(120).max(18_000),
});
export type GameProposal = z.infer<typeof GameProposalSchema>;
export type GameModule = GameProposal;

/** Alias kept explicit for the forge/store boundary. */
export const GameModuleSchema = GameProposalSchema;

/**
 * Host-built brief for one path node. It is the stable input to game
 * authoring and the cache key; the model never sees raw session state.
 */
export const GameBriefSchema = z.object({
  concept: z.string().trim().min(1).max(200),
  objective: z.string().trim().min(1).max(600),
  nodeReason: z.string().trim().min(1).max(1200),
  /** Where the game is played: lesson, blind diagnostic, composite final or side quest. */
  mode: z.enum(["lesson", "diagnostic", "final", "quest"]).default("lesson"),
  /** Named phases for a composite game (the final review uses three). */
  phases: z.array(z.string().trim().min(1).max(80)).min(1).max(6).optional(),
  /** When true the host grades after the run and the shell hides win/loss in play. */
  blind: z.boolean().optional(),
  capability: z.enum(["compute", "interpret", "predict", "debug", "explain", "transfer"]),
  targetTier: z.number().int().min(1).max(6),
  lessonTitle: z.string().trim().min(1).max(200),
  keyPoints: z.array(z.string().trim().min(1).max(400)).min(2).max(4),
  checks: z
    .array(
      z.object({
        type: z.enum(["mcq", "numeric"]),
        capability: z.enum(["compute", "interpret", "predict", "debug", "explain", "transfer"]),
        tier: z.number().int().min(1).max(6),
        prompt: z.string().trim().min(1).max(1200),
        answer: z.string().trim().min(1).max(600),
        explanation: z.string().trim().min(1).max(900),
        misconceptions: z.array(z.string().trim().min(1).max(400)).max(8).default([]),
      }),
    )
    .min(1)
    .max(3),
});
export type GameBrief = z.infer<typeof GameBriefSchema>;

export const GameTraceEntrySchema = z.object({
  turn: z.number().int().positive(),
  id: z.string().min(1).max(80),
  label: z.string().max(160),
  tags: z.array(z.string().max(40)).max(12),
});
export type GameTraceEntry = z.infer<typeof GameTraceEntrySchema>;

export const GameOutcomeSchema = z.enum(["playing", "won", "lost"]);
export type GameOutcome = z.infer<typeof GameOutcomeSchema>;

export const GamePolicyRunsSchema = z.object({
  informed: z.array(GameTraceEntrySchema).min(1).max(12),
  misconception: z.array(GameTraceEntrySchema).min(1).max(12),
});
export type GamePolicyRuns = z.infer<typeof GamePolicyRunsSchema>;

/** The wire message the sandboxed game posts to its host page. */
export const GameMessageSchema = z.object({
  type: z.literal("alphalearn:game"),
  version: z.literal(1).default(1),
  seed: z.number().int().nonnegative(),
  status: GameOutcomeSchema,
  /** True once the run has no further moves, even when a blind shell hides status. */
  ready: z.boolean().optional(),
  progress: z.number().min(0).max(1),
  phase: z.string().max(40),
  trace: z.array(GameTraceEntrySchema).max(12),
});
export type GameMessage = z.infer<typeof GameMessageSchema>;

/** Host-to-frame reset message, used when the page decides the next run seed. */
export const GameResetMessageSchema = z.object({
  type: z.literal("alphalearn:game:reset"),
  seed: z.number().int().nonnegative(),
});
export type GameResetMessage = z.infer<typeof GameResetMessageSchema>;

export const GameTagSchema = z
  .string()
  .trim()
  .regex(/^K[1-9]\d?:(follow|violate)$/);
export type GameTag = z.infer<typeof GameTagSchema>;
