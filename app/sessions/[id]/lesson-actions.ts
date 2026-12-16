"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import {
  AttemptAnswerSchema,
  ItemIdSchema,
  NodeIdSchema,
  SessionIdSchema,
} from "@/lib/domain/schemas";
import { isModelError } from "@/lib/model/types";
import { forgeNodeArtifact } from "@/lib/server/artifact";
import { answerLessonCheck, startLesson } from "@/lib/server/lesson";

export interface LessonActionState {
  status: "idle" | "ok" | "error";
  kind?: "budget" | "auth" | "model" | "validation" | "unavailable";
  message?: string;
  detail?: string;
}

export interface LessonAnswerState extends LessonActionState {
  result?: {
    correct: boolean;
    rationale: string | null;
    explanation: string;
    repair: string;
    completedNode: boolean;
    needsFreshChecks: boolean;
    nextCheck: {
      id: string;
      prompt: string;
      type: "mcq" | "numeric";
      capability: string;
      tier: number;
      options: Array<{ id: string; label: string }>;
    } | null;
  };
}

const StartSchema = z.object({
  sessionId: SessionIdSchema,
  nodeId: NodeIdSchema,
  fresh: z.boolean().default(false),
});

export async function startLessonAction(
  _previous: LessonActionState,
  formData: FormData,
): Promise<LessonActionState> {
  const parsed = StartSchema.safeParse({
    sessionId: formData.get("sessionId"),
    nodeId: formData.get("nodeId"),
    fresh: formData.get("fresh") === "true",
  });
  if (!parsed.success) return { status: "error", message: "Unknown lesson." };

  try {
    await startLesson(parsed.data.sessionId, parsed.data.nodeId, { fresh: parsed.data.fresh });
    revalidatePath(`/sessions/${parsed.data.sessionId}`);
    return { status: "ok" };
  } catch (error) {
    return lessonError(error);
  }
}

const ForgeSchema = z.object({
  sessionId: SessionIdSchema,
  nodeId: NodeIdSchema,
});

export async function forgeArtifactAction(
  _previous: LessonActionState,
  formData: FormData,
): Promise<LessonActionState> {
  const parsed = ForgeSchema.safeParse({
    sessionId: formData.get("sessionId"),
    nodeId: formData.get("nodeId"),
  });
  if (!parsed.success) return { status: "error", message: "Unknown lesson." };

  try {
    await forgeNodeArtifact(parsed.data.sessionId, parsed.data.nodeId, { regenerate: false });
    revalidatePath(`/sessions/${parsed.data.sessionId}`);
    return { status: "ok" };
  } catch (error) {
    return lessonError(error);
  }
}

const AnswerSchema = z.object({
  sessionId: SessionIdSchema,
  nodeId: NodeIdSchema,
  itemId: ItemIdSchema,
  answer: AttemptAnswerSchema,
  totalMs: z.number().int().nonnegative().max(7_200_000).optional(),
});

export async function answerLessonAction(input: {
  sessionId: string;
  nodeId: string;
  itemId: string;
  answer: z.infer<typeof AttemptAnswerSchema>;
  totalMs?: number;
}): Promise<LessonAnswerState> {
  const parsed = AnswerSchema.safeParse(input);
  if (!parsed.success) return { status: "error", message: "That answer could not be read." };

  try {
    const result = await answerLessonCheck(parsed.data.sessionId, {
      nodeId: parsed.data.nodeId,
      itemId: parsed.data.itemId,
      answer: parsed.data.answer,
      totalMs: parsed.data.totalMs,
    });
    return { status: "ok", result };
  } catch (error) {
    return lessonError(error);
  }
}

function lessonError(error: unknown): LessonActionState {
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
  return { status: "error", message: "The lesson step could not be completed." };
}
