"use client";

import Link from "next/link";
import { useActionState } from "react";
import { useFormStatus } from "react-dom";

import {
  skipRefreshAction,
  startRefreshAction,
  type RefreshActionState,
} from "@/app/sessions/[id]/refresh-actions";

const initialState: RefreshActionState = { status: "idle" };

export function WarmUpPrompt({
  sessionId,
  idleFor,
  clearedCount,
  phaseLabel,
  providerReady,
}: {
  sessionId: string;
  idleFor: string;
  clearedCount: number;
  phaseLabel: string;
  providerReady: boolean;
}) {
  const [startState, startAction] = useActionState(startRefreshAction, initialState);
  const [skipState, skipAction] = useActionState(skipRefreshAction, initialState);
  const error = startState.status === "error" ? startState : skipState.status === "error" ? skipState : null;

  return (
    <section className="quiet-panel p-6">
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <div>
          <p className="mono-label">Last activity {idleFor}</p>
          <h2 className="serif-title mt-1.5 text-2xl">Warm-up</h2>
        </div>
        <span className="mono-label text-ink-faint tabular-nums">
          {clearedCount} cleared {clearedCount === 1 ? "idea" : "ideas"} to check
        </span>
      </div>

      <p className="mt-3 max-w-2xl text-[0.9375rem] leading-relaxed text-ink-muted">
        This session has been idle for at least a day. A short, untimed pop quiz across everything
        you already cleared comes first. It adapts to you: between 3 and 6 retrieval items, and a
        missed idea reopens for a refresher. The session stays open either way.
      </p>

      <dl className="mt-5 grid gap-3 border-t border-border pt-4 text-xs leading-relaxed text-ink-faint sm:grid-cols-3">
        <div>
          <dt className="mono-label">Untimed</dt>
          <dd className="mt-1 text-ink-muted">No clock, no written answers, no new material.</dd>
        </div>
        <div>
          <dt className="mono-label">If something slipped</dt>
          <dd className="mt-1 text-ink-muted">That node is marked needs refresh, not lost.</dd>
        </div>
        <div>
          <dt className="mono-label">If you would rather not</dt>
          <dd className="mt-1 text-ink-muted">
            Resume straight into {phaseLabel}. The choice is recorded.
          </dd>
        </div>
      </dl>

      <div className="mt-5 flex flex-wrap items-start gap-3">
        {providerReady ? (
          <form action={startAction}>
            <input type="hidden" name="sessionId" value={sessionId} />
            <StartButton />
          </form>
        ) : (
          <p className="max-w-sm rounded-md border border-warning/40 bg-warning/10 px-3 py-2 text-xs leading-relaxed text-warning">
            Add a provider, authoring model and key in{" "}
            <Link href="/settings" className="underline">
              Settings
            </Link>{" "}
            to build a warm-up. You can still resume without it.
          </p>
        )}
        <form action={skipAction}>
          <input type="hidden" name="sessionId" value={sessionId} />
          <input type="hidden" name="kind" value="warm_up" />
          <input type="hidden" name="reason" value="learner_declined" />
          <SkipButton />
        </form>
      </div>

      {error ? (
        <div className="mt-4 rounded-md border border-danger/40 bg-danger/10 px-3 py-2 text-xs text-danger">
          <p>{error.message}</p>
          {error.detail ? <p className="mt-1 break-words text-ink-muted">{error.detail}</p> : null}
        </div>
      ) : null}
    </section>
  );
}

function StartButton() {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      className="rounded-md border border-accent/50 bg-accent/15 px-4 py-2.5 text-sm font-medium text-accent hover:bg-accent/25 disabled:opacity-60"
    >
      {pending ? "Writing the warm-up…" : "Start the warm-up"}
    </button>
  );
}

function SkipButton() {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      className="rounded-md border border-border px-4 py-2.5 text-sm text-ink-muted hover:text-ink disabled:opacity-60"
    >
      {pending ? "Resuming…" : "Resume without the warm-up"}
    </button>
  );
}
