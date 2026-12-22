"use client";

import Link from "next/link";
import { useActionState } from "react";
import { useFormStatus } from "react-dom";

import {
  startFinalAction,
  type FinalActionState,
} from "@/app/sessions/[id]/final-actions";
import { HANDOFF_COPY } from "@/lib/domain/handoff";

const initialState: FinalActionState = { status: "idle" };

export interface FinalNodeSummary {
  id: string;
  label: string;
  targetTier: number;
  kind: "critical" | "verify" | "optional";
}

export function FinalStart({
  sessionId,
  nodes,
  budgetSeconds,
  providerReady,
  optionalCount,
}: {
  sessionId: string;
  nodes: FinalNodeSummary[];
  budgetSeconds: number;
  providerReady: boolean;
  optionalCount: number;
}) {
  const [state, action] = useActionState(startFinalAction, initialState);
  const minutes = Math.floor(budgetSeconds / 60);
  const seconds = budgetSeconds % 60;

  return (
    <section className="quiet-panel p-6">
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <div>
          <p className="mono-label">{HANDOFF_COPY.final.stage}</p>
          <h2 className="serif-title mt-1.5 text-2xl">{HANDOFF_COPY.final.heading}</h2>
        </div>
        <span className="mono-label text-ink-faint tabular-nums">
          {minutes}:{String(seconds).padStart(2, "0")} on the clock
        </span>
      </div>

      <p className="mt-3 max-w-2xl text-[0.9375rem] leading-relaxed text-ink-muted">
        {HANDOFF_COPY.final.body}
      </p>
      <p className="mt-2 max-w-2xl text-sm leading-relaxed text-ink-faint">
        The last gate is unseen work: each required node at its target tier plus a use of the idea
        in a new case. The clock starts when the set is ready. Nothing is hinted, and no answer is
        shown until the whole set is graded.
      </p>

      <ul className="mt-5 space-y-2">
        {nodes.map((node) => (
          <li
            key={node.id}
            className="flex flex-wrap items-baseline justify-between gap-2 rounded-md border border-border bg-background/40 px-3.5 py-3"
          >
            <span className="text-sm text-ink">{node.label}</span>
            <span className="font-mono text-[0.625rem] uppercase tracking-[0.08em] text-ink-faint">
              Tier {node.targetTier} · {node.kind === "verify" ? "Verify" : "Critical"}
            </span>
          </li>
        ))}
      </ul>

      <dl className="mt-5 grid gap-3 border-t border-border pt-4 text-xs leading-relaxed text-ink-faint sm:grid-cols-3">
        <div>
          <dt className="mono-label">Time</dt>
          <dd className="mt-1 text-ink-muted">Scales with the required nodes, within 5–20 minutes.</dd>
        </div>
        <div>
          <dt className="mono-label">Written</dt>
          <dd className="mt-1 text-ink-muted">
            Short answers are graded first, then the result is shown. 300 words at most.
          </dd>
        </div>
        <div>
          <dt className="mono-label">If a node fails</dt>
          <dd className="mt-1 text-ink-muted">
            Only that node reopens, with a fresh set. The rest of the path stays.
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
          before starting the final review.
        </div>
      )}

      {state.status === "error" ? (
        <div className="mt-4 rounded-md border border-danger/40 bg-danger/10 px-3 py-2 text-xs text-danger">
          <p>{state.message}</p>
          {state.detail ? <p className="mt-1 break-words text-ink-muted">{state.detail}</p> : null}
        </div>
      ) : null}

      {optionalCount > 0 ? (
        <p className="mt-4 max-w-2xl text-sm leading-relaxed text-ink-muted">
          {optionalCount} optional {optionalCount === 1 ? "node is" : "nodes are"} held back for
          after the result, when you decide whether to go deeper.
        </p>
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
      className="btn btn-plein"
    >
      {pending ? "Writing the review…" : "Start the final review"}
    </button>
  );
}
