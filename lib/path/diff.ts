import type { LearningPath, PathNode } from "@/lib/domain/schemas";

export interface PathChange {
  before: PathNode;
  after: PathNode;
  changes: string[];
}

export interface PathDiff {
  added: PathNode[];
  removed: PathNode[];
  changed: PathChange[];
  unchanged: number;
}

const KIND_LABELS: Record<PathNode["kind"], string> = {
  critical: "critical",
  verify: "verify",
  optional: "optional",
};

/** Compare two revisions by concept, which is the unit a node represents. */
export function diffPaths(previous: LearningPath | null, next: LearningPath): PathDiff {
  if (!previous) {
    return { added: next.nodes, removed: [], changed: [], unchanged: 0 };
  }

  const before = new Map(previous.nodes.map((node) => [node.conceptId, node]));
  const after = new Map(next.nodes.map((node) => [node.conceptId, node]));
  const added: PathNode[] = [];
  const removed: PathNode[] = [];
  const changed: PathChange[] = [];
  let unchanged = 0;

  for (const node of next.nodes) {
    const old = before.get(node.conceptId);
    if (!old) {
      added.push(node);
      continue;
    }
    const changes: string[] = [];
    if (old.kind !== node.kind) {
      changes.push(`marked ${KIND_LABELS[node.kind]} instead of ${KIND_LABELS[old.kind]}`);
    }
    if (old.targetTier !== node.targetTier) {
      changes.push(`target tier ${old.targetTier} → ${node.targetTier}`);
    }
    if (old.status !== node.status) {
      changes.push(`status ${old.status.replaceAll("_", " ")} → ${node.status.replaceAll("_", " ")}`);
    }
    if (changes.length === 0) {
      unchanged += 1;
      continue;
    }
    changed.push({ before: old, after: node, changes });
  }

  for (const node of previous.nodes) {
    if (!after.has(node.conceptId)) removed.push(node);
  }

  return { added, removed, changed, unchanged };
}

export function diffIsEmpty(diff: PathDiff): boolean {
  return diff.added.length === 0 && diff.removed.length === 0 && diff.changed.length === 0;
}
