import "server-only";

import { readDiagnostic } from "@/lib/diagnostic/state";
import { readGameGate } from "@/lib/lesson/game";
import { newId } from "@/lib/domain/ids";
import { assertTransition } from "@/lib/domain/phases";
import type {
  AssumptionResponse,
  Evidence,
  SessionEvent,
  SessionManifest,
} from "@/lib/domain/schemas";
import { assumptionFromProfile, evidenceFromAssumption } from "@/lib/profile/assumption";
import { inferProfile } from "@/lib/profile/infer";
import { readProfile, type ProfileRecord } from "@/lib/profile/state";
import { getSessionStore } from "@/lib/server/store";

export interface LoadedProfile {
  session: SessionManifest;
  events: SessionEvent[];
  record: ProfileRecord;
}

export async function loadProfile(sessionId: string): Promise<LoadedProfile | null> {
  const store = getSessionStore();
  const session = await store.getSession(sessionId);
  if (!session) return null;
  const events = await store.readEvents(sessionId);
  return { session, events, record: readProfile(events) };
}

/**
 * Build the working theory of understanding and the first calibration
 * checkpoint. Safe to call twice: a generated profile is left untouched.
 */
export async function generateProfile(sessionId: string): Promise<void> {
  const loaded = await loadProfile(sessionId);
  if (!loaded) throw new Error("Unknown session.");
  const diagnostic = readDiagnostic(loaded.events);
  // The diagnostic summary builds the profile directly, so a completed sitting
  // can move into the profile step without a separate "continue" click.
  if (loaded.session.phase === "diagnostic") {
    if (!diagnostic.completed) throw new Error("Close the diagnostic before building the profile.");
    const diagnosticGame = readGameGate(loaded.events, { context: "diagnostic" });
    if (!diagnosticGame.absent && diagnosticGame.failed === null && diagnosticGame.runs.length === 0) {
      throw new Error("Finish the blind decision game before building the profile.");
    }
    assertTransition(loaded.session.phase, "profile");
    await getSessionStore().updateSession(sessionId, { phase: "profile" });
  } else if (loaded.session.phase !== "profile") {
    throw new Error("The session is not at the profile step.");
  }
  if (loaded.record.profile) return;

  if (!diagnostic.completed) throw new Error("Close the diagnostic before building the profile.");
  if (!diagnostic.blueprint || !diagnostic.scope) {
    throw new Error("The diagnostic item bank is missing.");
  }

  const now = new Date().toISOString();
  const result = inferProfile({
    sessionId,
    scope: diagnostic.scope,
    blueprint: diagnostic.blueprint,
    attempts: diagnostic.attempts,
    evidence: loaded.record.evidence,
    now,
    generateId: newId,
  });

  const store = getSessionStore();
  for (const evidence of result.newEvidence) {
    await store.appendEvent(sessionId, "evidence.recorded", { evidence });
  }
  await store.appendEvent(sessionId, "profile.generated", { profile: result.profile });

  const assumption = assumptionFromProfile({
    sessionId,
    scope: diagnostic.scope,
    profile: result.profile,
    evidence: [...loaded.record.evidence, ...result.newEvidence],
    attempts: diagnostic.attempts,
    blueprint: diagnostic.blueprint,
    now,
    generateId: newId,
  });
  if (assumption) {
    await store.appendEvent(sessionId, "assumption.presented", { assumption });
  }
}

export interface AssumptionAnswer {
  assumptionId: string;
  response: AssumptionResponse;
  responseText?: string;
}

/**
 * Record the learner's calibration response, turn it into learner-reported
 * evidence, and re-derive the profile so the correction is visible immediately.
 */
export async function answerAssumption(
  sessionId: string,
  input: AssumptionAnswer,
): Promise<void> {
  const loaded = await loadProfile(sessionId);
  if (!loaded) throw new Error("Unknown session.");
  if (loaded.session.phase !== "profile" && loaded.session.phase !== "assumption") {
    throw new Error("This checkpoint is no longer open.");
  }

  const assumption = loaded.record.assumptions.find(
    (entry) => entry.id === input.assumptionId,
  );
  if (!assumption) throw new Error("Unknown checkpoint.");
  if (assumption.response) throw new Error("This checkpoint was already answered.");

  const store = getSessionStore();
  await store.appendEvent(sessionId, "assumption.answered", {
    assumptionId: assumption.id,
    response: input.response,
    responseText: input.responseText?.trim() || undefined,
  });

  const evidence = evidenceFromAssumption({
    assumption,
    response: input.response,
    responseText: input.responseText,
    conceptId: conceptFor(loaded.record.evidence, assumption),
    capability: capabilityFor(loaded.record.evidence, assumption),
    existing: loaded.record.evidence,
    now: new Date().toISOString(),
    generateId: newId,
  });
  if (evidence) {
    await store.appendEvent(sessionId, "evidence.recorded", { evidence });
  }

  await regenerate(sessionId);
}

/** Re-derive the profile from the full evidence set without offering a new checkpoint. */
async function regenerate(sessionId: string): Promise<void> {
  const loaded = await loadProfile(sessionId);
  if (!loaded) return;
  const diagnostic = readDiagnostic(loaded.events);
  if (!diagnostic.blueprint || !diagnostic.scope) return;

  const events = await getSessionStore().readEvents(sessionId);
  const record = readProfile(events);
  const result = inferProfile({
    sessionId,
    scope: diagnostic.scope,
    blueprint: diagnostic.blueprint,
    attempts: diagnostic.attempts,
    evidence: record.evidence,
    now: new Date().toISOString(),
    generateId: newId,
  });
  const store = getSessionStore();
  for (const evidence of result.newEvidence) {
    await store.appendEvent(sessionId, "evidence.recorded", { evidence });
  }
  await store.appendEvent(sessionId, "profile.generated", { profile: result.profile });
}

/** Move from the profile into planning once the checkpoint is settled. */
export async function continueToPlan(sessionId: string): Promise<void> {
  const loaded = await loadProfile(sessionId);
  if (!loaded) throw new Error("Unknown session.");
  if (!loaded.record.profile) throw new Error("Build the profile first.");
  if (loaded.record.openAssumption) {
    throw new Error("Answer the checkpoint before planning.");
  }
  assertTransition(loaded.session.phase, "plan");
  await getSessionStore().updateSession(sessionId, { phase: "plan" });
}

function conceptFor(evidence: Evidence[], assumption: { evidenceIds: string[] }): string {
  const linked = evidence.filter((entry) => assumption.evidenceIds.includes(entry.id));
  return linked[0]?.conceptId ?? "cpt_unknown";
}

function capabilityFor(
  evidence: Evidence[],
  assumption: { evidenceIds: string[] },
): Evidence["capability"] {
  const linked = evidence.filter((entry) => assumption.evidenceIds.includes(entry.id));
  return linked[0]?.capability ?? "explain";
}
