import "server-only";

import { buildAdvancedAnalysis } from "@/lib/memory/advanced";
import { deriveMemory, isMemorySession, type MemorySession } from "@/lib/memory/derive";
import {
  AdvancedThresholdSchema,
  defaultPreferences,
  type AdvancedAnalysisFile,
  type LearnerBeliefRecord,
  type LearnerPattern,
  type LearnerPreferences,
} from "@/lib/memory/schemas";
import { loadActivitySnapshot, type ActivitySnapshot } from "@/lib/server/activity";
import { getActivityStore, getLearnerStore, getSessionStore } from "@/lib/server/store";

export interface AdvancedGate {
  met: boolean;
  completedSessions: number;
  conceptHistories: number;
  threshold: { sessions: number; conceptHistories: number };
  missingSessions: number;
  missingHistories: number;
}

export interface MemorySnapshot {
  sessions: MemorySession[];
  beliefs: LearnerBeliefRecord[];
  patterns: LearnerPattern[];
  activePatterns: LearnerPattern[];
  dismissedPatterns: LearnerPattern[];
  preferences: LearnerPreferences;
  gate: AdvancedGate;
  advanced: AdvancedAnalysisFile[];
  activity: ActivitySnapshot;
}

async function buildSnapshot(sync: boolean): Promise<MemorySnapshot> {
  const sessionStore = getSessionStore();
  const learner = getLearnerStore();
  const manifests = await sessionStore.listSessions();
  const sessions: MemorySession[] = [];
  for (const manifest of manifests) {
    if (!isMemorySession(manifest)) continue;
    sessions.push({ manifest, events: await sessionStore.readEvents(manifest.id) });
  }

  const preferences = await learner.readPreferences();
  const now = new Date().toISOString();
  const derived = deriveMemory(sessions, now);

  let beliefs: LearnerBeliefRecord[];
  let patterns: LearnerPattern[];
  if (sync) {
    const existing = await learner.readBeliefs();
    const currentSessions = new Set(sessions.map((entry) => entry.manifest.id));
    const merged = new Map<string, LearnerBeliefRecord>();
    for (const record of existing) {
      if (currentSessions.has(record.sessionId)) merged.set(record.id, record);
    }
    for (const record of derived.beliefRecords) merged.set(record.id, record);
    beliefs = [...merged.values()].sort(
      (a, b) => a.recordedAt.localeCompare(b.recordedAt) || a.id.localeCompare(b.id),
    );
    await learner.writeBeliefs(beliefs);

    const existingPatterns = await learner.readPatterns();
    const detectedAt = new Map(existingPatterns.map((pattern) => [pattern.id, pattern.detectedAt]));
    patterns = derived.patterns.map((pattern) => ({
      ...pattern,
      detectedAt: detectedAt.get(pattern.id) ?? pattern.detectedAt,
    }));
    await learner.writePatterns(patterns);
  } else {
    beliefs = derived.beliefRecords;
    patterns = derived.patterns;
  }

  const threshold = preferences.advancedThreshold;
  const gate: AdvancedGate = {
    met:
      derived.completedSessions >= threshold.sessions &&
      derived.conceptHistories >= threshold.conceptHistories,
    completedSessions: derived.completedSessions,
    conceptHistories: derived.conceptHistories,
    threshold,
    missingSessions: Math.max(0, threshold.sessions - derived.completedSessions),
    missingHistories: Math.max(0, threshold.conceptHistories - derived.conceptHistories),
  };

  const dismissedIds = new Set(preferences.dismissedPatternIds);
  const activePatterns = patterns.filter((pattern) => !dismissedIds.has(pattern.id));
  const dismissedPatterns = patterns.filter((pattern) => dismissedIds.has(pattern.id));

  return {
    sessions,
    beliefs,
    patterns,
    activePatterns,
    dismissedPatterns,
    preferences,
    gate,
    advanced: await learner.listAdvanced(),
    activity: await loadActivitySnapshot(),
  };
}

