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
          <li key={item} className="flex items-center gap-1.5">
            <span
              aria-current={state === "current" ? "step" : undefined}
              className={`rounded px-1.5 py-0.5 font-mono text-[0.625rem] uppercase tracking-[0.1em] transition-colors duration-200 ${
                state === "current"
                  ? "border border-accent/30 bg-accent/10 text-accent"
                  : state === "done"
                    ? "text-ink-muted"
                    : "text-ink-faint/70"
              }`}
            >
              {PHASE_LABELS[item]}
            </span>
            {index < PHASE_ORDER.length - 1 ? (
              <span aria-hidden className="text-[0.625rem] text-ink-faint/50">
                ·
              </span>
            ) : null}
          </li>
        );
      })}
    </ol>
  );
}
