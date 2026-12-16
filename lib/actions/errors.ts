import { isModelError } from "@/lib/model/types";

export interface ActionError {
  status: "error";
  kind?: "budget" | "auth" | "model" | "validation" | "unavailable";
  message: string;
  detail?: string;
}

/** Map a thrown provider, storage or validation error onto UI copy. */
export function toActionError(error: unknown, fallback: string): ActionError {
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
      return { status: "error", kind: "auth", message: error.message, detail: "Check the key in Settings." };
    }
    if (error.kind === "unsupported" && /Settings/i.test(error.message)) {
      return { status: "error", kind: "unavailable", message: error.message };
    }
    return { status: "error", kind: "model", message: error.message, detail: error.detail?.slice(0, 500) };
  }
  if (error instanceof Error) {
    return { status: "error", kind: "validation", message: error.message };
  }
  return { status: "error", message: fallback };
}
