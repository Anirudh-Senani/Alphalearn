"use server";

import { revalidatePath } from "next/cache";

import { SessionIdSchema } from "@/lib/domain/schemas";
import { isModelError } from "@/lib/model/types";
import { PathError } from "@/lib/path/plan";
import { generatePath, startLearning } from "@/lib/server/path";

export interface PathActionState {
  status: "idle" | "ok" | "error";
  kind?: "budget" | "auth" | "model" | "validation" | "unavailable";
  message?: string;
  detail?: string;
}

export async function generatePathAction(
  _previous: PathActionState,
  formData: FormData,
): Promise<PathActionState> {
  const parsed = SessionIdSchema.safeParse(formData.get("sessionId"));
  if (!parsed.success) return { status: "error", message: "Unknown session." };

  try {
    await generatePath(parsed.data);
    revalidatePath(`/sessions/${parsed.data}`);
    return { status: "ok" };
  } catch (error) {
    return pathError(error);
  }
}

export async function startLearningAction(
  _previous: PathActionState,
  formData: FormData,
): Promise<PathActionState> {
  const parsed = SessionIdSchema.safeParse(formData.get("sessionId"));
  if (!parsed.success) return { status: "error", message: "Unknown session." };

  try {
    await startLearning(parsed.data);
    revalidatePath(`/sessions/${parsed.data}`);
    revalidatePath("/");
    return { status: "ok" };
  } catch (error) {
    return pathError(error);
  }
}

function pathError(error: unknown): PathActionState {
  if (error instanceof PathError) {
    return { status: "error", kind: "validation", message: error.message, detail: error.detail };
  }
  if (isModelError(error)) {
    if (error.kind === "budget") {
      return {
        status: "error",
        kind: "budget",
        message: error.message,
        detail: "Raise the budget or override it in Settings.",
      };
    }
    if (error.kind === "auth") {
      return {
        status: "error",
        kind: "auth",
        message: error.message,
        detail: "Check the key in Settings.",
      };
    }
    if (error.kind === "unsupported" && /Settings/i.test(error.message)) {
      return { status: "error", kind: "unavailable", message: error.message };
    }
    return { status: "error", kind: "model", message: error.message, detail: error.detail?.slice(0, 500) };
  }
  if (error instanceof Error) {
    return { status: "error", kind: "validation", message: error.message };
  }
  return { status: "error", message: "The path step could not be completed." };
}
