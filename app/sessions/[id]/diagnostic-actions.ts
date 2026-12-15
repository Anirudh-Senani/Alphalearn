"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { BlueprintError } from "@/lib/diagnostic/blueprint";
import { assertTransition } from "@/lib/domain/phases";
import { readDiagnostic } from "@/lib/diagnostic/state";
import {
  AttemptAnswerSchema,
  ItemIdSchema,
  SessionIdSchema,
} from "@/lib/domain/schemas";
import { isModelError } from "@/lib/model/types";
import {
  finishDiagnostic,
  skipDiagnosticItem,
  startDiagnostic,
  submitDiagnosticAnswer,
} from "@/lib/server/diagnostic";
import { getSessionStore } from "@/lib/server/store";

export interface DiagnosticActionState {
  status: "idle" | "ok" | "error";
  kind?: "budget" | "auth" | "model" | "validation" | "unavailable";
  message?: string;
  detail?: string;
}

const TelemetrySchema = z.object({
  totalMs: z.number().int().nonnegative().max(3_600_000),
  firstInteractionMs: z.number().int().nonnegative().max(3_600_000).optional(),
  decisionMs: z.number().int().nonnegative().max(3_600_000).optional(),
  selectionTrace: z
    .array(
      z.object({
        optionId: z.string().min(1).max(20),
        atMs: z.number().int().nonnegative().max(3_600_000),
      }),
    )
    .max(100)
    .default([]),
  revisionCount: z.number().int().nonnegative().max(10_000).default(0),
  rewriteCount: z.number().int().nonnegative().max(10_000).default(0),
  skipped: z.boolean().default(false),
});

const SubmitSchema = z.object({
  sessionId: SessionIdSchema,
  itemId: ItemIdSchema,
  answer: AttemptAnswerSchema,
  telemetry: TelemetrySchema,
  expired: z.boolean().optional(),
});

const SkipSchema = z.object({
  sessionId: SessionIdSchema,
  itemId: ItemIdSchema,
  telemetry: TelemetrySchema,
});

const FinishSchema = z.object({
  sessionId: SessionIdSchema,
  reason: z.enum(["finished", "timeout"]),
  answer: AttemptAnswerSchema.optional(),
  telemetry: TelemetrySchema.optional(),
});

export async function startDiagnosticAction(
  _previous: DiagnosticActionState,
  formData: FormData,
): Promise<DiagnosticActionState> {
  const parsed = SessionIdSchema.safeParse(formData.get("sessionId"));
  if (!parsed.success) return { status: "error", message: "Unknown session." };

  try {
    await startDiagnostic(parsed.data);
    revalidatePath(`/sessions/${parsed.data}`);
    return { status: "ok" };
  } catch (error) {
    return diagnosticError(error, "The diagnostic could not be built.");
  }
}

export async function submitAnswerAction(input: unknown): Promise<DiagnosticActionState> {
  const parsed = SubmitSchema.safeParse(input);
  if (!parsed.success) {
    return {
      status: "error",
      kind: "validation",
      message: parsed.error.issues[0]?.message ?? "Check the answer.",
    };
  }

  try {
    await submitDiagnosticAnswer(parsed.data.sessionId, parsed.data);
    revalidatePath(`/sessions/${parsed.data.sessionId}`);
    return { status: "ok" };
  } catch (error) {
    return diagnosticError(error, "The answer could not be recorded.");
  }
}

export async function skipItemAction(input: unknown): Promise<DiagnosticActionState> {
  const parsed = SkipSchema.safeParse(input);
  if (!parsed.success) {
    return { status: "error", kind: "validation", message: "Check the skip request." };
  }

  try {
    await skipDiagnosticItem(parsed.data.sessionId, parsed.data);
    revalidatePath(`/sessions/${parsed.data.sessionId}`);
    return { status: "ok" };
  } catch (error) {
    return diagnosticError(error, "The skip could not be recorded.");
  }
}

export async function finishDiagnosticAction(input: unknown): Promise<DiagnosticActionState> {
  const parsed = FinishSchema.safeParse(input);
  if (!parsed.success) {
    return { status: "error", kind: "validation", message: "Check the finish request." };
  }

  try {
    await finishDiagnostic(parsed.data.sessionId, {
      reason: parsed.data.reason,
      answer: parsed.data.answer,
      telemetry: parsed.data.telemetry,
    });
    revalidatePath(`/sessions/${parsed.data.sessionId}`);
    revalidatePath("/");
    return { status: "ok" };
  } catch (error) {
    return diagnosticError(error, "The diagnostic could not be closed.");
  }
}

/** Reject payloads that cannot belong to their item without loading the item here. */
export async function continueToProfileAction(
  _previous: DiagnosticActionState,
  formData: FormData,
): Promise<DiagnosticActionState> {
  const parsed = SessionIdSchema.safeParse(formData.get("sessionId"));
  if (!parsed.success) return { status: "error", message: "Unknown session." };

  const store = getSessionStore();
  const session = await store.getSession(parsed.data);
  if (!session) return { status: "error", message: "Unknown session." };

  const completed = readDiagnostic(await store.readEvents(session.id)).completed;
  if (!completed) {
    return { status: "error", message: "Close the diagnostic before moving on." };
  }

  try {
    assertTransition(session.phase, "profile");
  } catch {
    return { status: "error", message: "This session is no longer at the diagnostic step." };
  }

  await store.updateSession(session.id, { phase: "profile" });
  revalidatePath(`/sessions/${session.id}`);
  revalidatePath("/");
  return { status: "ok" };
}

/** Close a timed section that expired while no item was on screen. */
export async function finishExpiredAction(
  _previous: DiagnosticActionState,
  formData: FormData,
): Promise<DiagnosticActionState> {
  const parsed = SessionIdSchema.safeParse(formData.get("sessionId"));
  if (!parsed.success) return { status: "error", message: "Unknown session." };

  try {
    await finishDiagnostic(parsed.data, { reason: "timeout" });
    revalidatePath(`/sessions/${parsed.data}`);
    revalidatePath("/");
    return { status: "ok" };
  } catch (error) {
    return diagnosticError(error, "The diagnostic could not be closed.");
  }
}

function diagnosticError(error: unknown, fallback: string): DiagnosticActionState {
  if (error instanceof BlueprintError) {
    return { status: "error", kind: "model", message: error.message, detail: error.detail };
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
      return {
        status: "error",
        kind: "unavailable",
        message: error.message,
      };
    }
    return {
      status: "error",
      kind: "model",
      message: error.message,
      detail: error.detail?.slice(0, 500),
    };
  }
  if (error instanceof Error) {
    return { status: "error", kind: "validation", message: error.message };
  }
  return { status: "error", message: fallback };
}
