import { randomUUID } from "node:crypto";

export type IdPrefix =
  | "ses"
  | "evt"
  | "cpt"
  | "edg"
  | "evd"
  | "blf"
  | "hyp"
  | "att"
  | "itm"
  | "bp"
  | "nod"
  | "asm"
  | "art"
  | "src";

/** A prefixed identifier. The suffix is a v4 UUID, which satisfies the domain regex. */
export function newId(prefix: IdPrefix): string {
  return `${prefix}_${randomUUID()}`;
}

export function isId(prefix: IdPrefix, value: unknown): value is string {
  return (
    typeof value === "string" &&
    value.length > prefix.length + 1 &&
    value.startsWith(`${prefix}_`) &&
    /^[a-zA-Z0-9_-]+$/.test(value.slice(prefix.length + 1))
  );
}
