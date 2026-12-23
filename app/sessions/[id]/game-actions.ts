"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { toActionError } from "@/lib/actions/errors";
import { NodeIdSchema, SessionIdSchema } from "@/lib/domain/schemas";
import type { GameRunResultView } from "@/lib/artifact/game-view";
import {
  answerGameInsight,
  decideGameByChecks,
  submitGameRun,
} from "@/lib/server/game";

const GameContextSchema = z.enum(["lesson", "diagnostic", "final", "quest"]);

const SubmitSchema = z.object({
  sessionId: SessionIdSchema,
  gameKey: z.string().regex(/^[a-f0-9]{64}$/),
  context: GameContextSchema,
  nodeId: NodeIdSchema.optional(),
  seed: z.number().int().nonnegative(),
  actionIds: z.array(z.string().trim().min(1).max(80)).max(12),
});

export type GameSubmitState =
  | { status: "playing" }
  | { status: "finished"; result: GameRunResultView }
  | { status: "error"; message: string; kind?: string; detail?: string };

/** Grade one completed run on the server from the action ids only. */
export async function submitGameAction(input: unknown): Promise<GameSubmitState> {
  const parsed = SubmitSchema.safeParse(input);
  if (!parsed.success) {
    return { status: "error", message: "That game run could not be read." };
  }
  try {
    const outcome = await submitGameRun(parsed.data);
    revalidatePath(`/sessions/${parsed.data.sessionId}`);
    if (outcome.status === "playing") {
      return { status: "playing" };
    }
    return { status: "finished", result: outcome.result };
  } catch (error) {
    const mapped = toActionError(error, "The game run could not be graded.");
    return { status: "error", message: mapped.message, kind: mapped.kind, detail: mapped.detail };
  }
}

const DecideSchema = z.object({
  sessionId: SessionIdSchema,
  context: GameContextSchema,
  nodeId: NodeIdSchema.optional(),
});

export type GameDecideState =
  | { status: "ok"; cleared?: boolean }
  | { status: "error"; message: string };

/** After three failed runs (or a failed forge), let the checks decide. */
export async function decideGameAction(input: unknown): Promise<GameDecideState> {
  const parsed = DecideSchema.safeParse(input);
  if (!parsed.success) return { status: "error", message: "That game decision could not be read." };
  try {
    const result = await decideGameByChecks(parsed.data);
    // Lesson and quest keep the cleared panel up until the learner presses
    // Continue, so the decision updates local state without replacing the view.
    if (parsed.data.context === "final" || parsed.data.context === "diagnostic") {
      revalidatePath(`/sessions/${parsed.data.sessionId}`);
    }
    return { status: "ok", cleared: result.cleared };
  } catch (error) {
    return { status: "error", message: toActionError(error, "The checks could not decide.").message };
  }
}

const InsightAnswerSchema = z.object({
  sessionId: SessionIdSchema,
  context: GameContextSchema,
  nodeId: NodeIdSchema.optional(),
  gameKey: z.string().regex(/^[a-f0-9]{64}$/).optional(),
  response: z.enum(["confirmed", "corrected"]),
  assumption: z.string().trim().min(1).max(800),
  patternId: z.string().max(20).optional(),
});

export type GameInsightAnswerState =
  | { status: "ok"; repair: string; response: "confirmed" | "corrected"; assumption: string }
  | { status: "error"; message: string };

/** Record the learner's confirmation or correction and return its repair. */
export async function answerGameInsightAction(input: unknown): Promise<GameInsightAnswerState> {
  const parsed = InsightAnswerSchema.safeParse(input);
  if (!parsed.success) {
    return { status: "error", message: "Write what the trace showed before saving." };
  }
  try {
    const result = await answerGameInsight(parsed.data);
    revalidatePath(`/sessions/${parsed.data.sessionId}`);
    return {
      status: "ok",
      repair: result.repair,
      response: parsed.data.response,
      assumption: parsed.data.assumption,
    };
  } catch (error) {
    return { status: "error", message: toActionError(error, "The reading could not be saved.").message };
  }
}
