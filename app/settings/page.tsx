import { overrideBudgetAction } from "@/app/settings/actions";
import { ProviderForm } from "@/components/settings/provider-form";
import { budgetStatus } from "@/lib/server/budget";
import { getSecretStore, getSettingsStore } from "@/lib/server/settings";
import { getDataDir } from "@/lib/server/store";
import { providerOverview } from "@/lib/settings/service";

export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  const overview = await providerOverview(getSettingsStore(), await getSecretStore());
  const budget = await budgetStatus();

  return (
    <div className="mx-auto w-full max-w-3xl px-6 py-10 sm:px-10">
      <header className="border-b border-border pb-5">
        <p className="mono-label">Settings</p>
        <h1 className="serif-title mt-2 text-4xl">Local configuration</h1>
        <p className="mt-3 max-w-xl text-sm leading-relaxed text-ink-muted">
          AlphaLearn speaks the OpenAI-compatible API, so any compatible gateway works. The key is
          stored server-side and never enters session files, events or browser storage.
        </p>
      </header>

      <section className="mt-8">
        <div className="flex items-baseline justify-between gap-4">
          <h2 className="serif-title text-xl">Model provider</h2>
          <span className={`mono-label ${overview.configured ? "text-success" : "text-warning"}`}>
            {overview.configured ? "Configured" : "Not configured"}
          </span>
        </div>
        <ProviderForm
          settings={overview.settings}
          maskedKey={overview.maskedKey}
          hasKey={overview.hasKey}
          backend={overview.backend}
        />
      </section>

      <section className="quiet-panel mt-6 p-6">
        <div className="flex flex-wrap items-baseline justify-between gap-3">
          <h2 className="serif-title text-xl">Spend</h2>
          <span
            className={`mono-label ${
              budget.evaluation.level === "exhausted"
                ? "text-danger"
                : budget.evaluation.level === "warning"
                  ? "text-warning"
                  : "text-ink-faint"
            }`}
          >
            {budget.evaluation.unconfigured
              ? "No limits"
              : budget.evaluation.level === "exhausted"
                ? "Paused"
                : budget.evaluation.level === "warning"
                  ? budget.evaluation.overriding
                    ? "Overridden"
                    : "Near limit"
                  : "Within budget"}
          </span>
        </div>
        <dl className="mt-4 grid gap-3 text-xs sm:grid-cols-3">
          <div>
            <dt className="mono-label">Today</dt>
            <dd className="mt-1 text-ink-muted">${budget.totals.dayUsd.toFixed(2)}</dd>
          </div>
          <div>
            <dt className="mono-label">This month</dt>
            <dd className="mt-1 text-ink-muted">${budget.totals.monthUsd.toFixed(2)}</dd>
          </div>
          <div>
            <dt className="mono-label">Unpriced calls</dt>
            <dd className="mt-1 text-ink-muted">{budget.totals.unpricedCalls}</dd>
          </div>
        </dl>
        {budget.evaluation.limiting ? (
          <p className="mt-3 text-xs leading-relaxed text-ink-faint">
            {budget.evaluation.limiting.scope} limit ${budget.evaluation.limiting.limitUsd.toFixed(2)} ·{" "}
            ${budget.evaluation.limiting.spentUsd.toFixed(2)} used
            {budget.evaluation.overriding && budget.overrideUntil
              ? ` · override until ${new Date(budget.overrideUntil).toLocaleTimeString()}`
              : ""}
          </p>
        ) : null}
        {budget.evaluation.unpricedCalls > 0 ? (
          <p className="mt-2 text-xs leading-relaxed text-ink-faint">
            Some calls did not report cost. Add per-million-token prices above to include them.
          </p>
        ) : null}
        {budget.evaluation.level === "exhausted" ? (
          <form action={overrideBudgetAction} className="mt-3">
            <button
              type="submit"
              className="rounded-md border border-warning/50 px-2.5 py-1.5 text-xs text-warning hover:bg-warning/10"
            >
              Override for one hour
            </button>
          </form>
        ) : null}
      </section>

      <section className="quiet-panel mt-6 p-6">
        <h2 className="serif-title text-xl">Data</h2>
        <p className="mt-2 text-sm leading-relaxed text-ink-muted">
          Sessions, knowledge and learner beliefs are plain files under the data directory. Export,
          pattern dismissal and reset controls live in{" "}
          <a href="/memory" className="text-accent underline-offset-2 hover:underline">
            Memory
          </a>.
        </p>
        <p className="mt-3 break-all font-mono text-xs text-ink-faint">{getDataDir()}</p>
        <dl className="mt-4 grid gap-3 text-xs sm:grid-cols-3">
          <div>
            <dt className="mono-label">Secret storage</dt>
            <dd className="mt-1 text-ink-muted">
              {overview.backend === "macos-keychain" ? "macOS Keychain" : "Restricted file"}
            </dd>
          </div>
          <div>
            <dt className="mono-label">Key</dt>
            <dd className="mt-1 text-ink-muted">{overview.maskedKey ?? "none stored"}</dd>
          </div>
          <div>
            <dt className="mono-label">Settings file</dt>
            <dd className="mt-1 break-all font-mono text-ink-faint">settings.json</dd>
          </div>
        </dl>
      </section>
    </div>
  );
}
