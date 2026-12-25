"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";

import { removeSessionActivity } from "@/lib/server/activity";
import { getSessionStore } from "@/lib/server/store";

export interface StartSessionState {
  status: "idle" | "error";
  message?: string;
  fieldErrors?: Record<string, string>;
}

const StartSessionInput = z.object({
  topic: z
    .string()
    .trim()
    .min(3, "Give the topic at least three characters.")
    .max(500, "Keep the topic under 500 characters."),
  goal: z
    .string()
    .trim()
    .max(500, "Keep the goal under 500 characters.")
    .optional()
    .transform((value) => (value && value.length > 0 ? value : undefined)),
  memory: z.enum(["carry", "fresh"]).default("carry"),
});

export async function startSessionAction(
  _previous: StartSessionState,
  formData: FormData,
): Promise<StartSessionState> {
  const submitted = Object.fromEntries(formData);
  const parsed = StartSessionInput.safeParse(submitted);

  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of parsed.error.issues) {
      const field = issue.path[0];
      if (typeof field === "string" && !fieldErrors[field]) fieldErrors[field] = issue.message;
    }
    return {
      status: "error",
      message: "Check the topic and try again.",
      fieldErrors,
    };
  }

  const { topic, goal, memory } = parsed.data;
  const session = await getSessionStore().createSession({
    title: titleFromTopic(topic),
    topic,
    memoryPolicy: { mode: memory, persistSession: memory === "carry" },
  });

  if (goal) await getSessionStore().updateSession(session.id, { goal });

  revalidatePath("/");
  redirect(`/sessions/${session.id}`);
}

export async function archiveSessionAction(formData: FormData): Promise<void> {
  const id = String(formData.get("sessionId") ?? "");
  const store = getSessionStore();
  const session = await store.getSession(id).catch(() => null);
  if (!session) return;
  await store.appendEvent(session.id, "session.archived", { reason: "archived by learner" });
  await store.updateSession(session.id, { status: "abandoned" });
  revalidatePath("/");
  redirect("/");
}

export async function deleteSessionAction(formData: FormData): Promise<void> {
  const id = String(formData.get("sessionId") ?? "");
  const store = getSessionStore();
  const session = await store.getSession(id).catch(() => null);
  await store.deleteSession(id);
  // Fresh-start sessions never touched learner memory, so deletion leaves it alone.
  if (session && session.memoryPolicy.mode !== "fresh") {
    await removeSessionActivity(id);
  }
  revalidatePath("/memory");
  revalidatePath("/");
  redirect("/");
}

function titleFromTopic(topic: string): string {
  const collapsed = topic.replace(/\s+/g, " ").trim();
  const short = collapsed.length > 64 ? `${collapsed.slice(0, 61).trimEnd()}…` : collapsed;
  return short.charAt(0).toUpperCase() + short.slice(1);
}
