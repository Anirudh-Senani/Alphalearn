import "server-only";

import { buildArtifact } from "@/lib/ai/artifact";
import { proposeBrief } from "@/lib/ai/brief";
import { buildGame } from "@/lib/ai/game";
import { buildGameBrief } from "@/lib/artifact/game-brief";
import {
  ArtifactKindSchema,
  type ArtifactKind,
  type GameBrief,
  type GameModule,
} from "@/lib/artifact/game-spec";
import type { GameContext } from "@/lib/lesson/game";
import {
  artifactKey,
  forgeArtifact,
  forgeGame,
  gameArtifactKey,
  type ForgeOutcome,
  type GameForgeOutcome,
} from "@/lib/artifact/forge";
import { readStoredArtifact, writeStoredArtifact } from "@/lib/artifact/store";
import { verifyArtifact } from "@/lib/artifact/verify";
import { verifyGame } from "@/lib/artifact/verify-game";
import { readDiagnostic } from "@/lib/diagnostic/state";
import { newId } from "@/lib/domain/ids";
import type { ArtifactSpec, PathNode, SessionEvent, SessionManifest } from "@/lib/domain/schemas";
import { readLesson } from "@/lib/lesson/state";
import { ModelError } from "@/lib/model/types";
import { latestPath } from "@/lib/path/state";
import { readProfile } from "@/lib/profile/state";
import { budgetedGateway } from "@/lib/server/budget";
import { getSettingsStore } from "@/lib/server/settings";
import { getDataDir, getSessionStore } from "@/lib/server/store";

const PROMPT_VERSION = "brief-2/explain-module-1";
const GAME_PROMPT_VERSION = "game-4";

export interface LoadedArtifact {
  outcome: ForgeOutcome;
  node: PathNode;
  /** True when the document came from storage rather than a fresh build. */
  cached: boolean;
}

export interface ForgeNodeOptions {
  regenerate?: boolean;
  /** Defaults to the opt-in explain instrument; game is the prefetched kind. */
  kind?: ArtifactKind;
  /** Hide win/loss feedback in the shell until the host grades the run. */
  blind?: boolean;
}

/** The last artifact of an optional kind recorded for a node, read from storage. */
export async function loadNodeArtifact(
  sessionId: string,
  nodeId: string,
  kind?: ArtifactKind,
): Promise<LoadedArtifact | null> {
  const store = getSessionStore();
  const session = await store.getSession(sessionId);
  if (!session) return null;
  const events = await store.readEvents(sessionId);
  const path = latestPath(events);
  const node = path?.nodes.find((candidate) => candidate.id === nodeId);
  if (!path || !node) return null;

  const key = latestArtifactKey(events, nodeId, kind);
  if (!key) return null;
  const outcome = await readStoredArtifact(getDataDir(), key);
  return outcome ? { outcome, node, cached: true } : null;
}

/**
 * Forge the opt-in explain instrument or the prefetched lesson game for one
 * path node, depending on `kind`. Verified outcomes only become documents;
 * failed outcomes are recorded with their exact verifier failures and never
 * become a static substitute.
 */
export async function forgeNodeArtifact(
  sessionId: string,
  nodeId: string,
  options: ForgeNodeOptions = {},
): Promise<LoadedArtifact> {
  const kind = ArtifactKindSchema.parse(options.kind ?? "explain");
  return kind === "game"
    ? forgeNodeGame(sessionId, nodeId, options)
    : forgeNodeExplain(sessionId, nodeId, options);
}

