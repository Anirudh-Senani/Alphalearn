"use client";

import { useActionState } from "react";
import { useFormStatus } from "react-dom";

import {
  continueToExploreAction,
  type ReportActionState,
} from "@/app/sessions/[id]/report-actions";

const initialState: ReportActionState = { status: "idle" };

const DIRECTION_LABELS = {
  up: "Improved",
  down: "Weakened",
  same: "Unchanged",
} as const;

const DIRECTION_CLASSES = {
  up: "border-success/40 bg-success/10 text-success",
  down: "border-warning/40 bg-warning/10 text-warning",
  same: "border-border bg-background/60 text-ink-faint",
} as const;

export interface ReportShiftView {
  conceptId: string;
  label: string;
  capability: string;
  beforeStatus: string | null;
  beforeConfidence: number | null;
  afterStatus: string;
  afterConfidence: number;
  direction: "up" | "down" | "same";
}

export interface ReportNodeView {
  nodeId: string;
  label: string;
  targetTier: number;
  held: boolean;
  atTarget: boolean;
  applied: boolean;
  misconceptions: string[];
  items: Array<{
    itemId: string;
    tier: number;
    capability: string;
    type: string;
    status: string;
    misconception: string | null;
  }>;
}

export interface ReportViewProps {
  sessionId: string;
  title: string;
  goal: string | null;
  passed: boolean;
  completedAt: string | null;
  nodes: ReportNodeView[];
  shifts: ReportShiftView[];
  uncertainties: Array<{ summary: string; confidence: number; disambiguator: string }>;
  unknowns: string[];
  evidenceCount: number;
  reportFile: string;
}

