"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";

import { recordOrientationChoiceAction } from "@/app/sessions/[id]/orientation-actions";
import type { OrientationView } from "@/lib/server/activity";

export function OrientationProbe({ view: initialView }: { view: OrientationView }) {
  const router = useRouter();
  const [view, setView] = useState<OrientationView>(initialView);
  const [pendingAction, setPendingAction] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const completionHeadingRef = useRef<HTMLHeadingElement>(null);
  const moveFocusToCompletion = useRef(false);

  useEffect(() => {
    if (view.completed && moveFocusToCompletion.current) {
      moveFocusToCompletion.current = false;
      completionHeadingRef.current?.focus();
    }
  }, [view]);

  function choose(actionId: string) {
    if (pending) return;
    setPendingAction(actionId);
    setError(null);
    startTransition(async () => {
      const result = await recordOrientationChoiceAction({
        sessionId: view.sessionId,
        actionId,
      });
      if (result.status === "error") {
        setError(result.message);
        setPendingAction(null);
        return;
      }
      if (result.view) {
        moveFocusToCompletion.current = true;
        setView(result.view);
      }
      router.refresh();
      setPendingAction(null);
    });
  }

  if (view.completed) {
    return (
      <section className="quiet-panel p-6">
        <p className="mono-label">Orientation recorded · untimed</p>
        <h2
          ref={completionHeadingRef}
          tabIndex={-1}
          className="serif-title mt-1.5 text-2xl outline-none focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent"
        >
          {view.skipped ? "Skipped — the diagnostic is next." : "The first example will follow your focus."}
        </h2>
        <p className="mt-3 max-w-2xl text-sm leading-relaxed text-ink-muted">
          {view.feedback ?? "This only frames the first example; the timed diagnostic and its scoring are unchanged."}
        </p>
        <p className="mt-2 max-w-2xl text-xs leading-relaxed text-ink-faint">
          {view.routeReason ??
            "Orientation evidence stays provisional for presentation only. It cannot change score, placement or route compression."}
        </p>
        {view.observationId ? (
          <p className="mt-2 break-all text-[0.6875rem] text-ink-faint">
            Evidence: {view.observationId} · inspect or correct it on the Memory page.
          </p>
        ) : (
          <p className="mt-2 text-[0.6875rem] text-ink-faint">
            Fresh-start session: this orientation response is not stored in learner memory.
          </p>
        )}
        {!view.skipped ? (
          <details className="mt-3 text-xs text-ink-muted">
            <summary className="cursor-pointer font-mono text-[0.625rem] uppercase tracking-[0.08em] text-ink-faint">
              Change focus before starting
            </summary>
            <div className="mt-2 flex flex-wrap gap-2">
              {view.options
                .filter((option) => option.id !== view.chosenOptionId)
                .map((option) => (
                  <button
                    key={option.id}
                    type="button"
                    disabled={pending}
                    onClick={() => choose(option.id)}
                    className="rounded-lg border border-border-strong px-3 py-2 text-left text-xs text-ink hover:border-accent/50 hover:bg-accent/5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:opacity-60"
                  >
                    {pendingAction === option.id ? "Saving…" : option.label}
                  </button>
                ))}
            </div>
            <p className="mt-1.5 text-[0.6875rem] text-ink-faint">
              Changing focus keeps your first choice in the evidence log.
            </p>
          </details>
        ) : null}
        {error ? (
          <p className="mt-3 rounded-md border border-danger/40 bg-danger/10 px-3 py-2 text-xs text-danger" role="alert">
            {error}
          </p>
        ) : null}
      </section>
    );
  }

  return (
    <section className="quiet-panel p-6">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="mono-label">Before the timed diagnostic · Untimed orientation</p>
        <span className="mono-label text-ink-faint">About 1–2 minutes · optional</span>
      </div>
      <h2 className="serif-title mt-1.5 text-2xl">Which part should frame your first example?</h2>
      <p className="mt-3 max-w-2xl text-sm leading-relaxed text-ink-muted">{view.prompt}</p>
      <p className="mt-2 max-w-2xl text-xs leading-relaxed text-ink-faint">
        Goal: {view.goal}. One choice, no timer. Skipping has no penalty and does not count as
        evidence of ability or interest. Your choice never changes the diagnostic score, placement
        or route.
      </p>

      <div className="mt-4 grid gap-2 sm:grid-cols-2" role="group" aria-label="Orientation focus choices">
        {view.options.map((option, index) => (
          <button
            key={option.id}
            type="button"
            disabled={pending}
            onClick={() => choose(option.id)}
            className="flex min-h-16 items-center justify-between gap-3 rounded-xl border border-border-strong bg-background/30 px-4 py-3 text-left text-sm text-ink transition-colors hover:border-accent/50 hover:bg-accent/5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:opacity-60"
          >
            <span>
              <span className="block font-mono text-[0.625rem] uppercase tracking-[0.08em] text-ink-faint">
                Focus {index + 1}
              </span>
              <span className="mt-1 block">{option.label}</span>
            </span>
            <span aria-hidden="true" className="text-accent">
              {pendingAction === option.id ? "…" : "→"}
            </span>
          </button>
        ))}
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-3 border-t border-border pt-4">
        <button
          type="button"
          disabled={pending}
          onClick={() => choose(view.skipActionId)}
          className="btn btn-ghost"
        >
          {pendingAction === view.skipActionId ? "Opening…" : view.skipLabel}
        </button>
        <span className="text-xs text-ink-faint">Skip is always available and unpenalized.</span>
      </div>

      <details className="mt-4 text-xs leading-relaxed text-ink-muted">
        <summary className="cursor-pointer font-mono text-[0.625rem] uppercase tracking-[0.08em] text-ink-faint">
          Text equivalent
        </summary>
        <p className="mt-2 max-w-2xl">{view.textEquivalent}</p>
      </details>

      <p className="sr-only" aria-live="polite">
        {pending ? "Saving your orientation choice." : error ?? ""}
      </p>
      {error ? (
        <p className="mt-3 rounded-md border border-danger/40 bg-danger/10 px-3 py-2 text-xs text-danger" role="alert">
          {error}
        </p>
      ) : null}
    </section>
  );
}
