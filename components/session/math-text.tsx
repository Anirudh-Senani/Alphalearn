import katex from "katex";
import type { ReactNode } from "react";

import { hasExplicitMarkup, tokenizeInline } from "@/lib/lesson/math";
import { highlightSegments, keyTermFor } from "@/lib/lesson/reading";

interface KeyTerm {
  term: string;
  meaning: string;
}

const KATEX_OPTIONS = {
  throwOnError: true,
  strict: false as const,
  trust: false,
  output: "htmlAndMathml" as const,
};

function renderMath(value: string, display: boolean): string | null {
  try {
    return katex.renderToString(value, { ...KATEX_OPTIONS, displayMode: display });
  } catch {
    return null;
  }
}

export function InlineMath({ latex, fallback }: { latex?: string; fallback: string }) {
  if (latex && latex.trim().length > 0) {
    const html = renderMath(latex, false);
    if (html) {
      return <span className="math-inline" dangerouslySetInnerHTML={{ __html: html }} />;
    }
  }
  return <>{fallback}</>;
}

function MathNode({ value, display }: { value: string; display: boolean }) {
  const html = renderMath(value, display);
  if (!html) {
    return (
      <code className="inline-code" title="This formula could not be rendered">
        {display ? `$$${value}$$` : `$${value}$`}
      </code>
    );
  }
  return (
    <span
      className={display ? "math-display" : "math-inline"}
      // KaTeX output is generated from model-authored TeX with trust disabled;
      // it contains no links, scripts or external references.
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}

function CodeNode({ value, terms }: { value: string; terms: KeyTerm[] }) {
  const entry = keyTermFor(value, terms);
  return (
    <mark className="term-mark" title={entry?.meaning}>
      {value}
    </mark>
  );
}

function plainSegments(text: string, terms: KeyTerm[]): ReactNode[] {
  return highlightSegments(
    text,
    terms.map((entry) => entry.term),
  ).map((segment, index) =>
    segment.highlight ? (
      <mark
        key={index}
        className="term-mark"
        title={keyTermFor(segment.text, terms)?.meaning}
      >
        {segment.text}
      </mark>
    ) : (
      <span key={index}>{segment.text}</span>
    ),
  );
}

/**
 * Render lesson prose with `highlighted terms` and $inline math$.
 *
 * When the model used no explicit markup, the older glossary matching still
 * applies so existing stored lessons keep their highlights.
 */
export function MathText({ text, terms = [] }: { text: string; terms?: KeyTerm[] }) {
  if (!hasExplicitMarkup(text)) return <>{plainSegments(text, terms)}</>;

  return (
    <>
      {tokenizeInline(text).map((token, index) => {
        if (token.kind === "text") return <span key={index}>{token.value}</span>;
        if (token.kind === "code") return <CodeNode key={index} value={token.value} terms={terms} />;
        return <MathNode key={index} value={token.value} display={token.display} />;
      })}
    </>
  );
}

/** A display equation: KaTeX when the model supplied TeX, monospace text otherwise. */
export function MathBlock({ latex, fallback }: { latex?: string; fallback: string }) {
  if (latex && latex.trim().length > 0) {
    const html = renderMath(latex, true);
    if (html) {
      return (
        <div
          className="math-block"
          dangerouslySetInnerHTML={{ __html: html }}
        />
      );
    }
  }
  return <p className="equation-expression">{fallback}</p>;
}
