import { readFile, rm } from "node:fs/promises";
import path from "node:path";

import {
  ActivityObservationSchema,
  ActivityPreferencesSchema,
  defaultActivityPreferences,
  type ActivityObservation,
  type ActivityPreferences,
  type ActivityPatternReview,
} from "@/lib/activity/schemas";
import { atomicWrite, ensureDir, isMissing } from "@/lib/store/files";
import { withLock } from "@/lib/store/lock";

/**
 * File-backed typed activity evidence store.
 *
 * Layout under `<dataDir>/learner/activity/`:
 * - observations.jsonl — typed activity traces, corrections included
 * - preferences.json — derived explicit/repeated preferences and pattern reviews
 *
 * Deleting a session removes its observations here; the caller recomputes
 * derived patterns and prunes any review whose supporting pattern fell below
 * threshold.
 */
export class ActivityStore {
  constructor(private readonly root: string) {}

  get dir(): string {
    return path.join(this.root, "learner", "activity");
  }

  get observationsPath(): string {
    return path.join(this.dir, "observations.jsonl");
  }

  get preferencesPath(): string {
    return path.join(this.dir, "preferences.json");
  }

  get failuresPath(): string {
    return path.join(this.dir, "failures.jsonl");
  }

  async init(): Promise<void> {
    await ensureDir(this.dir);
  }

  async readObservations(): Promise<ActivityObservation[]> {
    let raw: string;
    try {
      raw = await readFile(this.observationsPath, "utf8");
    } catch (error) {
      if (isMissing(error)) return [];
      throw error;
    }
    const records: ActivityObservation[] = [];
    for (const [index, line] of raw.split("\n").entries()) {
      if (line.trim() === "") continue;
      try {
        records.push(ActivityObservationSchema.parse(JSON.parse(line)));
      } catch (error) {
        throw new Error(`Corrupt activity evidence at ${this.observationsPath}:${index + 1}`, {
          cause: error,
        });
      }
    }
    return records;
  }

  async writeObservations(records: ActivityObservation[]): Promise<void> {
    await this.init();
    const body = records.map((record) => JSON.stringify(record)).join("\n");
    await atomicWrite(this.observationsPath, body.length > 0 ? `${body}\n` : "");
  }

  async appendObservation(observation: ActivityObservation): Promise<ActivityObservation> {
    const parsed = ActivityObservationSchema.parse(observation);
    return withLock(this.dir, async () => {
      const existing = await this.readObservations();
      const found = existing.find((entry) => entry.id === parsed.id);
      if (found) return found;
      await this.writeObservations([...existing, parsed]);
      return parsed;
    });
  }

  async readPreferences(): Promise<ActivityPreferences> {
    try {
      const raw = await readFile(this.preferencesPath, "utf8");
      return ActivityPreferencesSchema.parse(JSON.parse(raw));
    } catch (error) {
      if (isMissing(error)) return defaultActivityPreferences();
      throw error;
    }
  }

  async writePreferences(preferences: ActivityPreferences): Promise<void> {
    await this.init();
    const parsed = ActivityPreferencesSchema.parse(preferences);
    await atomicWrite(this.preferencesPath, `${JSON.stringify(parsed, null, 2)}\n`);
  }

  /** Append the exact verifier/error record for an activity that failed verification. */
  async appendFailure(record: {
    at: string;
    sessionId: string;
    activityId: string;
    failures: string[];
  }): Promise<void> {
    await this.init();
    await withLock(this.dir, async () => {
      let raw = "";
      try {
        raw = await readFile(this.failuresPath, "utf8");
      } catch (error) {
        if (!isMissing(error)) throw error;
      }
      const line = `${JSON.stringify(record)}\n`;
      await atomicWrite(this.failuresPath, `${raw}${line}`);
    });
  }

  async clearAll(): Promise<void> {
    await rm(this.dir, { recursive: true, force: true });
    await this.init();
  }

  /** Remove one session's observations without touching learner reviews until recomputed. */
  async deleteSessionObservations(sessionId: string): Promise<number> {
    return withLock(this.dir, async () => {
      const existing = await this.readObservations();
      const kept = existing.filter((entry) => entry.sessionId !== sessionId);
      if (kept.length === existing.length) return 0;
      await this.writeObservations(kept);
      return existing.length - kept.length;
    });
  }

  /** Apply a learner correction to one observation while keeping the first response. */
  async replaceObservation(
    observationId: string,
    update: (observation: ActivityObservation) => ActivityObservation,
  ): Promise<ActivityObservation | null> {
    return withLock(this.dir, async () => {
      const existing = await this.readObservations();
      const index = existing.findIndex((entry) => entry.id === observationId);
      if (index < 0) return null;
      const next = ActivityObservationSchema.parse(update(existing[index]!));
      const records = [...existing];
      records[index] = next;
      await this.writeObservations(records);
      return next;
    });
  }

  async setPatternReview(
    patternId: string,
    review: ActivityPatternReview["review"],
    note?: string,
  ): Promise<ActivityPreferences> {
    return withLock(this.dir, async () => {
      const current = await this.readPreferences();
      const reviewedAt = new Date().toISOString();
      const others = current.patternReviews.filter((entry) => entry.patternId !== patternId);
      const next: ActivityPreferences = {
        ...current,
        patternReviews: [
          ...others,
          {
            patternId,
            review,
            ...(note && note.trim() ? { note: note.trim().slice(0, 600) } : {}),
            reviewedAt,
          },
        ],
        updatedAt: reviewedAt,
      };
      await this.writePreferences(next);
      return next;
    });
  }
}
