import {
  type AssessmentItem,
  type AttemptAnswer,
  type Evidence,
  type FinalReview,
  type Grading,
  type LearningPath,
  type Profile,
  type Scope,
  type SessionEvent,
  type SessionManifest,
} from "@/lib/domain/schemas";
import { evaluateFinal, requiredNodes } from "@/lib/final/rules";
import { readFinal } from "@/lib/final/state";
import { latestPath } from "@/lib/path/state";

export interface ReportItem {
  itemId: string;
  prompt: string;
  type: AssessmentItem["type"];
  capability: AssessmentItem["capability"];
  tier: number;
  status: Grading["status"] | "unrecorded";
  misconception: string | null;
}

export interface ReportNode {
  nodeId: string;
  label: string;
  kind: string;
  targetTier: number;
  atTarget: boolean;
  applied: boolean;
  held: boolean;
  misconceptions: string[];
  items: ReportItem[];
}

export interface ProfileShift {
  conceptId: string;
  label: string;
  capability: string;
  beforeStatus: string | null;
  beforeConfidence: number | null;
  afterStatus: string;
  afterConfidence: number;
  direction: "up" | "down" | "same";
}

export interface ReportUncertainty {
  summary: string;
  kind: string;
  confidence: number;
  disambiguator: string;
}

export interface ReportModel {
  session: SessionManifest;
  scope: Scope | null;
  path: LearningPath | null;
  review: FinalReview | null;
  passed: boolean;
  completedAt: string | null;
  before: Profile | null;
  after: Profile | null;
  shifts: ProfileShift[];
  nodes: ReportNode[];
  uncertainties: ReportUncertainty[];
  unknowns: string[];
  evidence: Evidence[];
  generatedAt: string;
}

const STATUS_RANK: Record<string, number> = {
  unknown: 0,
  gap: 1,
  conflict: 2,
  fragile: 3,
  likely: 4,
  held: 5,
};

function conceptKey(conceptId: string, capability: string): string {
  return `${conceptId}::${capability}`;
}

export function profileShifts(
  before: Profile | null,
  after: Profile | null,
  labels: Map<string, string>,
): ProfileShift[] {
  if (!after) return [];
  const previous = new Map(
    (before?.beliefs ?? []).map((belief) => [
      conceptKey(belief.conceptId, belief.capability),
      belief,
    ]),
  );
  return after.beliefs
    .map((belief): ProfileShift => {
      const prior = previous.get(conceptKey(belief.conceptId, belief.capability));
      const beforeRank = prior ? (STATUS_RANK[prior.status] ?? 0) : 0;
      const afterRank = STATUS_RANK[belief.status] ?? 0;
      return {
        conceptId: belief.conceptId,
        label: labels.get(belief.conceptId) ?? "Unlabelled strand",
        capability: belief.capability,
        beforeStatus: prior?.status ?? null,
        beforeConfidence: prior?.confidence ?? null,
        afterStatus: belief.status,
        afterConfidence: belief.confidence,
        direction: afterRank > beforeRank ? "up" : afterRank < beforeRank ? "down" : "same",
      };
    })
    .sort((a, b) => {
      const order = { up: 0, down: 1, same: 2 };
      return order[a.direction] - order[b.direction] || a.label.localeCompare(b.label);
    });
}

function mistakeFor(item: AssessmentItem, answer: AttemptAnswer): string | null {
  if (answer.kind !== "mcq") return null;
  return item.options.find((option) => option.id === answer.optionId)?.misconception ?? null;
}

