export interface ReadingSegment {
  text: string;
  highlight: boolean;
}

/**
 * Split prose around the lesson's key terms (case-insensitive, longest first)
 * so the UI can highlight important terms without rendering raw HTML.
 */
export function highlightSegments(text: string, terms: string[]): ReadingSegment[] {
  const cleaned = [...new Set(terms.map((term) => term.trim()).filter((term) => term.length > 0))]
    .sort((a, b) => b.length - a.length);
  if (cleaned.length === 0) return [{ text, highlight: false }];

  const pattern = new RegExp(
    `(${cleaned.map((term) => term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})`,
    "gi",
  );
  const segments: ReadingSegment[] = [];
  let last = 0;
  for (const match of text.matchAll(pattern)) {
    const index = match.index ?? 0;
    if (index > last) {
      segments.push({ text: text.slice(last, index), highlight: false });
    }
    segments.push({ text: match[0], highlight: true });
    last = index + match[0].length;
  }
  if (last < text.length) segments.push({ text: text.slice(last), highlight: false });
  return segments.length > 0 ? segments : [{ text, highlight: false }];
}

/** Route a highlighted term to the matching glossary entry, if one exists. */
export function keyTermFor(
  text: string,
  terms: ReadonlyArray<{ term: string; meaning: string }>,
): { term: string; meaning: string } | null {
  const lower = text.toLowerCase();
  return terms.find((entry) => entry.term.toLowerCase() === lower) ?? null;
}
