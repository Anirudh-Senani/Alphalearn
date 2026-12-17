import Link from "next/link";
import { notFound, redirect } from "next/navigation";

import { RefreshSummary } from "@/components/session/refresh-summary";
import { RefreshWorkbench } from "@/components/session/refresh-workbench";
import { ReviewPrompt } from "@/components/session/review-prompt";
import { findAcceptedScope } from "@/lib/domain/scope-events";
import { publicItemView } from "@/lib/diagnostic/view";
import { shortDate } from "@/lib/format/time";
import { reviewDueAt } from "@/lib/review/schedule";
import { loadReview, reviewNodeLabels } from "@/lib/server/review";
import { getSecretStore, getSettingsStore } from "@/lib/server/settings";
import { providerOverview } from "@/lib/settings/service";

export const dynamic = "force-dynamic";

export default async function ReviewPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const view = await loadReview(id);
  if (!view) notFound();
  if (view.session.status !== "complete" || view.session.phase !== "complete") {
    redirect(`/sessions/${id}`);
  }

  const scope = findAcceptedScope(view.events);
  const item =
    view.stage === "quiz" && view.snapshot.currentItem
      ? publicItemView(view.snapshot.currentItem, scope)
      : null;
  const providerConfigured = (
    await providerOverview(getSettingsStore(), await getSecretStore())
  ).configured;

  return (
    <div className="mx-auto w-full max-w-5xl px-6 py-10 sm:px-10">
      <header className="border-b border-border pb-5">
        <div className="flex items-baseline justify-between gap-4">
          <Link href="/" className="mono-label hover:text-ink">
            ← Home
          </Link>
          <span className="mono-label">Completed topic</span>
        </div>
        <h1 className="serif-title mt-4 text-3xl leading-tight sm:text-4xl">{view.session.title}</h1>
        <p className="mt-2 max-w-2xl text-sm leading-relaxed text-ink-muted">
          {view.session.goal ?? view.session.topic}
        </p>
      </header>

      <div className="mt-8">
        {view.stage === "quiz" && item ? (
          <RefreshWorkbench
            key={item.id}
            sessionId={view.session.id}
            kind="review"
            item={item}
            index={view.snapshot.index + 1}
            total={view.snapshot.total}
          />
        ) : view.stage === "summary" && view.run?.completed ? (
          <RefreshSummary
            sessionId={view.session.id}
            kind="review"
            correctCount={view.run.completed.correctCount}
            answeredCount={view.run.completed.answeredCount}
            refreshedLabels={reviewNodeLabels(view, view.run.completed.refreshedNodeIds)}
            needsRefreshLabels={reviewNodeLabels(view, view.run.completed.needsRefreshNodeIds)}
            phaseLabel="Review"
          />
        ) : view.stage === "prompt" ? (
          <ReviewPrompt
            sessionId={view.session.id}
            variant="completed"
            providerReady={providerConfigured}
            dueLabel={`Due ${shortDate(view.dueAt)}`}
            nextStepLabel="the report"
          />
        ) : (
          <section className="quiet-panel p-6">
            <p className="mono-label">Untimed review</p>
            <h2 className="serif-title mt-1.5 text-2xl">
              {view.run?.completed?.kind === "review" ? "Review recorded" : "No review due yet"}
            </h2>
            <p className="mt-3 max-w-xl text-[0.9375rem] leading-relaxed text-ink-muted">
              {view.run?.completed?.kind === "review"
                ? "This topic is not due for another review yet. The next review opens on "
                : "This topic has not reached its next review date. It opens on "}
              {shortDate(reviewDueAt(view.session.updatedAt))}, seven days after the last one.
            </p>
            <div className="mt-5 flex flex-wrap items-center gap-3 border-t border-border pt-4">
              <Link
                href={`/sessions/${view.session.id}`}
                className="rounded-md border border-border px-4 py-2 text-sm text-ink-muted hover:border-accent/40 hover:text-ink"
              >
                Open the completed session
              </Link>
              <Link
                href="/"
                className="rounded-md border border-accent/50 bg-accent/15 px-4 py-2 text-sm font-medium text-accent hover:bg-accent/25"
              >
                Back to Home
              </Link>
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
