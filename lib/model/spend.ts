import { appendFile, readFile, rm } from "node:fs/promises";
import path from "node:path";

import { z } from "zod";

import type { ModelUsage } from "@/lib/model/types";
import type { BudgetSettings } from "@/lib/settings/schema";
import { ensureDir, isMissing } from "@/lib/store/files";
import { withLock } from "@/lib/store/lock";

export const SpendEntrySchema = z.object({
  version: z.literal(1),
  at: z.iso.datetime(),
  sessionId: z.string().optional(),
  model: z.string(),
  purpose: z.string().max(120).optional(),
  inputTokens: z.number().int().nonnegative().optional(),
  outputTokens: z.number().int().nonnegative().optional(),
  costUsd: z.number().nonnegative().optional(),
});

export type SpendEntry = z.infer<typeof SpendEntrySchema>;

export type BudgetScope = "session" | "day" | "month";

export interface BudgetTotals {
  sessionUsd: number;
  dayUsd: number;
  monthUsd: number;
  /** Calls whose cost could not be determined. */
  unpricedCalls: number;
}

export interface BudgetEvaluation {
  /** No limits configured. */
  unconfigured: boolean;
  level: "ok" | "warning" | "exhausted";
  overriding: boolean;
  limiting?: {
    scope: BudgetScope;
    spentUsd: number;
    limitUsd: number;
    ratio: number;
  };
  unpricedCalls: number;
}

const WARNING_RATIO = 0.8;

export function estimateCost(
  usage: ModelUsage,
  prices: Pick<BudgetSettings, "inputPricePerMillion" | "outputPricePerMillion">,
): number | undefined {
  if (typeof usage.costUsd === "number") return usage.costUsd;
  if (prices.inputPricePerMillion === undefined && prices.outputPricePerMillion === undefined) {
    return undefined;
  }
  if (usage.inputTokens === undefined && usage.outputTokens === undefined) return undefined;

  const input = ((usage.inputTokens ?? 0) / 1_000_000) * (prices.inputPricePerMillion ?? 0);
  const output = ((usage.outputTokens ?? 0) / 1_000_000) * (prices.outputPricePerMillion ?? 0);
  return input + output;
}

/** Append-only spend ledger at `<data>/spend.jsonl`. */
export class SpendLedger {
  readonly filePath: string;
  private readonly now: () => Date;

  constructor(options: { root: string; now?: () => Date }) {
    this.filePath = path.join(path.resolve(options.root), "spend.jsonl");
    this.now = options.now ?? (() => new Date());
  }

  async record(entry: Omit<SpendEntry, "version" | "at"> & { at?: string }): Promise<SpendEntry> {
    const parsed = SpendEntrySchema.parse({
      version: 1,
      at: entry.at ?? this.now().toISOString(),
      ...entry,
    });
    await withLock(this.filePath, async () => {
      await ensureDir(path.dirname(this.filePath));
      await appendFile(this.filePath, `${JSON.stringify(parsed)}\n`, "utf8");
    });
    return parsed;
  }

  async read(): Promise<SpendEntry[]> {
    try {
      const raw = await readFile(this.filePath, "utf8");
      return raw
        .split("\n")
        .filter((line) => line.trim() !== "")
        .map((line) => SpendEntrySchema.parse(JSON.parse(line)));
    } catch (error) {
      if (isMissing(error)) return [];
      throw error;
    }
  }

  async totals(options: { sessionId?: string; now?: Date } = {}): Promise<BudgetTotals> {
    const now = options.now ?? this.now();
    const dayStart = startOfDay(now).getTime();
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1).getTime();
    const entries = await this.read();

    const totals: BudgetTotals = { sessionUsd: 0, dayUsd: 0, monthUsd: 0, unpricedCalls: 0 };
    for (const entry of entries) {
      const at = new Date(entry.at).getTime();
      if (entry.costUsd === undefined) {
        if (at >= monthStart) totals.unpricedCalls++;
        continue;
      }
      if (at >= monthStart) totals.monthUsd += entry.costUsd;
      if (at >= dayStart) totals.dayUsd += entry.costUsd;
      if (options.sessionId && entry.sessionId === options.sessionId) totals.sessionUsd += entry.costUsd;
    }
    return totals;
  }

  async clear(): Promise<void> {
    await rm(this.filePath, { force: true });
  }
}

export function evaluateBudget(
  budgets: BudgetSettings,
  totals: BudgetTotals,
  options: { overriding?: boolean } = {},
): BudgetEvaluation {
  const limits: Array<{ scope: BudgetScope; limit?: number; spent: number }> = [
    { scope: "session", limit: budgets.perSessionUsd, spent: totals.sessionUsd },
    { scope: "day", limit: budgets.dailyUsd, spent: totals.dayUsd },
    { scope: "month", limit: budgets.monthlyUsd, spent: totals.monthUsd },
  ];

  let evaluation: BudgetEvaluation = {
    unconfigured: limits.every((limit) => limit.limit === undefined),
    level: "ok",
    overriding: false,
    unpricedCalls: totals.unpricedCalls,
  };

  for (const { scope, limit, spent } of limits) {
    if (limit === undefined) continue;
    const ratio = spent / limit;
    if (ratio >= 1) {
      const overriding = options.overriding ?? false;
      return {
        ...evaluation,
        level: overriding ? "warning" : "exhausted",
        overriding,
        limiting: { scope, spentUsd: spent, limitUsd: limit, ratio },
      };
    }
    if (ratio >= WARNING_RATIO && evaluation.level === "ok") {
      evaluation = {
        ...evaluation,
        level: "warning",
        limiting: { scope, spentUsd: spent, limitUsd: limit, ratio },
      };
    }
  }

  return evaluation;
}

function startOfDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}
