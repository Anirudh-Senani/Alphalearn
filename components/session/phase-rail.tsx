import { PHASE_LABELS, PHASE_ORDER, phaseIndex } from "@/lib/domain/phases";
import type { SessionPhase } from "@/lib/domain/schemas";

/** A compact, non-interactive map of the session's phase graph. */
export function PhaseRail({ phase }: { phase: SessionPhase }) {
  const current = phaseIndex(phase);

  return (
    <ol className="flex flex-wrap items-center gap-x-1.5 gap-y-2" aria-label="Session phases">
      {PHASE_ORDER.map((item, index) => {
        const state =
          phase === "complete" || index < current
            ? "done"
            : index === current
              ? "current"
              : "ahead";
        return (
          <li key={item} className="flex items-center gap-1">
            <span
              data-state={state}
              aria-current={state === "current" ? "step" : undefined}
              className="phase-rail-step"
            >
              <span
                aria-hidden
                className={`h-1 w-1 rounded-full ${
                  state === "current"
                    ? "bg-accent"
                    : state === "done"
                      ? "bg-ink-muted/60"
                      : "bg-border"
                }`}
              />
              {PHASE_LABELS[item]}
            </span>
            {index < PHASE_ORDER.length - 1 ? (
              <span
                aria-hidden
                className={`h-px w-2.5 ${
                  state === "done" ? "bg-accent/35" : "bg-border"
                }`}
              />
            ) : null}
          </li>
        );
      })}
    </ol>
  );
}
