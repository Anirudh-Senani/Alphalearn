"use client";

import { useActionState, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useFormStatus } from "react-dom";

import {
  answerRefreshAction,
  skipRefreshAction,
  type RefreshActionState,
} from "@/app/sessions/[id]/refresh-actions";
import type { AttemptAnswer, RefreshKind } from "@/lib/domain/schemas";
import type { DiagnosticItemView } from "@/lib/diagnostic/view";

const initialState: RefreshActionState = { status: "idle" };

export function RefreshWorkbench({
  sessionId,
  kind = "warm_up",
  item,
  index,
  total,
}: {
  sessionId: string;
  kind?: RefreshKind;
  item: DiagnosticItemView;
  index: number;
  total: number;
}) {
  const router = useRouter();
  const [selected, setSelected] = useState<string | null>(null);
  const [numeric, setNumeric] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [skipState, skipAction] = useActionState(skipRefreshAction, initialState);
  const mountAt = useRef(Date.now());
  const inFlight = useRef(false);

  const answer = useMemo<AttemptAnswer | null>(() => {
    if (item.type === "mcq") return selected ? { kind: "mcq", optionId: selected } : null;
    if (item.type === "numeric") {
      if (numeric.trim() === "") return null;
      const value = Number(numeric);
      return Number.isFinite(value) ? { kind: "numeric", value } : null;
    }
    return null;
  }, [item.type, selected, numeric]);

  async function submit() {
    if (!answer || inFlight.current) return;
    inFlight.current = true;
    setPending(true);
    setError(null);
    try {
      const result = await answerRefreshAction({
        sessionId,
        itemId: item.id,
        answer,
        totalMs: Date.now() - mountAt.current,
      });
      if (result.status === "error") {
        setError(result.message);
        setPending(false);
        return;
      }
      router.refresh();
    } catch {
      setError("The connection dropped. Try again.");
      setPending(false);
    } finally {
      inFlight.current = false;
    }
  }

  return (
    <section className="quiet-panel p-6">
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-border pb-4">
        <div>
          <p className="mono-label">
            {kind === "review" ? "Review" : "Warm-up"} · item {index} of {total}
          </p>
          <div className="mt-1.5 flex flex-wrap items-center gap-2">
            <span className="rounded border border-border px-1.5 py-0.5 font-mono text-[0.625rem] uppercase tracking-[0.08em] text-ink-faint">
              Tier {item.tier}
            </span>
            <span className="font-mono text-[0.625rem] uppercase tracking-[0.08em] text-ink-faint">
              {item.capability}
            </span>
            <span className="text-xs text-ink-muted">{item.strandLabel}</span>
          </div>
        </div>
        <span className="rounded-full border border-border px-2.5 py-0.5 font-mono text-[0.625rem] uppercase tracking-[0.08em] text-ink-faint">
          Untimed
        </span>
      </div>

      <div className="mt-4 h-0.5 w-full overflow-hidden rounded bg-border/60">
        <div
          className="h-full bg-accent/70 transition-[width] duration-500"
          style={{ width: `${Math.min(100, ((index - 1) / Math.max(total, 1)) * 100)}%` }}
        />
      </div>

      <div className="mt-5 whitespace-pre-wrap text-[0.9375rem] leading-relaxed text-ink">
        {item.prompt}
      </div>

      <div className="mt-5">
        {item.type === "mcq" ? (
          <fieldset>
            <legend className="sr-only">Choose one option</legend>
            <div className="space-y-2">
              {item.options.map((option) => (
                <label
                  key={option.id}
                  className="flex cursor-pointer items-start gap-3 rounded-md border border-border bg-background/40 px-3.5 py-3 text-sm text-ink-muted hover:border-accent/40 has-checked:border-accent/60 has-checked:bg-accent/5 has-checked:text-ink"
                >
                  <input
                    type="radio"
                    name="option"
                    value={option.id}
                    checked={selected === option.id}
                    onChange={() => setSelected(option.id)}
                    className="mt-0.5 accent-[var(--accent)]"
                  />
                  <span className="whitespace-pre-wrap">{option.label}</span>
                </label>
              ))}
            </div>
          </fieldset>
        ) : null}

        {item.type === "numeric" ? (
          <div>
            <label htmlFor="refreshNumeric" className="mono-label">
              Answer
            </label>
            <input
              id="refreshNumeric"
              value={numeric}
              onChange={(event) => setNumeric(event.target.value)}
              inputMode="decimal"
              autoComplete="off"
              placeholder="a single number"
              className="mt-2 w-full rounded-md border border-border bg-background px-3 py-2.5 font-mono text-sm text-ink placeholder:text-ink-faint/70 sm:max-w-xs"
            />
          </div>
        ) : null}
      </div>

      <div className="mt-5 flex flex-wrap items-center gap-3 border-t border-border pt-4">
        <button
          type="button"
          onClick={() => void submit()}
          disabled={!answer || pending}
          className="rounded-md border border-accent/50 bg-accent/15 px-4 py-2.5 text-sm font-medium text-accent hover:bg-accent/25 disabled:opacity-60"
        >
          {pending ? "Recording…" : index === total ? "Submit and see the report" : "Submit answer"}
        </button>
        <span className="text-xs text-ink-faint">
          No feedback until the last item; the report follows immediately.
        </span>

        <form action={skipAction} className="ml-auto">
          <input type="hidden" name="sessionId" value={sessionId} />
          <input type="hidden" name="kind" value={kind} />
          <input type="hidden" name="reason" value="stopped_early" />
          <StopButton kind={kind} />
        </form>
      </div>

      {error ? (
        <p className="mt-3 rounded-md border border-danger/40 bg-danger/10 px-3 py-2 text-xs text-danger">
          {error}
        </p>
      ) : null}
      {skipState.status === "error" ? (
        <p className="mt-3 rounded-md border border-danger/40 bg-danger/10 px-3 py-2 text-xs text-danger">
          {skipState.message}
        </p>
      ) : null}
    </section>
  );
}

function StopButton({ kind }: { kind: RefreshKind }) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      className="rounded-md border border-border px-3 py-2 text-xs text-ink-faint hover:text-ink-muted disabled:opacity-60"
    >
      {pending ? "Stopping…" : kind === "review" ? "Stop review" : "Stop warm-up"}
    </button>
  );
}
