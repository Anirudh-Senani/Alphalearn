import type {
  GameModule,
  GameOutcome,
  GameTraceEntry,
} from "@/lib/artifact/game-spec";

export type GameInsightKind =
  | "clean"
  | "single_violation"
  | "multiple_violations"
  | "no_signal";

export interface InsightKnowledgeRef {
  id: string;
  statement: string;
  source?: string;
}

export interface GameInsightPattern extends InsightKnowledgeRef {
  kind: "follow" | "violate";
  count: number;
}

export interface GameInsight {
  kind: GameInsightKind;
  outcome: GameOutcome;
  summary: string;
  /** The rule the deterministic template names first, if any. */
  pattern: GameInsightPattern | null;
  /** Other rules named beside the primary pattern (at most one more). */
  alternatives: GameInsightPattern[];
  /** Deterministic choices offered to a conditional model call later. */
  candidates: InsightKnowledgeRef[];
  /**
   * True when the deterministic summary is ambiguous: several top rules are
   * tied, or a loss carries no knowledge tag. The UI may ask a model to pick
   * among `candidates` only; it is never allowed to invent a new pattern.
   */
  ambiguous: boolean;
  question: string | null;
  decisiveTurn: number | null;
  chosen: { turn: number; id: string; label: string } | null;
  counterfactual: {
    turn: number;
    actionId: string;
    label: string;
    statement: string;
  } | null;
  strongMove: {
    turn: number;
    id: string;
    label: string;
    tags: string[];
    kind: "follow" | "violate" | null;
    fromReference: boolean;
  } | null;
}

export interface DeriveInsightInput {
  module: Pick<GameModule, "knowledge" | "policies" | "copy">;
  trace: GameTraceEntry[];
  outcome: GameOutcome;
  /** Informative only; the same-seed comparison is deterministic. */
  seed?: number;
  /** Verified informed-policy trace for this seed, when the host has it. */
  reference?: GameTraceEntry[] | null;
}

interface ParsedTag {
  id: string;
  kind: "follow" | "violate";
}

const TAG_PATTERN = /^(K[1-9]\d?):(follow|violate)$/;

function parseTag(tag: string): ParsedTag | null {
  const match = TAG_PATTERN.exec(tag.trim());
  if (!match) return null;
  return { id: match[1]!, kind: match[2] as "follow" | "violate" };
}

function kNumber(id: string): number {
  return Number(id.slice(1));
}

function humanize(id: string): string {
  const cleaned = id.replace(/[_-]+/g, " ").trim();
  if (!cleaned) return "that choice";
  return cleaned.charAt(0).toUpperCase() + cleaned.slice(1);
}

function sentence(text: string): string {
  const trimmed = text.trim();
  if (!trimmed) return "";
  return /[.!?]$/.test(trimmed) ? trimmed : `${trimmed}.`;
}

/**
 * Build the deterministic, trace-grounded insight for one game run.
 *
 * The summary names the chosen move, its consequence, the same-seed
 * counterfactual from the informed policy, and the knowledge rule the trace
 * supports. It needs no model call; ambiguous traces are marked with a
 * constrained candidate set for the optional interpretation step.
 */
