"use client";

import Link from "next/link";
import { useActionState } from "react";
import { useFormStatus } from "react-dom";

import {
  generatePathAction,
  type PathActionState,
} from "@/app/sessions/[id]/path-actions";

const initialState: PathActionState = { status: "idle" };

export function PathStart({
  sessionId,
  providerReady,
  criticalCount,
}: {
  sessionId: string;
  providerReady: boolean;
  criticalCount: number | null;
}) {
  const [state, action] = useActionState(generatePathAction, initialState);

  return (
    <section className="quiet-panel p-6">
      <p className="mono-label">Phase</p>
      <h2 className="serif-title mt-1.5 text-2xl">Path</h2>
      <p className="mt-3 max-w-xl text-[0.9375rem] leading-relaxed text-ink-muted">
        The planner reads the profile and the checkpoint, then builds the smallest route from what
        the evidence supports to the goal you accepted. Each node says why it is there. Nothing is
        timed.
      </p>

      <dl className="mt-5 grid max-w-md grid-cols-2 gap-3 text-xs">
        <div>
          <dt className="mono-label">Nodes</dt>
          <dd className="mt-1 text-ink-muted">One per strand that needs work</dd>
        </div>
        <div>
          <dt className="mono-label">Gate</dt>
          <dd className="mt-1 text-ink-muted">
            {criticalCount === null ? "Set by the plan" : `${criticalCount} critical`}
          </dd>
        </div>
      </dl>

      {providerReady ? (
        <form action={action} className="mt-5">
          <input type="hidden" name="sessionId" value={sessionId} />
          <BuildButton />
        </form>
      ) : (
        <div className="mt-5 rounded-md border border-warning/40 bg-warning/10 px-3 py-2 text-xs leading-relaxed text-warning">
          Add a provider, authoring model and key in{" "}
          <Link href="/settings" className="underline">
            Settings
          </Link>{" "}
          before planning.
        </div>
      )}

      <p className="mt-3 max-w-xl text-xs leading-relaxed text-ink-faint">
        Planning uses the authoring model once. The host validates the graph, keeps every unproven
        strand and assigns the ids.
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

function BuildButton() {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      className="rounded-md border border-accent/50 bg-accent/15 px-4 py-2.5 text-sm font-medium text-accent hover:bg-accent/25 disabled:opacity-60"
    >
      {pending ? "Planning…" : "Build the path"}
    </button>
  );
}
