import { createHash } from "node:crypto";

import {
  deriveMemory,
  isMemorySession,
  sessionMemoryData,
  type MemorySession,
} from "@/lib/memory/derive";
import type { AdvancedHypothesis } from "@/lib/memory/schemas";

export interface AdvancedInput {
  sessions: MemorySession[];
  completedSessions: number;
  conceptHistories: number;
  threshold: { sessions: number; conceptHistories: number };
  generatedAt: string;
}

export interface AdvancedReport {
  markdown: string;
  hypotheses: AdvancedHypothesis[];
}

const STATUS_RANK: Record<string, number> = {
  unknown: 0,
  gap: 1,
  conflict: 2,
  fragile: 3,
  likely: 4,
  held: 5,
};

const WEAK = new Set(["gap", "fragile", "conflict"]);
type AdvancedCandidate = Omit<AdvancedHypothesis, "id">;

/**
 * Build a deterministic cross-session analysis. Every hypothesis cites the
 * session evidence behind it and names an alternative and a disambiguator.
 */
export function buildAdvancedAnalysis(input: AdvancedInput): AdvancedReport {
  const memory = input.sessions.filter((entry) => isMemorySession(entry.manifest));

  const groups = new Map<
    string,
    Array<{
      sessionId: string;
      sessionTitle: string;
      label: string;
      capability: string;
      status: string;
      confidence: number;
      updatedAt: string;
      evidenceIds: string[];
    }>
  >();

  const evidenceOwner = new Map<string, string>();
  for (const entry of memory) {
    const data = sessionMemoryData(entry);
    for (const evidence of data.evidence) evidenceOwner.set(evidence.id, entry.manifest.id);
    if (!data.profile) continue;
    for (const belief of data.profile.beliefs) {
      const key = `${belief.conceptId}::${belief.capability}`;
      const list = groups.get(key) ?? [];
      list.push({
        sessionId: entry.manifest.id,
        sessionTitle: entry.manifest.title,
        label: data.labels.get(belief.conceptId) ?? belief.conceptId,
        capability: belief.capability,
        status: belief.status,
        confidence: belief.confidence,
        updatedAt: belief.updatedAt,
        evidenceIds: belief.evidenceIds,
      });
      groups.set(key, list);
    }
  }

  const hypotheses: AdvancedCandidate[] = [];

  for (const observations of groups.values()) {
    const sorted = [...observations].sort((a, b) => a.updatedAt.localeCompare(b.updatedAt));
    const sessions = [...new Map(sorted.map((entry) => [entry.sessionId, entry])).values()];
    if (sessions.length < 2) continue;

    const first = sorted[0]!;
    const last = sorted[sorted.length - 1]!;
    const citations = sessions
      .map((entry) => ({
        sessionId: entry.sessionId,
        sessionTitle: entry.sessionTitle,
        evidenceIds: [...new Set(entry.evidenceIds)].sort(),
      }))
      .filter((citation) => citation.evidenceIds.length > 0);
    if (citations.length === 0) continue;

    const weakSessions = sessions.filter((entry) => WEAK.has(entry.status));
    const delta = Number((last.confidence - first.confidence).toFixed(2));
    const rankGain = (STATUS_RANK[last.status] ?? 0) - (STATUS_RANK[first.status] ?? 0);

    if (last.status === "held" || last.status === "likely") {
      const improved = weakSessions.length > 0 && (rankGain >= 2 || delta >= 0.15);
      if (improved) {
        hypotheses.push({
          summary: `"${last.label}" (${last.capability}) appears to have consolidated: ${first.status} at ${Math.round(
            first.confidence * 100,
          )}% at first became ${last.status} at ${Math.round(last.confidence * 100)}% across ${sessions.length} sessions.`,
          confidence: round2(
            Math.min(0.82, 0.46 + 0.06 * sessions.length + Math.max(0, delta) * 0.4),
          ),
          alternative:
            "Later sessions may have asked easier forms of the same idea rather than showing stable retention.",
          disambiguator:
            "A delayed transfer item at the target tier in a new context, at least a day later.",
          citations,
        });
      }
    }

    if (weakSessions.length >= 2 && WEAK.has(last.status)) {
      hypotheses.push({
        summary: `"${last.label}" may still be fragile in ${last.capability}: ${weakSessions.length} of ${sessions.length} sessions showed a gap, fragile or conflicting belief.`,
        confidence: round2(
          Math.min(0.84, 0.46 + 0.07 * weakSessions.length + 0.04 * sessions.length),
        ),
        alternative:
          "The concept may be known in a different representation, or the weak status may come from one misleading item.",
        disambiguator:
          "Two fresh items on different cases, one familiar and one transferred, then explain the choice.",
        citations,
      });
    }
  }

  // Restate recurring misconceptions as hypotheses with the sessions that
  // produced the cited evidence.
  const derived = deriveMemory(memory, input.generatedAt);
  const titles = new Map(memory.map((entry) => [entry.manifest.id, entry.manifest.title]));
  for (const pattern of derived.patterns) {
    if (pattern.kind !== "recurring_misconception") continue;
    const citations = pattern.sessionIds
      .map((sessionId) => ({
        sessionId,
        sessionTitle: titles.get(sessionId) ?? "Untitled session",
        evidenceIds: pattern.evidenceIds.filter((id) => evidenceOwner.get(id) === sessionId),
      }))
      .filter((citation) => citation.evidenceIds.length > 0);
    if (citations.length < 2) continue;
    hypotheses.push({
      summary: `${pattern.summary} It may reflect a stable misconception rather than a slip.`,
      confidence: pattern.confidence,
      alternative: "The same plausible wording in the items may be drawing the same cautious answer.",
      disambiguator:
        "Two fresh items whose distractors state the idea in different words, with a short written explanation alongside.",
      citations,
    });
  }

  const unique = dedupe(hypotheses)
    .sort((a, b) => b.confidence - a.confidence)
    .slice(0, 6)
    .map((hypothesis) => ({
      ...hypothesis,
      id: hypothesisId(hypothesis),
    }));

  return {
    hypotheses: unique,
    markdown: renderAdvancedMarkdown(input, unique),
  };
}

