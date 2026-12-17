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

export function ReviewPrompt({
  sessionId,
  variant,
  providerReady,
  dueLabel,
  nextStepLabel,
}: {
  sessionId: string;
  variant: "completed" | "overdue";
  providerReady: boolean;
  dueLabel: string;
  nextStepLabel: string;
}) {
  const [startState, startAction] = useActionState(startRefreshAction, initialState);
  const [skipState, skipAction] = useActionState(skipRefreshAction, initialState);
  const error =
    startState.status === "error"
      ? startState
      : skipState.status === "error"
        ? skipState
        : null;

  const completed = variant === "completed";

  return (
    <section className="quiet-panel p-6">
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <div>
          <p className="mono-label">{completed ? "Untimed review" : "Overdue review"}</p>
          <h2 className="serif-title mt-1.5 text-2xl">
            {completed ? "Completed-topic review" : "Scheduled review"}
          </h2>
        </div>
        <span className="mono-label text-ink-faint tabular-nums">{dueLabel}</span>
      </div>

      <p className="mt-3 max-w-2xl text-[0.9375rem] leading-relaxed text-ink-muted">
        {completed
          ? "The topic has been closed for a week. A short, untimed mixed review checks what stayed with you. It is not a repetition of the final: items reach back across the cleared ideas and may ask for a fresh application."
          : "Three consecutive skips during the diagnostic scheduled this review. It was due within 72 hours and is now overdue. It uses the same short, untimed format as a warm-up."}
      </p>

      <dl className="mt-5 grid gap-3 border-t border-border pt-4 text-xs leading-relaxed text-ink-faint sm:grid-cols-3">
        <div>
          <dt className="mono-label">Untimed</dt>
          <dd className="mt-1 text-ink-muted">3–6 retrieval items. No clock, no written answers.</dd>
        </div>
        <div>
          <dt className="mono-label">If something slipped</dt>
          <dd className="mt-1 text-ink-muted">
            That node is marked needs refresh, not erased. Reviews never pay coins.
          </dd>
        </div>
        <div>
          <dt className="mono-label">If you would rather not</dt>
          <dd className="mt-1 text-ink-muted">
            {completed
              ? "Not now is recorded and the next due date moves a week."
              : `Resume without the review. The choice is recorded and leads back to ${nextStepLabel}.`}
          </dd>
        </div>
      </dl>

      <div className="mt-5 flex flex-wrap items-start gap-3">
        {providerReady ? (
          <form action={startAction}>
            <input type="hidden" name="sessionId" value={sessionId} />
            <input type="hidden" name="kind" value="review" />
            <StartButton completed={completed} />
          </form>
        ) : (
          <p className="max-w-sm rounded-md border border-warning/40 bg-warning/10 px-3 py-2 text-xs leading-relaxed text-warning">
            Add a provider, authoring model and key in{" "}
            <Link href="/settings" className="underline">
              Settings
            </Link>{" "}
            to build a review. You can still skip it for now.
          </p>
        )}
        <form action={skipAction}>
          <input type="hidden" name="sessionId" value={sessionId} />
          <input type="hidden" name="kind" value="review" />
          <input type="hidden" name="reason" value="learner_declined" />
          <SkipButton completed={completed} />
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

function StartButton({ completed }: { completed: boolean }) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      className="rounded-md border border-accent/50 bg-accent/15 px-4 py-2.5 text-sm font-medium text-accent hover:bg-accent/25 disabled:opacity-60"
    >
      {pending
        ? "Writing the review…"
        : completed
          ? "Start the review"
          : "Start the scheduled review"}
    </button>
  );
}

function SkipButton({ completed }: { completed: boolean }) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      className="rounded-md border border-border px-4 py-2.5 text-sm text-ink-muted hover:text-ink disabled:opacity-60"
    >
      {pending
        ? "Recording…"
        : completed
          ? "Not now"
          : "Resume without the review"}
    </button>
  );
}
