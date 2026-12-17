"use client";

import { useActionState } from "react";
import { useFormStatus } from "react-dom";

import {
  acknowledgeRefreshAction,
  type RefreshActionState,
} from "@/app/sessions/[id]/refresh-actions";

const initialState: RefreshActionState = { status: "idle" };

export function RefreshSummary({
  sessionId,
  kind,
  correctCount,
  answeredCount,
  refreshedLabels,
  needsRefreshLabels,
  phaseLabel,
}: {
  sessionId: string;
  kind: "warm_up" | "review";
  correctCount: number;
  answeredCount: number;
  refreshedLabels: string[];
  needsRefreshLabels: string[];
  phaseLabel: string;
}) {
  const [state, action] = useActionState(acknowledgeRefreshAction, initialState);
  const heading = kind === "warm_up" ? "Warm-up complete" : "Review complete";
  const missed = needsRefreshLabels.length;
  const closing =
    phaseLabel === "Report" || phaseLabel === "Explore" || phaseLabel === "Review";

  const note =
    missed === 0
      ? "Every idea you checked still held. Nothing on the path changed."
      : closing
        ? "These nodes are marked needs refresh on the path. They are not reopened inside this closing step."
        : "Reopened nodes are marked needs refresh and lead with a fresh lesson in Learn; everything else stays cleared.";

  return (
    <section className="quiet-panel p-6">
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <div>
          <p className="mono-label">{kind === "warm_up" ? "Untimed warm-up" : "Untimed review"}</p>
          <h2 className="serif-title mt-1.5 text-2xl">{heading}</h2>
        </div>
        <span className="mono-label text-ink-faint tabular-nums">
          {correctCount} of {answeredCount} held
        </span>
      </div>

      <p className="mt-3 max-w-2xl text-[0.9375rem] leading-relaxed text-ink-muted">{note}</p>

      <div className="mt-5 grid gap-4 border-t border-border pt-4 sm:grid-cols-2">
        <div>
          <p className="mono-label">Still held</p>
          {refreshedLabels.length > 0 ? (
            <ul className="mt-2 space-y-1 text-sm text-ink-muted">
              {refreshedLabels.map((label) => (
                <li key={label} className="flex items-baseline gap-2">
                  <span aria-hidden className="text-success">
                    ✓
                  </span>
                  <span>{label}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-2 text-sm text-ink-faint">No node cleared this pass.</p>
          )}
        </div>
        <div>
          <p className="mono-label">Reopened</p>
          {missed > 0 ? (
            <ul className="mt-2 space-y-1 text-sm text-ink-muted">
              {needsRefreshLabels.map((label) => (
                <li key={label} className="flex items-baseline gap-2">
                  <span aria-hidden className="text-warning">
                    !
                  </span>
                  <span>{label}</span>
                  <span className="font-mono text-[0.625rem] uppercase tracking-[0.08em] text-warning">
                    needs refresh
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-2 text-sm text-ink-faint">Nothing reopened.</p>
          )}
        </div>
      </div>

      <div className="mt-5 flex flex-wrap items-center gap-3 border-t border-border pt-4">
        <form action={action}>
          <input type="hidden" name="sessionId" value={sessionId} />
          <ContinueButton label={`Continue to ${phaseLabel}`} />
        </form>
        {state.status === "error" ? (
          <p className="text-xs text-danger">{state.message}</p>
        ) : null}
      </div>
    </section>
  );
}

function ContinueButton({ label }: { label: string }) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      className="rounded-md border border-accent/50 bg-accent/15 px-4 py-2.5 text-sm font-medium text-accent hover:bg-accent/25 disabled:opacity-60"
    >
      {pending ? "Returning…" : label}
    </button>
  );
}
