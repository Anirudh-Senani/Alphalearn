"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { toActionError, type ActionError } from "@/lib/actions/errors";
import {
  AttemptAnswerSchema,
  ItemIdSchema,
  NodeIdSchema,
  SessionIdSchema,
} from "@/lib/domain/schemas";
import { forgeNodeArtifact } from "@/lib/server/artifact";
import { answerLessonCheck, startLesson } from "@/lib/server/lesson";

export type LessonActionState = { status: "idle" | "ok" } | ActionError;

export type LessonAnswerState =
  | {
      status: "idle" | "ok";
      result?: {
        correct: boolean;
        rationale: string | null;
        explanation: string;
        repair: string;
        insight: string;
        completedNode: boolean;
        checksSolved: boolean;
        gamePending: boolean;
        gameGateOpen: boolean;
        failedRuns: number;
        needsDecision: boolean;
        needsFreshChecks: boolean;
        cleanSweep: boolean;
        answeredCount: number;
        correctCount: number;
        packageMisses: number;
        checkTotal: number;
        checkNumber: number;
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
  | ActionError;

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
    return toActionError(error, "The lesson step could not be completed.");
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
    return toActionError(error, "The lesson step could not be completed.");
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
    return toActionError(error, "The lesson step could not be completed.");
  }
}

