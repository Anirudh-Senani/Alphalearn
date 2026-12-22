import {
  PHASE_STEPS,
  STAGE_LABELS,
  STAGE_ORDER,
  stageForPhase,
  stageIndex,
} from "@/lib/domain/phases";
import type { SessionPhase } from "@/lib/domain/schemas";

/** A compact, non-interactive map of the three learner stages and the current step. */
export function PhaseRail({ phase }: { phase: SessionPhase }) {
  const current = stageIndex(phase);
  const finished = phase === "complete";

  return (
    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
      <ol className="flex flex-wrap items-center gap-x-1.5 gap-y-2" aria-label="Session stages">
        {STAGE_ORDER.map((stage, index) => {
          const state = finished || index < current ? "done" : index === current ? "current" : "ahead";
          return (
            <li key={stage} className="flex items-center gap-1">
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
                {STAGE_LABELS[stage]}
              </span>
              {index < STAGE_ORDER.length - 1 ? (
                <span
                  aria-hidden
                  className={`h-px w-2.5 ${state === "done" ? "bg-accent/35" : "bg-border"}`}
                />
              ) : null}
            </li>
          );
        })}
      </ol>
      <span className="font-mono text-[0.625rem] uppercase tracking-[0.1em] text-ink-faint">
        {PHASE_STEPS[phase]}
      </span>
    </div>
  );
}

/** Exported for tests: the stage the rail highlights for a phase. */
export function railStage(phase: SessionPhase) {
  return stageForPhase(phase);
}
