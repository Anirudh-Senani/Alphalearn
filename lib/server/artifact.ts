import "server-only";

import { buildArtifact } from "@/lib/ai/artifact";
import { proposeBrief } from "@/lib/ai/brief";
import { artifactKey, forgeArtifact, type ForgeOutcome } from "@/lib/artifact/forge";
import { readStoredArtifact, writeStoredArtifact } from "@/lib/artifact/store";
import { verifyArtifact } from "@/lib/artifact/verify";
import { readDiagnostic } from "@/lib/diagnostic/state";
import { newId } from "@/lib/domain/ids";
import type { ArtifactSpec, PathNode, SessionEvent, SessionManifest } from "@/lib/domain/schemas";
import { ModelError } from "@/lib/model/types";
import { latestPath } from "@/lib/path/state";
import { readProfile } from "@/lib/profile/state";
import { budgetedGateway } from "@/lib/server/budget";
import { getSettingsStore } from "@/lib/server/settings";
import { getDataDir, getSessionStore } from "@/lib/server/store";

const PROMPT_VERSION = "brief-2/artifact-2";

export interface LoadedArtifact {
  outcome: ForgeOutcome;
  node: PathNode;
  /** True when the document came from storage rather than a fresh build. */
  cached: boolean;
}

/** The last artifact recorded for a node, read from storage only. */
export async function loadNodeArtifact(
  sessionId: string,
  nodeId: string,
): Promise<LoadedArtifact | null> {
  const store = getSessionStore();
  const session = await store.getSession(sessionId);
  if (!session) return null;
  const events = await store.readEvents(sessionId);
  const path = latestPath(events);
  const node = path?.nodes.find((candidate) => candidate.id === nodeId);
  if (!path || !node) return null;

  const key = latestArtifactKey(events, nodeId);
  if (!key) return null;
  const outcome = await readStoredArtifact(getDataDir(), key);
  return outcome ? { outcome, node, cached: true } : null;
}

/**
 * Forge the teaching instrument for one path node.
 *
 * The brief is model-authored; the document is host-sanitized and verified in a
 * real browser before it is stored. A cached result is reused unless the learner
 * asks for a fresh attempt, in which case the stored brief is kept and only the
 * document is rebuilt.
 */
export async function forgeNodeArtifact(
  sessionId: string,
  nodeId: string,
  options: { regenerate?: boolean } = {},
): Promise<LoadedArtifact> {
  const store = getSessionStore();
  const session = await store.getSession(sessionId);
  if (!session) throw new Error("Unknown session.");
  const events = await store.readEvents(sessionId);
  const path = latestPath(events);
  const node = path?.nodes.find((candidate) => candidate.id === nodeId);
  if (!node) throw new Error("That path node does not exist.");

  const diagnostic = readDiagnostic(events);
  const profile = readProfile(events).profile;
  if (!diagnostic.scope || !profile) {
    throw new Error("The scope and profile must exist before building an artifact.");
  }

  const previousKey = latestArtifactKey(events, nodeId);
  const previous = previousKey ? await readStoredArtifact(getDataDir(), previousKey) : null;
  if (previous && !options.regenerate) {
    return { outcome: previous, node, cached: true };
  }

  const settings = await getSettingsStore().read();
  if (!settings.provider.baseUrl || !settings.provider.authoringModel) {
    throw new ModelError(
      "unsupported",
      "Configure a provider and authoring model in Settings to build an artifact.",
    );
  }
  const model = settings.provider.authoringModel;

  const brief = previous?.brief
    ? previous.brief
    : await proposeBrief(await budgetedGateway(sessionId, "artifact.brief"), {
        node,
        scope: diagnostic.scope,
        profile,
        model,
      });

  const key = artifactKey(brief, model, PROMPT_VERSION);
  const cached = await readStoredArtifact(getDataDir(), key);
  if (cached && !options.regenerate) {
    await recordArtifact(session, node, cached);
    return { outcome: cached, node, cached: true };
  }

  const gateway = await budgetedGateway(sessionId, "artifact.forge");
  const outcome = await forgeArtifact(
    { brief, model, promptVersion: PROMPT_VERSION, createdAt: new Date().toISOString() },
    {
      build: async ({ brief: active, failures }) =>
        buildArtifact(gateway, { brief: active, model, failures }),
      verify: async ({ html, probes }) => verifyArtifact({ html, probes }),
    },
  );

  await writeStoredArtifact(getDataDir(), outcome);
  await recordArtifact(session, node, outcome);
  return { outcome, node, cached: false };
}

async function recordArtifact(
  session: SessionManifest,
  node: PathNode,
  outcome: ForgeOutcome,
): Promise<void> {
  const store = getSessionStore();
  const events = await store.readEvents(session.id);
  if (latestArtifactKey(events, node.id) === outcome.key) return;

  const artifact: ArtifactSpec = {
    version: 1,
    id: newId("art"),
    conceptIds: [node.conceptId],
    title: outcome.brief.concept,
    brief: [
      outcome.brief.objective,
      outcome.brief.causalClaim,
      `Prediction: ${outcome.brief.predictionQuestion}`,
      `Misconception: ${outcome.brief.misconception}`,
    ].join("\n\n"),
    controls: outcome.brief.parameters.map((parameter) => ({
      name: parameter.name,
      label: parameter.label,
      kind: "range" as const,
    })),
    successCriteria: outcome.brief.successCriteria,
    status: outcome.status,
    htmlHash: outcome.htmlHash,
    createdAt: outcome.createdAt,
  };

  await store.appendEvent(session.id, "artifact.forged", {
    nodeId: node.id,
    key: outcome.key,
    artifact,
    attempts: Math.max(1, outcome.attempts.length),
  });
}

function latestArtifactKey(events: SessionEvent[], nodeId: string): string | null {
  for (let index = events.length - 1; index >= 0; index -= 1) {
    const event = events[index]!;
    if (event.type !== "artifact.forged") continue;
    if (event.payload.nodeId !== nodeId) continue;
    return event.payload.key;
  }
  return null;
}
