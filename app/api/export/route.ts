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
  const memory = await loadMemory();

  const payload = {
    format: "alphalearn-export",
    version: 1,
    exportedAt: new Date().toISOString(),
    settings,
    sessions,
    memory: {
      beliefs: memory.beliefs,
      patterns: memory.patterns,
      preferences: memory.preferences,
      advanced: memory.advanced,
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
