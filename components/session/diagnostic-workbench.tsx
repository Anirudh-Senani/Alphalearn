"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";

import {
  finishDiagnosticAction,
  skipItemAction,
  submitAnswerAction,
  type DiagnosticActionState,
} from "@/app/sessions/[id]/diagnostic-actions";
import type { AttemptAnswer } from "@/lib/domain/schemas";
import type { DiagnosticItemView } from "@/lib/diagnostic/view";

interface Props {
  sessionId: string;
  item: DiagnosticItemView;
  deadlineAt: string;
  answeredCount: number;
  plannedCount: number;
  canSkip: boolean;
  skippedInRow: number;
}

export function DiagnosticWorkbench({
  sessionId,
  item,
  deadlineAt,
  answeredCount,
  plannedCount,
  canSkip,
  skippedInRow,
}: Props) {
  const router = useRouter();
  const deadline = useMemo(() => new Date(deadlineAt).getTime(), [deadlineAt]);
  const [remaining, setRemaining] = useState(() =>
    Math.max(0, Math.ceil((deadline - Date.now()) / 1000)),
  );
  const [selected, setSelected] = useState<string | null>(null);
  const [text, setText] = useState("");
  const [numeric, setNumeric] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<DiagnosticActionState | null>(null);
  const [confirmFinish, setConfirmFinish] = useState(false);

  const mountAt = useRef(Date.now());
  const firstInteraction = useRef<number | null>(null);
  const lastChangeAt = useRef<number | null>(null);
  const trace = useRef<Array<{ optionId: string; atMs: number }>>([]);
  const revisions = useRef(0);
  const rewrites = useRef(0);
  const lastLength = useRef(0);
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
    // `expire` reads current values through refs and is stable enough for this transition.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [remaining]);

  function markFirstInteraction() {
    if (firstInteraction.current === null) firstInteraction.current = Date.now();
  }

  function telemetry() {
    const now = Date.now();
    const mount = mountAt.current;
    const first = firstInteraction.current;
    return {
      totalMs: Math.max(0, now - mount),
      firstInteractionMs: first === null ? undefined : Math.max(0, first - mount),
      decisionMs: first === null ? undefined : Math.max(0, now - first),
      selectionTrace: trace.current,
      revisionCount: revisions.current,
      rewriteCount: rewrites.current,
    };
  }

  async function send(action: () => Promise<DiagnosticActionState>) {
    if (inFlight.current) return;
    inFlight.current = true;
    setPending(true);
    setError(null);
    try {
      const result = await action();
      if (result.status === "error") {
        setError(result);
        setPending(false);
        return;
      }
      router.refresh();
    } catch {
      setError({ status: "error", message: "The connection dropped. Try again." });
      setPending(false);
    } finally {
      inFlight.current = false;
    }
  }

  function submit(expired = false) {
    const current = answerRef.current;
    if (!current) return;
    void send(() =>
      submitAnswerAction({
        sessionId,
        itemId: item.id,
        answer: current,
        telemetry: telemetry(),
        expired,
      }),
    );
  }

  function expire() {
    const current = answerRef.current;
    if (current) {
      void send(() =>
        submitAnswerAction({
          sessionId,
          itemId: item.id,
          answer: current,
          telemetry: telemetry(),
          expired: true,
        }),
      );
      return;
    }
    void send(() =>
      finishDiagnosticAction({ sessionId, reason: "timeout", telemetry: telemetry() }),
    );
  }

  function skip() {
    void send(() =>
      skipItemAction({ sessionId, itemId: item.id, telemetry: telemetry() }),
    );
  }

  function finish() {
    void send(() =>
      finishDiagnosticAction({ sessionId, reason: "finished", telemetry: telemetry() }),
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
          <p className="mono-label">Diagnostic · item {answeredCount + 1}</p>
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
          <p className="mt-1 text-[0.6875rem] text-ink-faint">
            {answeredCount} of {plannedCount} answered
          </p>
        </div>
      </div>

      <div className="mt-4 h-0.5 w-full overflow-hidden rounded bg-border/60">
        <div
          className="h-full bg-accent/70 transition-[width] duration-500"
          style={{ width: `${Math.min(100, (answeredCount / Math.max(plannedCount, 1)) * 100)}%` }}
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
                  className="flex cursor-pointer items-start gap-3 rounded-md border border-border bg-background/40 px-3.5 py-3 text-sm text-ink-muted hover:border-border-strong has-checked:border-accent/60 has-checked:bg-accent/5 has-checked:text-ink"
                >
                  <input
                    type="radio"
                    name="option"
                    value={option.id}
                    checked={selected === option.id}
                    onChange={() => {
                      markFirstInteraction();
                      if (trace.current.length < 100) {
                        trace.current.push({
                          optionId: option.id,
                          atMs: Math.max(0, Date.now() - mountAt.current),
                        });
                      }
                      setSelected(option.id);
                    }}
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
            <label htmlFor="numericAnswer" className="mono-label">
              Answer
            </label>
            <input
              id="numericAnswer"
              value={numeric}
              onChange={(event) => {
                markFirstInteraction();
                setNumeric(event.target.value);
              }}
              inputMode="decimal"
              autoComplete="off"
              placeholder="a single number"
              className="mt-2 w-full rounded-md border border-border bg-background px-3 py-2.5 font-mono text-sm text-ink placeholder:text-ink-faint/70 sm:max-w-xs"
            />
            <p className="mt-1.5 text-xs text-ink-faint">
              Use digits only. Units, if any, are named in the prompt.
            </p>
          </div>
        ) : null}

        {item.type === "written" ? (
          <div>
            <label htmlFor="writtenAnswer" className="mono-label">
              Answer
            </label>
            <textarea
              id="writtenAnswer"
              value={text}
              onChange={(event) => {
                markFirstInteraction();
                const next = event.target.value;
                const now = Date.now();
                if (lastChangeAt.current !== null && now - lastChangeAt.current > 1500) {
                  revisions.current += 1;
                }
                if (lastLength.current > 30 && next.length < lastLength.current * 0.6) {
                  rewrites.current += 1;
                }
                lastLength.current = next.length;
                lastChangeAt.current = now;
                setText(next);
              }}
              rows={8}
              placeholder="Answer in your own words. Structure is welcome; length is not."
              className="mt-2 w-full rounded-md border border-border bg-background px-3 py-2.5 text-sm leading-relaxed text-ink placeholder:text-ink-faint/70"
            />
            <div className="mt-1.5 flex items-center justify-between gap-3">
              <p className={`text-xs ${overLimit ? "text-danger" : "text-ink-faint"}`}>
                {words} / {item.wordLimit} words
              </p>
              <p className="text-xs text-ink-faint">Graded against a rubric after the timer closes.</p>
            </div>
          </div>
        ) : null}
      </div>

      {nearEnd && remaining > 0 ? (
        <p
          aria-live="polite"
          className={`mt-4 text-xs ${urgent ? "text-danger" : "text-warning"}`}
        >
          {urgent ? "Less than thirty seconds left." : "About two minutes left."}
        </p>
      ) : null}

      {remaining === 0 ? (
        <p className="mt-4 rounded-md border border-warning/40 bg-warning/10 px-3 py-2 text-xs leading-relaxed text-warning">
          Time is up. {answer ? "Sending your current answer." : "Closing the timed section."}
        </p>
      ) : null}

      {error ? (
        <div className="mt-4 rounded-md border border-danger/40 bg-danger/10 px-3 py-2 text-xs text-danger">
          <p>{error.message}</p>
          {error.detail ? <p className="mt-1 break-words text-ink-muted">{error.detail}</p> : null}
        </div>
      ) : null}

      <div className="mt-6 flex flex-wrap items-center gap-2 border-t border-border pt-5">
        <button
          type="button"
          onClick={() => submit()}
          disabled={!answer || overLimit || pending || remaining === 0}
          className="rounded-md border border-accent/50 bg-accent/15 px-4 py-2.5 text-sm font-medium text-accent hover:bg-accent/25 disabled:opacity-50"
        >
          {pending ? "Recording…" : "Submit answer"}
        </button>

        <button
          type="button"
          onClick={skip}
          disabled={!canSkip || pending || remaining === 0}
          className="rounded-md border border-border px-3.5 py-2.5 text-sm text-ink-muted hover:text-ink disabled:opacity-50"
          title={canSkip ? undefined : "Skip is disabled after three consecutive skips."}
        >
          Skip / not sure
        </button>

        <div className="ml-auto">
          {confirmFinish ? (
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs text-ink-faint">Unanswered items are recorded as unanswered.</span>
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

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-[0.6875rem] text-ink-faint">
        <p>No feedback is shown until the diagnostic closes.</p>
        {!canSkip && skippedInRow >= 3 ? (
          <p>Skip is off after three in a row. An untimed review will be scheduled.</p>
        ) : null}
      </div>
    </section>
  );
}
