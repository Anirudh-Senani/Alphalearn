import type { SourceRef } from "@/lib/activity/schemas";
import type {
  LessonPackage,
  PathNode,
  Scope,
  SessionManifest,
} from "@/lib/domain/schemas";

export interface OpportunityCostEntry {
  topic: string;
  conceptId: string;
  conceptLabel: string;
  relationship: string;
  sourceRefs: SourceRef[];
}

function normalize(value: string): string {
  return value
    .toLowerCase()
    .replace(/[’']/g, "'")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function hasOpportunitySignal(text: string): boolean {
  const normalized = normalize(text);
  if (!normalized) return false;
  if (normalized.includes("opportunity cost")) return true;
  if (normalized.includes("opportunity") && normalized.includes("cost")) return true;
  if (normalized.includes("next best alternative")) return true;
  if (normalized.includes("best alternative")) return true;
  if (normalized.includes("forgone") || normalized.includes("forgone value")) return true;
  if (normalized.includes("given up") && normalized.includes("value")) return true;
  if (normalized.includes("explicit cost") || normalized.includes("implicit cost")) return true;
  return false;
}

function lessonCorpus(lesson: LessonPackage): string {
  const reading = lesson.reading;
  return [
    reading.title,
    ...reading.paragraphs,
    ...reading.keyPoints,
    ...reading.keyTerms.flatMap((term) => [term.term, term.meaning]),
    ...reading.equations.flatMap((equation) => [
      equation.title,
      equation.expression,
      ...equation.steps.map((step) => step.note),
      ...equation.variables.map((variable) => `${variable.symbol} ${variable.meaning}`),
    ]),
    ...lesson.checks.flatMap((check) => [
      check.item.prompt,
      ...check.item.options.map((option) => option.label),
    ]),
    lesson.repair,
  ].join("\n");
}

/**
 * Deterministic entry condition for the integrated compare/mark repair slice.
 *
 * The accepted scope must concern opportunity cost, and the active lesson
 * node's own lesson model must name the same relationship. An unrelated node
 * in the same session never receives the metaphor, and a wrong answer alone
 * never infers that this interaction is required.
 */
export function opportunityCostEntryForNode(input: {
  session: Pick<SessionManifest, "topic">;
  scope: Scope | null;
  node: PathNode;
  lesson: LessonPackage | null;
}): OpportunityCostEntry | null {
  const { session, scope, node, lesson } = input;
  if (!scope || scope.verdict !== "accepted") return null;
  if (!lesson) return null;
  if (node.kind === "optional") return null;
  if (lesson.checks.length === 0) return null;

  const strand = scope.strands.find((entry) => `cpt_${entry.id}` === node.conceptId);
  if (!strand) return null;

  const scopeCorpus = [
    session.topic,
    scope.goal,
    ...scope.strands.flatMap((entry) => [entry.label, entry.description ?? ""]),
  ].join("\n");
  if (!hasOpportunitySignal(scopeCorpus)) return null;

  const nodeCorpus = [
    node.label,
    strand.label,
    strand.description ?? "",
    lessonCorpus(lesson),
  ].join("\n");
  if (!hasOpportunitySignal(nodeCorpus)) return null;

  const sourceRefs: SourceRef[] = [
    { kind: "concept", id: node.conceptId },
    { kind: "lesson", id: lesson.nodeId },
    { kind: "scope", id: `scope:${strand.id}` },
  ];
  const topic = [session.topic.trim(), scope.goal.trim()].filter(Boolean).join(" · ").slice(0, 500);
  return {
    topic: topic || "opportunity cost",
    conceptId: node.conceptId,
    conceptLabel: node.label.slice(0, 240),
    relationship:
      "Opportunity cost points to the value of the best option left behind, not the option chosen.",
    sourceRefs,
  };
}
