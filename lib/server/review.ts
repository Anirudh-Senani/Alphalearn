import "server-only";

import type { LearningPath, PathNode, SessionEvent, SessionManifest } from "@/lib/domain/schemas";
import { latestPath } from "@/lib/path/state";
import {
  readRefresh,
  refreshNodeLabels,
  snapshotRefresh,
  type RefreshRecord,
  type RefreshRun,
  type RefreshSnapshot,
} from "@/lib/refresh/state";
import { isReviewDue, reviewDueAt } from "@/lib/review/schedule";
import { getSessionStore } from "@/lib/server/store";

export type ReviewStage = "prompt" | "quiz" | "summary" | "not_due";

export interface ReviewView {
  session: SessionManifest;
  events: SessionEvent[];
  path: LearningPath | null;
  record: RefreshRecord;
  run: RefreshRun | null;
  snapshot: RefreshSnapshot;
  stage: ReviewStage;
  due: boolean;
  dueAt: string;
  labels: Map<string, string>;
}

/** Hydrate the untimed completed-topic review from the event log. */
export async function loadReview(sessionId: string): Promise<ReviewView | null> {
  const store = getSessionStore();
  const session = await store.getSession(sessionId);
  if (!session) return null;
  const events = await store.readEvents(sessionId);
  const path = latestPath(events);
  const record = readRefresh(events);
  const run = record.latest;
  const snapshot = snapshotRefresh(run);
  const due = session.status === "complete" && isReviewDue(session.updatedAt);

  let stage: ReviewStage;
  if (snapshot.active) stage = "quiz";
  else if (
    run?.completed?.kind === "review" &&
    run.acknowledgedAt === null
  ) {
    stage = "summary";
  } else if (due) {
    stage = "prompt";
  } else {
    stage = "not_due";
  }

  return {
    session,
    events,
    path,
    record,
    run,
    snapshot,
    stage,
    due,
    dueAt: reviewDueAt(session.updatedAt),
    labels: refreshNodeLabels(run?.quiz, path),
  };
}

export function reviewNodeLabels(view: Pick<ReviewView, "labels">, ids: string[]): string[] {
  return ids.map((id) => view.labels.get(id) ?? id);
}

export function reviewClearedNodes(path: LearningPath | null): PathNode[] {
  return path?.nodes.filter((node) => node.status === "cleared") ?? [];
}
