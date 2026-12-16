"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useActionState, useEffect, useRef, useState, useTransition } from "react";
import { useFormStatus } from "react-dom";

import {
  answerLessonAction,
  forgeArtifactAction,
  startLessonAction,
  type LessonActionState,
  type LessonAnswerState,
} from "@/app/sessions/[id]/lesson-actions";
import type { AttemptAnswer, PathNode } from "@/lib/domain/schemas";
import type { LessonCheckView, LessonView } from "@/lib/lesson/view";

const initialActionState: LessonActionState = { status: "idle" };

type LessonResult = Extract<LessonAnswerState, { status: "idle" | "ok" }>["result"];

export interface LessonArtifactView {
  key: string;
  status: "verified" | "fallback";
  title: string;
  objective: string;
  causalClaim: string;
  predictionQuestion: string;
}

export function LessonWorkbench({
  sessionId,
  node,
  lesson,
  artifact,
  providerReady,
  position,
  requiredTotal,
  cleared,
  questLabel,
}: {
  sessionId: string;
  node: PathNode;
  lesson: LessonView;
  artifact: LessonArtifactView | null;
  providerReady: boolean;
  position: number;
  requiredTotal: number;
  cleared: number;
  questLabel?: string;
}) {
  const router = useRouter();
  const [check, setCheck] = useState<LessonCheckView | null>(lesson.check);
  const [feedback, setFeedback] = useState<LessonResult | null>(
    lesson.lastFeedback ? { ...lesson.lastFeedback, repair: lesson.repair, completedNode: false, needsFreshChecks: false, nextCheck: null } : null,
  );
  const [exhausted, setExhausted] = useState(lesson.needsFreshChecks);
  const [selected, setSelected] = useState("");
  const [numeric, setNumeric] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const [localIndex, setLocalIndex] = useState(lesson.checkNumber);
  const startedAt = useRef(Date.now());

  useEffect(() => {
    startedAt.current = Date.now();
    setSelected("");
    setNumeric("");
    setError(null);
  }, [check?.id]);

  const solved = lesson.solved || feedback?.correct === true;
  const canSubmit =
    check !== null &&
    (check.type === "mcq" ? selected !== "" : numeric.trim() !== "" && Number.isFinite(Number(numeric)));

  function submit() {
    if (!check || !canSubmit) return;
    const answer: AttemptAnswer =
      check.type === "mcq"
        ? { kind: "mcq", optionId: selected }
        : { kind: "numeric", value: Number(numeric) };

    startTransition(async () => {
      const state = await answerLessonAction({
        sessionId,
        nodeId: node.id,
        itemId: check.id,
        answer,
        totalMs: Date.now() - startedAt.current,
      });
      if (state.status === "error") {
        setError(state.message);
        return;
      }
      if (!state.result) {
        setError("The check could not be recorded.");
        return;
      }
      setFeedback(state.result);
      setCheck(state.result.nextCheck);
      setExhausted(state.result.needsFreshChecks);
      if (!state.result.correct && !state.result.needsFreshChecks) {
        setLocalIndex((index) => Math.min(index + 1, lesson.checkTotal));
      }
    });
  }

  return (
    <div className="space-y-6">
      <section className="quiet-panel p-6">
        <div className="flex flex-wrap items-baseline justify-between gap-3">
          <div>
            <p className="mono-label">Phase</p>
            <h2 className="serif-title mt-1.5 text-2xl">{node.label}</h2>
          </div>
          <span className="mono-label text-ink-faint tabular-nums">
            {questLabel ? `Side quest · ${questLabel}` : `${cleared} of ${requiredTotal} required cleared`}
          </span>
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[0.625rem] uppercase tracking-[0.08em] text-ink-faint">
          <span>{String(position).padStart(2, "0")}</span>
          <span>Tier {node.targetTier}</span>
          <span className={node.kind === "verify" ? "text-warning" : "text-accent"}>
            {node.kind === "verify" ? "Verify" : "Critical"}
          </span>
          <span>Untimed</span>
        </div>
        <p className="mt-2 max-w-2xl text-sm leading-relaxed text-ink-muted">{node.reason}</p>
      </section>

      <section className="quiet-panel p-6">
        <p className="mono-label">Reading</p>
        <h3 className="serif-title mt-1.5 text-xl">{lesson.reading.title}</h3>
        <div className="mt-3 max-w-2xl space-y-3 text-[0.9375rem] leading-relaxed text-ink-muted">
          {lesson.reading.paragraphs.map((paragraph, index) => (
            <p key={index}>{paragraph}</p>
          ))}
        </div>
        {lesson.reading.keyPoints.length > 0 ? (
          <ul className="mt-4 max-w-2xl space-y-1.5 border-t border-border pt-4 text-sm leading-relaxed text-ink-muted">
            {lesson.reading.keyPoints.map((point, index) => (
              <li key={index} className="flex gap-2">
                <span className="mt-2 h-1 w-1 shrink-0 rounded-full bg-accent" aria-hidden="true" />
                <span>{point}</span>
              </li>
            ))}
          </ul>
        ) : null}
      </section>

      <section className="quiet-panel p-6">
        <div className="flex flex-wrap items-baseline justify-between gap-3">
          <div>
            <p className="mono-label">Interactive</p>
            <h3 className="serif-title mt-1.5 text-xl">
              {artifact ? artifact.title : "A model you can manipulate"}
            </h3>
          </div>
          {artifact ? (
            <span className="mono-label text-ink-faint">
              {artifact.status === "verified" ? "Verified" : "Static fallback"}
            </span>
          ) : null}
        </div>

        {artifact ? (
          <>
            <p className="mt-2 max-w-2xl text-sm leading-relaxed text-ink-muted">
              {artifact.objective}
            </p>
            <div className="mt-4 overflow-hidden rounded-md border border-border bg-background">
              <iframe
                key={artifact.key}
                src={`/api/artifacts/${artifact.key}`}
                title={`Interactive: ${artifact.title}`}
                sandbox="allow-scripts"
                className="h-[34rem] w-full"
              />
            </div>
            <p className="mt-2 max-w-2xl text-xs leading-relaxed text-ink-faint">
              {artifact.status === "fallback"
                ? "The interactive version did not pass verification, so this static diagram shows the same relationship. It is not graded."
                : "Runs in a sandbox with no network access. What you change here is not graded."}{" "}
              {artifact.predictionQuestion}
            </p>
          </>
        ) : providerReady ? (
          <ArtifactForge sessionId={sessionId} nodeId={node.id} />
        ) : (
          <p className="mt-3 rounded-md border border-warning/40 bg-warning/10 px-3 py-2 text-xs text-warning">
            Add a provider in{" "}
            <Link href="/settings" className="underline">
              Settings
            </Link>{" "}
            to build the interactive.
          </p>
        )}
      </section>

      <section className="quiet-panel p-6">
        <div className="flex flex-wrap items-baseline justify-between gap-3">
          <div>
            <p className="mono-label">Check</p>
            <h3 className="serif-title mt-1.5 text-xl">
              {solved ? "Cleared" : exhausted ? "Repair" : "Answer to finish this node"}
            </h3>
          </div>
          {!solved && !exhausted ? (
            <span className="mono-label text-ink-faint tabular-nums">
              {localIndex} of {lesson.checkTotal}
            </span>
          ) : null}
        </div>

        {feedback && !feedback.correct ? (
          <div className="mt-4 rounded-md border border-warning/40 bg-warning/10 p-4">
            <p className="font-mono text-[0.625rem] uppercase tracking-[0.08em] text-warning">
              Not yet
            </p>
            {feedback.rationale ? (
              <p className="mt-1.5 text-sm leading-relaxed text-ink-muted">{feedback.rationale}</p>
            ) : null}
            <p className="mt-2 text-sm leading-relaxed text-ink">{feedback.explanation}</p>
            <p className="mt-3 border-t border-warning/30 pt-3 text-sm leading-relaxed text-ink-muted">
              {feedback.repair}
            </p>
          </div>
        ) : null}

        {feedback?.correct ? (
          <div className="mt-4">
            <p className="text-sm leading-relaxed text-success">
              That check passed at tier {node.targetTier}. This node is cleared.
            </p>
            <p className="mt-2 max-w-2xl text-sm leading-relaxed text-ink-muted">
              {feedback.explanation}
            </p>
            <button
              type="button"
              onClick={() => startTransition(() => router.refresh())}
              disabled={pending}
              className="mt-4 rounded-md border border-accent/50 bg-accent/15 px-4 py-2.5 text-sm font-medium text-accent hover:bg-accent/25 disabled:opacity-60"
            >
              Continue
            </button>
          </div>
        ) : exhausted && !check ? (
          <div className="mt-4">
            <p className="max-w-2xl text-sm leading-relaxed text-ink-muted">
              Every check in this lesson has been tried. A fresh set tests the same idea in new
              cases; the node stays open until one passes.
            </p>
            <FreshLessonForm sessionId={sessionId} nodeId={node.id} />
          </div>
        ) : check ? (
          <form
            className="mt-4"
            onSubmit={(event) => {
              event.preventDefault();
              submit();
            }}
          >
            <p className="max-w-2xl text-[0.9375rem] leading-relaxed text-ink">{check.prompt}</p>

            {check.type === "mcq" ? (
              <fieldset className="mt-4 space-y-2">
                <legend className="sr-only">Options</legend>
                {check.options.map((option) => (
                  <label
                    key={option.id}
                    className={`flex cursor-pointer items-start gap-3 rounded-md border px-3 py-2.5 text-sm leading-relaxed transition-colors ${
                      selected === option.id
                        ? "border-accent/60 bg-accent/10 text-ink"
                        : "border-border bg-background/40 text-ink-muted hover:border-accent/40"
                    }`}
                  >
                    <input
                      type="radio"
                      name="option"
                      value={option.id}
                      checked={selected === option.id}
                      onChange={() => setSelected(option.id)}
                      className="mt-1 accent-accent"
                    />
                    <span>{option.label}</span>
                  </label>
                ))}
              </fieldset>
            ) : (
              <div className="mt-4 flex max-w-xs items-center gap-2">
                <label htmlFor="lesson-numeric" className="sr-only">
                  Your answer
                </label>
                <input
                  id="lesson-numeric"
                  type="text"
                  inputMode="decimal"
                  value={numeric}
                  onChange={(event) => setNumeric(event.target.value)}
                  className="w-full rounded-md border border-border bg-background px-3 py-2 font-mono text-sm text-ink outline-none focus:border-accent/60"
                  placeholder="Number"
                  autoComplete="off"
                />
              </div>
            )}

            {error ? (
              <p className="mt-3 rounded-md border border-danger/40 bg-danger/10 px-3 py-2 text-xs text-danger">
                {error}
              </p>
            ) : null}

            <button
              type="submit"
              disabled={!canSubmit || pending}
              className="mt-4 rounded-md border border-accent/50 bg-accent/15 px-4 py-2.5 text-sm font-medium text-accent hover:bg-accent/25 disabled:opacity-40"
            >
              {pending ? "Checking…" : "Submit check"}
            </button>
          </form>
        ) : (
          <p className="mt-3 text-sm leading-relaxed text-ink-muted">
            This lesson has no open check. Reload to pick up the latest state.
          </p>
        )}
      </section>
    </div>
  );
}

