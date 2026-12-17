"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { toActionError, type ActionError } from "@/lib/actions/errors";
import {
  AttemptAnswerSchema,
  ItemIdSchema,
  RefreshKindSchema,
  SessionIdSchema,
} from "@/lib/domain/schemas";
import {
  acknowledgeRefresh,
  answerRefreshItem,
  skipRefresh,
  startRefreshQuiz,
} from "@/lib/server/refresh";

export type RefreshActionState = { status: "idle" | "ok" } | ActionError;
export type RefreshAnswerState = { status: "idle" | "ok"; completed?: boolean } | ActionError;

const StartSchema = z.object({
  sessionId: SessionIdSchema,
  kind: RefreshKindSchema.optional(),
});
const AcknowledgeSchema = z.object({ sessionId: SessionIdSchema });
const SkipSchema = z.object({
  sessionId: SessionIdSchema,
  kind: RefreshKindSchema,
  reason: z.enum(["learner_declined", "stopped_early"]),
});
const AnswerSchema = z.object({
  sessionId: SessionIdSchema,
  itemId: ItemIdSchema,
  answer: AttemptAnswerSchema,
  totalMs: z.number().int().nonnegative().max(7_200_000).optional(),
});

export async function startRefreshAction(
  _previous: RefreshActionState,
  formData: FormData,
): Promise<RefreshActionState> {
  const parsed = StartSchema.safeParse({
    sessionId: formData.get("sessionId"),
    kind: formData.get("kind") ?? "warm_up",
  });
  if (!parsed.success) return { status: "error", message: "Unknown session." };
  const kind = parsed.data.kind ?? "warm_up";
  try {
    await startRefreshQuiz(parsed.data.sessionId, kind);
    revalidateRefresh(parsed.data.sessionId);
    return { status: "ok" };
  } catch (error) {
    return toActionError(
      error,
      kind === "review" ? "The review could not be built." : "The warm-up could not be built.",
    );
  }
}

export async function skipRefreshAction(
  _previous: RefreshActionState,
  formData: FormData,
): Promise<RefreshActionState> {
  const parsed = SkipSchema.safeParse({
    sessionId: formData.get("sessionId"),
    kind: formData.get("kind") ?? "warm_up",
    reason: formData.get("reason"),
  });
  if (!parsed.success) return { status: "error", message: "Unknown session." };
  try {
    await skipRefresh(parsed.data.sessionId, {
      kind: parsed.data.kind,
      reason: parsed.data.reason,
    });
    revalidateRefresh(parsed.data.sessionId);
    return { status: "ok" };
  } catch (error) {
    return toActionError(error, "The warm-up choice could not be recorded.");
  }
}

export async function answerRefreshAction(input: {
  sessionId: string;
  itemId: string;
  answer: z.infer<typeof AttemptAnswerSchema>;
  totalMs?: number;
}): Promise<RefreshAnswerState> {
  const parsed = AnswerSchema.safeParse(input);
  if (!parsed.success) return { status: "error", message: "That answer could not be read." };
  try {
    const result = await answerRefreshItem(parsed.data.sessionId, {
      itemId: parsed.data.itemId,
      answer: parsed.data.answer,
      totalMs: parsed.data.totalMs,
    });
    revalidateRefresh(parsed.data.sessionId);
    return { status: "ok", completed: result.status === "completed" };
  } catch (error) {
    return toActionError(error, "The answer could not be recorded.");
  }
}

export async function acknowledgeRefreshAction(
  _previous: RefreshActionState,
  formData: FormData,
): Promise<RefreshActionState> {
  const parsed = AcknowledgeSchema.safeParse({ sessionId: formData.get("sessionId") });
  if (!parsed.success) return { status: "error", message: "Unknown session." };
  try {
    await acknowledgeRefresh(parsed.data.sessionId);
    revalidateRefresh(parsed.data.sessionId);
    return { status: "ok" };
  } catch (error) {
    return toActionError(error, "The summary could not be dismissed.");
  }
}

function revalidateRefresh(sessionId: string): void {
  revalidatePath(`/sessions/${sessionId}`);
  revalidatePath(`/sessions/${sessionId}/review`);
  revalidatePath("/");
}