export function deriveGameInsight(input: DeriveInsightInput): GameInsight {
  const { module, trace, outcome } = input;
  const knowledge = new Map(module.knowledge.map((rule) => [rule.id, rule]));

  const followCounts = new Map<string, number>();
  const violateCounts = new Map<string, number>();
  for (const entry of trace) {
    for (const rawTag of entry.tags) {
      const parsed = parseTag(rawTag);
      if (!parsed) continue;
      const bucket = parsed.kind === "follow" ? followCounts : violateCounts;
      bucket.set(parsed.id, (bucket.get(parsed.id) ?? 0) + 1);
    }
  }

  const toPatterns = (
    counts: Map<string, number>,
    kind: "follow" | "violate",
  ): GameInsightPattern[] =>
    [...counts.entries()]
      .sort((a, b) => b[1] - a[1] || kNumber(a[0]) - kNumber(b[0]))
      .map(([id, count]) => {
        const rule = knowledge.get(id);
        return {
          id,
          statement: rule?.statement ?? "An unnamed rule.",
          ...(rule?.source ? { source: rule.source } : {}),
          kind,
          count,
        };
      });

  const follows = toPatterns(followCounts, "follow");
  const violations = toPatterns(violateCounts, "violate");
  const allRefs = (): InsightKnowledgeRef[] =>
    module.knowledge
      .slice()
      .sort((a, b) => kNumber(a.id) - kNumber(b.id))
      .map((rule) => ({
        id: rule.id,
        statement: rule.statement,
        ...(rule.source ? { source: rule.source } : {}),
      }));

  const reference = input.reference && input.reference.length > 0 ? input.reference : null;
  const informedIds = module.policies.informed;

  let divergenceIndex = -1;
  const maxCompare = Math.max(trace.length, reference ? reference.length : informedIds.length);
  for (let index = 0; index < maxCompare; index += 1) {
    const expected = reference
      ? reference[index]?.id ?? informedIds[index]
      : informedIds[index];
    const actual = trace[index]?.id;
    if (expected !== actual) {
      divergenceIndex = index;
      break;
    }
  }

  const labelFor = (actionId: string, atIndex: number): string => {
    const fromTrace = trace[atIndex]?.id === actionId ? trace[atIndex]?.label : undefined;
    if (fromTrace) return fromTrace;
    const fromReference = reference?.[atIndex]?.id === actionId ? reference[atIndex]?.label : undefined;
    if (fromReference) return fromReference;
    for (const entry of trace) {
      if (entry.id === actionId && entry.label) return entry.label;
    }
    return humanize(actionId);
  };

  let counterfactual: GameInsight["counterfactual"] = null;
  if (divergenceIndex >= 0 && divergenceIndex < maxCompare) {
    const referenceId =
      reference?.[divergenceIndex]?.id ?? informedIds[divergenceIndex] ?? trace[divergenceIndex]?.id;
    if (referenceId && referenceId !== trace[divergenceIndex]?.id) {
      const refLabel = labelFor(referenceId, divergenceIndex);
      const chosenEntry = trace[divergenceIndex];
      const chosenLabel = chosenEntry ? chosenEntry.label || humanize(chosenEntry.id) : null;
      counterfactual = {
        turn: divergenceIndex + 1,
        actionId: referenceId,
        label: refLabel,
        statement: chosenLabel
          ? `On this same seed, the informed line chooses "${refLabel}" at decision ${divergenceIndex + 1} instead of "${chosenLabel}" and meets the goal.`
          : `On this same seed, the informed line continues with "${refLabel}" at decision ${divergenceIndex + 1} and meets the goal.`,
      };
    }
  }

  const decisiveIndex =
    divergenceIndex >= 0 && divergenceIndex < trace.length
      ? divergenceIndex
      : trace.length > 0
        ? trace.length - 1
        : -1;
  const decisiveEntry = decisiveIndex >= 0 ? trace[decisiveIndex]! : null;
  const decisiveTags = decisiveEntry?.tags ?? [];
  const parsedDecisive = decisiveTags.map(parseTag).filter((tag): tag is ParsedTag => tag !== null);
  const decisiveKind = parsedDecisive.some((tag) => tag.kind === "follow")
    ? "follow"
    : parsedDecisive.some((tag) => tag.kind === "violate")
      ? "violate"
      : null;
  const decisiveTurn = decisiveEntry?.turn ?? null;
  const chosen = decisiveEntry
    ? { turn: decisiveEntry.turn, id: decisiveEntry.id, label: decisiveEntry.label || humanize(decisiveEntry.id) }
    : trace.length > 0
      ? {
          turn: trace[trace.length - 1]!.turn,
          id: trace[trace.length - 1]!.id,
          label: trace[trace.length - 1]!.label || humanize(trace[trace.length - 1]!.id),
        }
      : null;

  let strongMove: GameInsight["strongMove"] = null;
  if (divergenceIndex >= 0 && divergenceIndex < maxCompare) {
    const referenceEntry = reference?.[divergenceIndex];
    const referenceId = referenceEntry?.id ?? informedIds[divergenceIndex];
    if (referenceId) {
      const referenceTags = referenceEntry?.tags ?? [];
      const referenceParsed = referenceTags
        .map(parseTag)
        .filter((tag): tag is ParsedTag => tag !== null);
      const referenceKind = referenceParsed.some((tag) => tag.kind === "follow")
        ? "follow"
        : referenceParsed.some((tag) => tag.kind === "violate")
          ? "violate"
          : "follow";
      strongMove = {
        turn: divergenceIndex + 1,
        id: referenceId,
        label: labelFor(referenceId, divergenceIndex),
        tags: referenceTags.slice(),
        kind: referenceKind,
        fromReference: true,
      };
    }
  } else if (decisiveEntry) {
    strongMove = {
      turn: decisiveEntry.turn,
      id: decisiveEntry.id,
      label: decisiveEntry.label || humanize(decisiveEntry.id),
      tags: decisiveTags.slice(),
      kind: decisiveKind,
      fromReference: false,
    };
  }

  const outcomeLine =
    outcome === "won"
      ? `The run met its goal. ${sentence(module.copy.resultWon)}`
      : outcome === "lost"
        ? `The run ended short of its goal. ${sentence(module.copy.resultLost)}`
        : "The run is still in progress.";
  const chosenLine = chosen
    ? `Decision ${chosen.turn} chose "${chosen.label}".`
    : "No decision was recorded.";
  const counterfactualLine = counterfactual ? ` ${counterfactual.statement}` : "";

  let kind: GameInsightKind;
  if (violations.length >= 2) kind = "multiple_violations";
  else if (violations.length === 1) kind = "single_violation";
  else if (outcome === "won" && follows.length > 0) kind = "clean";
  else kind = "no_signal";

  const followStatements = follows
    .slice(0, 2)
    .map((entry) => `${entry.id}: ${sentence(entry.statement)}`)
    .join(" ");

  if (kind === "clean") {
    const primary = follows[0]!;
    const summary =
      `${outcomeLine} ${chosenLine} ` +
      `The trace followed ${followStatements} ` +
      `The same-seed informed line agrees on every decision.`;
    return {
      kind,
      outcome,
      summary: normaliseSummary(summary),
      pattern: primary,
      alternatives: follows.slice(1, 2),
      candidates: allRefs().filter((rule) =>
        follows.some((entry) => entry.id === rule.id),
      ),
      ambiguous: false,
      question: null,
      decisiveTurn,
      chosen,
      counterfactual: null,
      strongMove,
    };
  }

  if (kind === "single_violation") {
    const primary = violations[0]!;
    const summary =
      `${outcomeLine} ${chosenLine}${counterfactualLine} ` +
      `That pattern fits ${primary.id}: ${sentence(primary.statement)}`;
    return {
      kind,
      outcome,
      summary: normaliseSummary(summary),
      pattern: primary,
      alternatives: [],
      candidates: [primary].map(({ id, statement, source }) => ({
        id,
        statement,
        ...(source ? { source } : {}),
      })),
      ambiguous: false,
      question: "Does that pattern fit what happened?",
      decisiveTurn,
      chosen,
      counterfactual,
      strongMove,
    };
  }

  if (kind === "multiple_violations") {
    const named = violations.slice(0, 2);
    const primary = named[0]!;
    const second = named[1]!;
    const tied = primary.count === second.count;
    const summary =
      `${outcomeLine} ${chosenLine}${counterfactualLine} ` +
      `Two patterns appear. ${primary.id}: ${sentence(primary.statement)} ` +
      `${second.id}: ${sentence(second.statement)}`;
    return {
      kind,
      outcome,
      summary: normaliseSummary(summary),
      pattern: primary,
      alternatives: violations.slice(1, 2),
      candidates: named.map(({ id, statement, source }) => ({
        id,
        statement,
        ...(source ? { source } : {}),
      })),
      ambiguous: tied,
      question: "Which of these is closer to what happened?",
      decisiveTurn,
      chosen,
      counterfactual,
      strongMove,
    };
  }

  // No clean or violated rule was tagged. An untagged loss is ambiguous and
  // leaves a constrained candidate list for the optional interpretation step.
  const taggedIds = new Set([...followCounts.keys(), ...violateCounts.keys()]);
  const untaggedCandidates = allRefs().filter((rule) => !taggedIds.has(rule.id));
  const candidates = (untaggedCandidates.length > 0 ? untaggedCandidates : allRefs()).slice(0, 4);
  const ambiguous = outcome === "lost";
  const summary =
    `${outcomeLine} ${chosenLine}${counterfactualLine} ` +
    (followStatements
      ? `The trace followed ${followStatements} `
      : "The trace did not mark a specific rule. ") +
    (outcome === "lost"
      ? "The loss did not tag a violated rule, so the pattern is left open."
      : "");
  return {
    kind,
    outcome,
    summary: normaliseSummary(summary),
    pattern: null,
    alternatives: [],
    candidates,
    ambiguous,
    question: null,
    decisiveTurn,
    chosen,
    counterfactual,
    strongMove,
  };
}

function normaliseSummary(value: string): string {
  return value
    .replace(/\s+/g, " ")
    .replace(/\s+([.,;:])/g, "$1")
    .trim()
    .slice(0, 1200);
}

/**
 * Repair copy tied to the learner's confirmed or corrected reading. It is
 * deterministic and specific to the assumption, never generic praise or shame.
 */
export function insightRepairText(
  response: "confirmed" | "corrected",
  assumption: string,
): string {
  const clean = assumption.replace(/\s+/g, " ").trim().slice(0, 800);
  if (!clean) return "No reading was recorded.";
  return response === "confirmed"
    ? `Repair plan: on the next run, check each decision against this reading before choosing: ${clean}`
    : `Repair plan: target this correction on the next run — ${clean}`;
}
