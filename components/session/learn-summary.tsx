import Link from "next/link";

import type { LearningPath } from "@/lib/domain/schemas";

export function LearnSummary({
  sessionId,
  path,
}: {
  sessionId: string;
  path: LearningPath;
}) {
  const cleared = path.nodes.filter((node) => node.kind !== "optional" && node.status === "cleared");
  const optional = path.nodes.filter((node) => node.kind === "optional");

  return (
    <div className="space-y-6">
      <section className="quiet-panel p-6">
        <p className="mono-label">Phase</p>
        <h2 className="serif-title mt-1.5 text-2xl">Every required node is cleared</h2>
        <p className="mt-3 max-w-2xl text-[0.9375rem] leading-relaxed text-ink-muted">
          The timed review is the last gate. It tests each critical node at its target tier,
          including at least one application or transfer item, with no hints.
        </p>

        <ul className="mt-5 space-y-2">
          {cleared.map((node) => (
            <li
              key={node.id}
              className="flex flex-wrap items-baseline justify-between gap-2 rounded-md border border-border bg-background/40 px-3.5 py-3"
            >
              <span className="text-sm text-ink">{node.label}</span>
              <span className="font-mono text-[0.625rem] uppercase tracking-[0.08em] text-success">
                Cleared · Tier {node.targetTier}
              </span>
            </li>
          ))}
        </ul>

        <p className="mt-5 rounded-md border border-border bg-background/40 px-3 py-2 text-xs leading-relaxed text-ink-faint">
          The timed review is not open yet in this build. Your cleared nodes, evidence and path are
          saved, so the session resumes here.
        </p>

        {optional.length > 0 ? (
          <p className="mt-4 max-w-2xl text-sm leading-relaxed text-ink-muted">
            {optional.length} optional {optional.length === 1 ? "node is" : "nodes are"} held back
            for after the report, when you decide whether to go deeper.
          </p>
        ) : null}

        <Link
          href={`/sessions/${sessionId}`}
          className="mt-5 inline-block text-xs text-ink-faint underline hover:text-ink-muted"
        >
          Reload this session
        </Link>
      </section>
    </div>
  );
}
