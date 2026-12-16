"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { toActionError, type ActionError } from "@/lib/actions/errors";
import {
  AttemptAnswerSchema,
  ItemIdSchema,
  SessionIdSchema,
} from "@/lib/domain/schemas";
import {
  answerFinalItem,
  finishFinal,
  returnToLearn,
  startFinal,
} from "@/lib/server/final";

export type FinalActionState = { status: "idle" | "ok" } | ActionError;

export type FinalAnswerState =
  | { status: "idle" | "ok"; passed?: boolean }
  | ActionError;

const StartSchema = z.object({ sessionId: SessionIdSchema });

export async function startFinalAction(
  _previous: FinalActionState,
  formData: FormData,
): Promise<FinalActionState> {
  const parsed = StartSchema.safeParse({ sessionId: formData.get("sessionId") });
  if (!parsed.success) return { status: "error", message: "Unknown session." };
  try {
    await startFinal(parsed.data.sessionId);
    revalidatePath(`/sessions/${parsed.data.sessionId}`);
    return { status: "ok" };
  } catch (error) {
    return toActionError(error, "The final review could not be built.");
  }
}

const AnswerSchema = z.object({
  sessionId: SessionIdSchema,
  itemId: ItemIdSchema,
  answer: AttemptAnswerSchema,
  totalMs: z.number().int().nonnegative().max(7_200_000).optional(),
  expired: z.boolean().optional(),
});

export async function answerFinalAction(input: {
  sessionId: string;
  itemId: string;
  answer: z.infer<typeof AttemptAnswerSchema>;
  totalMs?: number;
  expired?: boolean;
}): Promise<FinalAnswerState> {
  const parsed = AnswerSchema.safeParse(input);
  if (!parsed.success) return { status: "error", message: "That answer could not be read." };
  try {
    const result = await answerFinalItem(parsed.data.sessionId, parsed.data);
    revalidatePath(`/sessions/${parsed.data.sessionId}`);
    revalidatePath("/");
    return { status: "ok", passed: result.passed };
  } catch (error) {
    return toActionError(error, "The answer could not be recorded.");
  }
}

const FinishSchema = z.object({
  sessionId: SessionIdSchema,
  reason: z.enum(["finished", "timeout"]),
  itemId: ItemIdSchema.optional(),
  answer: AttemptAnswerSchema.optional(),
  totalMs: z.number().int().nonnegative().max(7_200_000).optional(),
});

export async function finishFinalAction(input: {
  sessionId: string;
  reason: "finished" | "timeout";
  itemId?: string;
  answer?: z.infer<typeof AttemptAnswerSchema>;
  totalMs?: number;
}): Promise<FinalAnswerState> {
  const parsed = FinishSchema.safeParse(input);
  if (!parsed.success) return { status: "error", message: "The review could not be closed." };
  try {
    const evaluation = await finishFinal(parsed.data.sessionId, {
      reason: parsed.data.reason,
      itemId: parsed.data.itemId,
      answer: parsed.data.answer,
      totalMs: parsed.data.totalMs,
    });
    revalidatePath(`/sessions/${parsed.data.sessionId}`);
    revalidatePath("/");
    return { status: "ok", passed: evaluation?.passed };
  } catch (error) {
    return toActionError(error, "The final review could not be graded.");
  }
}

export async function returnToLearnAction(
  _previous: FinalActionState,
  formData: FormData,
): Promise<FinalActionState> {
  const parsed = StartSchema.safeParse({ sessionId: formData.get("sessionId") });
  if (!parsed.success) return { status: "error", message: "Unknown session." };
  try {
    await returnToLearn(parsed.data.sessionId);
    revalidatePath(`/sessions/${parsed.data.sessionId}`);
    revalidatePath("/");
    return { status: "ok" };
  } catch (error) {
    return toActionError(error, "The session could not return to the learn step.");
  }
}
