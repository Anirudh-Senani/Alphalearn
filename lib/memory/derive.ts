import { createHash } from "node:crypto";

import { readDiagnostic } from "@/lib/diagnostic/state";
import type {
  AssessmentItem,
  Attempt,
  Belief,
  Evidence,
  PathNode,
  Profile,
  Scope,
  SessionEvent,
  SessionManifest,
} from "@/lib/domain/schemas";
import {
  PATTERN_LABELS,
  type LearnerBeliefRecord,
  type LearnerPattern,
  type PatternKind,
} from "@/lib/memory/schemas";
import { latestPath } from "@/lib/path/state";
import { readProfile } from "@/lib/profile/state";

export interface MemorySession {
  manifest: SessionManifest;
  events: SessionEvent[];
}

export interface DerivedMemory {
  beliefRecords: LearnerBeliefRecord[];
  patterns: LearnerPattern[];
  /** Number of graded evidence entries across carry sessions. */
  conceptHistories: number;
  completedSessions: number;
  memorySessions: number;
}

export function isMemorySession(session: SessionManifest): boolean {
  return session.memoryPolicy.mode === "carry" && session.memoryPolicy.persistSession;
}

interface SessionMemory {
  manifest: SessionManifest;
  profile: Profile | null;
  evidence: Evidence[];
  labels: Map<string, string>;
  scope: Scope | null;
  path: PathNode[];
  misconceptions: MisconceptionOccurrence[];
}

interface MisconceptionOccurrence {
  text: string;
  normalized: string;
  sessionId: string;
  evidenceIds: string[];
}

/**
 * Derive persistent learner memory from carry sessions.
 *
 * Fresh-start sessions are ignored completely. Belief snapshots are one record
 * per concept and capability per session; patterns are only emitted when their
 * evidence threshold is met.
 */
export function deriveMemory(
  sessions: MemorySession[],
  now: string = new Date().toISOString(),
): DerivedMemory {
  const memory = sessions
    .filter((entry) => isMemorySession(entry.manifest))
    .map(analyzeSession);

  const beliefRecords: LearnerBeliefRecord[] = [];
  for (const entry of memory) {
    if (!entry.profile) continue;
    for (const belief of entry.profile.beliefs) {
      const conceptLabel = entry.labels.get(belief.conceptId) ?? belief.conceptId;
      beliefRecords.push({
        version: 1,
        id: `lrn_${hash(`${entry.manifest.id}:${beliefKey(belief)}:${belief.evidenceIds.join(",")}`)}`,
        sessionId: entry.manifest.id,
        sessionTitle: entry.manifest.title,
        conceptId: belief.conceptId,
        conceptLabel,
        capability: belief.capability,
        status: belief.status,
        confidence: belief.confidence,
        evidenceIds: belief.evidenceIds,
        note: belief.note,
        recordedAt: belief.updatedAt,
      });
    }
  }

  const patterns = derivePatterns(memory, now);
  const conceptHistories = memory.reduce((total, entry) => total + entry.evidence.length, 0);
  const completedSessions = memory.filter((entry) => entry.manifest.status === "complete").length;

  return {
    beliefRecords: beliefRecords.sort((a, b) => a.recordedAt.localeCompare(b.recordedAt)),
    patterns,
    conceptHistories,
    completedSessions,
    memorySessions: memory.length,
  };
}

function analyzeSession(entry: MemorySession): SessionMemory {
  const diagnostic = readDiagnostic(entry.events);
  const profileRecord = readProfile(entry.events);
  const path = latestPath(entry.events);
  const labels = new Map<string, string>();

  for (const strand of diagnostic.scope?.strands ?? []) {
    labels.set(`cpt_${strand.id}`, strand.label);
  }
  for (const node of path?.nodes ?? []) {
    labels.set(node.conceptId, node.label);
  }

  const evidence = profileRecord.evidence;
  const evidenceByAttempt = new Map<string, string[]>();
  for (const record of evidence) {
    if (!record.sourceAttemptId) continue;
    const list = evidenceByAttempt.get(record.sourceAttemptId) ?? [];
    list.push(record.id);
    evidenceByAttempt.set(record.sourceAttemptId, list);
  }

  const attempts = collectAttempts(entry.events, diagnostic.blueprint?.items ?? []);
  const misconceptions: MisconceptionOccurrence[] = [];
  for (const { item, attempt } of attempts) {
    if (attempt.grading?.status !== "incorrect") continue;
    if (attempt.answer.kind !== "mcq") continue;
    const selectedOptionId = attempt.answer.optionId;
    const option = item.options.find((candidate) => candidate.id === selectedOptionId);
    const text = option?.misconception?.trim();
    if (!text) continue;
    const evidenceIds = evidenceByAttempt.get(attempt.id) ?? [];
    if (evidenceIds.length === 0) continue;
    misconceptions.push({
      text,
      normalized: normalizeText(text),
      sessionId: entry.manifest.id,
      evidenceIds,
    });
  }

  return {
    manifest: entry.manifest,
    profile: profileRecord.profile,
    evidence,
    labels,
    scope: diagnostic.scope,
    path: path?.nodes ?? [],
    misconceptions,
  };
}

