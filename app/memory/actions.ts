"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";

import { toActionError, type ActionError } from "@/lib/actions/errors";
import {
  correctActivityObservation,
  reviewActivityPattern,
} from "@/lib/server/activity";
import {
  dismissPattern,
  resetLearnerData,
  restorePattern,
  runAdvancedAnalysis,
  saveAdvancedThreshold,
  setAdvancedHypothesisDisposition,
} from "@/lib/server/memory";

export type MemoryActionState = { status: "idle" | "ok" } | ActionError;

const PatternIdSchema = z.string().regex(/^pat_[a-z0-9]+$/);
const ThresholdSchema = z.object({
  sessions: z.coerce.number().int().min(1).max(100),
  conceptHistories: z.coerce.number().int().min(1).max(1000),
});
const ObservationIdSchema = z.string().regex(/^eva_[a-zA-Z0-9_-]+$/);
const PatternReviewSchema = z.object({
  patternId: z.string().regex(/^arp_[a-z0-9]+$/),
  review: z.enum(["unreviewed", "confirmed", "corrected", "dismissed"]),
  note: z.string().max(600).optional(),
});
const AdvancedHypothesisDispositionSchema = z.object({
  hypothesisId: z.string().regex(/^hyp_[a-f0-9]{16}$/),
  disposition: z.enum(["open", "confirmed", "dismissed"]),
});

export async function dismissPatternAction(formData: FormData): Promise<void> {
  const parsed = PatternIdSchema.safeParse(formData.get("patternId"));
  if (!parsed.success) return;
  await dismissPattern(parsed.data);
  revalidatePath("/memory");
}

export async function restorePatternAction(formData: FormData): Promise<void> {
  const parsed = PatternIdSchema.safeParse(formData.get("patternId"));
  if (!parsed.success) return;
  await restorePattern(parsed.data);
  revalidatePath("/memory");
}

export async function saveThresholdAction(
  _previous: MemoryActionState,
  formData: FormData,
): Promise<MemoryActionState> {
  const parsed = ThresholdSchema.safeParse({
    sessions: formData.get("sessions"),
    conceptHistories: formData.get("conceptHistories"),
  });
  if (!parsed.success) {
    return {
      status: "error",
      message: "Use 1–100 completed sessions and 1–1000 concept histories.",
    };
  }
  try {
    await saveAdvancedThreshold(parsed.data);
    revalidatePath("/memory");
    return { status: "ok" };
  } catch (error) {
    return toActionError(error, "The threshold could not be saved.");
  }
}

export async function runAdvancedAction(
  _previous: MemoryActionState,
  _formData: FormData,
): Promise<MemoryActionState> {
  try {
    await runAdvancedAnalysis();
    revalidatePath("/memory");
    return { status: "ok" };
  } catch (error) {
    return toActionError(error, "The analysis could not be generated.");
  }
}

export async function reviewAdvancedHypothesisAction(formData: FormData): Promise<void> {
  const parsed = AdvancedHypothesisDispositionSchema.safeParse({
    hypothesisId: formData.get("hypothesisId"),
    disposition: formData.get("disposition"),
  });
  if (!parsed.success) return;
  await setAdvancedHypothesisDisposition(parsed.data.hypothesisId, parsed.data.disposition);
  revalidatePath("/memory");
}

export async function correctObservationAction(formData: FormData): Promise<void> {
  const parsed = z
    .object({
      observationId: ObservationIdSchema,
      note: z.string().trim().min(1).max(600),
    })
    .safeParse({
      observationId: formData.get("observationId"),
      note: formData.get("note"),
    });
  if (!parsed.success) return;
  await correctActivityObservation(parsed.data.observationId, parsed.data.note);
  revalidatePath("/memory");
}

export async function reviewActivityPatternAction(formData: FormData): Promise<void> {
  const parsed = PatternReviewSchema.safeParse({
    patternId: formData.get("patternId"),
    review: formData.get("review"),
    ...(typeof formData.get("note") === "string" && String(formData.get("note")).trim().length > 0
      ? { note: String(formData.get("note")).trim() }
      : {}),
  });
  if (!parsed.success) return;
  await reviewActivityPattern(parsed.data);
  revalidatePath("/memory");
}

export async function resetLearnerAction(): Promise<void> {
  await resetLearnerData();
  revalidatePath("/");
  revalidatePath("/memory");
  revalidatePath("/settings");
  redirect("/");
}
