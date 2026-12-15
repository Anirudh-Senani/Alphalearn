import "server-only";

import { readFile } from "node:fs/promises";
import path from "node:path";

import { z } from "zod";

import { BudgetedGateway } from "@/lib/model/budget-gateway";
import { evaluateBudget, SpendLedger, type BudgetEvaluation, type BudgetTotals } from "@/lib/model/spend";
import type { ModelGateway } from "@/lib/model/types";
import { getSecretStore, getSettingsStore } from "@/lib/server/settings";
import { getDataDir } from "@/lib/server/store";
import { buildGateway } from "@/lib/settings/service";
import { atomicWrite, isMissing } from "@/lib/store/files";
import { withLock } from "@/lib/store/lock";

const OverrideFileSchema = z.object({
  overrideUntil: z.iso.datetime().optional(),
});

const globalForBudget = globalThis as unknown as { __alphalearnLedger?: SpendLedger };

export function getSpendLedger(): SpendLedger {
  if (!globalForBudget.__alphalearnLedger) {
    globalForBudget.__alphalearnLedger = new SpendLedger({ root: getDataDir() });
  }
  return globalForBudget.__alphalearnLedger;
}

function overridePath(): string {
  return path.join(getDataDir(), "budget.json");
}

export async function budgetOverrideUntil(): Promise<string | null> {
  try {
    const raw = await readFile(overridePath(), "utf8");
    const parsed = OverrideFileSchema.parse(JSON.parse(raw));
    if (!parsed.overrideUntil) return null;
    return new Date(parsed.overrideUntil).getTime() > Date.now() ? parsed.overrideUntil : null;
  } catch (error) {
    if (isMissing(error)) return null;
    return null;
  }
}

export async function isBudgetOverridden(): Promise<boolean> {
  return (await budgetOverrideUntil()) !== null;
}

export async function overrideBudget(minutes = 60): Promise<string> {
  const until = new Date(Date.now() + minutes * 60_000).toISOString();
  await withLock(overridePath(), async () => {
    await atomicWrite(overridePath(), `${JSON.stringify({ overrideUntil: until }, null, 2)}\n`);
  });
  return until;
}

export async function clearBudgetOverride(): Promise<void> {
  await withLock(overridePath(), async () => {
    await atomicWrite(overridePath(), "{}\n");
  });
}

export interface BudgetStatus {
  totals: BudgetTotals;
  evaluation: BudgetEvaluation;
  overrideUntil: string | null;
}

export async function budgetStatus(sessionId?: string): Promise<BudgetStatus> {
  const settings = await getSettingsStore().read();
  const totals = await getSpendLedger().totals({ sessionId });
  const overrideUntil = await budgetOverrideUntil();
  return {
    totals,
    evaluation: evaluateBudget(settings.budgets, totals, { overriding: overrideUntil !== null }),
    overrideUntil,
  };
}

/** A gateway scoped to one session and purpose, with budget checks applied. */
export async function budgetedGateway(sessionId: string, purpose: string): Promise<ModelGateway> {
  const settings = await getSettingsStore().read();
  const inner = await buildGateway(getSettingsStore(), await getSecretStore());
  return new BudgetedGateway(inner, {
    sessionId,
    purpose,
    budgets: settings.budgets,
    ledger: getSpendLedger(),
    isOverridden: isBudgetOverridden,
  });
}
