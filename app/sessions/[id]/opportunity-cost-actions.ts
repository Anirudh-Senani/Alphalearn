"use server";

import { z } from "zod";

import type { OpportunityEvidenceAction } from "@/lib/activity/opportunity-cost";
import { ARTIFACT_FAILURE_COPY } from "@/lib/domain/handoff";
import { recordOpportunityCostAction, type OpportunityCostActionResult } from "@/lib/server/opportunity-cost";

const ChoiceSchema = z.enum(["task", "maya"]);
const MarkerSchema = z.enum(["chosen", "alternative"]);
const CaseSchema = z.enum(["initial", "parallel", "transfer"]);

const EvidenceActionSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("choose_use"), choice: ChoiceSchema }),
  z.object({ type: z.literal("not_sure") }),
  z.object({ type: z.literal("place_marker"), marker: MarkerSchema }),
  z.object({ type: z.literal("change_first_answer") }),
  z.object({ type: z.literal("try_other_choice"), choice: ChoiceSchema }),
  z.object({ type: z.literal("next_case"), caseId: CaseSchema }),
]);

const InputSchema = z.object({
  sessionId: z.string().regex(/^ses_[a-zA-Z0-9_-]+$/),
  nodeId: z.string().regex(/^nod_[a-zA-Z0-9_-]+$/),
  action: EvidenceActionSchema,
  priorActions: z.array(EvidenceActionSchema).max(60).optional(),
});

export async function submitOpportunityCostAction(input: {
  sessionId: string;
  nodeId: string;
  action: OpportunityEvidenceAction;
  priorActions?: OpportunityEvidenceAction[];
}): Promise<OpportunityCostActionResult> {
  const parsed = InputSchema.safeParse(input);
  if (!parsed.success) {
    return { status: "error", message: "That activity move could not be read." };
  }
  try {
    return await recordOpportunityCostAction({
      sessionId: parsed.data.sessionId,
      nodeId: parsed.data.nodeId,
      action: parsed.data.action as OpportunityEvidenceAction,
      priorActions: parsed.data.priorActions as OpportunityEvidenceAction[] | undefined,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (message === ARTIFACT_FAILURE_COPY) {
      return { status: "error", message: ARTIFACT_FAILURE_COPY, failure: true };
    }
    return {
      status: "error",
      message:
        "That activity move could not be recorded. The board stays at its last saved state, and your lesson checks and gates are unchanged.",
    };
  }
}
