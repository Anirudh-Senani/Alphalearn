"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { proposeScope } from "@/lib/ai/scope";
import { buildDiagnosticGameBrief } from "@/lib/artifact/game-brief";
import { forgeContextGame, logGameForgeError } from "@/lib/server/artifact";
import { assertTransition } from "@/lib/domain/phases";
import { ScopeSchema, SessionIdSchema, type Scope } from "@/lib/domain/schemas";
import { editScope, scopeFromProposal } from "@/lib/domain/scope";
import { isModelError } from "@/lib/model/types";
import { budgetedGateway } from "@/lib/server/budget";
import { getSettingsStore } from "@/lib/server/settings";
import { getSessionStore } from "@/lib/server/store";

export interface ScopeActionState {
  status: "idle" | "ok" | "error";
  message?: string;
  detail?: string;
  kind?: "budget" | "auth" | "model" | "validation" | "unavailable";
}

const ProposeInput = z.object({
  sessionId: SessionIdSchema,
});

const AcceptInput = z.object({
  sessionId: SessionIdSchema,
  goal: z.string().trim().min(3, "Write a concrete goal.").max(500),
  depth: z.string().trim().max(400).optional(),
  clarificationAnswer: z.string().trim().max(1000).optional(),
  minutes: z.enum(["15", "20", "30"]).default("20"),
});

export async function proposeScopeAction(
  _previous: ScopeActionState,
  formData: FormData,
): Promise<ScopeActionState> {
  const parsed = ProposeInput.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { status: "error", message: "Unknown session." };

  const store = getSessionStore();
  const session = await store.getSession(parsed.data.sessionId);
  if (!session) return { status: "error", message: "Unknown session." };
  if (session.phase !== "scope") {
    return { status: "error", message: "Scope is already settled for this session." };
  }

  const settings = await getSettingsStore().read();
  if (!settings.provider.baseUrl || !settings.provider.authoringModel) {
    return {
      status: "error",
      kind: "unavailable",
      message: "Configure a provider and authoring model in Settings first.",
    };
  }

  try {
    const gateway = await budgetedGateway(session.id, "scope");
    const proposal = await proposeScope(gateway, {
      topic: session.topic,
      goal: session.goal,
      model: settings.provider.authoringModel,
    });
    const scope = scopeFromProposal(proposal);
    await store.appendEvent(session.id, "scope.proposed", { scope });
    revalidatePath(`/sessions/${session.id}`);
    return { status: "ok" };
  } catch (error) {
    return scopeError(error);
  }
}

export async function acceptScopeAction(
  _previous: ScopeActionState,
  formData: FormData,
): Promise<ScopeActionState> {
  const parsed = AcceptInput.safeParse(Object.fromEntries(formData));
  if (!parsed.success) {
    return { status: "error", kind: "validation", message: parsed.error.issues[0]?.message ?? "Check the form." };
  }

  const { sessionId, goal, depth, clarificationAnswer, minutes } = parsed.data;
  const store = getSessionStore();
  const session = await store.getSession(sessionId);
  if (!session) return { status: "error", message: "Unknown session." };

  const proposed = await latestProposal(sessionId);
  if (!proposed) return { status: "error", message: "Propose a scope first." };
  if (proposed.verdict !== "accepted") {
    return { status: "error", message: "This scope was refused. Start a different topic." };
  }

  const accepted = editScope(proposed, {
    goal,
    depth,
    clarificationAnswer,
    diagnosticBudgetSeconds: Number(minutes) * 60,
  });

  try {
    assertTransition(session.phase, "diagnostic");
  } catch {
    return { status: "error", message: "This session is no longer at the scope step." };
  }

  await store.appendEvent(sessionId, "scope.accepted", { scope: accepted });
  await store.updateSession(sessionId, { phase: "diagnostic", goal: accepted.goal });

  // Prefetch the blind diagnostic game as soon as the scope is accepted.
  const brief = buildDiagnosticGameBrief({ scope: accepted });
  try {
    await forgeContextGame(sessionId, "diagnostic", brief, { blind: true });
  } catch (error) {
    try {
      await logGameForgeError(sessionId, {
        context: "diagnostic",
        brief,
        blind: true,
        message: error instanceof Error ? error.message : "The diagnostic game forge failed.",
      });
    } catch {
      // The diagnostic remains usable if logging fails.
    }
  }

  revalidatePath(`/sessions/${sessionId}`);
  revalidatePath("/");
  return { status: "ok" };
}

async function latestProposal(sessionId: string): Promise<Scope | null> {
  const events = await getSessionStore().readEvents(sessionId);
  for (let index = events.length - 1; index >= 0; index--) {
    const event = events[index]!;
    if (event.type === "scope.proposed") {
      return ScopeSchema.parse(event.payload.scope);
    }
  }
  return null;
}

function scopeError(error: unknown): ScopeActionState {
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
    return {
      status: "error",
      kind: "model",
      message: error.message,
      detail: error.detail?.slice(0, 400),
    };
  }
  return { status: "error", kind: "unavailable", message: "Scope generation failed." };
}