/** Forge the lesson-linked decision game and verify both policy traces. */
export async function forgeNodeGame(
  sessionId: string,
  nodeId: string,
  options: ForgeNodeOptions = {},
): Promise<LoadedArtifact> {
  const store = getSessionStore();
  const session = await store.getSession(sessionId);
  if (!session) throw new Error("Unknown session.");
  const events = await store.readEvents(sessionId);
  const path = latestPath(events);
  const node = path?.nodes.find((candidate) => candidate.id === nodeId);
  if (!path || !node) throw new Error("That path node does not exist.");

  const lesson = readLesson(events, nodeId).lesson;
  if (!lesson) throw new Error("Start the lesson before building its game.");
  const diagnostic = readDiagnostic(events);

  const previousKey = latestArtifactKey(events, nodeId, "game");
  const previous = previousKey ? await readStoredArtifact(getDataDir(), previousKey) : null;
  if (previous && previous.kind === "game" && !options.regenerate) {
    return { outcome: previous, node, cached: true };
  }

  const settings = await getSettingsStore().read();
  if (!settings.provider.baseUrl || !settings.provider.authoringModel) {
    throw new ModelError(
      "unsupported",
      "Configure a provider and authoring model in Settings to build a game.",
    );
  }
  const model = settings.provider.authoringModel;
  const blind = options.blind ?? (previous?.kind === "game" ? previous.blind : false);

  const brief =
    previous?.kind === "game"
      ? previous.brief
      : buildGameBrief({ node, lesson, scope: diagnostic.scope });

  const key = gameArtifactKey(brief, model, GAME_PROMPT_VERSION, blind);
  const cached = await readStoredArtifact(getDataDir(), key);
  if (cached && cached.kind === "game" && !options.regenerate) {
    await recordArtifact(session, node, cached);
    return { outcome: cached, node, cached: true };
  }

  const gateway = await budgetedGateway(sessionId, "artifact.forge");
  let outcome: GameForgeOutcome;
  try {
    outcome = await forgeGame(
      {
        brief,
        model,
        promptVersion: GAME_PROMPT_VERSION,
        createdAt: new Date().toISOString(),
        blind,
      },
      {
        build: async ({ brief: active, failures, previous }) =>
          buildGame(gateway, { brief: active, model, failures, previous }),
        verify: async ({ html, module, blind: blindRun }) =>
          verifyGame({ html, module, blind: blindRun }),
      },
    );
  } catch (error) {
    outcome = failedGameOutcome(
      brief,
      model,
      GAME_PROMPT_VERSION,
      blind,
      error instanceof Error ? error.message : "The game forge failed unexpectedly.",
    );
  }

  await writeStoredArtifact(getDataDir(), outcome);
  await recordArtifact(session, node, outcome);
  return { outcome, node, cached: false };
}

function failedGameOutcome(
  brief: GameBrief,
  model: string,
  promptVersion: string,
  blind: boolean,
  message: string,
): GameForgeOutcome {
  const key = gameArtifactKey(brief, model, promptVersion, blind);
  const failure = [`The game forge failed (${message.slice(0, 300)}).`];
  return {
    kind: "game",
    key,
    status: "failed",
    html: null,
    htmlHash: null,
    brief,
    model,
    promptVersion,
    attempts: [{ index: 1, outcome: "failed", failures: failure, runMs: 0 }],
    verification: null,
    failure,
    createdAt: new Date().toISOString(),
    module: null,
    blind,
  };
}

export interface LoadedContextGame {
  outcome: GameForgeOutcome;
  cached: boolean;
}

/** Read the latest forged/failed game recorded for a non-node context. */
export async function loadContextGame(
  sessionId: string,
  context: Exclude<GameContext, "lesson" | "quest">,
  nodeId?: string,
): Promise<LoadedContextGame | null> {
  const store = getSessionStore();
  const session = await store.getSession(sessionId);
  if (!session) return null;
  const events = await store.readEvents(sessionId);
  for (let index = events.length - 1; index >= 0; index -= 1) {
    const event = events[index]!;
    if (
      (event.type === "game.forged" || event.type === "game.failed") &&
      event.payload.context === context &&
      (nodeId ? event.payload.nodeId === nodeId : true)
    ) {
      const outcome = await readStoredArtifact(getDataDir(), event.payload.key);
      if (outcome && outcome.kind === "game") {
        return { outcome, cached: true };
      }
      return null;
    }
  }
  return null;
}

