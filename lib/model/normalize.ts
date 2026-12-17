/**
 * Plain normalisers for model-authored JSON.
 *
 * Providers differ in how literally they follow JSON Schema: they return nulls
 * for absent optional fields, numeric strings, or casing drift. Schemas stay
 * pure Zod (so they convert to JSON Schema for the provider); these helpers
 * clean the common drift before validation.
 */

export function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

/** Trim a required text value; non-strings pass through for Zod to reject. */
export function textValue(value: unknown): unknown {
  return typeof value === "string" ? value.trim() : value;
}

/** Treat null, missing or blank text as an absent optional value. */
export function optionalTextValue(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  return trimmed === "" ? undefined : trimmed;
}

/** Accept a number or numeric string; null/blank stays undefined. */
export function numberValue(value: unknown): unknown {
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (trimmed === "") return undefined;
    const parsed = Number(trimmed);
    return Number.isFinite(parsed) ? parsed : value;
  }
  if (value === null) return undefined;
  return value;
}

/** Lower-case and underscore-normalise an enum-like string. */
export function enumValue(
  value: unknown,
  aliases: Record<string, string> = {},
): unknown {
  if (typeof value !== "string") return value;
  const normalized = value.trim().toLowerCase().replace(/[\s-]+/g, "_");
  return aliases[normalized] ?? normalized;
}

/** Accept bare strand numbers ("1", "strand_1", "strand-1") as `strand_1`. */
export function strandIdValue(value: unknown): unknown {
  if (typeof value === "number" && Number.isFinite(value)) return `strand_${Math.trunc(value)}`;
  if (typeof value === "string") {
    const trimmed = value.trim();
    const numbered = /^(?:strand[_-]?)?(\d+)$/i.exec(trimmed);
    if (numbered) return `strand_${numbered[1]}`;
    return trimmed;
  }
  return value;
}

/** Normalise an optional string array, dropping nulls and blanks. */
export function stringList(value: unknown): unknown {
  if (value === null || value === undefined) return [];
  if (!Array.isArray(value)) return value;
  return value
    .filter((entry) => entry !== null && entry !== undefined)
    .map((entry) => (typeof entry === "string" ? entry.trim() : entry))
    .filter((entry) => entry !== "");
}

/** Normalise an array of objects while dropping null entries. */
export function objectList(
  value: unknown,
  normalize: (item: Record<string, unknown>) => unknown,
  allowNull = true,
): unknown {
  if (allowNull && (value === null || value === undefined)) return [];
  if (!Array.isArray(value)) return value;
  return value
    .filter((entry) => entry !== null && entry !== undefined)
    .map((entry) => (isRecord(entry) ? normalize(entry) : entry));
}

/** Drop null-valued keys inside objects, preserving array elements. */
export function stripNullObjectKeys(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(stripNullObjectKeys);
  if (isRecord(value)) {
    const out: Record<string, unknown> = {};
    for (const [key, entry] of Object.entries(value)) {
      if (entry === null) continue;
      out[key] = stripNullObjectKeys(entry);
    }
    return out;
  }
  return value;
}
