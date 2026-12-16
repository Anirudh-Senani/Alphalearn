import type { SessionEvent } from "@/lib/domain/schemas";

export const QUEST_KINDS = ["deeper", "broader", "applied"] as const;
export type QuestKind = (typeof QUEST_KINDS)[number];

export interface QuestRecord {
  kind: QuestKind;
  nodeId: string;
}

/** Side quests in the order they were started. */
export function readQuests(events: SessionEvent[]): QuestRecord[] {
  return events
    .filter((event) => event.type === "explore.quest")
    .map((event) => ({ kind: event.payload.kind, nodeId: event.payload.nodeId }));
}

export const QUEST_LABELS: Record<QuestKind, string> = {
  deeper: "Deeper",
  broader: "Broader",
  applied: "Applied",
};