/** Forge and verify one diagnostic or final game, recording its outcome. */
export async function forgeContextGame(
  sessionId: string,
  context: Exclude<GameContext, "lesson" | "quest">,
  brief: GameBrief,
  options: { blind?: boolean; regenerate?: boolean; nodeId?: string } = {},
): Promise<LoadedContextGame> {
  const store = getSessionStore();
  const session = await store.getSession(sessionId);
  if (!session) throw new Error("Unknown session.");

  const settings = await getSettingsStore().read();
  if (!settings.provider.baseUrl || !settings.provider.authoringModel) {
    throw new ModelError(
      "unsupported",
      "Configure a provider and authoring model in Settings to build a game.",
    );
  }
  const model = settings.provider.authoringModel;
  const blind = options.blind ?? context === "diagnostic";

  if (!options.regenerate) {
    const existing = await loadContextGame(sessionId, context, options.nodeId);
    if (existing?.outcome.status === "verified" && existing.outcome.blind === blind) {
      return { outcome: existing.outcome, cached: true };
    }
  }

  const key = gameArtifactKey(brief, model, GAME_PROMPT_VERSION, blind);
  const cached = await readStoredArtifact(getDataDir(), key);
  if (cached && cached.kind === "game" && !options.regenerate) {
    await recordContextGameOutcome(sessionId, context, options.nodeId, cached);
    return { outcome: cached, cached: true };
  }

  const gateway = await budgetedGateway(sessionId, "artifact.forge");
  let outcome: GameForgeOutcome;
  try {
    outcome = await forgeGame(
      {
        brief,
        model,
        promptVersion: GAME_PROMPT_VERSION,
        createdAt: new Date().toISOString(),
        blind,
      },
      {
        build: async ({ brief: active, failures, previous }) =>
          buildGame(gateway, { brief: active, model, failures, previous }),
        verify: async ({ html, module, blind: blindRun }) =>
          verifyGame({ html, module, blind: blindRun }),
      },
    );
  } catch (error) {
    outcome = failedGameOutcome(
      brief,
      model,
      GAME_PROMPT_VERSION,
      blind,
      error instanceof Error ? error.message : "The game forge failed unexpectedly.",
    );
  }

  await writeStoredArtifact(getDataDir(), outcome);
  await recordContextGameOutcome(sessionId, context, options.nodeId, outcome);
  return { outcome, cached: false };
}

async function recordContextGameOutcome(
  sessionId: string,
  context: Exclude<GameContext, "lesson" | "quest">,
  nodeId: string | undefined,
  outcome: GameForgeOutcome,
): Promise<void> {
  const store = getSessionStore();
  const events = await store.readEvents(sessionId);
  const exists = events.some(
    (event) =>
      ((event.type === "game.forged" && outcome.status === "verified") ||
        (event.type === "game.failed" && outcome.status === "failed")) &&
      event.payload.key === outcome.key &&
      event.payload.context === context &&
      (event.payload.nodeId ?? undefined) === nodeId,
  );
  if (exists) return;

  if (outcome.status === "verified") {
    const copy = outcome.module?.copy;
    await store.appendEvent(sessionId, "game.forged", {
      key: outcome.key,
      context,
      ...(nodeId ? { nodeId } : {}),
      attempts: Math.max(1, outcome.attempts.length),
      blind: outcome.blind,
      title: (copy?.title ?? outcome.brief.concept).slice(0, 200),
      subtitle: (copy?.subtitle ?? outcome.brief.objective).slice(0, 400),
      goal: (copy?.goal ?? "").slice(0, 400),
      howTo: (copy?.howTo ?? "").slice(0, 800),
    });
    return;
  }

  const failures = (outcome.failure.length > 0
    ? outcome.failure
    : ["The forge did not produce a verified game."]
  )
    .slice(0, 30)
    .map((failure) => failure.slice(0, 2000));
  await store.appendEvent(sessionId, "game.failed", {
    ...(nodeId ? { nodeId } : {}),
    key: outcome.key,
    context,
    failures,
    attempts: Math.max(1, outcome.attempts.length),
    model: outcome.model,
    promptVersion: outcome.promptVersion,
  });
}

/** Record an unexpected pre-forge failure so the UI can apply the failure policy. */
export async function logGameForgeError(
  sessionId: string,
  input: {
    context: GameContext;
    nodeId?: string;
    brief: GameBrief;
    blind?: boolean;
    message: string;
  },
): Promise<void> {
  const store = getSessionStore();
  const session = await store.getSession(sessionId);
  if (!session) return;
  const settings = await getSettingsStore().read().catch(() => null);
  const model = settings?.provider?.authoringModel ?? "unknown";
  const blind = input.blind ?? input.context === "diagnostic";
  const key = gameArtifactKey(input.brief, model, GAME_PROMPT_VERSION, blind);
  const existing = await store.readEvents(sessionId);
  if (
    existing.some(
      (event) =>
        (event.type === "game.failed" || event.type === "game.forged") &&
        event.payload.key === key &&
        event.payload.context === input.context,
    )
  ) {
    return;
  }
  await store.appendEvent(sessionId, "game.failed", {
    ...(input.nodeId ? { nodeId: input.nodeId } : {}),
    key,
    context: input.context,
    failures: [input.message.slice(0, 2000)],
    attempts: 1,
    model,
    promptVersion: GAME_PROMPT_VERSION,
  });
}

