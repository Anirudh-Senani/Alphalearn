"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";

import { toActionError, type ActionError } from "@/lib/actions/errors";
import { SessionIdSchema } from "@/lib/domain/schemas";
import { QUEST_KINDS } from "@/lib/explore/state";
import { completeSession, startQuest, startRelatedGoal } from "@/lib/server/explore";

export type ExploreActionState = { status: "idle" | "ok" } | ActionError;

const QuestSchema = z.object({
  sessionId: SessionIdSchema,
  kind: z.enum(QUEST_KINDS),
});

export async function startQuestAction(
  _previous: ExploreActionState,
  formData: FormData,
): Promise<ExploreActionState> {
  const parsed = QuestSchema.safeParse({
    sessionId: formData.get("sessionId"),
    kind: formData.get("kind"),
  });
  if (!parsed.success) return { status: "error", message: "Unknown side quest." };
  try {
    await startQuest(parsed.data.sessionId, parsed.data.kind);
    revalidatePath(`/sessions/${parsed.data.sessionId}`);
    return { status: "ok" };
  } catch (error) {
    return toActionError(error, "The side quest could not be built.");
  }
}

const RelatedSchema = z.object({
  sessionId: SessionIdSchema,
  topic: z.string().trim().min(3).max(500),
  goal: z.string().trim().max(500),
});

export async function startRelatedGoalAction(
  _previous: ExploreActionState,
  formData: FormData,
): Promise<ExploreActionState> {
  const parsed = RelatedSchema.safeParse({
    sessionId: formData.get("sessionId"),
    topic: formData.get("topic"),
    goal: formData.get("goal"),
  });
  if (!parsed.success) {
    return { status: "error", message: "Give the related goal a topic of at least three characters." };
  }
  let next: string;
  try {
    next = await startRelatedGoal(parsed.data.sessionId, {
      topic: parsed.data.topic,
      goal: parsed.data.goal,
    });
  } catch (error) {
    return toActionError(error, "The related session could not be started.");
  }
  revalidatePath("/");
  redirect(`/sessions/${next}`);
}

const CloseSchema = z.object({ sessionId: SessionIdSchema });

export async function completeSessionAction(
  _previous: ExploreActionState,
  formData: FormData,
): Promise<ExploreActionState> {
  const parsed = CloseSchema.safeParse({ sessionId: formData.get("sessionId") });
  if (!parsed.success) return { status: "error", message: "Unknown session." };
  try {
    await completeSession(parsed.data.sessionId);
  } catch (error) {
    return toActionError(error, "The session could not be closed.");
  }
  revalidatePath(`/sessions/${parsed.data.sessionId}`);
  revalidatePath("/");
  redirect(`/sessions/${parsed.data.sessionId}`);
}
