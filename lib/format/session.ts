import { PHASE_LABELS } from "@/lib/domain/phases";
import type { SessionManifest } from "@/lib/domain/schemas";

/** A short human label for a session row. */
export function sessionStatusLabel(session: Pick<SessionManifest, "status" | "phase">): string {
  if (session.status === "complete") return "Completed";
  if (session.status === "abandoned") return "Archived";
  return PHASE_LABELS[session.phase];
}
