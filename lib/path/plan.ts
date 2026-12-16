import type { IdPrefix } from "@/lib/domain/ids";
import {
  LearningPathSchema,
  type AssessmentItem,
  type Belief,
  type LearningPath,
  type PathNode,
  type PathNodeKind,
  type PathNodeStatus,
  type Profile,
  type Scope,
} from "@/lib/domain/schemas";
import type { PlanProposal } from "@/lib/ai/planner";

export class PathError extends Error {
  readonly detail?: string;

  constructor(message: string, detail?: string) {
    super(message);
    this.name = "PathError";
    this.detail = detail;
  }
}

export interface PathMaterializeInput {
  sessionId: string;
  scope: Scope;
  profile: Profile;
  previous: LearningPath | null;
  now: string;
  generateId: (prefix: IdPrefix) => string;
}

const DEFAULT_TARGET_TIER = 3;
const MAX_NODES = 12;

/**
 * Turn a model proposal into a host-owned path.
 *
 * The model chooses emphasis and wording; the host assigns ids, guarantees that
 * every unproven or fragile strand appears, and rejects an unusable graph.
 */
export function materializePath(
  proposal: PlanProposal,
  input: PathMaterializeInput,
): LearningPath {
  const strands = new Map(input.scope.strands.map((strand) => [strand.id, strand]));
  const seen = new Set<string>();
  const candidates: Array<{
    strandId: string;
    kind: PathNodeKind;
    targetTier: number;
    reason: string;
    requires: string[];
    activityTypes: AssessmentItem["type"][];
  }> = [];

  for (const node of proposal.nodes) {
    if (!strands.has(node.strandId)) continue;
    if (seen.has(node.strandId)) continue;
    seen.add(node.strandId);
    candidates.push({
      strandId: node.strandId,
      kind: node.kind,
      targetTier: node.targetTier,
      reason: node.reason.trim(),
      requires: node.requiresStrandIds.filter((id) => strands.has(id)),
      activityTypes: node.activityTypes,
    });
  }

  for (const strand of input.scope.strands) {
    if (seen.has(strand.id)) continue;
    const missing = coverageNode(strand, input.profile);
    if (!missing) continue;
    seen.add(strand.id);
    candidates.push({ ...missing, requires: [], activityTypes: ["mcq", "written"] });
  }

  if (candidates.length === 0) {
    throw new PathError(
      "The planner did not produce a usable path.",
      "Every proposed node named a strand that is not in the accepted scope.",
    );
  }

  const trimmed = candidates.slice(0, MAX_NODES);
  // Scope order is the intended structure of the topic; use it so coverage
  // nodes sit where the learner expects them rather than at the end.
  const scopeOrder = new Map(input.scope.strands.map((strand, index) => [strand.id, index]));
  trimmed.sort(
    (a, b) => (scopeOrder.get(a.strandId) ?? 0) - (scopeOrder.get(b.strandId) ?? 0),
  );
  if (!trimmed.some((candidate) => candidate.kind === "critical")) {
    const weakest = [...trimmed].sort(
      (a, b) => weakness(input.profile, b.strandId) - weakness(input.profile, a.strandId),
    )[0]!;
    weakest.kind = "critical";
    weakest.reason = `${weakest.reason} It is the weakest link to the goal, so the final gate needs it.`;
  }

  const idFor = new Map<string, string>();
  const orderIndex = new Map<string, number>();
  trimmed.forEach((candidate, index) => {
    idFor.set(candidate.strandId, input.generateId("nod"));
    orderIndex.set(candidate.strandId, index);
  });

  const nodes: PathNode[] = trimmed.map((candidate) => {
    const strand = strands.get(candidate.strandId)!;
    const position = orderIndex.get(candidate.strandId)!;
    return {
      id: idFor.get(candidate.strandId)!,
      conceptId: `cpt_${strand.id}`,
      label: strand.label,
      kind: candidate.kind,
      status: statusFor(strand.id, candidate.targetTier, input.profile),
      targetTier: candidate.targetTier,
      reason: candidate.reason.slice(0, 800),
      activityTypes: candidate.activityTypes.slice(0, 4),
      // Only earlier nodes may be prerequisites, which keeps the graph acyclic
      // without having to trust the model's ordering.
      requires: candidate.requires
        .filter((strandId) => (orderIndex.get(strandId) ?? position) < position)
        .map((strandId) => idFor.get(strandId))
        .filter((id): id is string => Boolean(id)),
    };
  });

  return LearningPathSchema.parse({
    version: 1,
    sessionId: input.sessionId,
    revision: (input.previous?.revision ?? 0) + 1,
    createdAt: input.previous?.createdAt ?? input.now,
    updatedAt: input.now,
    nodes,
    rationale: rationaleFor(nodes, input.profile),
  });
}

