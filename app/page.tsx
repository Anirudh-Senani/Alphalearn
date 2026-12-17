import Link from "next/link";

import { StartSessionForm } from "@/components/home/start-session-form";
import { PHASE_LABELS, phaseProgress } from "@/lib/domain/phases";
import type { SessionManifest } from "@/lib/domain/schemas";
import { sessionStatusLabel } from "@/lib/format/session";
import { relativeTime, shortDate } from "@/lib/format/time";
import {
  isReviewDue,
  isSkipReviewOverdue,
  needsWarmUp,
  skipReviewState,
  type SkipReviewState,
} from "@/lib/review/schedule";
import { getSessionStore } from "@/lib/server/store";

export const dynamic = "force-dynamic";

export default async function Home() {
  const store = getSessionStore();
  const sessions = await store.listSessions();
  const active = sessions.filter((session) => session.status === "active");
  const completed = sessions.filter((session) => session.status === "complete");
  const current = active[0];
  const warmUps = active.filter((session) => needsWarmUp(session.lastActivityAt));
  const reviewsDue = completed.filter((session) => isReviewDue(session.updatedAt));
  const overdueReviews: { session: SessionManifest; skip: SkipReviewState }[] = [];
  for (const session of active) {
    const skip = skipReviewState(await store.readEvents(session.id));
    if (isSkipReviewOverdue(skip)) overdueReviews.push({ session, skip: skip! });
  }
  const overdueIds = new Set(overdueReviews.map((entry) => entry.session.id));

  return (
    <div className="mx-auto w-full max-w-5xl px-6 py-10 sm:px-10">
      <header className="flex flex-wrap items-baseline justify-between gap-3 border-b border-border pb-5">
        <div className="flex items-baseline gap-3">
          <span className="mono-label">Home</span>
          <span className="text-xs text-ink-faint">
            {shortDate(new Date().toISOString())}
          </span>
        </div>
        <span className="mono-label">
          {active.length} open · {completed.length} completed
        </span>
      </header>

      {reviewsDue.length > 0 ? (
        <section data-reveal className="mt-8 rounded-xl border border-warning/40 bg-warning/5 p-5">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="mono-label text-warning">Reviews due</h2>
            <span className="font-mono text-[0.6875rem] text-ink-faint">
              7 days after completion
            </span>
          </div>
          <ul className="mt-2 divide-y divide-border/70">
            {reviewsDue.map((session) => (
              <li key={session.id}>
                <Link
                  href={`/sessions/${session.id}/review`}
                  className="flex items-baseline justify-between gap-4 py-2 text-sm text-ink transition-colors hover:text-accent"
                >
                  <span className="min-w-0 truncate">{session.title}</span>
                  <span className="shrink-0 font-mono text-[0.6875rem] text-ink-faint">
                    completed {relativeTime(session.updatedAt)}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {overdueReviews.length > 0 ? (
        <section data-reveal className="mt-8 rounded-xl border border-danger/40 bg-danger/5 p-5">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="mono-label text-danger">Overdue review</h2>
            <span className="font-mono text-[0.6875rem] text-ink-faint">
              skipped diagnostic · due within 72 hours
            </span>
          </div>
          <ul className="mt-2 divide-y divide-border/70">
            {overdueReviews.map(({ session, skip }) => (
              <li key={session.id}>
                <Link
                  href={`/sessions/${session.id}`}
                  className="flex items-baseline justify-between gap-4 py-2 text-sm text-ink transition-colors hover:text-accent"
                >
                  <span className="min-w-0 truncate">{session.title}</span>
                  <span className="shrink-0 font-mono text-[0.6875rem] text-ink-faint">
                    overdue since {shortDate(skip.dueAt)}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {warmUps.length > 0 ? (
        <section data-reveal className="mt-8 rounded-xl border border-accent/30 bg-accent/5 p-5">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="mono-label text-accent">Resume with warm-up</h2>
            <span className="font-mono text-[0.6875rem] text-ink-faint">
              idle 24 hours or more
            </span>
          </div>
          <ul className="mt-2 divide-y divide-border/70">
            {warmUps.map((session) => (
              <li key={session.id}>
                <Link
                  href={`/sessions/${session.id}`}
                  className="flex items-baseline justify-between gap-4 py-2 text-sm text-ink transition-colors hover:text-accent"
                >
                  <span className="min-w-0 truncate">{session.title}</span>
                  <span className="shrink-0 font-mono text-[0.6875rem] text-ink-faint">
                    last active {relativeTime(session.lastActivityAt)}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {current ? (
        <ContinueCard session={current} />
      ) : (
        <section data-reveal-group className="py-14 sm:py-20">
          <p className="mono-label mb-5">Start here</p>
          <h1 className="t-hero max-w-4xl">What do you want to be able to do?</h1>
          <p className="mt-6 max-w-xl text-base leading-relaxed text-ink-muted sm:text-lg">
            Name a topic. AlphaLearn diagnoses where you actually are, shows its working
            theory, and lets you correct it before the path changes.
          </p>
        </section>
      )}

      <section id="start" className={current ? "mt-12" : "mt-2"}>
        <div className="mb-3 flex items-baseline justify-between">
          <h2 className="mono-label">{current ? "New topic" : "Set the topic"}</h2>
          <span className="text-xs text-ink-faint">One learner, local files</span>
        </div>
        <StartSessionForm />
      </section>

      {sessions.length > 0 ? (
        <section className="mt-12">
          <div className="mb-3 flex items-baseline justify-between">
            <h2 className="mono-label">All sessions</h2>
            <span className="text-xs text-ink-faint">{sessions.length} saved locally</span>
          </div>
          <ul className="divide-y divide-border border-y border-border">
            {sessions.map((session) => (
              <li key={session.id} data-reveal>
                <Link
                  href={`/sessions/${session.id}`}
                  className="flex items-baseline justify-between gap-4 py-3 transition-colors hover:text-accent"
                >
                  <span className="min-w-0">
                    <span className="block truncate text-sm text-ink">{session.title}</span>
                    <span className="mt-0.5 block text-xs text-ink-faint">
                      {sessionStatusLabel(session)} ·{" "}
                      {session.status === "complete" ? 100 : phaseProgress(session.phase)}%
                      {reviewsDue.some((due) => due.id === session.id)
                        ? " · review due"
                        : overdueIds.has(session.id)
                          ? " · overdue review"
                          : ""}
                    </span>
                  </span>
                  <span className="shrink-0 font-mono text-[0.6875rem] text-ink-faint">
                    {relativeTime(session.updatedAt)}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}

function ContinueCard({ session }: { session: SessionManifest }) {
  const progress = phaseProgress(session.phase);
  const warmUp = needsWarmUp(session.lastActivityAt);
  return (
    <section data-reveal className="mt-10">
      <div className="flex items-baseline justify-between">
        <h2 className="mono-label">Continue</h2>
        <span className="font-mono text-[0.6875rem] text-ink-faint">{relativeTime(session.updatedAt)}</span>
      </div>
      <Link
        href={`/sessions/${session.id}`}
        className="quiet-panel mt-3 flex flex-wrap items-end justify-between gap-6 p-6 transition-colors hover:border-accent/40"
      >
        <div className="min-w-0">
          <p className="text-xs uppercase tracking-wider text-ink-faint">
            {warmUp ? "Resume with warm-up" : PHASE_LABELS[session.phase]}
          </p>
          <h1 className="serif-title mt-1.5 truncate text-2xl sm:text-3xl">{session.title}</h1>
          <p className="mt-2 max-w-xl text-sm leading-relaxed text-ink-muted">
            {session.goal ?? "Goal agreed during scope."}
          </p>
        </div>
        <div className="flex items-center gap-4">
          <div className="text-right">
            <span className="font-mono text-2xl text-ink">{progress}%</span>
            <span className="mono-label mt-1 block">path</span>
          </div>
          <span aria-hidden className="text-2xl text-accent">
            →
          </span>
        </div>
      </Link>
    </section>
  );
}

