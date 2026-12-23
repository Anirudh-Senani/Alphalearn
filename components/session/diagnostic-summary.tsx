"use client";

import { useActionState } from "react";
import { useFormStatus } from "react-dom";

import { finishExpiredAction, type DiagnosticActionState } from "@/app/sessions/[id]/diagnostic-actions";
import {
  generateProfileAction,
  type ProfileActionState,
} from "@/app/sessions/[id]/profile-actions";
import { HANDOFF_COPY } from "@/lib/domain/handoff";
import { GamePanel } from "@/components/session/game-panel";
import type { GamePanelView } from "@/lib/artifact/game-view";

const initialState: DiagnosticActionState = { status: "idle" };

export function DiagnosticSummary({
  sessionId,
  reason,
  answeredCount,
  unansweredCount,
  gradedCount,
  pendingCount,
  ungradedCount,
  itemCount,
  insights,
  game,
  gameGraded,
}: {
  sessionId: string;
  reason: "timeout" | "finished" | "blueprint_exhausted" | "skip_limit";
  answeredCount: number;
  unansweredCount: number;
  gradedCount: number;
  pendingCount: number;
  ungradedCount: number;
  itemCount: number;
  insights: string[];
  game: GamePanelView | null;
  gameGraded: boolean;
}) {
  const [state, action] = useActionState<ProfileActionState, FormData>(
    generateProfileAction,
    { status: "idle" },
  );

  return (
    <section className="quiet-panel p-6">
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <div>
          <p className="mono-label">Diagnose</p>
          <h2 className="serif-title mt-1.5 text-2xl">That's the diagnostic done</h2>
        </div>
        <span className="mono-label text-success">{reasonLabel(reason)}</span>
      </div>

      <dl className="mt-5 grid gap-3 text-xs sm:grid-cols-4">
        <Stat label="Answered" value={String(answeredCount)} />
        <Stat label="Unanswered" value={String(unansweredCount)} />
        <Stat label="Graded" value={String(gradedCount)} />
        <Stat label="In the bank" value={String(itemCount)} />
      </dl>

      <p className="mt-4 max-w-xl text-[0.9375rem] leading-relaxed text-ink-muted">
        {reason === "timeout"
          ? "The timer closed the test. Anything sent before the deadline is saved; untouched items count as unanswered, not wrong."
          : reason === "blueprint_exhausted"
            ? "You worked through the whole item bank before the timer. That is a complete sitting."
            : "You ended the test early. The evidence you produced so far is still used."}
      </p>

      {pendingCount > 0 ? (
        <p className="mt-3 rounded-md border border-warning/40 bg-warning/10 px-3 py-2 text-xs leading-relaxed text-warning">
          {pendingCount} written {pendingCount === 1 ? "answer is" : "answers are"} still being
          graded. The profile will wait for that result.
        </p>
      ) : null}

      {ungradedCount > 0 ? (
        <p className="mt-3 rounded-md border border-danger/40 bg-danger/10 px-3 py-2 text-xs leading-relaxed text-danger">
          {ungradedCount} written {ungradedCount === 1 ? "answer" : "answers"} could not be graded
          automatically. {ungradedCount === 1 ? "It is" : "They are"} recorded as ungraded and not
          counted as evidence. Check the provider in Settings before the next attempt.
        </p>
      ) : null}

      {insights.length > 0 ? (
        <div className="mt-5 border-t border-border pt-4">
          <p className="mono-label">What this sitting showed</p>
          <ul className="mt-2 space-y-2">
            {insights.map((insight, index) => (
              <li key={index} className="flex gap-2 text-sm leading-relaxed text-ink-muted">
                <span className="mt-2 h-1 w-1 shrink-0 rounded-full bg-accent" aria-hidden="true" />
                <span>{insight}</span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {game && game.status !== "absent" ? (
        <GamePanel sessionId={sessionId} initial={game} variant="plain" />
      ) : null}

      <div className="mt-5 border-t border-border pt-4">
        <p className="mono-label">{HANDOFF_COPY.profile.stage}</p>
        <h3 className="serif-title mt-1 text-xl">{HANDOFF_COPY.profile.heading}</h3>
        <p className="mt-2 max-w-xl text-sm leading-relaxed text-ink-muted">
          {HANDOFF_COPY.profile.body}
        </p>
        {gameGraded ? (
          <form action={action} className="mt-3">
            <input type="hidden" name="sessionId" value={sessionId} />
            <ContinueButton />
          </form>
        ) : (
          <p className="mt-3 max-w-xl rounded-md border border-border bg-background/50 px-3 py-2 text-xs leading-relaxed text-ink-muted">
            Finish the blind decision game above first. Its choices are graded once and then used
            with the sitting.
          </p>
        )}
      </div>

      {state.status === "error" ? (
        <div className="mt-3 rounded-md border border-danger/40 bg-danger/10 px-3 py-2 text-xs text-danger">
          <p>{state.message}</p>
        </div>
      ) : null}
    </section>
  );
}

export function DiagnosticExpired({ sessionId }: { sessionId: string }) {
  const [state, action] = useActionState(finishExpiredAction, initialState);

  return (
    <section className="quiet-panel p-6">
      <p className="mono-label">Diagnose</p>
      <h2 className="serif-title mt-1.5 text-2xl">Time is up</h2>
      <p className="mt-3 max-w-xl text-[0.9375rem] leading-relaxed text-ink-muted">
        The timer closed before another item could be shown. Close the diagnostic to see its
        summary; answers already sent are saved.
      </p>
      <form action={action} className="mt-5">
        <input type="hidden" name="sessionId" value={sessionId} />
        <CloseButton />
      </form>
      {state.status === "error" ? (
        <p className="mt-3 rounded-md border border-danger/40 bg-danger/10 px-3 py-2 text-xs text-danger">
          {state.message}
        </p>
      ) : null}
    </section>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="mono-label">{label}</dt>
      <dd className="mt-1 font-mono text-lg text-ink">{value}</dd>
    </div>
  );
}

function ContinueButton() {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      className="btn btn-plein"
    >
      {pending ? "Reading the evidence…" : "Build the profile"}
    </button>
  );
}

function CloseButton() {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      className="btn btn-warning"
    >
      {pending ? "Closing…" : "Close diagnostic"}
    </button>
  );
}

function reasonLabel(reason: "timeout" | "finished" | "blueprint_exhausted" | "skip_limit"): string {
  switch (reason) {
    case "timeout":
      return "Time expired";
    case "finished":
      return "Ended early";
    case "blueprint_exhausted":
      return "Bank exhausted";
    case "skip_limit":
      return "Skip limit";
  }
}