function renderAdvancedMarkdown(input: AdvancedInput, hypotheses: AdvancedHypothesis[]): string {
  const lines: string[] = [
    "# Advanced analysis",
    "",
    `Generated: ${input.generatedAt}`,
    `Threshold: ${input.completedSessions} / ${input.threshold.sessions} completed sessions · ${input.conceptHistories} / ${input.threshold.conceptHistories} concept histories`,
    "",
    "These are evidence-cited hypotheses, not facts. Nothing here changes a learning path unless you confirm it.",
    "",
  ];

  if (hypotheses.length === 0) {
    lines.push("No cross-session hypothesis cleared the threshold yet.", "");
    return lines.join("\n");
  }

  lines.push("## Hypotheses", "");
  hypotheses.forEach((hypothesis, index) => {
    lines.push(
      `### ${index + 1}. ${hypothesis.summary}`,
      `Id: \`${hypothesis.id}\``,
      `Confidence: ${hypothesis.confidence.toFixed(2)}`,
      `Alternative: ${hypothesis.alternative}`,
      `To test: ${hypothesis.disambiguator}`,
      "Evidence:",
    );
    for (const citation of hypothesis.citations) {
      lines.push(
        `- session \`${citation.sessionId}\` "${citation.sessionTitle}": ${citation.evidenceIds
          .map((id) => `\`${id}\``)
          .join(", ")}`,
      );
    }
    lines.push("");
  });

  return lines.join("\n");
}

function dedupe(hypotheses: AdvancedCandidate[]): AdvancedCandidate[] {
  const seen = new Set<string>();
  return hypotheses.filter((hypothesis) => {
    if (seen.has(hypothesis.summary)) return false;
    seen.add(hypothesis.summary);
    return true;
  });
}

function hypothesisId(hypothesis: AdvancedCandidate): string {
  const canonical = JSON.stringify({
    summary: hypothesis.summary,
    citations: hypothesis.citations.map((citation) => ({
      sessionId: citation.sessionId,
      evidenceIds: [...citation.evidenceIds].sort(),
    })),
  });
  return `hyp_${createHash("sha256").update(canonical).digest("hex").slice(0, 16)}`;
}

function round2(value: number): number {
  return Number(value.toFixed(2));
}
