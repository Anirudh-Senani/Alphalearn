"use client";

import { useActionState } from "react";
import { useFormStatus } from "react-dom";

import {
  returnToLearnAction,
  type FinalActionState,
} from "@/app/sessions/[id]/final-actions";

const initialState: FinalActionState = { status: "idle" };

export interface FailedNode {
  nodeId: string;
  label: string;
  targetTier: number;
  atTarget: boolean;
  applied: boolean;
  misconceptions: string[];
}

export function FinalFailed({
  sessionId,
  nodes,
  passedCount,
}: {
  sessionId: string;
  nodes: FailedNode[];
  passedCount: number;
}) {
  const [state, action] = useActionState(returnToLearnAction, initialState);

  return (
    <section className="quiet-panel p-6">
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <div>
          <p className="mono-label">Final review</p>
          <h2 className="serif-title mt-1.5 text-2xl">Some nodes did not hold</h2>
        </div>
        <span className="mono-label text-ink-faint tabular-nums">
          {passedCount} of {passedCount + nodes.length} held
        </span>
      </div>

      <p className="mt-3 max-w-2xl text-[0.9375rem] leading-relaxed text-ink-muted">
        The path stays as it is except for the nodes below. Each one reopens with a fresh set,
        then the review runs again. Nothing you cleared has been discarded.
      </p>

      <ul className="mt-5 space-y-2">
        {nodes.map((node) => (
          <li key={node.nodeId} className="rounded-md border border-warning/40 bg-warning/5 p-4">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <span className="text-sm text-ink">{node.label}</span>
              <span className="font-mono text-[0.625rem] uppercase tracking-[0.08em] text-warning">
                Needs refresh · Tier {node.targetTier}
              </span>
            </div>
            <ul className="mt-2 space-y-1 text-xs leading-relaxed text-ink-muted">
              {!node.atTarget ? (
                <li>No correct answer at the target tier.</li>
              ) : null}
              {!node.applied ? <li>No correct application or transfer on a new case.</li> : null}
              {node.misconceptions.map((misconception) => (
                <li key={misconception} className="text-ink-muted">
                  Chosen distractor: {misconception}
                </li>
              ))}
            </ul>
          </li>
        ))}
      </ul>

      <form action={action} className="mt-5">
        <input type="hidden" name="sessionId" value={sessionId} />
        <ReturnButton />
      </form>

      {state.status === "error" ? (
        <p className="mt-3 rounded-md border border-danger/40 bg-danger/10 px-3 py-2 text-xs text-danger">
          {state.message}
        </p>
      ) : null}
    </section>
  );
}

function ReturnButton() {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      className="rounded-md border border-accent/50 bg-accent/15 px-4 py-2.5 text-sm font-medium text-accent hover:bg-accent/25 disabled:opacity-60"
    >
      {pending ? "Opening the learn step…" : "Return to the learn step"}
    </button>
  );
}
