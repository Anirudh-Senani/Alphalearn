import { getDataDir } from "@/lib/server/store";

export const dynamic = "force-dynamic";

export default function SettingsPage() {
  return (
    <div className="mx-auto w-full max-w-3xl px-6 py-10 sm:px-10">
      <header className="border-b border-border pb-5">
        <p className="mono-label">Settings</p>
        <h1 className="serif-title mt-2 text-4xl">Local configuration</h1>
        <p className="mt-3 max-w-xl text-sm leading-relaxed text-ink-muted">
          Provider credentials, models and budgets arrive with the model gateway. Secrets are
          stored server-side and never enter session files or browser storage.
        </p>
      </header>

      <section className="quiet-panel mt-8 p-6">
        <div className="flex items-baseline justify-between gap-4">
          <h2 className="serif-title text-xl">Model provider</h2>
          <span className="mono-label text-warning">Not configured</span>
        </div>
        <p className="mt-2 text-sm leading-relaxed text-ink-muted">
          AlphaLearn speaks the OpenAI-compatible API. Add a base URL, key and model IDs once the
          gateway lands; the connection test will not persist a failing key.
        </p>
        <dl className="mt-4 grid gap-3 text-xs sm:grid-cols-3">
          <Field label="Base URL" value="—" />
          <Field label="Authoring model" value="—" />
          <Field label="Vision model" value="optional" />
        </dl>
      </section>

      <section className="quiet-panel mt-4 p-6">
        <h2 className="serif-title text-xl">Data</h2>
        <p className="mt-2 text-sm leading-relaxed text-ink-muted">
          Sessions, knowledge and learner beliefs are plain files. Export and reset controls arrive
          with the memory workbench.
        </p>
        <p className="mt-3 break-all font-mono text-xs text-ink-faint">{getDataDir()}</p>
      </section>
    </div>
  );
}

function Field({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="mono-label">{label}</dt>
      <dd className="mt-1 font-mono text-ink-faint">{value}</dd>
    </div>
  );
}
