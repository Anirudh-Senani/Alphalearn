import "server-only";

import { ActivityStore } from "@/lib/store/activity-store";
import { LearnerStore } from "@/lib/store/learner-store";
import { defaultDataDir, SessionStore } from "@/lib/store/session-store";

const globalForStore = globalThis as unknown as {
  __alphalearnStore?: SessionStore;
  __alphalearnLearner?: LearnerStore;
};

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

export function getLearnerStore(): LearnerStore {
  if (!globalForStore.__alphalearnLearner) {
    globalForStore.__alphalearnLearner = new LearnerStore(defaultDataDir());
  }
  return globalForStore.__alphalearnLearner;
}

export function getActivityStore(): ActivityStore {
  return new ActivityStore(defaultDataDir());
}

export function getDataDir(): string {
  return getSessionStore().root;
}
