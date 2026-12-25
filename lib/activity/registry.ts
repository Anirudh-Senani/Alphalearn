import {
  InteractionPatternSchema,
  ActivityRoleSchema,
  type ActivityRole,
  type InteractionPattern,
} from "@/lib/activity/schemas";

export interface ActivityAdapterSpec {
  id: string;
  title: string;
  hostOwner: string;
  roles: readonly ActivityRole[];
  patterns: readonly InteractionPattern[];
  runtime: "host_check" | "module" | "game" | "slice" | "host_form";
  verifier: string;
  /** Explicit migration status for the first-release roster. */
  status: "adapted" | "new_slice" | "host_form";
  notes: string;
}

/**
 * Allow-listed activity adapters. The engine refuses any adapter id that is
 * not in this registry; generated content cannot register new UI or controls.
 */
export const ACTIVITY_ADAPTERS = [
  {
    id: "orientation_probe",
    title: "Untimed orientation probe",
    hostOwner: "lib/server/activity.ts",
    roles: ["orient"],
    patterns: ["choice_predict_reveal"],
    runtime: "host_form",
    verifier: "lib/activity/verify.ts",
    status: "host_form",
    notes: "One topic-relevant choice before the timed diagnostic; provisional presentation evidence only.",
  },
  {
    id: "response_check",
    title: "Response check adapter",
    hostOwner: "lib/server/lesson.ts / lib/server/diagnostic.ts / lib/server/final.ts",
    roles: ["diagnose", "practice", "repair", "transfer"],
    patterns: ["response_check"],
    runtime: "host_check",
    verifier: "lib/activity/verify.ts",
    status: "adapted",
    notes: "Existing mcq/numeric/written/matching checks keep host grading, gates and progression.",
  },
  {
    id: "explain_instrument",
    title: "Explain instrument adapter",
    hostOwner: "lib/server/artifact.ts / lib/artifact/verify.ts",
    roles: ["teach", "practice", "repair", "transfer"],
    patterns: ["causal_manipulation"],
    runtime: "module",
    verifier: "lib/artifact/explain-audit.ts + lib/artifact/verify.ts",
    status: "adapted",
    notes: "Existing verified explain modules map to causal manipulation; host causal probes stay authoritative.",
  },
  {
    id: "decision_game",
    title: "Decision game adapter",
    hostOwner: "lib/server/game.ts / lib/artifact/verify-game.ts",
    roles: ["diagnose", "practice", "transfer"],
    patterns: ["decision_simulation"],
    runtime: "game",
    verifier: "lib/artifact/game-audit.ts + lib/artifact/verify-game.ts",
    status: "adapted",
    notes: "Existing verified games map to decision simulation; blind diagnostic/final play omits feedback.",
  },
  {
    id: "opportunity_cost_marker",
    title: "Opportunity-cost repair slice",
    hostOwner: "components/prototype/opportunity-cost-prototype.tsx",
    roles: ["teach", "repair", "transfer"],
    patterns: ["compare_mark_match", "choice_predict_reveal"],
    runtime: "slice",
    verifier: "lib/activity/opportunity-cost.ts + tests/unit/activity-opportunity-cost.test.ts",
    status: "new_slice",
    notes: "Same-board movable marker with correction, parallel case and accessible equivalent.",
  },
  {
    id: "lesson_extension",
    title: "Optional lesson extension",
    hostOwner: "lib/server/extension.ts",
    roles: ["extend"],
    patterns: ["extension_connection"],
    runtime: "host_form",
    verifier: "lib/activity/extension.ts + lib/activity/verify.ts",
    status: "host_form",
    notes: "Post-lesson optional connection; skip is normal and outside every gate.",
  },
] as const satisfies readonly ActivityAdapterSpec[];

export type ActivityAdapterId = (typeof ACTIVITY_ADAPTERS)[number]["id"];

export const ACTIVITY_ADAPTER_IDS = ACTIVITY_ADAPTERS.map((entry) => entry.id) as string[];

export function resolveActivityAdapter(adapterId: string): ActivityAdapterSpec | null {
  return (ACTIVITY_ADAPTERS as readonly ActivityAdapterSpec[]).find((entry) => entry.id === adapterId) ?? null;
}

export function adapterSupports(adapterId: string, role: string, pattern: string): boolean {
  const adapter = resolveActivityAdapter(adapterId);
  if (!adapter) return false;
  const validRole = ActivityRoleSchema.safeParse(role).success && adapter.roles.includes(role as ActivityRole);
  const validPattern =
    InteractionPatternSchema.safeParse(pattern).success &&
    adapter.patterns.includes(pattern as InteractionPattern);
  return validRole && validPattern;
}

/** Migration status table required by the implementation plan. */
export const ACTIVITY_MIGRATION_STATUS = [
  {
    family: "choice / predict / reveal",
    status: "implemented",
    surface: "orientation_probe + opportunity-cost slice",
    notes: "Orientation is one untimed explicit choice before the diagnostic; stays outside placement.",
  },
  {
    family: "compare / mark / match",
    status: "implemented",
    surface: "opportunity_cost_marker",
    notes: "Same-board marker placement, correction, parallel case and transfer context.",
  },
  {
    family: "causal manipulation",
    status: "adapted",
    surface: "explain_instrument",
    notes: "Existing verified explain modules and causal probes retained unchanged.",
  },
  {
    family: "decision simulation",
    status: "adapted",
    surface: "decision_game",
    notes: "Existing verified games, replay policies and blind diagnostic/final handling retained unchanged.",
  },
  {
    family: "response check (existing modes)",
    status: "adapted",
    surface: "response_check",
    notes: "Existing deterministic checks keep authoritative grading in existing host modules.",
  },
  {
    family: "extension / connection",
    status: "implemented",
    surface: "lesson_extension",
    notes: "Optional post-lesson connection with structured grounded feedback, outside gates.",
  },
] as const;
