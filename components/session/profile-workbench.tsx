"use client";

import { useActionState, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { useFormStatus } from "react-dom";

import {
  answerAssumptionAction,
  type ProfileActionState,
} from "@/app/sessions/[id]/profile-actions";
import { generatePathAction, type PathActionState } from "@/app/sessions/[id]/path-actions";
import { HANDOFF_COPY } from "@/lib/domain/handoff";
import type {
  Assumption,
  AssumptionResponse,
  Belief,
  Profile,
} from "@/lib/domain/schemas";

const initialState: ProfileActionState = { status: "idle" };

const RESPONSE_LABELS: Record<AssumptionResponse, string> = {
  right: "Right",
  partly: "Partly",
  wrong: "Wrong",
  something_else: "Something else",
  skipped: "Skipped",
};

const STATUS_LABELS: Record<Belief["status"], string> = {
  held: "Held",
  likely: "Likely",
  fragile: "Fragile",
  gap: "Gap",
  conflict: "Conflict",
  unknown: "Unknown",
};

const STATUS_CLASSES: Record<Belief["status"], string> = {
  held: "border-success/40 bg-success/10 text-success",
  likely: "border-accent/40 bg-accent/10 text-accent",
  fragile: "border-warning/40 bg-warning/10 text-warning",
  gap: "border-danger/40 bg-danger/10 text-danger",
  conflict: "border-warning/40 bg-warning/10 text-warning",
  unknown: "border-border bg-background/60 text-ink-faint",
};

export function ProfileWorkbench({
  sessionId,
  profile,
  openAssumption,
  answered,
  strands,
  evidence,
}: {
  sessionId: string;
  profile: Profile;
  openAssumption: Assumption | null;
  answered: Assumption | null;
  strands: Array<{ id: string; label: string }>;
  evidence: Array<{ id: string; summary: string; direction: string }>;
}) {
  const strandLabels = useMemo(
    () => new Map(strands.map((strand) => [`cpt_${strand.id}`, strand.label])),
    [strands],
  );
  const labelFor = (conceptId: string) =>
    strandLabels.get(conceptId) ?? "Unlabelled strand";

  const beliefs = profile.beliefs;
  const settled = answered;

  return (
    <div className="space-y-6">
      <section className="quiet-panel p-6">
        <div className="flex flex-wrap items-baseline justify-between gap-3">
          <div>
            <p className="mono-label">Learn</p>
            <h2 className="serif-title mt-1.5 text-2xl">{HANDOFF_COPY.profile.stage}</h2>
          </div>
          <span className="mono-label text-ink-faint">Working theory</span>
        </div>

        <p className="mt-3 max-w-2xl text-[0.9375rem] leading-relaxed text-ink-muted">
          What the evidence supports, where it is thin, and what would settle the difference. Each
          line is a reading with a confidence, not a verdict.
        </p>

        {beliefs.length > 0 ? (
          <ul className="mt-5 divide-y divide-border/70 border-y border-border">
            {beliefs.map((belief) => (
              <li key={belief.id} className="py-3">
                <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1.5">
                  <span className="text-sm text-ink">{labelFor(belief.conceptId)}</span>
                  <span className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-[0.625rem] uppercase tracking-[0.08em] text-ink-faint">
                      {belief.capability}
                    </span>
                    <span
                      className={`inline-flex items-center rounded-full border px-2 py-0.5 font-mono text-[0.625rem] uppercase tracking-[0.08em] ${STATUS_CLASSES[belief.status]}`}
                    >
                      {STATUS_LABELS[belief.status]}
                    </span>
                    <span className="w-9 text-right font-mono text-xs tabular-nums text-ink-muted">
                      {Math.round(belief.confidence * 100)}%
                    </span>
                  </span>
                </div>
                {belief.note ? (
                  <p className="mt-1 max-w-xl text-xs leading-relaxed text-ink-faint">
                    {belief.note}
                  </p>
                ) : null}
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-5 text-sm text-ink-muted">
            No graded answers were available to support a reading. The diagnostic recorded only
            unanswered items or ungraded writing.
          </p>
        )}

        {profile.hypotheses.length > 0 ? (
          <div className="mt-6">
            <p className="mono-label">Open hypotheses</p>
            <ul className="mt-2 space-y-3">
              {profile.hypotheses.map((hypothesis) => (
                <li
                  key={hypothesis.id}
                  className="rounded-md border border-border bg-background/40 p-3.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-mono text-[0.625rem] uppercase tracking-[0.08em] text-ink-faint">
                      {hypothesis.kind.replaceAll("_", " ")}
                    </span>
                    <span className="font-mono text-[0.625rem] tabular-nums text-ink-faint">
                      {Math.round(hypothesis.confidence * 100)}%
                    </span>
                  </div>
                  <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-ink">
                    {hypothesis.summary}
                  </p>
                  <p className="mt-2 text-xs leading-relaxed text-ink-faint">
                    <span className="text-ink-muted">Other readings: </span>
                    {hypothesis.alternatives.join(" · ")}
                  </p>
                  <p className="mt-1 text-xs leading-relaxed text-ink-faint">
                    <span className="text-ink-muted">What would settle it: </span>
                    {hypothesis.disambiguator}
                  </p>
                </li>
              ))}
            </ul>
          </div>
        ) : null}

        {profile.unknowns.length > 0 ? (
          <div className="mt-6">
            <p className="mono-label">Not yet probed</p>
            <ul className="mt-2 space-y-1">
              {profile.unknowns.map((unknown) => (
                <li key={unknown} className="text-xs leading-relaxed text-ink-faint">
                  {unknown}
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </section>

      {openAssumption ? (
        <Checkpoint
          key={openAssumption.id}
          sessionId={sessionId}
          assumption={openAssumption}
          evidence={evidence.filter((entry) =>
            openAssumption.evidenceIds.includes(entry.id),
          )}
        />
      ) : (
        <section className="quiet-panel p-6">
          <div className="flex flex-wrap items-baseline justify-between gap-3">
            <div>
              <p className="mono-label">Checkpoint</p>
              <h3 className="serif-title mt-1.5 text-xl">
                {settled ? "Checkpoint answered" : "No checkpoint needed"}
              </h3>
            </div>
            {settled?.response ? (
              <span className="mono-label text-ink-faint">
                You said: {RESPONSE_LABELS[settled.response]}
              </span>
            ) : null}
          </div>

          <p className="mt-3 max-w-xl text-[0.9375rem] leading-relaxed text-ink-muted">
            {settled
              ? "Your correction is saved as learner-reported evidence. It will shape the path alongside graded evidence, without overriding it."
              : "The evidence did not single out one hypothesis strongly enough to ask you about it. The path will open with the gaps the profile can support."}
          </p>

          {settled ? (
            <SettledDetail sessionId={sessionId} assumption={settled} />
          ) : (
            <PlanForm sessionId={sessionId} />
          )}
        </section>
      )}
    </div>
  );
}

function Checkpoint({
  sessionId,
  assumption,
  evidence,
}: {
  sessionId: string;
  assumption: Assumption;
  evidence: Array<{ id: string; summary: string; direction: string }>;
}) {
  const router = useRouter();
  const [response, setResponse] = useState<AssumptionResponse | null>(null);
  const [note, setNote] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    if (!response || pending) return;
    setPending(true);
    setError(null);
    try {
      const result = await answerAssumptionAction({
        sessionId,
        assumptionId: assumption.id,
        response,
        responseText: note.trim() === "" ? undefined : note,
      });
      if (result.status === "error") {
        setError(result.message ?? "The checkpoint could not be saved.");
        setPending(false);
        return;
      }
      router.refresh();
    } catch {
      setError("The connection dropped. Try again.");
      setPending(false);
    }
  }

  return (
    <section className="quiet-panel border-accent/30 p-6">
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <div>
          <p className="mono-label">Checkpoint</p>
          <h3 className="serif-title mt-1.5 text-xl">Is this reading right?</h3>
        </div>
        <span className="mono-label text-accent">Your call</span>
      </div>

      <p className="mt-4 max-w-2xl text-[0.9375rem] leading-relaxed text-ink">
        {assumption.statement}
      </p>

      <div className="mt-4 border-l-2 border-border pl-3">
        <p className="mono-label">Based on</p>
        <ul className="mt-1.5 space-y-1">
          {evidence.slice(0, 4).map((entry) => (
            <li key={entry.id} className="text-xs leading-relaxed text-ink-faint">
              {entry.summary}
            </li>
          ))}
        </ul>
      </div>

      <p className="mt-4 max-w-2xl text-sm leading-relaxed text-ink-muted">
        {assumption.metacognitiveQuestion}
      </p>

      <fieldset className="mt-4">
        <legend className="mono-label">Your response</legend>
        <div className="mt-2 flex flex-wrap gap-2">
          {(Object.keys(RESPONSE_LABELS) as AssumptionResponse[])
            .filter((value) => value !== "skipped")
            .map((value) => (
              <label
                key={value}
                className="flex cursor-pointer items-center gap-2 rounded-md border border-border px-3 py-1.5 text-xs text-ink-muted has-checked:border-accent/60 has-checked:bg-accent/10 has-checked:text-ink"
              >
                <input
                  type="radio"
                  name="checkpointResponse"
                  value={value}
                  checked={response === value}
                  onChange={() => setResponse(value)}
                  className="accent-[var(--accent)]"
                />
                {RESPONSE_LABELS[value]}
              </label>
            ))}
        </div>
        <p className="mt-1.5 text-xs text-ink-faint">
          Skipping is allowed. A skipped checkpoint is recorded as skipped, not as agreement.
        </p>
      </fieldset>

      <div className="mt-4">
        <label htmlFor="checkpointNote" className="mono-label">
          {response === "something_else" ? "Your explanation" : "What did it miss or get right?"}
        </label>
        <textarea
          id="checkpointNote"
          value={note}
          onChange={(event) => setNote(event.target.value)}
          rows={4}
          placeholder="Optional, in your own words. This becomes learner-reported evidence."
          className="field leading-relaxed"
        />
      </div>

      {error ? (
        <p className="mt-3 rounded-md border border-danger/40 bg-danger/10 px-3 py-2 text-xs text-danger">
          {error}
        </p>
      ) : null}

      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
        <p className="text-xs text-ink-faint">
          This is the only checkpoint before the path, unless you ask for another.
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setResponse("skipped");
              void submitWith("skipped");
            }}
            disabled={pending}
            className="btn btn-ghost btn-sm"
          >
            Skip
          </button>
          <button
            type="button"
            onClick={submit}
            disabled={!response || response === "skipped" || pending}
            className="btn btn-plein btn-md"
          >
            {pending ? "Saving…" : "Save checkpoint"}
          </button>
        </div>
      </div>
    </section>
  );

  async function submitWith(value: AssumptionResponse) {
    if (pending) return;
    setPending(true);
    setError(null);
    try {
      const result = await answerAssumptionAction({
        sessionId,
        assumptionId: assumption.id,
        response: value,
      });
      if (result.status === "error") {
        setError(result.message ?? "The checkpoint could not be saved.");
        setPending(false);
        return;
      }
      router.refresh();
    } catch {
      setError("The connection dropped. Try again.");
      setPending(false);
    }
  }
}

function SettledDetail({
  sessionId,
  assumption,
}: {
  sessionId: string;
  assumption: Assumption;
}) {
  const classifier =
    assumption.response === "right"
      ? "Supporting your own account of the work."
      : assumption.response === "partly"
        ? "Partly aligned with your account; the path will still probe the uncertain part."
        : assumption.response === "wrong"
          ? "Recorded as a correction against the reading above."
          : assumption.response === "something_else"
            ? "Your alternative reading is attached to the nodes it touches."
            : "Skipped, so the profile stands unconfirmed.";

  return (
    <div className="mt-4">
      <p className="max-w-2xl border-l-2 border-border pl-3 text-sm leading-relaxed text-ink-muted">
        {assumption.statement}
      </p>
      {assumption.responseText ? (
        <blockquote className="mt-3 border-l-2 border-accent/40 pl-3 text-sm leading-relaxed text-ink-muted">
          {assumption.responseText}
        </blockquote>
      ) : null}
      <p className="mt-2 text-xs leading-relaxed text-ink-faint">{classifier}</p>
      <PlanForm sessionId={sessionId} />
    </div>
  );
}

function PlanForm({ sessionId }: { sessionId: string }) {
  const [state, action] = useActionState<PathActionState, FormData>(generatePathAction, {
    status: "idle",
  });

  return (
    <>
      <div className="mt-5 border-t border-border pt-4">
        <p className="mono-label">{HANDOFF_COPY.route.stage}</p>
        <p className="mt-1 max-w-xl text-xs leading-relaxed text-ink-muted">
          {HANDOFF_COPY.route.body}
        </p>
        <form action={action} className="mt-3">
          <input type="hidden" name="sessionId" value={sessionId} />
          <PlanButton />
        </form>
      </div>

      {state.status === "error" ? (
        <p className="mt-3 rounded-md border border-danger/40 bg-danger/10 px-3 py-2 text-xs text-danger">
          {state.message}
        </p>
      ) : null}
    </>
  );
}

function PlanButton() {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      className="btn btn-plein"
    >
      {pending ? "Planning…" : "Build the route"}
    </button>
  );
}
