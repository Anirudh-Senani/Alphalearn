"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { toActionError, type ActionError } from "@/lib/actions/errors";
import { assertTransition } from "@/lib/domain/phases";
import { SessionIdSchema } from "@/lib/domain/schemas";
import { getSessionStore } from "@/lib/server/store";

export type ReportActionState = { status: "idle" | "ok" } | ActionError;

const Schema = z.object({ sessionId: SessionIdSchema });

export async function continueToExploreAction(
  _previous: ReportActionState,
  formData: FormData,
): Promise<ReportActionState> {
  const parsed = Schema.safeParse({ sessionId: formData.get("sessionId") });
  if (!parsed.success) return { status: "error", message: "Unknown session." };

  try {
    const store = getSessionStore();
    const session = await store.getSession(parsed.data.sessionId);
    if (!session) return { status: "error", message: "Unknown session." };
    if (session.phase === "explore") {
      return { status: "ok" };
    }
    if (session.phase !== "report") {
      return { status: "error", message: "The report is not open." };
    }
    assertTransition("report", "explore");
    await store.updateSession(parsed.data.sessionId, { phase: "explore" });
    revalidatePath(`/sessions/${parsed.data.sessionId}`);
    revalidatePath("/");
    return { status: "ok" };
  } catch (error) {
    return toActionError(error, "The exploration step could not be opened.");
  }
}