/** Re-derive and checkpoint learner memory, returning the current view. */
export async function loadMemory(): Promise<MemorySnapshot> {
  return buildSnapshot(true);
}

/** Quiet checkpoint used after carry-session evidence changes. */
export async function syncLearnerMemory(): Promise<void> {
  await buildSnapshot(true);
}

export async function dismissPattern(patternId: string): Promise<void> {
  const learner = getLearnerStore();
  const current = await learner.readPreferences();
  if (current.dismissedPatternIds.includes(patternId)) return;
  const next: LearnerPreferences = {
    ...current,
    dismissedPatternIds: [...current.dismissedPatternIds, patternId],
    updatedAt: new Date().toISOString(),
  };
  await learner.writePreferences(next);
}

export async function restorePattern(patternId: string): Promise<void> {
  const learner = getLearnerStore();
  const current = await learner.readPreferences();
  if (!current.dismissedPatternIds.includes(patternId)) return;
  await learner.writePreferences({
    ...current,
    dismissedPatternIds: current.dismissedPatternIds.filter((id) => id !== patternId),
    updatedAt: new Date().toISOString(),
  });
}

export async function setAdvancedHypothesisDisposition(
  hypothesisId: string,
  disposition: "open" | "confirmed" | "dismissed",
): Promise<void> {
  const learner = getLearnerStore();
  const known = (await learner.listAdvanced()).some((report) =>
    report.hypotheses?.some((hypothesis) => hypothesis.id === hypothesisId),
  );
  if (!known) return;
  const current = await learner.readPreferences();
  const confirmed = new Set(current.confirmedAdvancedHypothesisIds);
  const dismissed = new Set(current.dismissedAdvancedHypothesisIds);
  confirmed.delete(hypothesisId);
  dismissed.delete(hypothesisId);
  if (disposition === "confirmed") confirmed.add(hypothesisId);
  if (disposition === "dismissed") dismissed.add(hypothesisId);
  await learner.writePreferences({
    ...current,
    confirmedAdvancedHypothesisIds: [...confirmed],
    dismissedAdvancedHypothesisIds: [...dismissed],
    updatedAt: new Date().toISOString(),
  });
}

export async function saveAdvancedThreshold(input: {
  sessions: number;
  conceptHistories: number;
}): Promise<void> {
  const parsed = AdvancedThresholdSchema.parse(input);
  const learner = getLearnerStore();
  const current = await learner.readPreferences();
  await learner.writePreferences({
    ...current,
    advancedThreshold: parsed,
    updatedAt: new Date().toISOString(),
  });
}

export async function runAdvancedAnalysis(): Promise<string> {
  const snapshot = await buildSnapshot(true);
  if (!snapshot.gate.met) {
    throw new Error(
      `Advanced analysis opens after ${snapshot.gate.threshold.sessions} completed sessions and ${snapshot.gate.threshold.conceptHistories} concept histories. Still needed: ${snapshot.gate.missingSessions} sessions, ${snapshot.gate.missingHistories} histories.`,
    );
  }
  const generatedAt = new Date().toISOString();
  const report = buildAdvancedAnalysis({
    sessions: snapshot.sessions,
    completedSessions: snapshot.gate.completedSessions,
    conceptHistories: snapshot.gate.conceptHistories,
    threshold: snapshot.gate.threshold,
    generatedAt,
  });
  const id = `adv_${generatedAt.replace(/[:.]/g, "-")}`;
  await getLearnerStore().writeAdvanced(id, report.markdown, report.hypotheses);
  return id;
}

/** Reset learner data: removes every session and all learner memory files. */
export async function resetLearnerData(): Promise<void> {
  const sessionStore = getSessionStore();
  const sessions = await sessionStore.listSessions();
  for (const session of sessions) await sessionStore.deleteSession(session.id);
  await sessionStore.clearArtifacts();
  await getActivityStore().clearAll();
  await getLearnerStore().reset();
}

/** Read preferences without syncing (used by tests and export). */
export async function readPreferences(): Promise<LearnerPreferences> {
  return getLearnerStore().readPreferences().catch(() => defaultPreferences());
}