function collectAttempts(
  events: SessionEvent[],
  blueprintItems: AssessmentItem[],
): Array<{ item: AssessmentItem; attempt: Attempt }> {
  const diagnostic = readDiagnostic(events);
  const items = new Map(blueprintItems.map((item) => [item.id, item]));
  const collected: Array<{ item: AssessmentItem; attempt: Attempt }> = [];

  for (const attempt of diagnostic.attempts) {
    const item = items.get(attempt.itemId);
    if (item) collected.push({ item, attempt });
  }
  for (const event of events) {
    if (event.type === "lesson.check.answered") {
      collected.push({ item: event.payload.check.item, attempt: event.payload.attempt });
    } else if (event.type === "final.item.answered") {
      collected.push({ item: event.payload.item, attempt: event.payload.attempt });
    } else if (event.type === "refresh.item.answered") {
      collected.push({ item: event.payload.item, attempt: event.payload.attempt });
    }
  }
  return collected;
}

function derivePatterns(memory: SessionMemory[], now: string): LearnerPattern[] {
  const patterns: LearnerPattern[] = [];
  patterns.push(...recurringMisconceptions(memory, now));
  patterns.push(...capabilityWeaknesses(memory, now));
  patterns.push(...confidenceShifts(memory, now));
  return patterns.sort((a, b) => b.confidence - a.confidence || a.id.localeCompare(b.id));
}

function recurringMisconceptions(memory: SessionMemory[], now: string): LearnerPattern[] {
  const groups = new Map<
    string,
    { display: string; occurrences: number; sessions: Set<string>; evidenceIds: Set<string> }
  >();

  for (const entry of memory) {
    for (const occurrence of entry.misconceptions) {
      const group = groups.get(occurrence.normalized) ?? {
        display: occurrence.text,
        occurrences: 0,
        sessions: new Set<string>(),
        evidenceIds: new Set<string>(),
      };
      group.occurrences += 1;
      group.sessions.add(occurrence.sessionId);
      for (const id of occurrence.evidenceIds) group.evidenceIds.add(id);
      groups.set(occurrence.normalized, group);
    }
  }

  const patterns: LearnerPattern[] = [];
  for (const [normalized, group] of groups) {
    // Threshold: the same distractor idea appears in at least two sessions
    // and is backed by at least two evidence records.
    if (group.sessions.size < 2 || group.evidenceIds.size < 2) continue;
    const confidence = round2(
      Math.min(0.82, 0.45 + 0.1 * (group.sessions.size - 2) + 0.04 * Math.min(group.occurrences, 5)),
    );
    patterns.push({
      version: 1,
      id: patternId("recurring_misconception", normalized),
      kind: "recurring_misconception",
      label: PATTERN_LABELS.recurring_misconception,
      summary: `The same distractor idea has come up in ${group.sessions.size} sessions: "${group.display.replace(/[.;,]+$/, "")}".`,
      confidence,
      evidenceCount: group.evidenceIds.size,
      sessionIds: [...group.sessions].sort(),
      evidenceIds: [...group.evidenceIds].sort(),
      threshold: "At least 2 sessions and 2 evidence items",
      detectedAt: now,
    });
  }
  return patterns;
}