function ArtifactForge({ sessionId, nodeId }: { sessionId: string; nodeId: string }) {
  const [state, action] = useActionState(forgeArtifactAction, initialActionState);

  return (
    <div className="mt-3">
      <p className="max-w-2xl text-sm leading-relaxed text-ink-muted">
        The interactive is written for this node, then driven in a real browser before it appears
        here. That check rejects anything that does not respond to its controls, repeats
        consistently, or reaches the network.
      </p>
      <form action={action} className="mt-4">
        <input type="hidden" name="sessionId" value={sessionId} />
        <input type="hidden" name="nodeId" value={nodeId} />
        <ForgeButton />
      </form>
      {state.status === "error" ? (
        <div className="mt-3 rounded-md border border-danger/40 bg-danger/10 px-3 py-2 text-xs text-danger">
          <p>{state.message}</p>
          {state.detail ? <p className="mt-1 break-words text-ink-muted">{state.detail}</p> : null}
        </div>
      ) : null}
    </div>
  );
}

function FreshLessonForm({ sessionId, nodeId }: { sessionId: string; nodeId: string }) {
  const [state, action] = useActionState(startLessonAction, initialActionState);
  return (
    <div>
      <form action={action} className="mt-4">
        <input type="hidden" name="sessionId" value={sessionId} />
        <input type="hidden" name="nodeId" value={nodeId} />
        <input type="hidden" name="fresh" value="true" />
        <FreshButton />
      </form>
      {state.status === "error" ? (
        <p className="mt-3 rounded-md border border-danger/40 bg-danger/10 px-3 py-2 text-xs text-danger">
          {state.message}
        </p>
      ) : null}
    </div>
  );
}

function ForgeButton() {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      className="rounded-md border border-border bg-background/60 px-4 py-2.5 text-sm text-ink-muted hover:border-accent/40 hover:text-ink disabled:opacity-60"
    >
      {pending ? "Building and verifying…" : "Build the interactive"}
    </button>
  );
}

function FreshButton() {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      className="rounded-md border border-accent/50 bg-accent/15 px-4 py-2.5 text-sm font-medium text-accent hover:bg-accent/25 disabled:opacity-60"
    >
      {pending ? "Writing fresh checks…" : "Build a fresh set"}
    </button>
  );
}
