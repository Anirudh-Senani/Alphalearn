import "server-only";

import { defaultDataDir, SessionStore } from "@/lib/store/session-store";

const globalForStore = globalThis as unknown as { __alphalearnStore?: SessionStore };

/**
 * One store per server process for a given data directory. A global cache keeps
 * the sequence counter stable across development hot reloads.
 */
export function getSessionStore(): SessionStore {
  if (!globalForStore.__alphalearnStore) {
    globalForStore.__alphalearnStore = new SessionStore({ root: defaultDataDir() });
  }
  return globalForStore.__alphalearnStore;
}

export function getDataDir(): string {
  return getSessionStore().root;
}
