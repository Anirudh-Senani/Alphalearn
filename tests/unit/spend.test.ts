import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { BudgetedGateway } from "@/lib/model/budget-gateway";
import { estimateCost, evaluateBudget, SpendLedger } from "@/lib/model/spend";
import type { JsonRequest, ModelGateway } from "@/lib/model/types";

let root: string;

beforeEach(async () => {
  root = await mkdtemp(path.join(tmpdir(), "alphalearn-spend-"));
});

afterEach(async () => {
  await rm(root, { recursive: true, force: true });
});

describe("estimateCost", () => {
  it("prefers the provider-reported cost", () => {
    expect(estimateCost({ costUsd: 0.42, inputTokens: 1 }, { inputPricePerMillion: 100 })).toBe(0.42);
  });

  it("estimates from prices and tokens", () => {
    const cost = estimateCost(
      { inputTokens: 1_000_000, outputTokens: 500_000 },
      { inputPricePerMillion: 2, outputPricePerMillion: 8 },
    );
    expect(cost).toBe(6);
  });

  it("returns undefined without cost or prices", () => {
    expect(estimateCost({ inputTokens: 1000 }, {})).toBeUndefined();
    expect(estimateCost({}, { inputPricePerMillion: 1 })).toBeUndefined();
  });
});

describe("SpendLedger", () => {
  it("totals session, day and month spend", async () => {
    const now = new Date(2026, 11, 15, 12, 0, 0);
    const ledger = new SpendLedger({ root, now: () => now });

    await ledger.record({ sessionId: "ses_a", model: "m", costUsd: 1, at: "2026-12-15T09:00:00.000Z" });
    await ledger.record({ sessionId: "ses_b", model: "m", costUsd: 2, at: "2026-12-15T10:00:00.000Z" });
    await ledger.record({ sessionId: "ses_a", model: "m", costUsd: 4, at: "2026-12-01T10:00:00.000Z" });
    await ledger.record({ sessionId: "ses_a", model: "m", costUsd: 8, at: "2026-11-30T10:00:00.000Z" });

    const totals = await ledger.totals({ sessionId: "ses_a" });
    expect(totals.monthUsd).toBe(7);
    expect(totals.sessionUsd).toBe(13);
    expect(totals.dayUsd).toBe(3);
  });

  it("counts unpriced calls in the current month", async () => {
    const now = new Date(2026, 11, 15, 12, 0, 0);
    const ledger = new SpendLedger({ root, now: () => now });
    await ledger.record({ model: "m", at: "2026-12-15T09:00:00.000Z" });
    expect((await ledger.totals({})).unpricedCalls).toBe(1);
  });

  it("starts empty", async () => {
    const ledger = new SpendLedger({ root });
    expect(await ledger.read()).toEqual([]);
    expect(await ledger.totals({})).toEqual({
      sessionUsd: 0,
      dayUsd: 0,
      monthUsd: 0,
      unpricedCalls: 0,
    });
  });
});

describe("evaluateBudget", () => {
  const totals = (session: number, day: number, month: number) => ({
    sessionUsd: session,
    dayUsd: day,
    monthUsd: month,
    unpricedCalls: 0,
  });

  it("reports unconfigured budgets", () => {
    const evaluation = evaluateBudget({}, totals(10, 10, 10));
    expect(evaluation.unconfigured).toBe(true);
    expect(evaluation.level).toBe("ok");
  });

  it("warns at eighty percent", () => {
    const evaluation = evaluateBudget({ dailyUsd: 10 }, totals(0, 8, 8));
    expect(evaluation.level).toBe("warning");
    expect(evaluation.limiting?.scope).toBe("day");
  });

  it("is exhausted at the limit", () => {
    const evaluation = evaluateBudget({ dailyUsd: 10 }, totals(0, 10, 10));
    expect(evaluation.level).toBe("exhausted");
  });

  it("continues under an explicit override", () => {
    const evaluation = evaluateBudget({ dailyUsd: 10 }, totals(0, 12, 12), { overriding: true });
    expect(evaluation.level).toBe("warning");
    expect(evaluation.overriding).toBe(true);
  });

  it("reports the most restrictive scope", () => {
    const evaluation = evaluateBudget(
      { perSessionUsd: 1, dailyUsd: 100 },
      totals(0.9, 1, 1),
    );
    expect(evaluation.limiting?.scope).toBe("session");
    expect(evaluation.level).toBe("warning");
  });
});

describe("BudgetedGateway", () => {
  const request: JsonRequest<{ ok: boolean }> = {
    model: "m",
    messages: [],
    schemaName: "x",
    schema: {
      safeParse: () => ({ success: true, data: { ok: true } }),
    } as unknown as JsonRequest<{ ok: boolean }>["schema"],
  };

  function inner(usage = { inputTokens: 1_000_000, outputTokens: 1_000_000 }): ModelGateway {
    return {
      generateJson: async <T>() =>
        ({ value: { ok: true } as T, raw: "{}", usage, model: "m", attempts: 1 }),
      probe: async (model: string) => ({ latencyMs: 1, model }),
    };
  }

  it("records spend after a call", async () => {
    const ledger = new SpendLedger({ root });
    const gateway = new BudgetedGateway(inner(), {
      sessionId: "ses_a",
      purpose: "scope",
      budgets: { inputPricePerMillion: 1, outputPricePerMillion: 2 },
      ledger,
      isOverridden: async () => false,
    });

    await gateway.generateJson(request);
    const entries = await ledger.read();
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({ sessionId: "ses_a", purpose: "scope", costUsd: 3 });
  });

  it("refuses to call when the budget is exhausted", async () => {
    const ledger = new SpendLedger({ root });
    await ledger.record({ model: "m", costUsd: 5 });
    const gateway = new BudgetedGateway(inner(), {
      sessionId: "ses_a",
      purpose: "scope",
      budgets: { dailyUsd: 5 },
      ledger,
      isOverridden: async () => false,
    });

    await expect(gateway.generateJson(request)).rejects.toMatchObject({ kind: "budget" });
    expect(await ledger.read()).toHaveLength(1);
  });

  it("allows a call under an override", async () => {
    const ledger = new SpendLedger({ root });
    await ledger.record({ model: "m", costUsd: 5 });
    const gateway = new BudgetedGateway(inner(), {
      sessionId: "ses_a",
      purpose: "scope",
      budgets: { dailyUsd: 5 },
      ledger,
      isOverridden: async () => true,
    });

    await expect(gateway.generateJson(request)).resolves.toBeDefined();
  });
});