export function ReportSummary(props: ReportViewProps) {
  const [state, action] = useActionState(continueToExploreAction, initialState);
  const held = props.nodes.filter((node) => node.held).length;
  const improved = props.shifts.filter((shift) => shift.direction === "up").length;

  return (
    <div className="space-y-6">
      <section className="quiet-panel p-6">
        <div className="flex flex-wrap items-baseline justify-between gap-3">
          <div>
            <p className="mono-label">Phase</p>
            <h2 className="serif-title mt-1.5 text-2xl">Report</h2>
          </div>
          <span
            className={`inline-flex items-center rounded-full border px-2.5 py-0.5 font-mono text-[0.625rem] uppercase tracking-[0.08em] ${
              props.passed
                ? "border-success/40 bg-success/10 text-success"
                : "border-warning/40 bg-warning/10 text-warning"
            }`}
          >
            {props.passed ? "Final review passed" : "Gaps remain"}
          </span>
        </div>

        <h3 className="mt-4 max-w-2xl text-lg leading-snug text-ink">{props.title}</h3>
        {props.goal ? (
          <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-ink-muted">{props.goal}</p>
        ) : null}

        <dl className="mt-5 grid gap-3 border-t border-border pt-4 text-sm sm:grid-cols-3">
          <div>
            <dt className="mono-label">Nodes held</dt>
            <dd className="mt-1 font-mono text-xl tabular-nums text-ink">
              {held} / {props.nodes.length}
            </dd>
          </div>
          <div>
            <dt className="mono-label">Beliefs improved</dt>
            <dd className="mt-1 font-mono text-xl tabular-nums text-ink">
              {improved} / {props.shifts.length}
            </dd>
          </div>
          <div>
            <dt className="mono-label">Evidence</dt>
            <dd className="mt-1 font-mono text-xl tabular-nums text-ink">{props.evidenceCount}</dd>
          </div>
        </dl>
      </section>

      <section className="quiet-panel p-6">
        <div className="flex flex-wrap items-baseline justify-between gap-3">
          <div>
            <p className="mono-label">Profile</p>
            <h3 className="serif-title mt-1.5 text-xl">Before and after</h3>
          </div>
          <span className="text-xs text-ink-faint">Diagnostic → final review</span>
        </div>

        {props.shifts.length === 0 ? (
          <p className="mt-3 text-sm text-ink-muted">
            No profile shifts were recorded for this session.
          </p>
        ) : (
          <ul className="mt-4 divide-y divide-border/70 border-y border-border">
            {props.shifts.map((shift) => (
              <li key={`${shift.conceptId}:${shift.capability}`} className="py-3">
                <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1.5">
                  <span className="text-sm text-ink">{shift.label}</span>
                  <span className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-[0.625rem] uppercase tracking-[0.08em] text-ink-faint">
                      {shift.capability}
                    </span>
                    <span
                      className={`inline-flex items-center rounded-full border px-2 py-0.5 font-mono text-[0.625rem] uppercase tracking-[0.08em] ${DIRECTION_CLASSES[shift.direction]}`}
                    >
                      {DIRECTION_LABELS[shift.direction]}
                    </span>
                  </span>
                </div>
                <p className="mt-1 font-mono text-xs text-ink-muted">
                  {shift.beforeStatus
                    ? `${shift.beforeStatus} ${Math.round((shift.beforeConfidence ?? 0) * 100)}%`
                    : "not measured"}{" "}
                  → {shift.afterStatus} {Math.round(shift.afterConfidence * 100)}%
                </p>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="quiet-panel p-6">
        <div className="flex flex-wrap items-baseline justify-between gap-3">
          <div>
            <p className="mono-label">Final review</p>
            <h3 className="serif-title mt-1.5 text-xl">Per-node evidence</h3>
          </div>
        </div>

        <ul className="mt-4 space-y-3">
          {props.nodes.map((node) => (
            <li key={node.nodeId} className="rounded-md border border-border bg-background/40 p-4">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <span className="text-sm text-ink">{node.label}</span>
                <span
                  className={`font-mono text-[0.625rem] uppercase tracking-[0.08em] ${
                    node.held ? "text-success" : "text-warning"
                  }`}
                >
                  {node.held ? "Held" : "Not held"} · Tier {node.targetTier}
                </span>
              </div>
              <p className="mt-1.5 text-xs text-ink-faint">
                Target-tier answer {node.atTarget ? "shown" : "missing"} · application{" "}
                {node.applied ? "shown" : "missing"}
              </p>
              <ul className="mt-2 space-y-1 text-xs leading-relaxed text-ink-muted">
                {node.items.map((item) => (
                  <li key={item.itemId}>
                    Tier {item.tier} {item.capability} ({item.type}):{" "}
                    <span
                      className={
                        item.status === "correct"
                          ? "text-success"
                          : item.status === "partial"
                            ? "text-warning"
                            : "text-ink-muted"
                      }
                    >
                      {item.status}
                    </span>
                    {item.misconception ? ` — ${item.misconception}` : ""}
                  </li>
                ))}
                {node.items.length === 0 ? <li>No item was recorded for this node.</li> : null}
                {node.misconceptions.map((misconception) => (
                  <li key={misconception} className="text-warning">
                    Distractor chosen: {misconception}
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ul>
      </section>

      <section className="quiet-panel p-6">
        <p className="mono-label">Uncertainty</p>
        <h3 className="serif-title mt-1.5 text-xl">What is still open</h3>
        {props.uncertainties.length === 0 && props.unknowns.length === 0 ? (
          <p className="mt-3 text-sm leading-relaxed text-ink-muted">
            No open hypotheses or unprobed areas were left on the profile.
          </p>
        ) : (
          <ul className="mt-3 max-w-2xl space-y-2 text-sm leading-relaxed text-ink-muted">
            {props.uncertainties.map((uncertainty) => (
              <li key={uncertainty.summary}>
                {uncertainty.summary}{" "}
                <span className="font-mono text-xs text-ink-faint">
                  {Math.round(uncertainty.confidence * 100)}%
                </span>
                <span className="mt-0.5 block text-xs text-ink-faint">
                  Would be settled by: {uncertainty.disambiguator}
                </span>
              </li>
            ))}
            {props.unknowns.map((unknown) => (
              <li key={unknown} className="text-ink-faint">
                Unprobed: {unknown}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="quiet-panel flex flex-wrap items-center justify-between gap-4 p-6">
        <div className="min-w-0">
          <p className="mono-label">Next</p>
          <p className="mt-1 max-w-xl text-sm leading-relaxed text-ink-muted">
            Choose a side quest: deeper, broader, an applied case, or a related goal. Or close the
            session here.
          </p>
          <p className="mt-2 break-all font-mono text-[0.6875rem] text-ink-faint">{props.reportFile}</p>
        </div>
        <form action={action}>
          <input type="hidden" name="sessionId" value={props.sessionId} />
          <ContinueButton />
        </form>
      </section>

      {state.status === "error" ? (
        <p className="rounded-md border border-danger/40 bg-danger/10 px-3 py-2 text-xs text-danger">
          {state.message}
        </p>
      ) : null}
    </div>
  );
}

function ContinueButton() {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      className="rounded-md border border-accent/50 bg-accent/15 px-4 py-2.5 text-sm font-medium text-accent hover:bg-accent/25 disabled:opacity-60"
    >
      {pending ? "Opening exploration…" : "Choose what comes next"}
    </button>
  );
}
