import Link from "next/link";
import { notFound } from "next/navigation";

import { archiveSessionAction, deleteSessionAction } from "@/app/actions";
import { PhaseRail } from "@/components/session/phase-rail";
import { DiagnosticStart } from "@/components/session/diagnostic-start";
import { DiagnosticSummary, DiagnosticExpired } from "@/components/session/diagnostic-summary";
import { DiagnosticWorkbench } from "@/components/session/diagnostic-workbench";
import { FinalFailed } from "@/components/session/final-failed";
import { FinalStart } from "@/components/session/final-start";
import { FinalWorkbench } from "@/components/session/final-workbench";
import { LessonStart } from "@/components/session/lesson-start";
import { LessonWorkbench, type LessonArtifactView } from "@/components/session/lesson-workbench";
import { ProfileStart } from "@/components/session/profile-start";
import { ProfileWorkbench } from "@/components/session/profile-workbench";
import { PathStart } from "@/components/session/path-start";
import { PathWorkbench } from "@/components/session/path-workbench";
import { ScopeWorkbench } from "@/components/session/scope-workbench";
import { PHASE_DESCRIPTIONS, PHASE_LABELS, nextPhases } from "@/lib/domain/phases";
import { FINAL_MIN_SECONDS, type Scope } from "@/lib/domain/schemas";
import { finalBudgetForPath } from "@/lib/final/rules";
import { publicItemView } from "@/lib/diagnostic/view";
import { diffPaths } from "@/lib/path/diff";
import { answeredAssumption } from "@/lib/profile/state";
import { toLessonView } from "@/lib/lesson/view";
import { loadDiagnostic } from "@/lib/server/diagnostic";
import { loadFinal } from "@/lib/server/final";
import { loadLearn } from "@/lib/server/lesson";
import { loadPath } from "@/lib/server/path";
import { loadProfile } from "@/lib/server/profile";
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
    session.phase === "scope" ||
    session.phase === "diagnostic" ||
    session.phase === "plan" ||
    session.phase === "learn" ||
    session.phase === "final"
      ? (await providerOverview(getSettingsStore(), await getSecretStore())).configured
      : false;

  const diagnostic = session.phase === "diagnostic" ? await loadDiagnostic(session.id) : null;
  const diagnosticItem =
    diagnostic?.snapshot.selection?.kind === "item"
      ? publicItemView(diagnostic.snapshot.selection.item, diagnostic.record.scope)
      : null;
  const ungradedCount =
    diagnostic?.record.attempts.filter((attempt) => attempt.grading?.status === "ungraded").length ??
    0;
  const gradedAnsweredCount =
    diagnostic?.record.attempts.filter(
      (attempt) =>
        attempt.grading !== undefined &&
        attempt.grading.status !== "ungraded" &&
        attempt.answer.kind !== "unanswered" &&
        !attempt.telemetry.skipped,
    ).length ?? 0;

  const profileLoaded =
    session.phase === "profile" || session.phase === "assumption"
      ? await loadProfile(session.id)
      : null;
  const acceptedScope = findAcceptedScope(events);

  const pathLoaded = session.phase === "plan" ? await loadPath(session.id) : null;
  const pathDiff =
    pathLoaded?.path && pathLoaded.previous
      ? diffPaths(pathLoaded.previous, pathLoaded.path)
      : null;
  const pathReason = findPathReason(events);

  const learnLoaded = session.phase === "learn" ? await loadLearn(session.id) : null;
  const lessonView = learnLoaded?.lesson ? toLessonView(learnLoaded.lesson) : null;
  const lessonPosition = learnLoaded?.path && learnLoaded.node
    ? learnLoaded.path.nodes.findIndex((node) => node.id === learnLoaded.node!.id) + 1
    : 0;
  const finalLoaded = session.phase === "final" ? await loadFinal(session.id) : null;
  const finalRequired =
    finalLoaded?.path?.nodes.filter((node) => node.kind !== "optional") ?? [];
  const finalNodes = finalRequired.map((node) => ({
    id: node.id,
    label: node.label,
    targetTier: node.targetTier,
    kind: node.kind as "critical" | "verify" | "optional",
  }));
  const finalItem =
    finalLoaded?.record.review &&
    finalLoaded.snapshot.currentItem &&
    !finalLoaded.record.completed
      ? publicItemView(finalLoaded.snapshot.currentItem, acceptedScope)
      : null;
  const finalDeadline =
    finalLoaded?.record.startedAt && finalLoaded.record.budgetSeconds !== null
      ? new Date(
          new Date(finalLoaded.record.startedAt).getTime() +
            finalLoaded.record.budgetSeconds * 1000,
        ).toISOString()
      : null;

  const artifactView: LessonArtifactView | null = learnLoaded?.artifact
    ? {
        key: learnLoaded.artifact.outcome.key,
        status: learnLoaded.artifact.outcome.status,
        title: learnLoaded.artifact.outcome.brief.concept,
        objective: learnLoaded.artifact.outcome.brief.objective,
        causalClaim: learnLoaded.artifact.outcome.brief.causalClaim,
        predictionQuestion: learnLoaded.artifact.outcome.brief.predictionQuestion,
      }
    : null;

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
        ) : session.phase === "diagnostic" && diagnostic ? (
          diagnostic.record.completed ? (
            <DiagnosticSummary
              sessionId={session.id}
              reason={diagnostic.record.completed.reason}
              answeredCount={diagnostic.snapshot.answeredCount}
              unansweredCount={diagnostic.snapshot.unansweredCount}
              gradedCount={gradedAnsweredCount}
              pendingCount={diagnostic.snapshot.pendingCount}
              ungradedCount={ungradedCount}
              itemCount={diagnostic.record.blueprint?.items.length ?? 0}
            />
          ) : !diagnostic.record.started || !diagnostic.record.blueprint ? (
            <DiagnosticStart
              sessionId={session.id}
              minutes={Math.round((diagnostic.record.scope?.diagnosticBudgetSeconds ?? 900) / 60)}
              providerReady={providerReady}
              itemCount={diagnostic.record.blueprint?.items.length ?? null}
            />
          ) : diagnosticItem && diagnostic.record.started ? (
            <DiagnosticWorkbench
              key={diagnosticItem.id}
              sessionId={session.id}
              item={diagnosticItem}
              deadlineAt={new Date(
                new Date(diagnostic.record.started.at).getTime() +
                  diagnostic.record.started.budgetSeconds * 1000,
              ).toISOString()}
              answeredCount={diagnostic.snapshot.answeredCount}
              plannedCount={diagnostic.record.blueprint.items.length}
              canSkip={diagnostic.snapshot.canSkip}
              skippedInRow={diagnostic.snapshot.state.consecutiveSkips}
            />
          ) : (
            <DiagnosticExpired sessionId={session.id} />
          )
        ) : (session.phase === "profile" || session.phase === "assumption") && profileLoaded ? (
          profileLoaded.record.profile ? (
            <ProfileWorkbench
              key={profileLoaded.record.profile.generatedAt}
              sessionId={session.id}
              profile={profileLoaded.record.profile}
              openAssumption={profileLoaded.record.openAssumption}
              answered={answeredAssumption(profileLoaded.record)}
              strands={
                acceptedScope?.strands.map((strand) => ({
                  id: strand.id,
                  label: strand.label,
                })) ?? []
              }
              evidence={profileLoaded.record.evidence.map((entry) => ({
                id: entry.id,
                summary: entry.summary,
                direction: entry.direction,
              }))}
            />
          ) : (
            <ProfileStart sessionId={session.id} />
          )
        ) : session.phase === "plan" && pathLoaded ? (
          pathLoaded.path ? (
            <PathWorkbench
              sessionId={session.id}
              path={pathLoaded.path}
              diff={pathDiff}
              reason={pathReason}
            />
          ) : (
            <PathStart
              sessionId={session.id}
              providerReady={providerReady}
              criticalCount={null}
            />
          )
        ) : session.phase === "learn" && learnLoaded && learnLoaded.path ? (
          learnLoaded.node && lessonView ? (
            <LessonWorkbench
              key={`${learnLoaded.node.id}:${lessonView.packageAt}`}
              sessionId={session.id}
              node={learnLoaded.node}
              lesson={lessonView}
              artifact={artifactView}
              providerReady={providerReady}
              position={lessonPosition}
              requiredTotal={learnLoaded.requiredTotal}
              cleared={learnLoaded.requiredCleared}
            />
          ) : learnLoaded.node ? (
            <LessonStart
              sessionId={session.id}
              node={learnLoaded.node}
              providerReady={providerReady}
              position={lessonPosition}
              requiredTotal={learnLoaded.requiredTotal}
              cleared={learnLoaded.requiredCleared}
            />
          ) : (
            <FinalStart
              sessionId={session.id}
              nodes={finalNodes}
              budgetSeconds={finalBudgetForPath(learnLoaded.path)}
              providerReady={providerReady}
              optionalCount={
                learnLoaded.path.nodes.filter((node) => node.kind === "optional").length
              }
            />
          )
        ) : session.phase === "final" && finalLoaded ? (
          finalLoaded.record.completed ? (
            finalLoaded.record.completed.passed ? (
              <section className="quiet-panel p-6">
                <p className="mono-label">Final review</p>
                <h2 className="serif-title mt-1.5 text-2xl">Passed</h2>
                <p className="mt-3 max-w-xl text-[0.9375rem] leading-relaxed text-ink-muted">
                  Every required node held at its target tier. The report opens next.
                </p>
              </section>
            ) : (
              <FinalFailed
                sessionId={session.id}
                passedCount={
                  (finalLoaded.evaluation?.outcomes.length ?? 0) -
                  finalLoaded.record.completed.reopenedNodeIds.length
                }
                nodes={(finalLoaded.evaluation?.outcomes ?? [])
                  .filter((outcome) => !outcome.passed)
                  .map((outcome) => ({
                    nodeId: outcome.nodeId,
                    label: outcome.label,
                    targetTier: outcome.targetTier,
                    atTarget: outcome.atTarget,
                    applied: outcome.applied,
                    misconceptions: outcome.misconceptions,
                  }))}
              />
            )
          ) : finalItem && finalDeadline ? (
            <FinalWorkbench
              key={finalItem.id}
              sessionId={session.id}
              item={finalItem}
              index={finalLoaded.snapshot.currentIndex + 1}
              total={finalLoaded.record.review?.items.length ?? 0}
              deadlineAt={finalDeadline}
              nodeLabels={finalNodes.map((node) => node.label)}
            />
          ) : (
            <FinalStart
              sessionId={session.id}
              nodes={finalNodes}
              budgetSeconds={
                finalLoaded.record.review?.budgetSeconds ??
                (finalLoaded.path ? finalBudgetForPath(finalLoaded.path) : FINAL_MIN_SECONDS)
              }
              providerReady={providerReady}
              optionalCount={
                finalLoaded.path?.nodes.filter((node) => node.kind === "optional").length ?? 0
              }
            />
          )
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
              Transitions are enforced by the host; the model can only propose them. This phase
              workbench lands in a later build step.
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

function findPathReason(
  events: Awaited<ReturnType<ReturnType<typeof getSessionStore>["readEvents"]>>,
): string | null {
  for (let index = events.length - 1; index >= 0; index--) {
    const event = events[index]!;
    if (event.type === "path.updated") return event.payload.reason;
  }
  return null;
}

function findAcceptedScope(
  events: Awaited<ReturnType<ReturnType<typeof getSessionStore>["readEvents"]>>,
): Scope | null {
  for (let index = events.length - 1; index >= 0; index--) {
    const event = events[index]!;
    if (event.type === "scope.accepted") return event.payload.scope;
  }
  return null;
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
