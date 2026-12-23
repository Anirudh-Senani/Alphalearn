"use client";

import { useActionState } from "react";
import { useFormStatus } from "react-dom";

import {
  startLearningAction,
  type PathActionState,
} from "@/app/sessions/[id]/path-actions";
import type { LearningPath, PathNode } from "@/lib/domain/schemas";
import type { PathDiff } from "@/lib/path/diff";
import { HANDOFF_COPY } from "@/lib/domain/handoff";

const initialState: PathActionState = { status: "idle" };

const KIND_CLASSES: Record<PathNode["kind"], string> = {
  critical: "border-accent/40 bg-accent/10 text-accent",
  verify: "border-warning/40 bg-warning/10 text-warning",
  optional: "border-border bg-background/60 text-ink-faint",
};

const STATUS_LABELS: Record<PathNode["status"], string> = {
  locked: "Locked",
  pending: "To work",
  current: "Current",
  cleared: "Cleared",
  needs_refresh: "Needs refresh",
  skipped_unverified: "Skipped, unverified",
};

export function PathWorkbench({
  sessionId,
  path,
  diff,
  reason,
}: {
  sessionId: string;
  path: LearningPath;
  diff: PathDiff | null;
  reason: string | null;
}) {
  const [state, action] = useActionState(startLearningAction, initialState);
  const labels = new Map(path.nodes.map((node) => [node.id, node.label]));
  const byId = new Map(path.nodes.map((node) => [node.id, node]));
  const ordered = orderNodes(path.nodes);
  const critical = path.nodes.filter((node) => node.kind === "critical").length;
  const showDiff = diff && (diff.added.length > 0 || diff.removed.length > 0 || diff.changed.length > 0);

  return (
    <div className="space-y-6">
      <section className="quiet-panel p-6">
        <div className="flex flex-wrap items-baseline justify-between gap-3">
          <div>
            <p className="mono-label">Learn</p>
            <h2 className="serif-title mt-1.5 text-2xl">{HANDOFF_COPY.route.stage}</h2>
          </div>
          <span className="mono-label text-ink-faint">Revision {path.revision}</span>
        </div>

        <p className="mt-3 max-w-2xl text-[0.9375rem] leading-relaxed text-ink-muted">
          {path.rationale ??
            "The smallest route from the current evidence to the accepted goal."}
        </p>

        <div className="mt-4 flex flex-wrap gap-3 font-mono text-[0.625rem] uppercase tracking-[0.08em] text-ink-faint">
          <span>{path.nodes.length} nodes</span>
          <span>{critical} critical</span>
          <span>{path.nodes.filter((node) => node.status === "cleared").length} already cleared</span>
        </div>

        <ol className="mt-5 space-y-3">
          {ordered.map((node, index) => (
            <li
              key={node.id}
              className="rounded-md border border-border bg-background/40 p-3.5"
            >
              <div className="flex flex-wrap items-start gap-x-3 gap-y-2">
                <span className="mt-0.5 font-mono text-[0.6875rem] text-ink-faint">
                  {String(index + 1).padStart(2, "0")}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm text-ink">{node.label}</span>
                    <span
                      className={`inline-flex items-center rounded-full border px-2 py-0.5 font-mono text-[0.625rem] uppercase tracking-[0.08em] ${KIND_CLASSES[node.kind]}`}
                    >
                      {node.kind}
                    </span>
                    <span className="rounded border border-border px-1.5 py-0.5 font-mono text-[0.625rem] uppercase tracking-[0.08em] text-ink-faint">
                      Tier {node.targetTier}
                    </span>
                    {node.status === "cleared" ? (
                      <span className="rounded-full border border-success/40 bg-success/10 px-2 py-0.5 font-mono text-[0.625rem] uppercase tracking-[0.08em] text-success">
                        Cleared
                      </span>
                    ) : null}
                    {node.activityTypes.length > 0 ? (
                      <span className="font-mono text-[0.625rem] uppercase tracking-[0.08em] text-ink-faint">
                        {node.activityTypes.join(" · ")}
                      </span>
                    ) : null}
                  </div>

                  <p className="mt-1.5 max-w-2xl text-xs leading-relaxed text-ink-muted">
                    {node.reason}
                  </p>

                  {node.requires.length > 0 ? (
                    <p className="mt-1 text-[0.6875rem] leading-relaxed text-ink-faint">
                      After{" "}
                      {node.requires
                        .map((id) => labels.get(id) ?? byId.get(id)?.conceptId ?? id)
                        .join(", ")}
                    </p>
                  ) : null}

                  {node.status === "needs_refresh" || node.status === "skipped_unverified" ? (
                    <p className="mt-1 text-[0.6875rem] text-warning">
                      {STATUS_LABELS[node.status]}
                    </p>
                  ) : null}
                </div>
              </div>
            </li>
          ))}
        </ol>
      </section>

      {showDiff && diff ? (
        <section className="quiet-panel p-6">
          <p className="mono-label">What changed</p>
          <h3 className="serif-title mt-1.5 text-xl">Revision {path.revision - 1} → {path.revision}</h3>
          {reason ? (
            <p className="mt-2 max-w-2xl text-sm leading-relaxed text-ink-muted">{reason}</p>
          ) : null}

          <ul className="mt-4 space-y-2 text-xs leading-relaxed">
            {diff.added.map((node) => (
              <li key={`add-${node.id}`} className="text-success">
                Added <span className="text-ink">{node.label}</span> — {node.reason}
              </li>
            ))}
            {diff.changed.map((change) => (
              <li key={`chg-${change.after.id}`} className="text-ink-muted">
                <span className="text-ink">{change.after.label}</span>: {change.changes.join("; ")}.
                {change.after.reason !== change.before.reason ? ` ${change.after.reason}` : ""}
              </li>
            ))}
            {diff.removed.map((node) => (
              <li key={`rem-${node.id}`} className="text-ink-faint">
                Removed <span className="text-ink-muted">{node.label}</span>.
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section className="quiet-panel p-6">
        <p className="mono-label">Next</p>
        <h3 className="serif-title mt-1.5 text-xl">Begin the first node</h3>
        <p className="mt-2 max-w-xl text-sm leading-relaxed text-ink-muted">
          Lessons are untimed. Each one has a short reading with worked equations, an interactive
          artifact, a short decision game and two or three checks. The node clears only when every
          check holds and the game goal is met; a clean sweep raises the challenge on the next
          node.
        </p>
        <form action={action} className="mt-4">
          <input type="hidden" name="sessionId" value={sessionId} />
          <StartButton />
        </form>
        {state.status === "error" ? (
          <p className="mt-3 rounded-md border border-danger/40 bg-danger/10 px-3 py-2 text-xs text-danger">
            {state.message}
          </p>
        ) : null}
      </section>
    </div>
  );
}

/** Topological order, falling back to the proposed order on ties. */
function orderNodes(nodes: PathNode[]): PathNode[] {
  const byId = new Map(nodes.map((node) => [node.id, node]));
  const placed = new Set<string>();
  const ordered: PathNode[] = [];
  const remaining = [...nodes];

  while (remaining.length > 0) {
    const index = remaining.findIndex((node) =>
      node.requires.every((id) => placed.has(id) || !byId.has(id)),
    );
    const next = remaining.splice(index === -1 ? 0 : index, 1)[0]!;
    ordered.push(next);
    placed.add(next.id);
  }
  return ordered;
}

function StartButton() {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      className="btn btn-plein"
    >
      {pending ? "Opening…" : "Start learning"}
    </button>
  );
}
