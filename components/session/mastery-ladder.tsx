import { MASTERY_TIERS } from "@/lib/lesson/adaptive";

/** A small five-step mastery ladder: pips fill to the active tier, target marked. */
export function MasteryLadder({
  tier,
  target,
  compact = false,
}: {
  tier: number;
  target?: number;
  compact?: boolean;
}) {
  const current = Math.min(5, Math.max(1, tier));
  const marker = target ? Math.min(5, Math.max(1, target)) : null;

  return (
    <div className="min-w-0">
      <div
        className="flex items-end gap-1.5"
        role="img"
        aria-label={`Mastery ladder: tier ${current} of 5, ${MASTERY_TIERS[current - 1]!.label}${
          marker && marker !== current ? `, target tier ${marker}` : ""
        }`}
      >
        {MASTERY_TIERS.map((entry) => {
          const reached = entry.tier <= current;
          const isTarget = marker === entry.tier;
          return (
            <span key={entry.tier} className="flex min-w-0 flex-col items-start gap-1">
              <span
                className={`block h-1.5 rounded-sm transition-colors duration-300 ${
                  compact ? "w-4" : "w-6"
                } ${
                  reached
                    ? "bg-accent"
                    : isTarget
                      ? "bg-accent/30 ring-1 ring-accent/40"
                      : "bg-border"
                }`}
              />
              {!compact ? (
                <span
                  className={`font-mono text-[0.5625rem] uppercase tracking-[0.08em] ${
                    entry.tier === current ? "text-accent" : "text-ink-faint/70"
                  }`}
                >
                  {entry.label}
                </span>
              ) : null}
            </span>
          );
        })}
      </div>
    </div>
  );
}
