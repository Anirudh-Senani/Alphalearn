"use client";

import { useActionState } from "react";
import { useFormStatus } from "react-dom";

import {
  completeSessionAction,
  startQuestAction,
  startRelatedGoalAction,
  type ExploreActionState,
} from "@/app/sessions/[id]/explore-actions";
import type { QuestKind } from "@/lib/explore/state";

const initialState: ExploreActionState = { status: "idle" };

const QUEST_TITLES: Record<QuestKind, string> = {
  deeper: "Go deeper",
  broader: "Broaden",
  applied: "Apply it",
};

export interface QuestOfferView {
  kind: QuestKind;
  detail: string;
}

export interface QuestHistoryView {
  kind: QuestKind;
  label: string;
  status: string;
}

export function ExploreWorkbench({
  sessionId,
  topic,
  goal,
  offers,
  history,
  lastCleared,
  reportFile,
}: {
  sessionId: string;
  topic: string;
  goal: string | null;
  offers: QuestOfferView[];
  history: QuestHistoryView[];
  lastCleared: QuestHistoryView | null;
  reportFile: string;
}) {
  const [relatedState, relatedAction] = useActionState(startRelatedGoalAction, initialState);
  const [closeState, closeAction] = useActionState(completeSessionAction, initialState);

  return (
    <div className="space-y-6">
      <section className="quiet-panel p-6">
        <div className="flex flex-wrap items-baseline justify-between gap-3">
          <div>
            <p className="mono-label">Phase</p>
            <h2 className="serif-title mt-1.5 text-2xl">Explore</h2>
          </div>
          <span className="mono-label text-ink-faint">The gate is closed</span>
        </div>
        <p className="mt-3 max-w-2xl text-[0.9375rem] leading-relaxed text-ink-muted">
          The required path is done. Side quests are optional, untimed and never reopen the gate.
          Each one adds a node to the record and teaches it the same way.
        </p>
        <p className="mt-2 break-all font-mono text-[0.6875rem] text-ink-faint">{reportFile}</p>

        {lastCleared ? (
          <div className="mt-4 rounded-md border border-success/40 bg-success/10 px-3 py-2 text-xs leading-relaxed text-success">
            Side quest cleared: {QUEST_TITLES[lastCleared.kind]} · {lastCleared.label}
          </div>
        ) : null}

        {history.length > 0 ? (
          <ul className="mt-4 divide-y divide-border/70 border-y border-border text-sm">
            {history.map((quest, index) => (
              <li
                key={`${quest.kind}-${quest.label}-${index}`}
                className="flex flex-wrap items-baseline justify-between gap-2 py-2"
              >
                <span className="text-ink-muted">{quest.label}</span>
                <span className="font-mono text-[0.625rem] uppercase tracking-[0.08em] text-ink-faint">
                  {QUEST_TITLES[quest.kind]} · {quest.status === "cleared" ? "Cleared" : "Open"}
                </span>
              </li>
            ))}
          </ul>
        ) : null}
      </section>

      <section className="grid gap-3 md:grid-cols-3">
        {offers.map((offer) => (
          <QuestCard key={offer.kind} sessionId={sessionId} offer={offer} />
        ))}
      </section>

      <section className="quiet-panel p-6">
        <p className="mono-label">Related goal</p>
        <h3 className="serif-title mt-1.5 text-xl">Start a linked session</h3>
        <p className="mt-2 max-w-2xl text-sm leading-relaxed text-ink-muted">
          A new session keeps this record and carries the learner memory. Edit the topic or goal
          before it starts.
        </p>
        <form action={relatedAction} className="mt-4 grid gap-3 sm:grid-cols-2">
          <input type="hidden" name="sessionId" value={sessionId} />
          <label className="block">
            <span className="mono-label">Topic</span>
            <input
              name="topic"
              defaultValue={topic}
              className="mt-1.5 w-full rounded-md border border-border bg-background px-3 py-2 text-sm text-ink"
            />
          </label>
          <label className="block">
            <span className="mono-label">Goal</span>
            <input
              name="goal"
              defaultValue={goal ?? ""}
              placeholder="be able to …"
              className="mt-1.5 w-full rounded-md border border-border bg-background px-3 py-2 text-sm text-ink placeholder:text-ink-faint/70"
            />
          </label>
          <div className="sm:col-span-2">
            <RelatedButton />
          </div>
        </form>
        {relatedState.status === "error" ? (
          <p className="mt-3 rounded-md border border-danger/40 bg-danger/10 px-3 py-2 text-xs text-danger">
            {relatedState.message}
          </p>
        ) : null}
      </section>

      <section className="quiet-panel flex flex-wrap items-center justify-between gap-4 p-6">
        <div>
          <p className="mono-label">Close</p>
          <p className="mt-1 max-w-xl text-sm leading-relaxed text-ink-muted">
            Ending here keeps the report and every piece of evidence. The session moves to the
            archive and a review becomes due later.
          </p>
        </div>
        <form action={closeAction}>
          <input type="hidden" name="sessionId" value={sessionId} />
          <CloseButton />
        </form>
      </section>

      {closeState.status === "error" ? (
        <p className="rounded-md border border-danger/40 bg-danger/10 px-3 py-2 text-xs text-danger">
          {closeState.message}
        </p>
      ) : null}
    </div>
  );
}

function QuestCard({ sessionId, offer }: { sessionId: string; offer: QuestOfferView }) {
  const [state, action] = useActionState(startQuestAction, initialState);
  return (
    <section className="quiet-panel flex flex-col p-5">
      <p className="mono-label">{QUEST_TITLES[offer.kind]}</p>
      <p className="mt-2 flex-1 text-sm leading-relaxed text-ink-muted">{offer.detail}</p>
      <form action={action} className="mt-4">
        <input type="hidden" name="sessionId" value={sessionId} />
        <input type="hidden" name="kind" value={offer.kind} />
        <QuestButton kind={offer.kind} />
      </form>
      {state.status === "error" ? (
        <p className="mt-3 rounded-md border border-danger/40 bg-danger/10 px-2.5 py-2 text-xs text-danger">
          {state.message}
        </p>
      ) : null}
    </section>
  );
}

function QuestButton({ kind }: { kind: QuestKind }) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      aria-label={`Open the ${kind} side quest`}
      className="w-full rounded-md border border-accent/50 bg-accent/10 px-3 py-2 text-sm font-medium text-accent hover:bg-accent/20 disabled:opacity-60"
    >
      {pending ? "Writing the lesson…" : "Open this side quest"}
    </button>
  );
}

function RelatedButton() {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      className="rounded-md border border-border bg-background/60 px-4 py-2.5 text-sm text-ink-muted hover:border-accent/40 hover:text-ink disabled:opacity-60"
    >
      {pending ? "Creating the session…" : "Start the linked session"}
    </button>
  );
}

function CloseButton() {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      className="rounded-md border border-border px-4 py-2.5 text-sm text-ink-muted hover:border-accent/40 hover:text-ink disabled:opacity-60"
    >
      {pending ? "Closing…" : "Complete the session"}
    </button>
  );
}
