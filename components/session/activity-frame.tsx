import type { ReactNode } from "react";

export function ActivityFrame({
  purpose,
  action,
  consequence,
  handoff,
  handoffKind,
  variant = "fallback",
  liveHandoff = false,
  note,
}: {
  purpose: ReactNode;
  action: ReactNode;
  consequence: ReactNode;
  handoff: ReactNode;
  handoffKind?: string;
  variant?: "opportunity" | "fallback";
  liveHandoff?: boolean;
  note?: ReactNode;
}) {
  return (
    <div
      data-activity-frame
      data-variant={variant}
      className="mt-3 rounded-lg border border-border bg-background/40 p-3"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="mono-label">
          {variant === "opportunity" ? "Activity frame" : "This step's frame"}
        </p>
        {note ? <span className="text-[0.6875rem] text-ink-faint">{note}</span> : null}
      </div>
      <dl
        aria-label="Activity purpose, action, consequence and handoff"
        className="mt-2 grid gap-2 sm:grid-cols-2"
      >
        <div className="rounded-md border border-border/70 bg-background/30 px-2.5 py-2">
          <dt className="font-mono text-[0.625rem] uppercase tracking-[0.08em] text-ink-faint">
            Purpose
          </dt>
          <dd className="mt-0.5 text-xs leading-relaxed text-ink-muted">{purpose}</dd>
        </div>
        <div className="rounded-md border border-border/70 bg-background/30 px-2.5 py-2">
          <dt className="font-mono text-[0.625rem] uppercase tracking-[0.08em] text-ink-faint">
            Action
          </dt>
          <dd className="mt-0.5 text-xs leading-relaxed text-ink-muted">{action}</dd>
        </div>
        <div className="rounded-md border border-border/70 bg-background/30 px-2.5 py-2">
          <dt className="font-mono text-[0.625rem] uppercase tracking-[0.08em] text-ink-faint">
            Consequence
          </dt>
          <dd className="mt-0.5 text-xs leading-relaxed text-ink-muted">{consequence}</dd>
        </div>
        <div className="rounded-md border border-border/70 bg-background/30 px-2.5 py-2">
          <dt className="font-mono text-[0.625rem] uppercase tracking-[0.08em] text-ink-faint">
            Handoff
          </dt>
          <dd
            aria-live={liveHandoff ? "polite" : undefined}
            data-handoff-kind={handoffKind}
            className="mt-0.5 text-xs leading-relaxed text-ink-muted"
          >
            {handoff}
          </dd>
        </div>
      </dl>
    </div>
  );
}