export async function forgeNodeExplain(
  sessionId: string,
  nodeId: string,
  options: ForgeNodeOptions,
): Promise<LoadedArtifact> {
  const store = getSessionStore();
  const session = await store.getSession(sessionId);
  if (!session) throw new Error("Unknown session.");
  const events = await store.readEvents(sessionId);
  const path = latestPath(events);
  const node = path?.nodes.find((candidate) => candidate.id === nodeId);
  if (!path || !node) throw new Error("That path node does not exist.");

  const diagnostic = readDiagnostic(events);
  const profile = readProfile(events).profile;
  if (!diagnostic.scope || !profile) {
    throw new Error("The scope and profile must exist before building an artifact.");
  }

  const previousKey = latestArtifactKey(events, nodeId, "explain");
  const previous = previousKey ? await readStoredArtifact(getDataDir(), previousKey) : null;
  if (previous && previous.kind === "explain" && !options.regenerate) {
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

  const brief =
    previous?.kind === "explain"
      ? previous.brief
      : await proposeBrief(await budgetedGateway(sessionId, "artifact.brief"), {
          node,
          scope: diagnostic.scope,
          profile,
          model,
        });

  const key = artifactKey(brief, model, PROMPT_VERSION);
  const cached = await readStoredArtifact(getDataDir(), key);
  if (cached && cached.kind === "explain" && !options.regenerate) {
    await recordArtifact(session, node, cached);
    return { outcome: cached, node, cached: true };
  }

  const gateway = await budgetedGateway(sessionId, "artifact.forge");
  const outcome = await forgeArtifact(
    { brief, model, promptVersion: PROMPT_VERSION, createdAt: new Date().toISOString() },
    {
      build: async ({ brief: active, failures, previous }) =>
        buildArtifact(gateway, { brief: active, model, failures, previous }),
      verify: async ({ html, probes, module }) =>
        verifyArtifact({ html, probes, module }),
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
  if (alreadyRecorded(events, node.id, outcome)) return;

  const context: GameContext = node.kind === "optional" ? "quest" : "lesson";
  if (outcome.kind === "game") {
    if (outcome.status === "verified") {
      const copy = outcome.module?.copy;
      await store.appendEvent(session.id, "game.forged", {
        key: outcome.key,
        context,
        nodeId: node.id,
        attempts: Math.max(1, outcome.attempts.length),
        blind: outcome.blind,
        title: (copy?.title ?? outcome.brief.concept).slice(0, 200),
        subtitle: (copy?.subtitle ?? outcome.brief.objective).slice(0, 400),
        goal: (copy?.goal ?? "").slice(0, 400),
        howTo: (copy?.howTo ?? "").slice(0, 800),
      });
      return;
    }
    const failures = (outcome.failure.length > 0
      ? outcome.failure
      : ["The forge did not produce a verified game."]
    )
      .slice(0, 30)
      .map((failure) => failure.slice(0, 2000));
    await store.appendEvent(session.id, "game.failed", {
      nodeId: node.id,
      key: outcome.key,
      context,
      failures,
      attempts: Math.max(1, outcome.attempts.length),
      model: outcome.model,
      promptVersion: outcome.promptVersion,
    });
    return;
  }

  const artifact = artifactSpecFor(node, outcome);
  if (outcome.status === "verified") {
    await store.appendEvent(session.id, "artifact.forged", {
      nodeId: node.id,
      key: outcome.key,
      artifact,
      attempts: Math.max(1, outcome.attempts.length),
    });
    return;
  }

  const failures = (outcome.failure.length > 0
    ? outcome.failure
    : ["The forge did not produce a verified artifact."]
  )
    .slice(0, 30)
    .map((failure) => failure.slice(0, 2000));

  await store.appendEvent(session.id, "artifact.failed", {
    nodeId: node.id,
    key: outcome.key,
    kind: "explain",
    failures,
    attempts: Math.max(1, outcome.attempts.length),
    model: outcome.model,
    promptVersion: outcome.promptVersion,
  });
}

function alreadyRecorded(
  events: SessionEvent[],
  nodeId: string,
  outcome: ForgeOutcome,
): boolean {
  if (outcome.status === "verified") {
    if (outcome.kind === "game") {
      return events.some(
        (event) =>
          event.type === "game.forged" &&
          event.payload.key === outcome.key &&
          event.payload.nodeId === nodeId,
      );
    }
    return events.some(
      (event) =>
        event.type === "artifact.forged" &&
        event.payload.key === outcome.key &&
        event.payload.nodeId === nodeId,
    );
  }
  if (outcome.kind === "game") {
    return events.some(
      (event) =>
        event.type === "game.failed" &&
        event.payload.key === outcome.key &&
        event.payload.nodeId === nodeId,
    );
  }
  return events.some(
    (event) =>
      event.type === "artifact.failed" &&
      event.payload.key === outcome.key &&
      event.payload.nodeId === nodeId,
  );
}

function artifactSpecFor(node: PathNode, outcome: ForgeOutcome): ArtifactSpec {
  if (outcome.kind === "explain") {
    const copy = outcome.module?.copy;
    return {
      version: 1,
      id: newId("art"),
      kind: "explain",
      conceptIds: [node.conceptId],
      title: (copy?.title ?? outcome.brief.concept).slice(0, 200),
      brief: [
        copy?.subtitle ?? outcome.brief.objective,
        outcome.brief.causalClaim,
        `Prediction: ${outcome.brief.predictionQuestion}`,
        `Misconception: ${outcome.brief.misconception}`,
      ]
        .join("\n\n")
        .slice(0, 12_000),
      controls: outcome.brief.parameters.map((parameter) => ({
        name: parameter.name,
        label: parameter.label,
        kind: "range" as const,
      })),
      successCriteria: outcome.brief.successCriteria,
      status: outcome.status,
      ...(outcome.htmlHash ? { htmlHash: outcome.htmlHash } : {}),
      createdAt: outcome.createdAt,
    };
  }

  const copy = outcome.module?.copy;
  return {
    version: 1,
    id: newId("art"),
    kind: "game",
    conceptIds: [node.conceptId],
    title: (copy?.title ?? outcome.brief.concept).slice(0, 200),
    brief: [
      outcome.brief.objective,
      `Why this node: ${outcome.brief.nodeReason}`,
      copy ? `Goal: ${copy.goal}` : "",
      `Target tier: ${outcome.brief.targetTier} · ${outcome.brief.capability}`,
    ]
      .filter(Boolean)
      .join("\n\n")
      .slice(0, 12_000),
    controls: (outcome.module?.policies.informed ?? []).slice(0, 5).map((id) => ({
      name: id.slice(0, 80),
      label: id.slice(0, 120),
      kind: "button" as const,
    })),
    successCriteria: (outcome.module?.knowledge.map((rule) => `${rule.id}: ${rule.statement}`) ??
      outcome.brief.keyPoints)
      .slice(0, 4)
      .map((line) => line.slice(0, 600)),
    status: outcome.status,
    ...(outcome.htmlHash ? { htmlHash: outcome.htmlHash } : {}),
    createdAt: outcome.createdAt,
  };
}

function artifactEventInfo(
  event: SessionEvent,
): { nodeId: string; kind: ArtifactKind; key: string } | null {
  if (event.type === "artifact.forged") {
    return {
      nodeId: event.payload.nodeId,
      kind: event.payload.artifact.kind ?? "explain",
      key: event.payload.key,
    };
  }
  if (event.type === "artifact.failed") {
    return {
      nodeId: event.payload.nodeId,
      kind: event.payload.kind ?? "explain",
      key: event.payload.key,
    };
  }
  if (event.type === "game.forged" && event.payload.nodeId) {
    return { nodeId: event.payload.nodeId, kind: "game", key: event.payload.key };
  }
  if (event.type === "game.failed" && event.payload.nodeId) {
    return { nodeId: event.payload.nodeId, kind: "game", key: event.payload.key };
  }
  return null;
}

function latestArtifactKey(
  events: SessionEvent[],
  nodeId: string,
  kind?: ArtifactKind,
): string | null {
  for (let index = events.length - 1; index >= 0; index -= 1) {
    const info = artifactEventInfo(events[index]!);
    if (!info) continue;
    if (info.nodeId !== nodeId) continue;
    if (kind && info.kind !== kind) continue;
    return info.key;
  }
  return null;
}