function coverageNode(
  strand: Scope["strands"][number],
  profile: Profile,
): {
  strandId: string;
  kind: PathNodeKind;
  targetTier: number;
  reason: string;
} | null {
  const beliefs = beliefsFor(profile, strand.id);
  if (beliefs.length === 0) {
    return {
      strandId: strand.id,
      kind: "critical",
      targetTier: DEFAULT_TARGET_TIER,
      reason: `The diagnostic did not probe "${strand.label}", so the path has to establish it before the final review can rely on it.`,
    };
  }
  const worst = worstBelief(beliefs);
  if (worst.status === "held") return null;

  const reason =
    worst.status === "gap"
      ? `Repeated misses on "${strand.label}" left a gap, and the goal depends on it.`
      : worst.status === "conflict"
        ? `Correct and incorrect answers on "${strand.label}" disagree at the same tier, so it needs a probe before anything builds on it.`
        : worst.status === "fragile"
          ? `Success on "${strand.label}" is mixed, so the path rebuilds it before leaning on it.`
          : `"${strand.label}" is still unverified at the depth the goal needs.`;

  return {
    strandId: strand.id,
    kind: "critical",
    targetTier: targetTierFor(worst, DEFAULT_TARGET_TIER),
    reason,
  };
}

function statusFor(strandId: string, targetTier: number, profile: Profile): PathNodeStatus {
  const beliefs = beliefsFor(profile, strandId);
  if (beliefs.length === 0) return "pending";
  const held = beliefs.find((belief) => belief.status === "held");
  if (held && targetTier <= 3) return "cleared";
  return "pending";
}

function beliefsFor(profile: Profile, strandId: string): Belief[] {
  const conceptId = `cpt_${strandId}`;
  return profile.beliefs.filter((belief) => belief.conceptId === conceptId);
}

function worstBelief(beliefs: Belief[]): Belief {
  const order: Belief["status"][] = ["gap", "conflict", "fragile", "unknown", "likely", "held"];
  return [...beliefs].sort(
    (a, b) => order.indexOf(a.status) - order.indexOf(b.status) || a.confidence - b.confidence,
  )[0]!;
}

function targetTierFor(belief: Belief, fallback: number): number {
  if (belief.status === "held") return 4;
  return fallback;
}

function weakness(profile: Profile, strandId: string): number {
  const beliefs = beliefsFor(profile, strandId);
  if (beliefs.length === 0) return 1;
  const scale: Record<Belief["status"], number> = {
    gap: 1,
    conflict: 0.9,
    fragile: 0.7,
    unknown: 0.8,
    likely: 0.3,
    held: 0,
  };
  return Math.max(...beliefs.map((belief) => scale[belief.status]));
}

function rationaleFor(nodes: PathNode[], profile: Profile): string {
  const critical = nodes.filter((node) => node.kind === "critical").length;
  const optional = nodes.filter((node) => node.kind === "optional").length;
  const unknowns = profile.unknowns.length;
  const parts = [
    `${critical} critical ${critical === 1 ? "node" : "nodes"}`,
    optional > 0 ? `${optional} optional` : "",
    unknowns > 0 ? `${unknowns} unprobed ${unknowns === 1 ? "area" : "areas"} recorded` : "",
  ].filter(Boolean);
  return `${parts.join(" · ")}. Each node names the evidence or goal clause that put it here.`;
}
