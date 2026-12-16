import type {
  Assumption,
  Evidence,
  Profile,
  SessionEvent,
} from "@/lib/domain/schemas";

export interface ProfileRecord {
  /** The most recently generated profile, or null before generation. */
  profile: Profile | null;
  evidence: Evidence[];
  assumptions: Assumption[];
  /** The checkpoint still waiting for a response, if any. */
  openAssumption: Assumption | null;
}

/** Rebuild the profile phase from the append-only event log. */
export function readProfile(events: SessionEvent[]): ProfileRecord {
  let profile: Profile | null = null;
  const evidence: Evidence[] = [];
  const assumptions = new Map<string, Assumption>();

  for (const event of events) {
    switch (event.type) {
      case "profile.generated":
        profile = event.payload.profile;
        break;
      case "evidence.recorded":
        evidence.push(event.payload.evidence);
        break;
      case "assumption.presented":
        assumptions.set(event.payload.assumption.id, event.payload.assumption);
        break;
      case "assumption.answered": {
        const existing = assumptions.get(event.payload.assumptionId);
        if (!existing) break;
        assumptions.set(event.payload.assumptionId, {
          ...existing,
          response: event.payload.response,
          responseText: event.payload.responseText,
          responseAt: event.at,
        });
        break;
      }
    }
  }

  const list = [...assumptions.values()];
  const openAssumption = [...list].reverse().find((assumption) => !assumption.response) ?? null;

  return { profile, evidence, assumptions: list, openAssumption };
}

/** The assumption the learner has most recently settled. */
export function answeredAssumption(record: ProfileRecord): Assumption | null {
  return (
    [...record.assumptions].reverse().find((assumption) => assumption.response) ?? null
  );
}
