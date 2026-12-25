"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import type { ExtensionView } from "@/lib/server/extension";
import { submitLessonExtension } from "@/lib/server/extension";

export type ExtensionActionState =
  | { status: "idle" | "ok" }
  | { status: "error"; message: string }
  | { status: "ok"; view: ExtensionView };

const ExtensionSchema = z.object({
  sessionId: z.string().regex(/^ses_[a-zA-Z0-9_-]+$/),
  nodeId: z.string().regex(/^nod_[a-zA-Z0-9_-]+$/),
  response: z.string().trim().min(1).max(1200),
});

export async function submitExtensionAction(input: {
  sessionId: string;
  nodeId: string;
  response: string;
}): Promise<ExtensionActionState> {
  const parsed = ExtensionSchema.safeParse(input);
  if (!parsed.success) {
    return { status: "error", message: "Write a short connection, or skip with No idea yet." };
  }
  try {
    const view = await submitLessonExtension(parsed.data);
    revalidatePath(`/sessions/${parsed.data.sessionId}`);
    return { status: "ok", view };
  } catch (error) {
    return {
      status: "error",
      message:
        error instanceof Error
          ? error.message.slice(0, 300)
          : "The optional extension could not be saved. The completed lesson is unchanged.",
    };
  }
}
