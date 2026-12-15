"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { useFormStatus } from "react-dom";

import {
  acceptScopeAction,
  proposeScopeAction,
  type ScopeActionState,
} from "@/app/sessions/[id]/actions";
import type { Scope } from "@/lib/domain/schemas";

const initialState: ScopeActionState = { status: "idle" };

export function ScopeWorkbench({
  sessionId,
  draft,
  providerReady,
}: {
  sessionId: string;
  draft: Scope | null;
  providerReady: boolean;
}) {
  const [proposeState, proposeAction] = useActionState(proposeScopeAction, initialState);
  const [acceptState, acceptAction] = useActionState(acceptScopeAction, initialState);

  const [goal, setGoal] = useState(draft?.goal ?? "");
  const [depth, setDepth] = useState(draft?.depth ?? "");
  const [answer, setAnswer] = useState(draft?.clarification?.answer ?? "");
  const [minutes, setMinutes] = useState(String(draft?.diagnosticBudgetSeconds ? draft.diagnosticBudgetSeconds / 60 : 15));

  if (!draft) {
    return (
      <section className="quiet-panel p-6">
        <p className="mono-label">Phase</p>
        <h2 className="serif-title mt-1.5 text-2xl">Scope</h2>
        <p className="mt-3 max-w-xl text-[0.9375rem] leading-relaxed text-ink-muted">
          Before anything is timed, AlphaLearn proposes one goal, a few breadth strands and the
          likely prerequisites. You edit or accept it. The clock only starts after you accept.
        </p>

        {providerReady ? (
          <form action={proposeAction} className="mt-5">
            <input type="hidden" name="sessionId" value={sessionId} />
            <SubmitButton label="Propose scope" pendingLabel="Drafting scope…" />
          </form>
        ) : (
          <div className="mt-5 rounded-md border border-warning/40 bg-warning/10 px-3 py-2 text-xs leading-relaxed text-warning">
            Add a provider, model and key in{" "}
            <Link href="/settings" className="underline">
              Settings
            </Link>{" "}
            before proposing a scope.
          </div>
        )}

        {proposeState.status === "error" ? <ErrorNote state={proposeState} /> : null}
      </section>
    );
  }

  if (draft.verdict !== "accepted") {
    return (
      <section className="quiet-panel p-6">
        <div className="flex flex-wrap items-baseline justify-between gap-3">
          <div>
            <p className="mono-label">Phase</p>
            <h2 className="serif-title mt-1.5 text-2xl">Scope not accepted</h2>
          </div>
          <span className="mono-label text-warning">{refusalLabel(draft.refusalReason)}</span>
        </div>
        <p className="mt-3 max-w-xl text-[0.9375rem] leading-relaxed text-ink-muted">
          {draft.refusalMessage ??
            "This topic is outside what AlphaLearn can verify well enough at the requested depth."}
        </p>
        <p className="mt-3 max-w-xl text-xs leading-relaxed text-ink-faint">
          A refusal is a scope outcome, not a failed attempt. You can try a nearby, more verifiable
          topic with the same goal.
        </p>
        <div className="mt-5 flex flex-wrap gap-2">
          <Link
            href="/#start"
            className="rounded-md border border-accent/50 bg-accent/15 px-3.5 py-2 text-sm text-accent hover:bg-accent/25"
          >
            Try another topic
          </Link>
        </div>
      </section>
    );
  }

  return (
    <section className="quiet-panel p-6">
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <div>
          <p className="mono-label">Phase</p>
          <h2 className="serif-title mt-1.5 text-2xl">Scope</h2>
        </div>
        <span className="mono-label text-success">Proposed</span>
      </div>

      <form action={acceptAction} className="mt-5">
        <input type="hidden" name="sessionId" value={sessionId} />

        <label htmlFor="goal" className="mono-label">
          Goal
        </label>
        <input
          id="goal"
          name="goal"
          value={goal}
          onChange={(event) => setGoal(event.target.value)}
          className="mt-2 w-full rounded-md border border-border bg-background px-3 py-2.5 text-[0.9375rem] text-ink"
        />

        <div className="mt-5">
          <p className="mono-label">Breadth strands</p>
          <ol className="mt-2 divide-y divide-border border-y border-border">
            {draft.strands.map((strand, index) => (
              <li key={strand.id} className="flex gap-3 py-2.5">
                <span className="mt-0.5 font-mono text-[0.6875rem] text-ink-faint">
                  {String(index + 1).padStart(2, "0")}
                </span>
                <span>
                  <span className="block text-sm text-ink">{strand.label}</span>
                  {strand.description ? (
                    <span className="mt-0.5 block text-xs leading-relaxed text-ink-faint">
                      {strand.description}
                    </span>
                  ) : null}
                </span>
              </li>
            ))}
          </ol>
        </div>

        {draft.prerequisites.length > 0 ? (
          <div className="mt-5">
            <p className="mono-label">Likely prerequisites</p>
            <ul className="mt-2 flex flex-wrap gap-1.5">
              {draft.prerequisites.map((item) => (
                <li
                  key={item}
                  className="rounded border border-border px-2 py-0.5 font-mono text-[0.6875rem] text-ink-muted"
                >
                  {item}
                </li>
              ))}
            </ul>
          </div>
        ) : null}

        <div className="mt-5">
          <label htmlFor="depth" className="mono-label">
            Intended depth
          </label>
          <input
            id="depth"
            name="depth"
            value={depth}
            onChange={(event) => setDepth(event.target.value)}
            className="mt-2 w-full rounded-md border border-border bg-background px-3 py-2.5 text-sm text-ink"
          />
        </div>

        {draft.clarification ? (
          <div className="mt-5 rounded-md border border-border bg-background/50 p-3.5">
            <p className="mono-label">One question before the plan</p>
            <p className="mt-1.5 text-sm text-ink">{draft.clarification.question}</p>
            <label htmlFor="clarificationAnswer" className="sr-only">
              Answer
            </label>
            <input
              id="clarificationAnswer"
              name="clarificationAnswer"
              value={answer}
              onChange={(event) => setAnswer(event.target.value)}
              placeholder="Optional. Leave blank if it does not matter yet."
              className="mt-2 w-full rounded-md border border-border bg-background px-3 py-2 text-sm text-ink placeholder:text-ink-faint/70"
            />
          </div>
        ) : null}

        <fieldset className="mt-5">
          <legend className="mono-label">Diagnostic length</legend>
          <div className="mt-2 flex flex-wrap gap-2">
            {[10, 15, 20].map((value) => (
              <label
                key={value}
                className="flex cursor-pointer items-center gap-2 rounded-md border border-border px-3 py-1.5 text-xs text-ink-muted has-checked:border-accent/60 has-checked:text-ink"
              >
                <input
                  type="radio"
                  name="minutes"
                  value={String(value)}
                  checked={minutes === String(value)}
                  onChange={() => setMinutes(String(value))}
                  className="accent-[var(--accent)]"
                />
                {value === 15 ? "15 minutes (default)" : `${value} minutes`}
              </label>
            ))}
          </div>
          <p className="mt-2 text-xs leading-relaxed text-ink-faint">
            Timed and adaptive, with no feedback until submission. Written answers are capped at 300
            words. Practice and later reviews are untimed.
          </p>
        </fieldset>

        <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-5">
          <p className="text-xs text-ink-faint">
            The clock starts after acceptance. You can still leave and resume later.
          </p>
          <AcceptButton />
        </div>

        {acceptState.status === "error" ? <ErrorNote state={acceptState} /> : null}
      </form>

      <div className="mt-5 border-t border-border pt-4">
        <form action={proposeAction}>
          <input type="hidden" name="sessionId" value={sessionId} />
          <button
            type="submit"
            className="rounded-md border border-border px-2.5 py-1.5 text-xs text-ink-muted hover:text-ink"
          >
            Propose a different scope
          </button>
        </form>
        {proposeState.status === "error" ? <ErrorNote state={proposeState} /> : null}
      </div>
    </section>
  );
}

function SubmitButton({ label, pendingLabel }: { label: string; pendingLabel: string }) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      className="rounded-md border border-accent/50 bg-accent/15 px-4 py-2.5 text-sm text-accent hover:bg-accent/25 disabled:opacity-60"
    >
      {pending ? pendingLabel : label}
    </button>
  );
}

function AcceptButton() {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      className="rounded-md border border-accent/50 bg-accent/15 px-4 py-2.5 text-sm font-medium text-accent hover:bg-accent/25 disabled:opacity-60"
    >
      {pending ? "Starting…" : "Accept scope & start diagnostic"}
    </button>
  );
}

function ErrorNote({ state }: { state: ScopeActionState }) {
  return (
    <div className="mt-3 rounded-md border border-danger/40 bg-danger/10 px-3 py-2 text-xs text-danger">
      <p>{state.message}</p>
      {state.detail ? <p className="mt-1 break-words text-ink-muted">{state.detail}</p> : null}
    </div>
  );
}

function refusalLabel(reason: Scope["refusalReason"]): string {
  switch (reason) {
    case "safety":
      return "Safety limit";
    case "regulated_advice":
      return "Professional advice";
    case "support":
      return "Not reliably verifiable";
    default:
      return "Not accepted";
  }
}
