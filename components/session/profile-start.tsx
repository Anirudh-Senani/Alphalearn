"use client";

import { useActionState } from "react";
import { useFormStatus } from "react-dom";

import {
  generateProfileAction,
  type ProfileActionState,
} from "@/app/sessions/[id]/profile-actions";

const initialState: ProfileActionState = { status: "idle" };

export function ProfileStart({ sessionId }: { sessionId: string }) {
  const [state, action] = useActionState(generateProfileAction, initialState);

  return (
    <section className="quiet-panel p-6">
      <p className="mono-label">Phase</p>
      <h2 className="serif-title mt-1.5 text-2xl">Profile</h2>
      <p className="mt-3 max-w-xl text-[0.9375rem] leading-relaxed text-ink-muted">
        The diagnostic is closed. The next step turns the answers into a working theory: what the
        evidence supports, what is still uncertain and which reading of your understanding is most
        plausible. It is not a score, and nothing is written down as fact.
      </p>

      <dl className="mt-5 grid max-w-md grid-cols-2 gap-3 text-xs">
        <div>
          <dt className="mono-label">Sources</dt>
          <dd className="mt-1 text-ink-muted">Graded answers and their traces</dd>
        </div>
        <div>
          <dt className="mono-label">Output</dt>
          <dd className="mt-1 text-ink-muted">Beliefs, hypotheses, unknowns</dd>
        </div>
      </dl>

      <form action={action} className="mt-5">
        <input type="hidden" name="sessionId" value={sessionId} />
        <BuildButton />
      </form>

      {state.status === "error" ? (
        <div className="mt-3 rounded-md border border-danger/40 bg-danger/10 px-3 py-2 text-xs text-danger">
          <p>{state.message}</p>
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
      {pending ? "Reading the evidence…" : "Build the profile"}
    </button>
  );
}
