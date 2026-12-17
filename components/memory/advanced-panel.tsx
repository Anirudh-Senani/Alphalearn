"use client";

import { useActionState } from "react";
import { useFormStatus } from "react-dom";

import {
  runAdvancedAction,
  saveThresholdAction,
  type MemoryActionState,
} from "@/app/memory/actions";

const initialState: MemoryActionState = { status: "idle" };

export function AdvancedPanel({
  gate,
}: {
  gate: {
    met: boolean;
    completedSessions: number;
    conceptHistories: number;
    threshold: { sessions: number; conceptHistories: number };
    missingSessions: number;
    missingHistories: number;
  };
}) {
  const [saveState, saveAction] = useActionState(saveThresholdAction, initialState);
  const [runState, runAction] = useActionState(runAdvancedAction, initialState);
  const error =
    saveState.status === "error"
      ? saveState
      : runState.status === "error"
        ? runState
        : null;

  const completedPct = Math.min(
    100,
    Math.round((gate.completedSessions / gate.threshold.sessions) * 100),
  );
  const historiesPct = Math.min(
    100,
    Math.round((gate.conceptHistories / gate.threshold.conceptHistories) * 100),
  );

  return (
    <div className="mt-4 space-y-4">
      <div className="grid gap-3 sm:grid-cols-2">
        <Meter
          label="Completed sessions"
          value={`${gate.completedSessions} / ${gate.threshold.sessions}`}
          percent={completedPct}
        />
        <Meter
          label="Concept histories"
          value={`${gate.conceptHistories} / ${gate.threshold.conceptHistories}`}
          percent={historiesPct}
        />
      </div>

      {gate.met ? (
        <div className="flex flex-wrap items-center gap-3">
          <form action={runAction}>
            <RunButton />
          </form>
          {runState.status === "ok" ? (
            <p className="text-xs text-success">A new evidence-cited analysis was written.</p>
          ) : (
            <p className="text-xs leading-relaxed text-ink-faint">
              The gate is open. Results are hypotheses with citations, not automatic facts, and
              never change a path on their own.
            </p>
          )}
        </div>
      ) : (
        <p className="text-xs leading-relaxed text-ink-faint">
          Advanced analysis opens after enough longitudinal evidence. Still needed:{" "}
          {gate.missingSessions} completed session{gate.missingSessions === 1 ? "" : "s"} and{" "}
          {gate.missingHistories} concept histor{gate.missingHistories === 1 ? "y" : "ies"}.
        </p>
      )}

      <FormRow label="Adjust gate" />
      <form action={saveAction} className="flex flex-wrap items-end gap-3">
        <label className="block">
          <span className="mono-label">Completed sessions</span>
          <input
            type="number"
            name="sessions"
            min={1}
            max={100}
            defaultValue={gate.threshold.sessions}
            className="mt-1.5 w-28 rounded-md border border-border bg-background px-3 py-2 font-mono text-sm text-ink"
          />
        </label>
        <label className="block">
          <span className="mono-label">Concept histories</span>
          <input
            type="number"
            name="conceptHistories"
            min={1}
            max={1000}
            defaultValue={gate.threshold.conceptHistories}
            className="mt-1.5 w-32 rounded-md border border-border bg-background px-3 py-2 font-mono text-sm text-ink"
          />
        </label>
        <SaveButton />
        {saveState.status === "ok" ? (
          <span className="pb-2 text-xs text-success">Threshold saved.</span>
        ) : null}
      </form>

      {error ? (
        <p className="rounded-md border border-danger/40 bg-danger/10 px-3 py-2 text-xs text-danger">
          {error.message}
        </p>
      ) : null}
    </div>
  );
}

function Meter({
  label,
  value,
  percent,
}: {
  label: string;
  value: string;
  percent: number;
}) {
  return (
    <div className="rounded-md border border-border bg-background/50 p-3">
      <div className="flex items-baseline justify-between gap-3">
        <span className="mono-label">{label}</span>
        <span className="font-mono text-xs tabular-nums text-ink-muted">{value}</span>
      </div>
      <div className="mt-2 h-1 w-full overflow-hidden rounded bg-border/60">
        <div className="h-full bg-accent/70" style={{ width: `${percent}%` }} />
      </div>
    </div>
  );
}

function FormRow({ label }: { label: string }) {
  return (
    <div className="border-t border-border pt-4">
      <p className="mono-label">{label}</p>
    </div>
  );
}

function RunButton() {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      className="rounded-md border border-accent/50 bg-accent/15 px-4 py-2 text-sm font-medium text-accent hover:bg-accent/25 disabled:opacity-60"
    >
      {pending ? "Writing analysis…" : "Run advanced analysis"}
    </button>
  );
}

function SaveButton() {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      className="rounded-md border border-border px-3 py-2 text-xs text-ink-muted hover:border-accent/40 hover:text-ink disabled:opacity-60"
    >
      {pending ? "Saving…" : "Save threshold"}
    </button>
  );
}
