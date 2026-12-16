import type { LearningPath, PathNode, PathNodeStatus } from "@/lib/domain/schemas";

/** Point one path revision at a new node status. */
export function withNodeStatus(
  path: LearningPath,
  nodeId: string,
  status: PathNodeStatus,
  now: string,
): LearningPath {
  return {
    ...path,
    revision: path.revision + 1,
    updatedAt: now,
    nodes: path.nodes.map((node) => (node.id === nodeId ? { ...node, status } : node)),
  };
}

/** Append a node and open a new revision. */
export function withAddedNode(path: LearningPath, node: PathNode, now: string): LearningPath {
  return {
    ...path,
    revision: path.revision + 1,
    updatedAt: now,
    nodes: [...path.nodes, node],
  };
}
