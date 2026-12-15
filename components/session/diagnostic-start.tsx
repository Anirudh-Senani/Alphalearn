"use client";

import Link from "next/link";
import { useActionState } from "react";
import { useFormStatus } from "react-dom";

import {
  startDiagnosticAction,
  type DiagnosticActionState,
} from "@/app/sessions/[id]/diagnostic-actions";

const initialState: DiagnosticActionState = { status: "idle" };

export function DiagnosticStart({
  sessionId,
  minutes,
  providerReady,
  itemCount,
}: {
  sessionId: string;
  minutes: number;
  providerReady: boolean;
  itemCount: number | null;
}) {
  const [state, action] = useActionState(startDiagnosticAction, initialState);

  return (
    <section className="quiet-panel p-6">
      <p className="mono-label">Phase</p>
      <h2 className="serif-title mt-1.5 text-2xl">Diagnostic</h2>
      <p className="mt-3 max-w-xl text-[0.9375rem] leading-relaxed text-ink-muted">
        A timed adaptive test. It starts easy, climbs when you answer well and drops a tier when you
        miss. Questions come from every strand; there is no fixed count and no feedback until the
        end.
      </p>

      <dl className="mt-5 grid max-w-md grid-cols-2 gap-3 text-xs">
        <div>
          <dt className="mono-label">Timer</dt>
          <dd className="mt-1 text-ink-muted">{minutes} minutes, one sitting</dd>
        </div>
        <div>
          <dt className="mono-label">Written answers</dt>
          <dd className="mt-1 text-ink-muted">Up to 300 words</dd>
        </div>
        <div>
          <dt className="mono-label">Skip</dt>
          <dd className="mt-1 text-ink-muted">Available until three in a row</dd>
        </div>
        <div>
          <dt className="mono-label">Items</dt>
          <dd className="mt-1 text-ink-muted">
            {itemCount === null ? "Authored now, from the scope" : `${itemCount} prepared`}
          </dd>
        </div>
      </dl>

      {providerReady ? (
        <form action={action} className="mt-5">
          <input type="hidden" name="sessionId" value={sessionId} />
          <StartButton />
        </form>
      ) : (
        <div className="mt-5 rounded-md border border-warning/40 bg-warning/10 px-3 py-2 text-xs leading-relaxed text-warning">
          Add a provider, authoring model and key in{" "}
          <Link href="/settings" className="underline">
            Settings
          </Link>{" "}
          before building the diagnostic.
        </div>
      )}

      <p className="mt-3 max-w-xl text-xs leading-relaxed text-ink-faint">
        Building the item bank uses the authoring model and may take up to a minute. The timer starts
        only after the bank is ready.
      </p>

      {state.status === "error" ? (
        <div className="mt-4 rounded-md border border-danger/40 bg-danger/10 px-3 py-2 text-xs text-danger">
          <p>{state.message}</p>
          {state.detail ? <p className="mt-1 break-words text-ink-muted">{state.detail}</p> : null}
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
      {pending ? "Building items…" : "Build diagnostic & start timer"}
    </button>
  );
}
