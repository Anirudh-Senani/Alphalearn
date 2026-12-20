import type { LessonReading } from "@/lib/domain/schemas";
import { highlightSegments, keyTermFor } from "@/lib/lesson/reading";

/** Render prose with highlighted key terms plus worked equations and a glossary. */
export function LessonReadingContent({ reading }: { reading: LessonReading }) {
  const terms = reading.keyTerms ?? [];
  const termLabels = terms.map((entry) => entry.term);
  const equations = reading.equations ?? [];

  return (
    <div className="mt-3 max-w-2xl space-y-3 text-[0.9375rem] leading-relaxed text-ink-muted">
      {reading.paragraphs.map((paragraph, index) => (
        <p key={index}>
          {highlightSegments(paragraph, termLabels).map((segment, segmentIndex) =>
            segment.highlight ? (
              <mark
                key={segmentIndex}
                className="term-mark"
                title={keyTermFor(segment.text, terms)?.meaning}
              >
                {segment.text}
              </mark>
            ) : (
              <span key={segmentIndex}>{segment.text}</span>
            ),
          )}
        </p>
      ))}

      {equations.length > 0 ? (
        <div className="space-y-3 pt-1">
          {equations.map((equation, index) => (
            <figure key={`${equation.title}:${index}`} className="equation-card">
              <figcaption className="flex flex-wrap items-baseline justify-between gap-2">
                <span className="mono-label">Worked equation</span>
                <span className="font-mono text-[0.6875rem] uppercase tracking-[0.08em] text-ink-faint">
                  {equation.title}
                </span>
              </figcaption>
              <p className="equation-expression">{equation.expression}</p>
              <ol className="mt-3 space-y-2 border-t border-border pt-3">
                {equation.steps.map((step, stepIndex) => (
                  <li key={stepIndex} className="flex gap-3">
                    <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-accent/30 bg-accent/10 font-mono text-[0.625rem] text-accent">
                      {stepIndex + 1}
                    </span>
                    <span className="min-w-0">
                      <code className="block break-words font-mono text-[0.8125rem] text-ink">
                        {step.expression}
                      </code>
                      <span className="mt-0.5 block text-xs leading-relaxed text-ink-faint">
                        {step.note}
                      </span>
                    </span>
                  </li>
                ))}
              </ol>
              {equation.variables.length > 0 ? (
                <dl className="mt-3 flex flex-wrap gap-2 border-t border-border pt-3">
                  {equation.variables.map((variable) => (
                    <div
                      key={`${variable.symbol}:${variable.meaning}`}
                      className="rounded-md border border-border bg-background/40 px-2.5 py-1.5"
                    >
                      <dt className="inline font-mono text-[0.75rem] text-accent">
                        {variable.symbol}
                      </dt>
                      <dd className="ml-1.5 inline text-xs text-ink-muted">{variable.meaning}</dd>
                    </div>
                  ))}
                </dl>
              ) : null}
            </figure>
          ))}
        </div>
      ) : null}

      {reading.keyPoints.length > 0 ? (
        <ul className="mt-4 max-w-2xl space-y-1.5 border-t border-border pt-4 text-sm leading-relaxed text-ink-muted">
          {reading.keyPoints.map((point, index) => (
            <li key={index} className="flex gap-2">
              <span className="mt-2 h-1 w-1 shrink-0 rounded-full bg-accent" aria-hidden="true" />
              <span>
                {highlightSegments(point, termLabels).map((segment, segmentIndex) =>
                  segment.highlight ? (
                    <mark
                      key={segmentIndex}
                      className="term-mark"
                      title={keyTermFor(segment.text, terms)?.meaning}
                    >
                      {segment.text}
                    </mark>
                  ) : (
                    <span key={segmentIndex}>{segment.text}</span>
                  ),
                )}
              </span>
            </li>
          ))}
        </ul>
      ) : null}

      {terms.length > 0 ? (
        <div className="mt-4 border-t border-border pt-4">
          <p className="mono-label">Terms to keep</p>
          <dl className="mt-2 grid gap-2 sm:grid-cols-2">
            {terms.map((entry) => (
              <div key={entry.term} className="rounded-md border border-border/70 bg-background/30 px-3 py-2">
                <dt className="text-xs font-medium text-accent">{entry.term}</dt>
                <dd className="mt-0.5 text-xs leading-relaxed text-ink-faint">{entry.meaning}</dd>
              </div>
            ))}
          </dl>
        </div>
      ) : null}
    </div>
  );
}
