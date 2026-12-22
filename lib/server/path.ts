import "server-only";

import { proposePath } from "@/lib/ai/planner";
import { readDiagnostic } from "@/lib/diagnostic/state";
import { newId } from "@/lib/domain/ids";
import { assertTransition } from "@/lib/domain/phases";
import type { LearningPath, SessionEvent, SessionManifest } from "@/lib/domain/schemas";
import { materializePath } from "@/lib/path/plan";
import { latestPath, previousPath } from "@/lib/path/state";
import { readProfile } from "@/lib/profile/state";
import { budgetedGateway } from "@/lib/server/budget";
import { getSettingsStore } from "@/lib/server/settings";
import { getSessionStore } from "@/lib/server/store";
import { ModelError } from "@/lib/model/types";

export interface LoadedPath {
  session: SessionManifest;
  events: SessionEvent[];
  path: LearningPath | null;
  previous: LearningPath | null;
}

export async function loadPath(sessionId: string): Promise<LoadedPath | null> {
  const store = getSessionStore();
  const session = await store.getSession(sessionId);
  if (!session) return null;
  const events = await store.readEvents(sessionId);
  return {
    session,
    events,
    path: latestPath(events),
    previous: previousPath(events),
  };
}

/**
 * Ask the planner for a path, then let the host materialize and validate it.
 * A second call keeps the path already built.
 */
export async function generatePath(sessionId: string): Promise<void> {
  const loaded = await loadPath(sessionId);
  if (!loaded) throw new Error("Unknown session.");
  const diagnostic = readDiagnostic(loaded.events);
  const profileRecord = readProfile(loaded.events);
  // Finish the profile step by building the route in the same click: the
  // profile screen's button plans the path instead of moving to an empty page.
  if (loaded.session.phase === "profile") {
    if (!profileRecord.profile) throw new Error("Build the profile before planning.");
    if (profileRecord.openAssumption) {
      throw new Error("Answer the checkpoint before planning.");
    }
    assertTransition(loaded.session.phase, "plan");
    await getSessionStore().updateSession(sessionId, { phase: "plan" });
  } else if (loaded.session.phase !== "plan") {
    throw new Error("The session is not at the path step.");
  }
  if (loaded.path) return;

  if (!diagnostic.scope || !profileRecord.profile) {
    throw new Error("Build the profile before planning.");
  }

  const settings = await getSettingsStore().read();
  if (!settings.provider.baseUrl || !settings.provider.authoringModel) {
    throw new ModelError("unsupported", "Configure a provider and authoring model in Settings first.");
  }

  const gateway = await budgetedGateway(sessionId, "path.plan");
  const proposal = await proposePath(gateway, {
    scope: diagnostic.scope,
    profile: profileRecord.profile,
    assumptions: profileRecord.assumptions,
    model: settings.provider.authoringModel,
  });

  const now = new Date().toISOString();
  const path = materializePath(proposal, {
    sessionId,
    scope: diagnostic.scope,
    profile: profileRecord.profile,
    previous: loaded.path,
    now,
    generateId: newId,
  });

  await getSessionStore().appendEvent(sessionId, "path.updated", {
    path,
    reason:
      "Initial path from the profile and checkpoint. Every node names the evidence or goal clause that put it there.",
  });
  await getSessionStore().updateSession(sessionId, {
    stats: {
      ...loaded.session.stats,
      criticalNodesTotal: path.nodes.filter((node) => node.kind === "critical").length,
      criticalNodesCleared: path.nodes.filter(
        (node) => node.kind === "critical" && node.status === "cleared",
      ).length,
    },
  });
}

/** Leave the plan step and begin the first lesson node. */
export async function startLearning(sessionId: string): Promise<void> {
  const loaded = await loadPath(sessionId);
  if (!loaded) throw new Error("Unknown session.");
  if (!loaded.path) throw new Error("Build the path first.");
  assertTransition(loaded.session.phase, "learn");
  await getSessionStore().updateSession(sessionId, { phase: "learn" });
}
