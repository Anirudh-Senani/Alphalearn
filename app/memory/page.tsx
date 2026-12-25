import Link from "next/link";
import type { ReactNode } from "react";

import {
  correctObservationAction,
  dismissPatternAction,
  resetLearnerAction,
  restorePatternAction,
  reviewActivityPatternAction,
  reviewAdvancedHypothesisAction,
} from "@/app/memory/actions";
import { AdvancedPanel } from "@/components/memory/advanced-panel";
import { loadMemory } from "@/lib/server/memory";

export const dynamic = "force-dynamic";

const STATUS_TONE: Record<string, string> = {
  held: "text-success border-success/40 bg-success/10",
  likely: "text-success border-success/30 bg-success/5",
  fragile: "text-warning border-warning/40 bg-warning/10",
  conflict: "text-warning border-warning/40 bg-warning/10",
  gap: "text-danger border-danger/40 bg-danger/10",
  unknown: "text-ink-faint border-border bg-background/40",
};

export default async function MemoryPage() {
  const snapshot = await loadMemory();
  const titles = new Map(
    snapshot.sessions.map((entry) => [entry.manifest.id, entry.manifest.title]),
  );

  // One row per concept and capability: the latest belief on record.
  const latest = new Map<string, (typeof snapshot.beliefs)[number]>();
  for (const record of snapshot.beliefs) {
    const key = `${record.conceptId}::${record.capability}`;
    const existing = latest.get(key);
    if (!existing || record.recordedAt >= existing.recordedAt) latest.set(key, record);
  }
  const beliefs = [...latest.values()].sort((a, b) =>
    a.conceptLabel.localeCompare(b.conceptLabel) || a.capability.localeCompare(b.capability),
  );

  return (
    <div className="mx-auto w-full max-w-4xl px-6 py-10 sm:px-10">
      <header data-reveal className="border-b border-border pb-5">
        <p className="mono-label">Memory</p>
        <h1 className="t-section mt-2">Persistent memory</h1>
        <p className="mt-3 max-w-2xl text-sm leading-relaxed text-ink-muted">
          Carry sessions read and update this record. Fresh-start sessions never touch it. Every
          pattern is a labelled hypothesis with provenance, waits for a minimum evidence
          threshold, and can be dismissed.
        </p>
        <dl className="mt-5 grid gap-3 text-xs sm:grid-cols-4">
          <Stat label="Carry sessions" value={String(snapshot.sessions.length)} />
          <Stat label="Completed" value={String(snapshot.gate.completedSessions)} />
          <Stat label="Concept histories" value={String(snapshot.gate.conceptHistories)} />
          <Stat label="Belief updates" value={String(snapshot.beliefs.length)} />
        </dl>
      </header>

      <section className="mt-8">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="serif-title text-xl">Patterns</h2>
          <span className="mono-label">
            {snapshot.activePatterns.length} active · {snapshot.dismissedPatterns.length}{" "}
            dismissed
          </span>
        </div>
        {snapshot.activePatterns.length === 0 ? (
          <p className="quiet-panel mt-3 p-5 text-sm leading-relaxed text-ink-muted">
            Nothing has met the evidence threshold yet. A repeating misconception needs at least
            two sessions and two evidence items; a capability watch needs the same idea staying
            weak across sessions; a confidence shift needs three sessions and a 0.20 move.
          </p>
        ) : (
          <ul className="mt-3 space-y-3">
            {snapshot.activePatterns.map((pattern) => (
              <li key={pattern.id} data-reveal className="quiet-panel p-5">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <span className="mono-label text-accent">{pattern.label}</span>
                  <span className="font-mono text-[0.6875rem] text-ink-faint tabular-nums">
                    {Math.round(pattern.confidence * 100)}% · {pattern.evidenceCount} evidence
                  </span>
                </div>
                <p className="mt-2 text-sm leading-relaxed text-ink">{pattern.summary}</p>
                <p className="mt-2 text-xs leading-relaxed text-ink-faint">
                  {pattern.threshold}. Not a fact about ability — inspect the sessions before
                  acting on it.
                </p>
                <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-border pt-3">
                  {pattern.sessionIds.map((sessionId) => (
                    <Link
                      key={sessionId}
                      href={`/sessions/${sessionId}`}
                      className="rounded border border-border px-2 py-0.5 text-[0.6875rem] text-ink-muted hover:border-accent/40 hover:text-accent"
                    >
                      {titles.get(sessionId) ?? sessionId}
                    </Link>
                  ))}
                  <form action={dismissPatternAction} className="ml-auto">
                    <input type="hidden" name="patternId" value={pattern.id} />
                    <DismissButton />
                  </form>
                </div>
              </li>
            ))}
          </ul>
        )}

        {snapshot.dismissedPatterns.length > 0 ? (
          <div className="mt-5">
            <p className="mono-label">Dismissed patterns</p>
            <ul className="mt-2 divide-y divide-border border-y border-border">
              {snapshot.dismissedPatterns.map((pattern) => (
                <li
                  key={pattern.id}
                  className="flex flex-wrap items-baseline justify-between gap-3 py-2.5"
                >
                  <span className="min-w-0 flex-1 text-xs leading-relaxed text-ink-faint">
                    <span className="mr-2 font-mono uppercase tracking-[0.08em]">
                      {pattern.label}
                    </span>
                    {pattern.summary}
                  </span>
                  <form action={restorePatternAction}>
                    <input type="hidden" name="patternId" value={pattern.id} />
                    <button type="submit" className="btn btn-ghost btn-sm">
                      Restore
                    </button>
                  </form>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </section>


      <section className="mt-10">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="serif-title text-xl">What AlphaLearn noticed</h2>
          <span className="mono-label">
            {snapshot.activity.observations.length} activity traces ·{" "}
            {snapshot.activity.patterns.length} tentative patterns
          </span>
        </div>
        <p className="mt-2 max-w-2xl text-sm leading-relaxed text-ink-muted">
          One response only shapes the next activity. A repeated reasoning pattern needs three
          independent traces across at least two sessions and two contexts, and stays a hypothesis
          until you review it. Engagement is unknown by default and is never inferred from clicks,
          speed or time.
        </p>

        {snapshot.activity.patterns.length === 0 ? (
          <p className="quiet-panel mt-3 p-5 text-sm leading-relaxed text-ink-muted">
            No repeated activity pattern has reached the threshold yet. Below-threshold observations
            stay available for inspection and correction. A dismissed pattern keeps its source
            traces until you delete the session or reset learner data.
          </p>
        ) : (
          <ul className="mt-3 space-y-3">
            {snapshot.activity.patterns.map((pattern) => (
              <li key={pattern.id} data-reveal className="quiet-panel p-5">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <span className="mono-label text-accent">Tentative repeated pattern</span>
                  <span className="font-mono text-[0.6875rem] text-ink-faint tabular-nums">
                    {Math.round(pattern.confidence * 100)}% · {pattern.traceIds.length} traces ·{" "}
                    {pattern.sessionIds.length} sessions · {pattern.contexts.length} contexts
                  </span>
                </div>
                <p id={`${pattern.id}-context`} className="mt-2 text-sm leading-relaxed text-ink">
                  {pattern.summary}
                </p>
                <p className="mt-1 text-xs leading-relaxed text-ink-faint">
                  {pattern.threshold}. Review: {pattern.review}.{" "}
                  {pattern.reviewNote ? `Your note: ${pattern.reviewNote}` : ""}
                </p>
                <p className="mt-1 break-all text-[0.6875rem] text-ink-faint">
                  Sources: {pattern.traceIds.join(", ")}
                </p>
                <div className="mt-3 flex flex-wrap items-start gap-2 border-t border-border pt-3">
                  <form action={reviewActivityPatternAction}>
                    <input type="hidden" name="patternId" value={pattern.id} />
                    <input type="hidden" name="review" value="confirmed" />
                    <button
                      type="submit"
                      className="btn btn-ghost btn-sm"
                      aria-describedby={`${pattern.id}-context`}
                    >
                      Confirm
                    </button>
                  </form>
                  <form action={reviewActivityPatternAction}>
                    <input type="hidden" name="patternId" value={pattern.id} />
                    <input type="hidden" name="review" value="dismissed" />
                    <button
                      type="submit"
                      className="btn btn-ghost btn-sm"
                      aria-describedby={`${pattern.id}-context`}
                    >
                      Dismiss pattern
                    </button>
                  </form>
                  <form action={reviewActivityPatternAction} className="flex flex-wrap items-center gap-2">
                    <input type="hidden" name="patternId" value={pattern.id} />
                    <input type="hidden" name="review" value="corrected" />
                    <input
                      name="note"
                      maxLength={600}
                      placeholder="What fits better?"
                      aria-label="What fits better for this pattern?"
                      aria-describedby={`${pattern.id}-context`}
                      className="field mt-0 w-56"
                    />
                    <button
                      type="submit"
                      className="btn btn-ghost btn-sm"
                      aria-describedby={`${pattern.id}-context`}
                    >
                      Save correction
                    </button>
                  </form>
                  {pattern.review !== "unreviewed" ? (
                    <form action={reviewActivityPatternAction}>
                      <input type="hidden" name="patternId" value={pattern.id} />
                      <input type="hidden" name="review" value="unreviewed" />
                      <button
                        type="submit"
                        className="btn btn-ghost btn-sm"
                        aria-describedby={`${pattern.id}-context`}
                      >
                        Reopen review
                      </button>
                    </form>
                  ) : null}
                </div>
              </li>
            ))}
          </ul>
        )}

        <div className="mt-6">
          <h3 className="serif-title text-lg">Explicit preferences</h3>
          {snapshot.activity.preferences.preferences.length === 0 ? (
            <p className="mt-2 text-xs leading-relaxed text-ink-faint">
              No explicit or repeated choice preference recorded. Defaults stay in place until you
              choose something.
            </p>
          ) : (
            <ul className="mt-2 divide-y divide-border border-y border-border">
              {snapshot.activity.preferences.preferences.map((preference) => (
                <li
                  key={`${preference.key}:${preference.value}`}
                  className="flex flex-wrap items-baseline justify-between gap-2 py-2 text-xs"
                >
                  <span className="text-ink">
                    <span className="mr-2 font-mono uppercase tracking-[0.08em] text-accent">
                      {preference.key}
                    </span>
                    {preference.value}
                  </span>
                  <span className="text-ink-faint">
                    {preference.source === "repeated_choice" ? "Repeated" : "Explicit"} choice ·{" "}
                    {preference.choiceCount}×
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="mt-6">
          <h3 className="serif-title text-lg">Activity evidence</h3>
          {snapshot.activity.observations.length === 0 ? (
            <p className="mt-2 text-xs leading-relaxed text-ink-faint">
              No activity evidence yet. Orientation, checks, games and extensions will appear here
              as inspectable traces.
            </p>
          ) : (
            <ul className="mt-2 space-y-2">
              {[...snapshot.activity.observations].reverse().slice(0, 24).map((observation) => (
                <li key={observation.id} className="quiet-panel p-4">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <span className="mono-label text-accent">
                      {observation.context} · {observation.pattern.replace(/_/g, " ")}
                    </span>
                    <Link
                      href={`/sessions/${observation.sessionId}`}
                      className="text-xs text-ink-muted hover:text-accent"
                    >
                      {titles.get(observation.sessionId) ?? observation.sessionId}
                    </Link>
                  </div>
                  <p className="mt-1.5 text-sm leading-relaxed text-ink">
                    {observation.trace.action} → {observation.trace.consequence}
                  </p>
                  <p className="mt-1 text-xs text-ink-faint">
                    Outcome: {observation.trace.outcome} · {observation.topic}
                    {observation.firstResponse ? ` · first response: ${observation.firstResponse}` : ""}
                  </p>
                  <ul className="mt-2 space-y-1">
                    {observation.channels.map((channel, index) => (
                      <li key={`${channel.channel}:${index}`} className="text-xs leading-relaxed text-ink-muted">
                        <span className="mr-1.5 font-mono uppercase tracking-[0.08em] text-ink-faint">
                          {channel.channel} ({channel.interpretation})
                        </span>
                        {channel.summary}
                      </li>
                    ))}
                  </ul>
                  {observation.learnerCorrection ? (
                    <p className="mt-2 rounded border border-accent/25 bg-accent/5 px-2.5 py-1.5 text-xs leading-relaxed text-ink-muted">
                      Corrected from “{observation.correctedFrom ?? "earlier reading"}”:{" "}
                      {observation.learnerCorrection.note}
                    </p>
                  ) : null}
                  <details className="mt-2 text-xs text-ink-muted">
                    <summary className="cursor-pointer font-mono text-[0.625rem] uppercase tracking-[0.08em] text-ink-faint">
                      Correct this reading
                      <span className="sr-only"> for “{observation.trace.action}”</span>
                    </summary>
                    <form action={correctObservationAction} className="mt-2 flex flex-wrap items-start gap-2">
                      <input type="hidden" name="observationId" value={observation.id} />
                      <input
                        name="note"
                        maxLength={600}
                        required
                        placeholder="What did you actually mean or intend?"
                        aria-label={`Correction for "${observation.trace.action}"`}
                        className="field mt-0 min-w-[16rem] flex-1"
                      />
                      <button
                        type="submit"
                        className="btn btn-ghost btn-sm"
                        aria-label={`Save correction for “${observation.trace.action}”`}
                      >
                        Save correction
                      </button>
                    </form>
                  </details>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>

      <section className="mt-10">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="serif-title text-xl">Learner beliefs</h2>
          <span className="mono-label">Latest per concept and capability</span>
        </div>
        {beliefs.length === 0 ? (
          <p className="quiet-panel mt-3 p-5 text-sm leading-relaxed text-ink-muted">
            No carry session has produced a belief yet. Once a profile is generated in a carry
            session, its concept-level beliefs are checkpointed here with evidence links.
          </p>
        ) : (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-[36rem] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-border">
                  <th className="py-2 pr-4 mono-label font-semibold">Concept</th>
                  <th className="py-2 pr-4 mono-label font-semibold">Capability</th>
                  <th className="py-2 pr-4 mono-label font-semibold">Status</th>
                  <th className="py-2 pr-4 mono-label font-semibold">Confidence</th>
                  <th className="py-2 mono-label font-semibold">Source</th>
                </tr>
              </thead>
              <tbody>
                {beliefs.map((belief) => (
                  <tr
                    key={`${belief.conceptId}:${belief.capability}`}
                    className="border-b border-border/70"
                  >
                    <td className="py-2.5 pr-4 text-ink">{belief.conceptLabel}</td>
                    <td className="py-2.5 pr-4 font-mono text-xs text-ink-muted">
                      {belief.capability}
                    </td>
                    <td className="py-2.5 pr-4">
                      <span
                        className={`inline-flex rounded-full border px-2 py-0.5 font-mono text-[0.625rem] uppercase tracking-[0.08em] ${
                          STATUS_TONE[belief.status] ?? STATUS_TONE.unknown
                        }`}
                      >
                        {belief.status}
                      </span>
                    </td>
                    <td className="py-2.5 pr-4 font-mono text-xs tabular-nums text-ink-muted">
                      {Math.round(belief.confidence * 100)}%
                    </td>
                    <td className="py-2.5 text-xs">
                      <Link
                        href={`/sessions/${belief.sessionId}`}
                        className="text-ink-muted hover:text-accent"
                      >
                        {titles.get(belief.sessionId) ?? belief.sessionTitle}
                      </Link>
                      <span className="ml-2 text-ink-faint">
                        {belief.evidenceIds.length} evidence
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section data-reveal className="quiet-panel mt-10 p-6">
        <div className="flex flex-wrap items-baseline justify-between gap-3">
          <h2 className="serif-title text-xl">Advanced analysis</h2>
          <span className={`mono-label ${snapshot.gate.met ? "text-success" : "text-ink-faint"}`}>
            {snapshot.gate.met ? "Gate open" : "Locked"}
          </span>
        </div>
        <p className="mt-2 max-w-2xl text-sm leading-relaxed text-ink-muted">
          A deeper cross-session analysis becomes available only after enough longitudinal
          evidence. Reports are written to <code className="font-mono text-xs">learner/advanced/</code>{" "}
          as hypotheses with alternatives, disambiguators and citations.
        </p>
        <AdvancedPanel gate={snapshot.gate} />

        {snapshot.advanced.length > 0 ? (
          <div className="mt-5 space-y-4 border-t border-border pt-4">
            {snapshot.advanced.map((file) => (
              <article key={file.id} className="rounded-xl border border-border bg-background/50 p-4">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <span className="font-mono text-[0.6875rem] text-ink-faint">
                    learner/advanced/{file.id}.md
                  </span>
                  <span className="font-mono text-[0.625rem] text-ink-faint">
                    {new Date(file.createdAt).toLocaleString()}
                  </span>
                </div>
                <div className="mt-3">
                  <Markdown markdown={file.markdown} />
                </div>
                {file.hypotheses?.length ? (
                  <ul className="mt-4 space-y-3 border-t border-border pt-4">
                    {file.hypotheses.map((hypothesis) => {
                      const confirmed = snapshot.preferences.confirmedAdvancedHypothesisIds.includes(
                        hypothesis.id,
                      );
                      const dismissed = snapshot.preferences.dismissedAdvancedHypothesisIds.includes(
                        hypothesis.id,
                      );
                      return (
                        <li
                          key={hypothesis.id}
                          className={`rounded-lg border p-4 ${
                            dismissed ? "border-border/60 opacity-60" : "border-border"
                          }`}
                        >
                          <div className="flex flex-wrap items-baseline justify-between gap-2">
                            <p className="text-sm leading-relaxed text-ink">{hypothesis.summary}</p>
                            <span className="mono-label">
                              {dismissed ? "Dismissed" : confirmed ? "Confirmed by you" : "Review"}
                            </span>
                          </div>
                          <p className="mt-2 text-xs leading-relaxed text-ink-muted">
                            Confidence {Math.round(hypothesis.confidence * 100)}%. Alternative: {hypothesis.alternative}
                          </p>
                          <p className="mt-1 text-xs leading-relaxed text-ink-muted">
                            To test: {hypothesis.disambiguator}
                          </p>
                          <ul className="mt-2 space-y-1">
                            {hypothesis.citations.map((citation) => (
                              <li key={citation.sessionId} className="text-xs text-ink-faint">
                                <Link className="hover:text-accent" href={`/sessions/${citation.sessionId}`}>
                                  {citation.sessionTitle}
                                </Link>
                                {citation.evidenceIds.length > 0 ? ` · ${citation.evidenceIds.join(", ")}` : " · no linked evidence IDs"}
                              </li>
                            ))}
                          </ul>
                          <div className="mt-3 flex flex-wrap gap-2">
                            <form action={reviewAdvancedHypothesisAction}>
                              <input type="hidden" name="hypothesisId" value={hypothesis.id} />
                              <input
                                type="hidden"
                                name="disposition"
                                value={dismissed ? "open" : confirmed ? "open" : "confirmed"}
                              />
                              <button type="submit" className="btn btn-ghost btn-sm">
                                {dismissed || confirmed ? "Reopen for review" : "This fits"}
                              </button>
                            </form>
                            {!dismissed ? (
                              <form action={reviewAdvancedHypothesisAction}>
                                <input type="hidden" name="hypothesisId" value={hypothesis.id} />
                                <input type="hidden" name="disposition" value="dismissed" />
                                <button type="submit" className="btn btn-ghost btn-sm">Dismiss</button>
                              </form>
                            ) : null}
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                ) : null}
              </article>
            ))}
          </div>
        ) : null}
      </section>

      <section data-reveal className="quiet-panel mt-10 p-6">
        <h2 className="serif-title text-xl">Data</h2>
        <p className="mt-2 max-w-2xl text-sm leading-relaxed text-ink-muted">
          Everything lives in plain files under the data directory: session event logs, reports,
          artifacts and learner memory. Export a JSON copy, delete a single session from its page,
          or reset all learner data.
        </p>
        <div className="mt-4 flex flex-wrap items-center gap-3 border-t border-border pt-4">
          <a
            href="/api/export"
            download="alphalearn-export.json"
            className="btn btn-plein btn-md"
          >
            Export all data (JSON)
          </a>
          <form action={resetLearnerAction}>
            <ResetButton />
          </form>
          <span className="text-xs text-ink-faint">
            Reset removes every session, report, artifact and learner memory file.
          </span>
        </div>
      </section>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="mono-label">{label}</dt>
      <dd className="mt-1 font-mono text-xl tabular-nums text-ink">{value}</dd>
    </div>
  );
}

function DismissButton() {
  return (
    <button
      type="submit"
      className="btn btn-ghost btn-sm"
    >
      Dismiss
    </button>
  );
}

function ResetButton() {
  return (
    <button
      type="submit"
      className="btn btn-danger"
    >
      Reset learner data
    </button>
  );
}

/** Minimal markdown rendering for the generated advanced report. */
function Markdown({ markdown }: { markdown: string }) {
  const blocks: ReactNode[] = [];
  const lines = markdown.split("\n");
  let list: string[] = [];
  let paragraph: string[] = [];

  const flushList = () => {
    if (list.length === 0) return;
    blocks.push(
      <ul key={`ul-${blocks.length}`} className="my-2 space-y-1 pl-4 text-xs leading-relaxed text-ink-muted">
        {list.map((entry, index) => (
          <li key={index} className="list-disc">
            {entry}
          </li>
        ))}
      </ul>,
    );
    list = [];
  };
  const flushParagraph = () => {
    if (paragraph.length === 0) return;
    blocks.push(
      <p key={`p-${blocks.length}`} className="my-2 text-xs leading-relaxed text-ink-muted">
        {paragraph.join(" ")}
      </p>,
    );
    paragraph = [];
  };

  for (const raw of lines) {
    const line = raw.trimEnd();
    if (line.startsWith("- ")) {
      flushParagraph();
      list.push(line.slice(2));
      continue;
    }
    flushList();
    if (line.startsWith("### ")) {
      flushParagraph();
      blocks.push(
        <h4 key={`h4-${blocks.length}`} className="mt-3 font-medium text-sm text-ink">
          {line.slice(4).replace(/\*\*/g, "")}
        </h4>,
      );
    } else if (line.startsWith("## ")) {
      flushParagraph();
      blocks.push(
        <h3 key={`h3-${blocks.length}`} className="mt-4 mono-label">
          {line.slice(3)}
        </h3>,
      );
    } else if (line.startsWith("# ")) {
      flushParagraph();
      continue;
    } else if (line.trim() === "") {
      flushParagraph();
    } else {
      paragraph.push(line.replace(/\*\*/g, ""));
    }
  }
  flushList();
  flushParagraph();
  return <>{blocks}</>;
}
