"use client";

import { useActionState } from "react";
import { useFormStatus } from "react-dom";

import { startSessionAction, type StartSessionState } from "@/app/actions";

const initialState: StartSessionState = { status: "idle" };

export function StartSessionForm() {
  const [state, formAction] = useActionState(startSessionAction, initialState);

  return (
    <form action={formAction} className="quiet-panel max-w-3xl p-5" aria-describedby="start-help">
      <div>
        <label htmlFor="topic" className="mono-label">
          Topic
        </label>
        <input
          id="topic"
          name="topic"
          required
          autoComplete="off"
          placeholder="e.g. gradient descent with momentum"
          aria-invalid={Boolean(state.fieldErrors?.topic)}
          className="mt-2 w-full rounded-md border border-border bg-background px-3 py-2.5 text-[0.9375rem] text-ink placeholder:text-ink-faint/70"
        />
        {state.fieldErrors?.topic ? (
          <p className="mt-1.5 text-xs text-danger">{state.fieldErrors.topic}</p>
        ) : null}
      </div>

      <div className="mt-4">
        <label htmlFor="goal" className="mono-label">
          Goal <span className="normal-case tracking-normal text-ink-faint">(optional)</span>
        </label>
        <input
          id="goal"
          name="goal"
          autoComplete="off"
          placeholder="be able to …"
          className="mt-2 w-full rounded-md border border-border bg-background px-3 py-2.5 text-[0.9375rem] text-ink placeholder:text-ink-faint/70"
        />
      </div>

      <fieldset className="mt-4">
        <legend className="mono-label">Memory</legend>
        <div className="mt-2 grid gap-2 sm:grid-cols-2">
          <MemoryOption value="carry" label="Carry memory" hint="Uses and updates your history." defaultChecked />
          <MemoryOption value="fresh" label="Fresh start" hint="Ignores history. Not saved unless kept." />
        </div>
      </fieldset>

      <div className="mt-5 flex items-center justify-between gap-4">
        <p id="start-help" className="text-xs leading-relaxed text-ink-faint">
          Next: a scope card with strands and depth. Nothing is timed until you accept it.
        </p>
        <StartButton />
      </div>

      {state.status === "error" && state.message ? (
        <p role="alert" className="mt-3 text-sm text-danger">
          {state.message}
        </p>
      ) : null}
    </form>
  );
}

function MemoryOption({
  value,
  label,
  hint,
  defaultChecked,
}: {
  value: string;
  label: string;
  hint: string;
  defaultChecked?: boolean;
}) {
  return (
    <label className="flex cursor-pointer items-start gap-2.5 rounded-md border border-border bg-background/60 p-3 has-checked:border-accent/60 has-checked:bg-surface-strong">
      <input
        type="radio"
        name="memory"
        value={value}
        defaultChecked={defaultChecked}
        className="mt-1 accent-[var(--accent)]"
      />
      <span>
        <span className="block text-sm text-ink">{label}</span>
        <span className="mt-0.5 block text-xs leading-relaxed text-ink-faint">{hint}</span>
      </span>
    </label>
  );
}

function StartButton() {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      className="shrink-0 rounded-md border border-accent/50 bg-accent/15 px-4 py-2.5 text-sm font-medium text-accent transition-colors hover:bg-accent/25 disabled:cursor-not-allowed disabled:opacity-60"
    >
      {pending ? "Creating…" : "Begin scope"}
    </button>
  );
}
