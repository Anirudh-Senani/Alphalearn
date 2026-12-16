"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";

import {
  answerFinalAction,
  finishFinalAction,
  type FinalAnswerState,
} from "@/app/sessions/[id]/final-actions";
import type { AttemptAnswer } from "@/lib/domain/schemas";
import type { DiagnosticItemView } from "@/lib/diagnostic/view";

export function FinalWorkbench({
  sessionId,
  item,
  index,
  total,
  deadlineAt,
  nodeLabels,
}: {
  sessionId: string;
  item: DiagnosticItemView;
  index: number;
  total: number;
  deadlineAt: string;
  nodeLabels: string[];
}) {
  const router = useRouter();
  const deadline = useMemo(() => new Date(deadlineAt).getTime(), [deadlineAt]);
  const [remaining, setRemaining] = useState(() =>
    Math.max(0, Math.ceil((deadline - Date.now()) / 1000)),
  );
  const [selected, setSelected] = useState<string | null>(null);
  const [text, setText] = useState("");
  const [numeric, setNumeric] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmFinish, setConfirmFinish] = useState(false);

  const mountAt = useRef(Date.now());
  const inFlight = useRef(false);
  const autoSent = useRef(false);

  const answer = useMemo<AttemptAnswer | null>(() => {
    if (item.type === "mcq") return selected ? { kind: "mcq", optionId: selected } : null;
    if (item.type === "numeric") {
      if (numeric.trim() === "") return null;
      const value = Number(numeric);
      return Number.isFinite(value) ? { kind: "numeric", value } : null;
    }
    return text.trim() === "" ? null : { kind: "written", text };
  }, [item.type, selected, numeric, text]);
  const answerRef = useRef<AttemptAnswer | null>(answer);
  answerRef.current = answer;

  const words = text.trim() === "" ? 0 : text.trim().split(/\s+/).length;
  const overLimit = words > item.wordLimit;

  useEffect(() => {
    const tick = () => setRemaining(Math.max(0, Math.ceil((deadline - Date.now()) / 1000)));
    tick();
    const id = window.setInterval(tick, 500);
    return () => window.clearInterval(id);
  }, [deadline]);

  useEffect(() => {
    if (remaining > 0 || autoSent.current) return;
    autoSent.current = true;
    void expire();
    // `expire` reads the current draft through a ref.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [remaining]);

  async function send(action: () => Promise<FinalAnswerState>) {
    if (inFlight.current) return;
    inFlight.current = true;
    setPending(true);
    setError(null);
    try {
      const result = await action();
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

  function submit() {
    const current = answerRef.current;
    if (!current) return;
    void send(() =>
      answerFinalAction({
        sessionId,
        itemId: item.id,
        answer: current,
        totalMs: Date.now() - mountAt.current,
      }),
    );
  }

  function expire() {
    const current = answerRef.current;
    void send(() =>
      finishFinalAction({
        sessionId,
        reason: "timeout",
        itemId: item.id,
        answer: current ?? undefined,
        totalMs: Date.now() - mountAt.current,
      }),
    );
  }

  function finish() {
    void send(() =>
      finishFinalAction({
        sessionId,
        reason: "finished",
        itemId: item.id,
        answer: answerRef.current ?? undefined,
        totalMs: Date.now() - mountAt.current,
      }),
    );
  }

  const timerLabel = `${String(Math.floor(remaining / 60)).padStart(2, "0")}:${String(
    remaining % 60,
  ).padStart(2, "0")}`;
  const nearEnd = remaining <= 120;
  const urgent = remaining <= 30;

  return (
    <section className="quiet-panel p-6">
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-border pb-4">
        <div>
          <p className="mono-label">
            Final review · item {index} of {total}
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
        <div className="text-right">
          <p
            role="timer"
            className={`font-mono text-2xl tabular-nums ${
              urgent ? "text-danger" : nearEnd ? "text-warning" : "text-ink"
            }`}
          >
            {timerLabel}
          </p>
          <p className="mt-1 text-[0.6875rem] text-ink-faint">unanswered items count as missed</p>
        </div>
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
            <label htmlFor="finalNumeric" className="mono-label">
              Answer
            </label>
            <input
              id="finalNumeric"
              value={numeric}
              onChange={(event) => setNumeric(event.target.value)}
              inputMode="decimal"
              autoComplete="off"
              placeholder="a single number"
              className="mt-2 w-full rounded-md border border-border bg-background px-3 py-2.5 font-mono text-sm text-ink placeholder:text-ink-faint/70 sm:max-w-xs"
            />
          </div>
        ) : null}

        {item.type === "written" ? (
          <div>
            <label htmlFor="finalWritten" className="mono-label">
              Answer
            </label>
            <textarea
              id="finalWritten"
              value={text}
              onChange={(event) => setText(event.target.value)}
              rows={8}
              placeholder="Answer in your own words. Structure is welcome; length is not."
              className="mt-2 w-full rounded-md border border-border bg-background px-3 py-2.5 text-sm leading-relaxed text-ink placeholder:text-ink-faint/70"
            />
            <div className="mt-1.5 flex items-center justify-between gap-3">
              <p className={`text-xs ${overLimit ? "text-danger" : "text-ink-faint"}`}>
                {words} / {item.wordLimit} words
              </p>
              <p className="text-xs text-ink-faint">Graded against a rubric after the clock closes.</p>
            </div>
          </div>
        ) : null}
      </div>

      {nearEnd && remaining > 0 ? (
        <p aria-live="polite" className={`mt-4 text-xs ${urgent ? "text-danger" : "text-warning"}`}>
          {urgent ? "Less than thirty seconds left." : "About two minutes left."}
        </p>
      ) : null}

      {remaining === 0 ? (
        <p className="mt-4 rounded-md border border-warning/40 bg-warning/10 px-3 py-2 text-xs leading-relaxed text-warning">
          Time is up. The review is closing with what you have written.
        </p>
      ) : null}

      {error ? (
        <p className="mt-4 rounded-md border border-danger/40 bg-danger/10 px-3 py-2 text-xs text-danger">
          {error}
        </p>
      ) : null}

      <div className="mt-6 flex flex-wrap items-center gap-2 border-t border-border pt-5">
        <button
          type="button"
          onClick={submit}
          disabled={!answer || overLimit || pending || remaining === 0}
          className="rounded-md border border-accent/50 bg-accent/15 px-4 py-2.5 text-sm font-medium text-accent hover:bg-accent/25 disabled:opacity-50"
        >
          {pending ? "Recording…" : "Submit answer"}
        </button>

        <div className="ml-auto">
          {confirmFinish ? (
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs text-ink-faint">
                Unanswered nodes reopen for a fresh set.
              </span>
              <button
                type="button"
                onClick={() => setConfirmFinish(false)}
                className="rounded-md border border-border px-2.5 py-1.5 text-xs text-ink-muted hover:text-ink"
              >
                Keep going
              </button>
              <button
                type="button"
                onClick={finish}
                disabled={pending}
                className="rounded-md border border-warning/50 bg-warning/10 px-2.5 py-1.5 text-xs text-warning hover:bg-warning/20 disabled:opacity-50"
              >
                Finish now
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmFinish(true)}
              disabled={pending}
              className="rounded-md border border-border px-2.5 py-1.5 text-xs text-ink-faint hover:text-ink disabled:opacity-50"
            >
              Finish
            </button>
          )}
        </div>
      </div>

      <p className="mt-3 text-[0.6875rem] leading-relaxed text-ink-faint">
        Covers {nodeLabels.join(", ")}. No feedback is shown until the review closes.
      </p>
    </section>
  );
}
