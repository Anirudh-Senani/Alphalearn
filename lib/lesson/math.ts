export type InlineToken =
  | { kind: "text"; value: string }
  | { kind: "code"; value: string }
  | { kind: "math"; value: string; display: boolean };

/**
 * Split lesson prose into plain text, `highlighted terms` and $inline math$.
 *
 * The model writes these markers directly; the host never renders raw HTML.
 * An unterminated marker falls back to literal text so a bad lesson still reads.
 */
export function tokenizeInline(text: string): InlineToken[] {
  const tokens: InlineToken[] = [];
  let buffer = "";
  let index = 0;

  const flush = () => {
    if (buffer.length > 0) {
      tokens.push({ kind: "text", value: buffer });
      buffer = "";
    }
  };

  while (index < text.length) {
    const char = text[index]!;

    if (char === "\\" && text[index + 1] === "$") {
      buffer += "$";
      index += 2;
      continue;
    }

    if (char === "`") {
      const close = text.indexOf("`", index + 1);
      if (close > index + 1) {
        flush();
        tokens.push({ kind: "code", value: text.slice(index + 1, close) });
        index = close + 1;
        continue;
      }
    }

    if (char === "$") {
      const display = text[index + 1] === "$";
      const opener = display ? 2 : 1;
      const delimiter = display ? "$$" : "$";
      const close = findClosing(text, index + opener, delimiter);
      if (close > index + opener) {
        flush();
        tokens.push({
          kind: "math",
          value: text.slice(index + opener, close).trim(),
          display,
        });
        index = close + delimiter.length;
        continue;
      }
    }

    buffer += char;
    index += 1;
  }

  flush();
  return tokens;
}

function findClosing(text: string, from: number, delimiter: string): number {
  let index = from;
  while (index < text.length) {
    if (text[index] === "\\") {
      index += 2;
      continue;
    }
    if (text.startsWith(delimiter, index)) return index;
    index += 1;
  }
  return -1;
}

/** True when the model used explicit markup, so automatic term matching stays off. */
export function hasExplicitMarkup(text: string): boolean {
  return /`|\$/.test(text);
}