function capabilityWeaknesses(memory: SessionMemory[], now: string): LearnerPattern[] {
  const groups = new Map<
    string,
    { sessions: Set<string>; evidenceIds: Set<string>; concepts: Set<string> }
  >();
  const weak = new Set(["gap", "fragile", "conflict"]);

  for (const entry of memory) {
    for (const belief of entry.profile?.beliefs ?? []) {
      if (!weak.has(belief.status)) continue;
      const group = groups.get(belief.capability) ?? {
        sessions: new Set<string>(),
        evidenceIds: new Set<string>(),
        concepts: new Set<string>(),
      };
      group.sessions.add(entry.manifest.id);
      for (const id of belief.evidenceIds) group.evidenceIds.add(id);
      group.concepts.add(entry.labels.get(belief.conceptId) ?? belief.conceptId);
      groups.set(belief.capability, group);
    }
  }

  const patterns: LearnerPattern[] = [];
  for (const [capability, group] of groups) {
    if (group.sessions.size < 2 || group.evidenceIds.size < 2) continue;
    const confidence = round2(
      Math.min(0.8, 0.4 + 0.08 * group.sessions.size + 0.02 * Math.min(group.evidenceIds.size, 5)),
    );
    patterns.push({
      version: 1,
      id: patternId("capability_weakness", capability),
      kind: "capability_weakness",
      label: PATTERN_LABELS.capability_weakness,
      summary: `${capitalize(capability)} has stayed fragile or missing across ${group.sessions.size} sessions on ${[...group.concepts].sort().join(", ")}.`,
      confidence,
      evidenceCount: group.evidenceIds.size,
      sessionIds: [...group.sessions].sort(),
      evidenceIds: [...group.evidenceIds].sort(),
      threshold: "At least 2 sessions and 2 evidence items",
      detectedAt: now,
    });
  }
  return patterns;
}

function confidenceShifts(memory: SessionMemory[], now: string): LearnerPattern[] {
  const groups = new Map<
    string,
    Array<{ sessionId: string; label: string; belief: Belief }>
  >();

  for (const entry of memory) {
    if (!entry.profile) continue;
    // Keep the latest belief for each concept and capability in this session.
    const perSession = new Map<string, Belief>();
    for (const belief of entry.profile.beliefs) perSession.set(beliefKey(belief), belief);
    for (const [key, belief] of perSession) {
      const list = groups.get(key) ?? [];
      list.push({
        sessionId: entry.manifest.id,
        label: entry.labels.get(belief.conceptId) ?? belief.conceptId,
        belief,
      });
      groups.set(key, list);
    }
  }

  const patterns: LearnerPattern[] = [];
  for (const [key, observations] of groups) {
    const sorted = [...observations].sort((a, b) =>
      a.belief.updatedAt.localeCompare(b.belief.updatedAt),
    );
    const sessions = new Set(sorted.map((entry) => entry.sessionId));
    if (sessions.size < 3) continue;
    const first = sorted[0]!;
    const last = sorted[sorted.length - 1]!;
    const delta = round2(last.belief.confidence - first.belief.confidence);
    if (Math.abs(delta) < 0.2) continue;

    const evidenceIds = [
      ...new Set(sorted.flatMap((entry) => entry.belief.evidenceIds)),
    ].sort();
    const confidence = round2(
      Math.min(0.78, 0.45 + 0.05 * sessions.size + 0.1 * Math.min(Math.abs(delta), 0.4)),
    );
    patterns.push({
      version: 1,
      id: patternId("confidence_shift", key),
      kind: "confidence_shift",
      label: PATTERN_LABELS.confidence_shift,
      summary: `Confidence on "${last.label}" (${last.belief.capability}) moved from ${Math.round(
        first.belief.confidence * 100,
      )}% to ${Math.round(last.belief.confidence * 100)}% across ${sessions.size} sessions.`,
      confidence,
      evidenceCount: evidenceIds.length,
      sessionIds: [...sessions].sort(),
      evidenceIds,
      threshold: "At least 3 sessions and a 0.20 confidence change",
      detectedAt: now,
    });
  }
  return patterns;
}

function beliefKey(belief: Pick<Belief, "conceptId" | "capability">): string {
  return `${belief.conceptId}::${belief.capability}`;
}

function patternId(kind: PatternKind, key: string): string {
  return `pat_${hash(`${kind}:${key}`)}`;
}

function hash(value: string): string {
  return createHash("sha256").update(value).digest("hex").slice(0, 16);
}

function normalizeText(value: string): string {
  return value.trim().toLowerCase().replace(/[.;,]+$/, "").replace(/\s+/g, " ");
}

function round2(value: number): number {
  return Number(value.toFixed(2));
}

function capitalize(value: string): string {
  return value.charAt(0).toUpperCase() + value.slice(1);
}

/** Labels and scope for a memory session, used by advanced analysis. */
export function sessionMemoryData(entry: MemorySession): {
  labels: Map<string, string>;
  scope: Scope | null;
  path: PathNode[];
  profile: Profile | null;
  evidence: Evidence[];
} {
  const analyzed = analyzeSession(entry);
  return {
    labels: analyzed.labels,
    scope: analyzed.scope,
    path: analyzed.path,
    profile: analyzed.profile,
    evidence: analyzed.evidence,
  };
}
