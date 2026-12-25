"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { recordOrientationChoice, type OrientationView } from "@/lib/server/activity";

export type OrientationActionState =
  | { status: "idle" | "ok"; view?: OrientationView }
  | { status: "error"; message: string };

const OrientationChoiceSchema = z.object({
  sessionId: z.string().regex(/^ses_[a-zA-Z0-9_-]+$/),
  actionId: z.string().trim().min(1).max(80),
});

export async function recordOrientationChoiceAction(input: {
  sessionId: string;
  actionId: string;
}): Promise<OrientationActionState> {
  const parsed = OrientationChoiceSchema.safeParse(input);
  if (!parsed.success) return { status: "error", message: "That orientation choice could not be read." };
  try {
    const view = await recordOrientationChoice(parsed.data.sessionId, parsed.data.actionId);
    if (!view) return { status: "error", message: "The diagnostic step is no longer waiting for orientation." };
    revalidatePath(`/sessions/${parsed.data.sessionId}`);
    return { status: "ok", ...(view ? { view } : {}) };
  } catch (error) {
    return {
      status: "error",
      message:
        error instanceof Error
          ? error.message.slice(0, 300)
          : "Orientation could not be recorded. Skipping still opens the diagnostic.",
    };
  }
}