/** Assemble the before/after report from the append-only record. */
export function buildReport(
  session: SessionManifest,
  events: SessionEvent[],
  now: string,
): ReportModel {
  const scopeEvent = [...events].reverse().find((event) => event.type === "scope.accepted");
  const scope = scopeEvent?.type === "scope.accepted" ? scopeEvent.payload.scope : null;
  const path = latestPath(events);
  const profiles = events
    .filter((event) => event.type === "profile.generated")
    .map((event) => event.payload.profile);
  const before = profiles[0] ?? null;
  const after = profiles.at(-1) ?? null;
  const labels = new Map((scope?.strands ?? []).map((strand) => [`cpt_${strand.id}`, strand.label]));

  const record = readFinal(events);
  const review = record.review;
  const attempts = record.attempts;
  const evaluation = path ? evaluateFinal(path, attempts) : null;

  const nodes: ReportNode[] = (path ? requiredNodes(path) : []).map((node) => {
    const outcome = evaluation?.outcomes.find((entry) => entry.nodeId === node.id);
    const relevant = attempts.filter((entry) => entry.item.conceptIds.includes(node.conceptId));
    return {
      nodeId: node.id,
      label: node.label,
      kind: node.kind,
      targetTier: node.targetTier,
      atTarget: outcome?.atTarget ?? false,
      applied: outcome?.applied ?? false,
      held: outcome?.passed ?? false,
      misconceptions: outcome?.misconceptions ?? [],
      items: relevant.map((entry) => ({
        itemId: entry.item.id,
        prompt: entry.item.prompt,
        type: entry.item.type,
        capability: entry.item.capability,
        tier: entry.item.tier,
        status: entry.grading?.status ?? "unrecorded",
        misconception: entry.grading?.status === "correct" ? null : mistakeFor(entry.item, entry.answer),
      })),
    };
  });

  const completedAt =
    [...events].reverse().find((event) => event.type === "final.completed")?.at ?? null;
  const passed =
    [...events].reverse().find((event) => event.type === "final.completed")?.payload.passed ??
    false;

  const uncertainties: ReportUncertainty[] = [...(after?.hypotheses ?? [])]
    .sort((a, b) => b.confidence - a.confidence)
    .slice(0, 4)
    .map((hypothesis) => ({
      summary: hypothesis.summary,
      kind: hypothesis.kind,
      confidence: hypothesis.confidence,
      disambiguator: hypothesis.disambiguator,
    }));

  return {
    session,
    scope,
    path,
    review,
    passed,
    completedAt,
    before,
    after,
    shifts: profileShifts(before, after, labels),
    nodes,
    uncertainties,
    unknowns: after?.unknowns ?? [],
    evidence: events
      .filter((event) => event.type === "evidence.recorded")
      .map((event) => event.payload.evidence),
    generatedAt: now,
  };
}

export function renderReportMarkdown(report: ReportModel): string {
  const lines: string[] = [];
  lines.push(`# ${report.session.title}`);
  lines.push("");
  if (report.scope) lines.push(`Goal: ${report.scope.goal}`);
  lines.push(`Topic: ${report.session.topic}`);
  lines.push(`Outcome: ${report.passed ? "passed the final review" : "final review not passed"}`);
  lines.push(`Generated: ${report.generatedAt}`);
  lines.push("");

  lines.push("## Profile, before and after");
  lines.push("");
  if (report.shifts.length === 0) {
    lines.push("No belief changes were recorded.");
  } else {
    lines.push("| Area | Capability | Before | After |");
    lines.push("| --- | --- | --- | --- |");
    for (const shift of report.shifts) {
      const before = shift.beforeStatus
        ? `${shift.beforeStatus} (${Math.round((shift.beforeConfidence ?? 0) * 100)}%)`
        : "not measured";
      lines.push(
        `| ${shift.label} | ${shift.capability} | ${before} | ${shift.afterStatus} (${Math.round(
          shift.afterConfidence * 100,
        )}%) |`,
      );
    }
  }
  lines.push("");

  lines.push("## Nodes and final evidence");
  lines.push("");
  for (const node of report.nodes) {
    lines.push(`### ${node.label}`);
    lines.push(
      `Target tier ${node.targetTier} · ${node.held ? "held" : "not held"} · target-tier ${
        node.atTarget ? "shown" : "missing"
      } · application ${node.applied ? "shown" : "missing"}`,
    );
    for (const item of node.items) {
      lines.push(
        `- Tier ${item.tier} ${item.capability} (${item.type}): ${item.status}${
          item.misconception ? ` — ${item.misconception}` : ""
        }`,
      );
      lines.push(`  - ${item.prompt.replace(/\s+/g, " ").trim()}`);
    }
    if (node.items.length === 0) lines.push("- No final item was recorded for this node.");
    lines.push("");
  }

  lines.push("## Remaining uncertainty");
  lines.push("");
  if (report.uncertainties.length === 0 && report.unknowns.length === 0) {
    lines.push("No open hypotheses or unprobed areas remain.");
  }
  for (const uncertainty of report.uncertainties) {
    lines.push(
      `- ${uncertainty.summary} (${Math.round(uncertainty.confidence * 100)}%). What would settle it: ${uncertainty.disambiguator}`,
    );
  }
  for (const unknown of report.unknowns) {
    lines.push(`- Unprobed: ${unknown}`);
  }
  lines.push("");

  lines.push("## Evidence on file");
  lines.push("");
  lines.push(`${report.evidence.length} evidence entries, ${report.nodes.length} required nodes.`);
  lines.push("");
  lines.push("## Next");
  lines.push("");
  lines.push("Optional: go deeper, broaden, apply the idea, or start a related goal.");
  lines.push("");
  return lines.join("\n");
}
