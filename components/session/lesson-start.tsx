"use client";

import Link from "next/link";
import { useActionState } from "react";
import { useFormStatus } from "react-dom";

import {
  startLessonAction,
  type LessonActionState,
} from "@/app/sessions/[id]/lesson-actions";
import type { PathNode } from "@/lib/domain/schemas";
import { HANDOFF_COPY } from "@/lib/domain/handoff";

const initialState: LessonActionState = { status: "idle" };

export function LessonStart({
  sessionId,
  node,
  providerReady,
  position,
  requiredTotal,
  cleared,
  questLabel,
}: {
  sessionId: string;
  node: PathNode;
  providerReady: boolean;
  position: number;
  requiredTotal: number;
  cleared: number;
  questLabel?: string;
}) {
  const [state, action] = useActionState(startLessonAction, initialState);

  return (
    <section className="quiet-panel p-6">
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <div>
          <p className="mono-label">{cleared > 0 ? HANDOFF_COPY.nextLesson.stage : HANDOFF_COPY.lesson.stage}</p>
          <h2 className="serif-title mt-1.5 text-2xl">
            {cleared > 0 ? HANDOFF_COPY.nextLesson.heading : HANDOFF_COPY.lesson.heading}
          </h2>
        </div>
        <span className="mono-label text-ink-faint tabular-nums">
          {questLabel ? `Side quest · ${questLabel}` : `${cleared} of ${requiredTotal} required cleared`}
        </span>
      </div>

      <div className="mt-5 rounded-md border border-border bg-background/40 p-4">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-mono text-[0.6875rem] text-ink-faint">
            {String(position).padStart(2, "0")}
          </span>
          <span className="text-base text-ink">{node.label}</span>
          <span className="rounded border border-border px-1.5 py-0.5 font-mono text-[0.625rem] uppercase tracking-[0.08em] text-ink-faint">
            Tier {node.targetTier}
          </span>
          <span className="font-mono text-[0.625rem] uppercase tracking-[0.08em] text-accent">
            {node.kind === "verify" ? "Verify" : "Critical"}
          </span>
        </div>
        <p className="mt-2 max-w-2xl text-sm leading-relaxed text-ink-muted">{node.reason}</p>
      </div>

      <p className="mt-4 max-w-xl text-[0.9375rem] leading-relaxed text-ink-muted">
        {questLabel
          ? "This side quest is untimed and opens no gate. It has the same reading, interactive, decision game and checks as a required lesson, and passing adds the node to the record."
          : cleared > 0
            ? HANDOFF_COPY.nextLesson.body
            : HANDOFF_COPY.lesson.body}
      </p>
      <p className="mt-2 max-w-xl text-xs leading-relaxed text-ink-faint">
        Untimed. A missed check brings a repair before the next one, and the node clears only when
        every check holds and the decision game goal is met. A clean first pass raises the challenge
        on the next node.
      </p>

      {providerReady ? (
        <form action={action} className="mt-5">
          <input type="hidden" name="sessionId" value={sessionId} />
          <input type="hidden" name="nodeId" value={node.id} />
          <input type="hidden" name="fresh" value="false" />
          <StartButton />
        </form>
      ) : (
        <div className="mt-5 rounded-md border border-warning/40 bg-warning/10 px-3 py-2 text-xs leading-relaxed text-warning">
          Add a provider, authoring model and key in{" "}
          <Link href="/settings" className="underline">
            Settings
          </Link>{" "}
          before starting a lesson.
        </div>
      )}

      <p className="mt-3 max-w-xl text-xs leading-relaxed text-ink-faint">
        The reading and checks are written for this node, then stored with the session. The
        interactive is built separately and only appears after a browser check passes.
      </p>

      {state.status === "error" ? (
        <div className="mt-4 rounded-md border border-danger/40 bg-danger/10 px-3 py-2 text-xs text-danger">
          <p>{state.message}</p>
          {state.detail ? <p className="mt-1 break-words text-ink-muted">{state.detail}</p> : null}
        </div>
      ) : null}
    </section>
  );
}

function StartButton() {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      className="btn btn-plein"
    >
      {pending ? "Writing the lesson…" : "Start this lesson"}
    </button>
  );
}
