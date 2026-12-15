import type { AssessmentItem, Scope } from "@/lib/domain/schemas";

/** Everything the client may see during the timed section. Never answer keys. */
export interface DiagnosticItemView {
  id: string;
  prompt: string;
  type: "mcq" | "numeric" | "written";
  tier: number;
  capability: string;
  strandId: string;
  strandLabel: string;
  options: Array<{ id: string; label: string }>;
  wordLimit: number;
  expectedSeconds: number;
}

export function publicItemView(item: AssessmentItem, scope: Scope | null): DiagnosticItemView | null {
  if (item.type !== "mcq" && item.type !== "numeric" && item.type !== "written") return null;
  const strand = scope?.strands.find((entry) => entry.id === item.strandId);
  return {
    id: item.id,
    prompt: item.prompt,
    type: item.type,
    tier: item.tier,
    capability: item.capability,
    strandId: item.strandId,
    strandLabel: strand?.label ?? "Topic",
    options: item.options.map((option) => ({ id: option.id, label: option.label })),
    wordLimit: item.wordLimit ?? 300,
    expectedSeconds: item.expectedSeconds ?? 90,
  };
}
