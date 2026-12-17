"use client";

import { useActionState } from "react";
import { useFormStatus } from "react-dom";

import { startSessionAction, type StartSessionState } from "@/app/actions";

const initialState: StartSessionState = { status: "idle" };

export function StartSessionForm() {
  const [state, formAction] = useActionState(startSessionAction, initialState);

  return (
    <form
      action={formAction}
      data-reveal
      className="quiet-panel max-w-3xl p-5 sm:p-6"
      aria-describedby="start-help"
    >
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
          className="field field-lg"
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
          className="field field-lg"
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
    <label className="choice">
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
      className="shrink-0 btn btn-plein"
    >
      {pending ? "Creating…" : "Begin scope"}
    </button>
  );
}
