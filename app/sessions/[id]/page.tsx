import Link from "next/link";
import { notFound } from "next/navigation";

import { archiveSessionAction, deleteSessionAction } from "@/app/actions";
import { PhaseRail } from "@/components/session/phase-rail";
import { ScopeWorkbench } from "@/components/session/scope-workbench";
import { PHASE_DESCRIPTIONS, PHASE_LABELS, nextPhases } from "@/lib/domain/phases";
import type { Scope } from "@/lib/domain/schemas";
import { getSecretStore, getSettingsStore } from "@/lib/server/settings";
import { getSessionStore } from "@/lib/server/store";
import { providerOverview } from "@/lib/settings/service";

export const dynamic = "force-dynamic";

export default async function SessionPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const store = getSessionStore();
  const session = await store.getSession(id).catch(() => null);
  if (!session) notFound();

  const events = await store.readEvents(session.id);
  const upcoming = nextPhases(session.phase);

  const latestProposal = findLatestProposal(events);
  const providerReady =
    session.phase === "scope"
      ? (await providerOverview(getSettingsStore(), await getSecretStore())).configured
      : false;

  return (
    <div className="mx-auto w-full max-w-5xl px-6 py-10 sm:px-10">
      <header className="border-b border-border pb-5">
        <div className="flex items-baseline justify-between gap-4">
          <Link href="/" className="mono-label hover:text-ink">
            ← Home
          </Link>
          <span className="mono-label">{session.status === "complete" ? "Completed" : "Open"}</span>
        </div>
        <h1 className="serif-title mt-4 text-4xl leading-tight">{session.title}</h1>
        <p className="mt-2 max-w-2xl text-sm leading-relaxed text-ink-muted">
          {session.topic}
          {session.goal ? ` · ${session.goal}` : ""}
        </p>
        <div className="mt-5">
          <PhaseRail phase={session.phase} />
        </div>
      </header>

      <div className="mt-8 grid gap-6 lg:grid-cols-[minmax(0,1fr)_18rem]">
        {session.phase === "scope" ? (
          <ScopeWorkbench
            key={latestProposal?.eventId ?? "empty"}
            sessionId={session.id}
            draft={latestProposal?.scope ?? null}
            providerReady={providerReady}
          />
        ) : (
        <section className="quiet-panel p-6">
          <p className="mono-label">Phase</p>
          <h2 className="serif-title mt-1.5 text-2xl">{PHASE_LABELS[session.phase]}</h2>
          <p className="mt-3 max-w-xl text-[0.9375rem] leading-relaxed text-ink-muted">
            {PHASE_DESCRIPTIONS[session.phase]}
          </p>

          <div className="mt-6 border-t border-border pt-5">
            <p className="mono-label">Next</p>
            {upcoming.length > 0 ? (
              <ul className="mt-2 space-y-1.5">
                {upcoming.map((phase) => (
                  <li key={phase} className="text-sm text-ink-muted">
                    <span className="font-mono text-[0.6875rem] uppercase tracking-[0.1em] text-ink-faint">
                      {PHASE_LABELS[phase]}
                    </span>{" "}
                    — {PHASE_DESCRIPTIONS[phase]}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-2 text-sm text-ink-muted">This session is closed.</p>
            )}
            <p className="mt-4 text-xs leading-relaxed text-ink-faint">
              The scope workbench lands in the next build step. Transitions are already enforced by
              the host; the model can only propose them.
            </p>
          </div>
        </section>
        )}

        <aside className="space-y-4">
          <div className="quiet-panel p-4">
            <p className="mono-label">Session</p>
            <dl className="mt-2 space-y-2 text-xs">
              <Meta label="Id" value={session.id} mono />
              <Meta label="Memory" value={session.memoryPolicy.mode === "carry" ? "Carry" : "Fresh"} />
              <Meta label="Events" value={String(events.length)} />
              <Meta label="Created" value={new Date(session.createdAt).toLocaleString()} />
              <Meta label="Updated" value={new Date(session.updatedAt).toLocaleString()} />
            </dl>
          </div>

          <div className="quiet-panel p-4">
            <p className="mono-label">Housekeeping</p>
            <p className="mt-2 text-xs leading-relaxed text-ink-faint">
              Archiving keeps the record. Deleting removes the session directory from local disk.
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              <form action={archiveSessionAction}>
                <input type="hidden" name="sessionId" value={session.id} />
                <button
                  type="submit"
                  className="rounded-md border border-border px-2.5 py-1.5 text-xs text-ink-muted hover:text-ink"
                >
                  Archive
                </button>
              </form>
              <form action={deleteSessionAction}>
                <input type="hidden" name="sessionId" value={session.id} />
                <button
                  type="submit"
                  className="rounded-md border border-danger/40 px-2.5 py-1.5 text-xs text-danger/90 hover:bg-danger/10"
                >
                  Delete
                </button>
              </form>
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}

function findLatestProposal(
  events: Awaited<ReturnType<ReturnType<typeof getSessionStore>["readEvents"]>>,
): { eventId: string; scope: Scope } | null {
  for (let index = events.length - 1; index >= 0; index--) {
    const event = events[index]!;
    if (event.type === "scope.proposed") {
      return { eventId: event.id, scope: event.payload.scope };
    }
  }
  return null;
}

function Meta({ label, value, mono }: { label: string; value: string; mono?: boolean }) {
  return (
    <div className="flex items-start justify-between gap-3">
      <dt className="shrink-0 text-ink-faint">{label}</dt>
      <dd className={`min-w-0 break-all text-right text-ink-muted ${mono ? "font-mono text-[0.6875rem]" : ""}`}>
        {value}
      </dd>
    </div>
  );
}
