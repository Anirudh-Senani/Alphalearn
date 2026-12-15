import { ProviderForm } from "@/components/settings/provider-form";
import { getSecretStore, getSettingsStore } from "@/lib/server/settings";
import { getDataDir } from "@/lib/server/store";
import { providerOverview } from "@/lib/settings/service";

export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  const overview = await providerOverview(getSettingsStore(), await getSecretStore());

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
        <h2 className="serif-title text-xl">Data</h2>
        <p className="mt-2 text-sm leading-relaxed text-ink-muted">
          Sessions, knowledge and learner beliefs are plain files under the data directory. Export
          and reset controls arrive with the memory workbench.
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
