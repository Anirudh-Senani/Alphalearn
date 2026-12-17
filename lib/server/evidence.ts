import "server-only";

import { readDiagnostic } from "@/lib/diagnostic/state";
import type { Attempt, Grading, SessionEvent } from "@/lib/domain/schemas";
import { newId } from "@/lib/domain/ids";
import { inferProfile } from "@/lib/profile/infer";
import { readProfile } from "@/lib/profile/state";
import { syncLearnerMemory } from "@/lib/server/memory";
import { getSessionStore } from "@/lib/server/store";

/**
 * Re-derive the profile from every graded attempt on record.
 *
 * Diagnostic attempts live in `attempt.recorded`; lesson and final attempts are
 * nested in their own events so the diagnostic state stays untouched. Final
 * written gradings arrive later, so the overlay is applied here before
 * inference.
 */
export async function refreshProfile(sessionId: string): Promise<void> {
  const store = getSessionStore();
  const events = await store.readEvents(sessionId);
  const diagnostic = readDiagnostic(events);
  if (!diagnostic.blueprint || !diagnostic.scope) return;

  const lessonEvents = events.filter((event) => event.type === "lesson.check.answered");
  const lessonAttempts = lessonEvents.map((event) => event.payload.attempt);
  const lessonItems = lessonEvents.map((event) => event.payload.check.item);

  const finalAttempts = finalAttemptsWithGrading(events);
  const finalItems = events
    .filter((event) => event.type === "final.item.answered")
    .map((event) => event.payload.item);

  const refreshEvents = events.filter((event) => event.type === "refresh.item.answered");
  const refreshAttempts = refreshEvents.map((event) => event.payload.attempt);
  const refreshItems = refreshEvents.map((event) => event.payload.item);

  const profileRecord = readProfile(events);
  const result = inferProfile({
    sessionId,
    scope: diagnostic.scope,
    blueprint: diagnostic.blueprint,
    attempts: diagnostic.attempts,
    extraAttempts: [...lessonAttempts, ...finalAttempts, ...refreshAttempts],
    extraItems: [...lessonItems, ...finalItems, ...refreshItems],
    evidence: profileRecord.evidence,
    now: new Date().toISOString(),
    generateId: newId,
  });

  for (const evidence of result.newEvidence) {
    await store.appendEvent(sessionId, "evidence.recorded", { evidence });
  }
  await store.appendEvent(sessionId, "profile.generated", { profile: result.profile });
  await syncLearnerMemory();
}

function finalAttemptsWithGrading(events: SessionEvent[]): Attempt[] {
  // Written gradings arrive after the attempt, so collect the overlay across
  // every review run rather than only the latest package.
  const overlay = new Map<string, Grading>();
  for (const event of events) {
    if (event.type === "final.attempt.graded") {
      overlay.set(event.payload.attemptId, event.payload.grading);
    }
  }
  return events
    .filter((event) => event.type === "final.item.answered")
    .map((event) => {
      const attempt = event.payload.attempt;
      const grading = overlay.get(attempt.id);
      return grading ? { ...attempt, grading } : attempt;
    });
}
