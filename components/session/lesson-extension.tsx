"use client";

import Link from "next/link";
import { useEffect, useRef, useState, useTransition } from "react";

import { submitExtensionAction } from "@/app/sessions/[id]/extension-actions";
import type { ExtensionView } from "@/lib/server/extension";

export function LessonExtension({
  sessionId,
  nodeId,
  nodeLabel,
  initial,
}: {
  sessionId: string;
  nodeId: string;
  nodeLabel: string;
  initial: ExtensionView | null;
}) {
  const [view, setView] = useState<ExtensionView | null>(initial);
  const [response, setResponse] = useState("");
  const [skipped, setSkipped] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const resultHeadingRef = useRef<HTMLHeadingElement>(null);
  const skippedRef = useRef<HTMLParagraphElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const focusTarget = useRef<"result" | "skipped" | "input" | null>(null);

  useEffect(() => {
    if (focusTarget.current === "result" && view?.response && view.feedback) {
      resultHeadingRef.current?.focus();
    } else if (focusTarget.current === "skipped" && skipped) {
      skippedRef.current?.focus();
    } else if (focusTarget.current === "input" && !skipped && !view?.feedback) {
      textareaRef.current?.focus();
    } else {
      return;
    }
    focusTarget.current = null;
  }, [view, skipped]);

  function submit() {
    if (!response.trim() || pending) return;
    setError(null);
    startTransition(async () => {
      const result = await submitExtensionAction({ sessionId, nodeId, response });
      if (result.status === "error") {
        setError(result.message);
        return;
      }
      if ("view" in result) {
        focusTarget.current = "result";
        setView(result.view);
      }
      setSkipped(false);
    });
  }

  return (
    <section
      className="mt-5 rounded-xl border border-border bg-background/35 p-4"
      aria-label="Optional lesson extension"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="mono-label">Optional extension · outside every gate</p>
        <span className="mono-label text-ink-faint">Skipping is normal</span>
      </div>

      {view?.response && view.feedback ? (
        <div>
          <h4
            ref={resultHeadingRef}
            tabIndex={-1}
            className="serif-title mt-2 text-lg outline-none focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent"
          >
            A connection to carry forward
          </h4>
          <p className="mt-1 text-xs leading-relaxed text-ink-faint">
            Your words: “{view.response}”
          </p>
          <div className="mt-3 grid gap-3">
            <FeedbackGroup
              title="Supported by the lesson"
              items={view.feedback.supported}
              empty="No part of this response is confirmed by a lesson idea yet."
            />
            <FeedbackGroup
              title="Needs a condition, correction or check"
              items={view.feedback.needsCondition}
              empty="No condition or correction is needed from what you wrote."
            />
            <FeedbackGroup
              title="New open connection"
              items={view.feedback.newConnection}
              empty="Nothing new was added beyond the lesson."
              open
            />
          </div>
          <p className="mt-3 border-t border-border pt-2 text-[0.6875rem] leading-relaxed text-ink-faint">
            {view.sourceNote} This optional response never changes the lesson gate, score or your
            route.
          </p>
          <div className="mt-2 flex flex-wrap items-center gap-3 text-xs">
            {view.observationId ? (
              <>
                <Link href="/memory" className="text-accent hover:underline">
                  Inspect or correct this in Memory
                </Link>
                <span className="break-all font-mono text-[0.625rem] text-ink-faint">
                  {view.observationId}
                </span>
              </>
            ) : (
              <span className="text-ink-faint">
                Fresh-start session: this response is not stored in learner memory.
              </span>
            )}
          </div>
        </div>
      ) : skipped ? (
        <div className="mt-2">
          <p
            ref={skippedRef}
            tabIndex={-1}
            className="text-sm leading-relaxed text-ink-muted outline-none focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent"
          >
            Skipped. Later lessons will give more to build on — skipping has no penalty and records
            no evidence about ability or interest.
          </p>
          <button
            type="button"
            className="mt-2 text-xs text-accent hover:underline"
            onClick={() => {
              focusTarget.current = "input";
              setSkipped(false);
            }}
          >
            Share a connection after all
          </button>
        </div>
      ) : (
        <div className="mt-2">
          <h4 className="serif-title text-lg">Where else could this idea help explain a choice?</h4>
          <p className="mt-1 max-w-2xl text-xs leading-relaxed text-ink-muted">
            Optional and after your required lesson evidence. Write one short connection in your own
            words, or skip — skipping is normal, unpenalized, and later lessons provide more to build
            on.
          </p>
          <label htmlFor={`extension-${nodeId}`} className="mt-3 block text-xs text-ink-muted">
            Your connection to {nodeLabel}
          </label>
          <textarea
            ref={textareaRef}
            id={`extension-${nodeId}`}
            value={response}
            onChange={(event) => setResponse(event.target.value)}
            maxLength={1200}
            rows={3}
            disabled={pending}
            placeholder="Where else could this idea help explain a choice?"
            className="mt-1.5 w-full rounded-md border border-border-strong bg-background/60 px-3 py-2 text-sm leading-relaxed text-ink outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          />
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={submit}
              disabled={pending || response.trim().length === 0}
              className="btn btn-plein"
            >
              {pending ? "Reading…" : "Share connection"}
            </button>
            <button
              type="button"
              onClick={() => {
                setError(null);
                focusTarget.current = "skipped";
                setSkipped(true);
              }}
              disabled={pending}
              className="btn btn-ghost"
            >
              No idea yet — continue
            </button>
          </div>
          {error ? (
            <p
              role="alert"
              className="mt-3 rounded-md border border-danger/40 bg-danger/10 px-3 py-2 text-xs text-danger"
            >
              {error}
            </p>
          ) : null}
        </div>
      )}
    </section>
  );
}

function FeedbackGroup({
  title,
  items,
  empty,
  open,
}: {
  title: string;
  items: Array<{ text: string; localPhrase: string; groundedIn: Array<{ kind: string; id: string }> }>;
  empty: string;
  open?: boolean;
}) {
  return (
    <div className={`rounded-lg border p-3 ${open ? "border-accent/30 bg-accent/5" : "border-border"}`}>
      <h5 className="m-0 font-mono text-[0.625rem] font-normal uppercase tracking-[0.08em] text-ink-faint">
        {title}
      </h5>
      {items.length === 0 ? (
        <p className="mt-1 text-xs leading-relaxed text-ink-faint">{empty}</p>
      ) : (
        <ul className="mt-1.5 space-y-2">
          {items.map((item, index) => (
            <li key={index} className="text-xs leading-relaxed text-ink-muted">
              <p>{item.text}</p>
              {item.localPhrase ? (
                <p className="mt-1 text-ink-faint">From your words: “{item.localPhrase}”</p>
              ) : null}
              {item.groundedIn.length > 0 ? (
                <p className="mt-0.5 font-mono text-[0.625rem] text-ink-faint">
                  Grounded in {item.groundedIn.map((ref) => `${ref.kind}:${ref.id}`).join(", ")}
                </p>
              ) : open ? (
                <p className="mt-0.5 font-mono text-[0.625rem] text-ink-faint">
                  Open and testable — not a factual correction.
                </p>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
