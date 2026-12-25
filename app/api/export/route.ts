import { readFile, readdir } from "node:fs/promises";
import path from "node:path";

import { readStoredArtifact } from "@/lib/artifact/store";
import { loadMemory } from "@/lib/server/memory";
import { getSettingsStore } from "@/lib/server/settings";
import { getSessionStore } from "@/lib/server/store";

export const dynamic = "force-dynamic";

/**
 * Plain JSON export of everything AlphaLearn owns locally.
 * Provider secrets are never included; only non-secret settings are exported.
 */
export async function GET(): Promise<Response> {
  const sessionStore = getSessionStore();
  const settings = await getSettingsStore().read();
  const manifests = await sessionStore.listSessions();
  const sessions = [];
  for (const manifest of manifests) {
    sessions.push({
      manifest,
      events: await sessionStore.readEvents(manifest.id),
      report: await sessionStore.readReport(manifest.id),
    });
  }
  const artifacts = await listArtifacts(sessionStore.root);
  const knowledge = await listKnowledge(sessionStore.root);
  const memory = await loadMemory();

  const payload = {
    format: "alphalearn-export",
    version: 1,
    exportedAt: new Date().toISOString(),
    settings,
    sessions,
    artifacts,
    knowledge,
    memory: {
      beliefs: memory.beliefs,
      patterns: memory.patterns,
      preferences: memory.preferences,
      advanced: memory.advanced,
      activity: {
        observations: memory.activity.observations,
        patterns: memory.activity.patterns,
        preferences: memory.activity.preferences,
        patternReviews: memory.activity.patternReviews,
      },
    },
  };

  return new Response(`${JSON.stringify(payload, null, 2)}\n`, {
    status: 200,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "content-disposition": 'attachment; filename="alphalearn-export.json"',
      "cache-control": "no-store",
    },
  });
}

async function listKnowledge(root: string): Promise<Record<string, unknown>> {
  let names: string[];
  try {
    names = await readdir(path.join(root, "knowledge"));
  } catch (error) {
    if (typeof error === "object" && error !== null && "code" in error && error.code === "ENOENT") {
      return {};
    }
    throw error;
  }
  const knowledge: Record<string, unknown> = {};
  for (const name of names.filter((entry) => entry.endsWith(".jsonl")).sort()) {
    const contents = await readFile(path.join(root, "knowledge", name), "utf8");
    try {
      knowledge[name.replace(/\.jsonl$/, "")] = contents
        .split("\n")
        .filter((line) => line.trim().length > 0)
        .map((line) => JSON.parse(line) as unknown);
    } catch {
      // Preserve a corrupt knowledge file as text so export remains recoverable.
      knowledge[name.replace(/\.jsonl$/, "")] = { rawJsonl: contents };
    }
  }
  return knowledge;
}

async function listArtifacts(root: string) {
  let names: string[];
  try {
    names = await readdir(path.join(root, "artifacts"));
  } catch (error) {
    if (typeof error === "object" && error !== null && "code" in error && error.code === "ENOENT") {
      return [];
    }
    throw error;
  }
  const artifacts = [];
  for (const key of names.filter((name) => /^[a-f0-9]{64}$/.test(name)).sort()) {
    const artifact = await readStoredArtifact(root, key);
    if (artifact) artifacts.push(artifact);
  }
  return artifacts;
}
