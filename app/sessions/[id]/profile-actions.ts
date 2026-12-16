"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { AssumptionIdSchema, AssumptionResponseSchema, SessionIdSchema } from "@/lib/domain/schemas";
import {
  answerAssumption,
  continueToPlan,
  generateProfile,
} from "@/lib/server/profile";

export interface ProfileActionState {
  status: "idle" | "ok" | "error";
  message?: string;
}

const AnswerSchema = z.object({
  sessionId: SessionIdSchema,
  assumptionId: AssumptionIdSchema,
  response: AssumptionResponseSchema,
  responseText: z.string().max(2000).optional(),
});

export async function generateProfileAction(
  _previous: ProfileActionState,
  formData: FormData,
): Promise<ProfileActionState> {
  const parsed = SessionIdSchema.safeParse(formData.get("sessionId"));
  if (!parsed.success) return { status: "error", message: "Unknown session." };

  try {
    await generateProfile(parsed.data);
    revalidatePath(`/sessions/${parsed.data}`);
    return { status: "ok" };
  } catch (error) {
    return { status: "error", message: messageFor(error) };
  }
}

export async function answerAssumptionAction(input: unknown): Promise<ProfileActionState> {
  const parsed = AnswerSchema.safeParse(input);
  if (!parsed.success) {
    return { status: "error", message: "Check the checkpoint response." };
  }

  try {
    await answerAssumption(parsed.data.sessionId, {
      assumptionId: parsed.data.assumptionId,
      response: parsed.data.response,
      responseText: parsed.data.responseText,
    });
    revalidatePath(`/sessions/${parsed.data.sessionId}`);
    return { status: "ok" };
  } catch (error) {
    return { status: "error", message: messageFor(error) };
  }
}

export async function continueToPlanAction(
  _previous: ProfileActionState,
  formData: FormData,
): Promise<ProfileActionState> {
  const parsed = SessionIdSchema.safeParse(formData.get("sessionId"));
  if (!parsed.success) return { status: "error", message: "Unknown session." };

  try {
    await continueToPlan(parsed.data);
    revalidatePath(`/sessions/${parsed.data}`);
    revalidatePath("/");
    return { status: "ok" };
  } catch (error) {
    return { status: "error", message: messageFor(error) };
  }
}

function messageFor(error: unknown): string {
  if (error instanceof Error && error.message) return error.message;
  return "The profile step could not be completed.";
}
