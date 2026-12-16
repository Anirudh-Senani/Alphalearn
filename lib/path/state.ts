import type { LearningPath, SessionEvent } from "@/lib/domain/schemas";

/** All path revisions, oldest first. */
export function readPaths(events: SessionEvent[]): LearningPath[] {
  return events
    .filter((event) => event.type === "path.updated")
    .map((event) => event.payload.path);
}

export function latestPath(events: SessionEvent[]): LearningPath | null {
  return readPaths(events).at(-1) ?? null;
}

export function previousPath(events: SessionEvent[]): LearningPath | null {
  const paths = readPaths(events);
  return paths.length > 1 ? paths[paths.length - 2]! : null;
}
