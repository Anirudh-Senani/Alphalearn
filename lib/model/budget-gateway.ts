import {
  estimateCost,
  evaluateBudget,
  type BudgetEvaluation,
  type SpendLedger,
} from "@/lib/model/spend";
import {
  ModelError,
  type JsonRequest,
  type JsonResult,
  type ModelGateway,
  type ModelUsage,
} from "@/lib/model/types";
import type { BudgetSettings } from "@/lib/settings/schema";

export interface BudgetContext {
  sessionId?: string;
  purpose: string;
  budgets: BudgetSettings;
  ledger: SpendLedger;
  isOverridden: () => Promise<boolean>;
}

/**
 * Wraps a gateway so every call is checked against the configured budgets and
 * every priced call is recorded. Cost is taken from the provider when reported,
 * otherwise estimated from configured prices.
 */
export class BudgetedGateway implements ModelGateway {
  constructor(
    private readonly inner: ModelGateway,
    private readonly context: BudgetContext,
  ) {}

  async generateJson<T>(request: JsonRequest<T>): Promise<JsonResult<T>> {
    const evaluation = await this.evaluate();
    if (evaluation.level === "exhausted") {
      const limit = evaluation.limiting;
      throw new ModelError(
        "budget",
        limit
          ? `The ${limit.scope} budget is exhausted ($${limit.spentUsd.toFixed(2)} of $${limit.limitUsd.toFixed(2)}).`
          : "The configured budget is exhausted.",
        { retryable: false, detail: "Override the budget in Settings to continue." },
      );
    }

    const result = await this.inner.generateJson(request);
    await this.record(request.model, result.usage);
    return result;
  }

  async probe(model: string) {
    return this.inner.probe(model);
  }

  private async evaluate(): Promise<BudgetEvaluation> {
    const totals = await this.context.ledger.totals({ sessionId: this.context.sessionId });
    return evaluateBudget(this.context.budgets, totals, {
      overriding: await this.context.isOverridden(),
    });
  }

  private async record(model: string, usage: ModelUsage): Promise<void> {
    const costUsd = estimateCost(usage, this.context.budgets);
    await this.context.ledger.record({
      sessionId: this.context.sessionId,
      model,
      purpose: this.context.purpose,
      inputTokens: usage.inputTokens,
      outputTokens: usage.outputTokens,
      costUsd,
    });
  }
}
