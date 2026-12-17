import type { Scope, SessionEvent } from "@/lib/domain/schemas";

/** Find the latest accepted scope in the append-only event log. */
export function findAcceptedScope(events: SessionEvent[]): Scope | null {
  for (let index = events.length - 1; index >= 0; index--) {
    const event = events[index]!;
    if (event.type === "scope.accepted") return event.payload.scope;
  }
  return null;
}
