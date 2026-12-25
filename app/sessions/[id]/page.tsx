import Link from "next/link";
import { notFound } from "next/navigation";

import { archiveSessionAction, deleteSessionAction } from "@/app/actions";
import { PhaseRail } from "@/components/session/phase-rail";
import { DiagnosticStart } from "@/components/session/diagnostic-start";
import { OrientationProbe } from "@/components/session/orientation-probe";
import { DiagnosticSummary, DiagnosticExpired } from "@/components/session/diagnostic-summary";
import { DiagnosticWorkbench } from "@/components/session/diagnostic-workbench";
import { ExploreWorkbench } from "@/components/session/explore-workbench";
import { FinalFailed } from "@/components/session/final-failed";
import { FinalGameStage } from "@/components/session/final-game";
import { FinalStart } from "@/components/session/final-start";
import { FinalWorkbench } from "@/components/session/final-workbench";
import { LessonStart } from "@/components/session/lesson-start";
import { LessonWorkbench, type LessonArtifactView } from "@/components/session/lesson-workbench";
import { LessonReadingContent } from "@/components/session/lesson-reading";
import { ProfileStart } from "@/components/session/profile-start";
import { RefreshSummary } from "@/components/session/refresh-summary";
import { RefreshWorkbench } from "@/components/session/refresh-workbench";
import { ReportSummary } from "@/components/session/report-summary";
import { ReviewPrompt } from "@/components/session/review-prompt";
import { ProfileWorkbench } from "@/components/session/profile-workbench";
import { PathStart } from "@/components/session/path-start";
import { PathWorkbench } from "@/components/session/path-workbench";
import { ScopeWorkbench } from "@/components/session/scope-workbench";
import { WarmUpPrompt } from "@/components/session/warm-up-prompt";
import { PHASE_DESCRIPTIONS, PHASE_LABELS, nextPhases } from "@/lib/domain/phases";
import { FINAL_MIN_SECONDS, type Scope } from "@/lib/domain/schemas";
import { finalBudgetForPath } from "@/lib/final/rules";
import { diagnosticInsights, publicItemView } from "@/lib/diagnostic/view";
import { diffPaths } from "@/lib/path/diff";
import { latestPath } from "@/lib/path/state";
import { findAcceptedScope } from "@/lib/domain/scope-events";
import { shortDate } from "@/lib/format/time";
import { relativeTime } from "@/lib/format/time";
import { isReviewDue, reviewDueAt, skipReviewState } from "@/lib/review/schedule";
import { answeredAssumption } from "@/lib/profile/state";
import { toLessonView } from "@/lib/lesson/view";
import { loadDiagnostic } from "@/lib/server/diagnostic";
import { loadFinal } from "@/lib/server/final";
import { loadExplore } from "@/lib/server/explore";
import { loadReport } from "@/lib/server/report";
import { loadLearn } from "@/lib/server/lesson";
import { buildGamePanelView } from "@/lib/server/game";
import { loadContextGame } from "@/lib/server/artifact";
import { readGameGate } from "@/lib/lesson/game";
import { loadOrientation } from "@/lib/server/activity";
import { loadLessonExtension } from "@/lib/server/extension";
import { loadOpportunityCostRepair } from "@/lib/server/opportunity-cost";
import { loadMemory } from "@/lib/server/memory";
import { loadPath } from "@/lib/server/path";
import { buildRefreshView } from "@/lib/server/refresh";
import { loadProfile } from "@/lib/server/profile";
import { getSecretStore, getSettingsStore } from "@/lib/server/settings";
import { getSessionStore } from "@/lib/server/store";
import { providerOverview } from "@/lib/settings/service";
import type { ForgeOutcome } from "@/lib/artifact/forge";

function toLessonArtifactView(outcome: ForgeOutcome): LessonArtifactView {
  if (outcome.kind === "explain") {
    const copy = outcome.module?.copy;
    return {
      kind: "explain",
      key: outcome.key,
      status: outcome.status,
      title: copy?.title ?? outcome.brief.concept,
      subtitle: copy?.subtitle ?? outcome.brief.objective,
      objective: outcome.brief.objective,
      causalClaim: outcome.brief.causalClaim,
      predictionQuestion: outcome.brief.predictionQuestion,
    };
  }
  const copy = outcome.module?.copy;
  return {
    kind: "game",
    key: outcome.key,
    status: outcome.status,
    title: copy?.title ?? outcome.brief.concept,
    subtitle: copy?.subtitle ?? outcome.brief.objective,
    objective: outcome.brief.objective,
    goal: copy?.goal ?? "",
    howTo: copy?.howTo ?? "",
    blind: outcome.blind,
  };
}

export const dynamic = "force-dynamic";

export default async function SessionPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const store = getSessionStore();
  const session = await store.getSession(id).catch(() => null);
  if (!session) notFound();

  const events = await store.readEvents(session.id);
  const upcoming = nextPhases(session.phase);

  const latestProposal = findLatestProposal(events);
  const providerConfigured = (
    await providerOverview(getSettingsStore(), await getSecretStore())
  ).configured;
  const providerReady =
    session.phase === "scope" ||
    session.phase === "diagnostic" ||
    session.phase === "plan" ||
    session.phase === "learn" ||
    session.phase === "final" ||
    session.phase === "explore"
      ? providerConfigured
      : false;

  const refreshView =
    session.status === "active"
      ? buildRefreshView(session, events, latestPath(events), new Date())
      : null;

  const diagnostic = session.phase === "diagnostic" ? await loadDiagnostic(session.id) : null;
  const orientation =
    session.phase === "diagnostic" && diagnostic ? await loadOrientation(session.id) : null;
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
  const diagnosticGame =
    session.phase === "diagnostic" ? await loadContextGame(session.id, "diagnostic") : null;
  const diagnosticGameGate = readGameGate(events, { context: "diagnostic" });
  const diagnosticGameView =
    session.phase === "diagnostic"
      ? buildGamePanelView({
          outcome:
            diagnosticGame?.outcome.kind === "game" ? diagnosticGame.outcome : null,
          gate: diagnosticGameGate,
          context: "diagnostic",
        })
      : null;
  const diagnosticGameGraded =
    diagnosticGameGate.absent ||
    diagnosticGameGate.failed !== null ||
    diagnosticGameGate.runs.length > 0;
  const diagnosticInsightLines = diagnostic
    ? diagnosticInsights({
        attempts: diagnostic.record.attempts,
        blueprint: diagnostic.record.blueprint,
        scope: diagnostic.record.scope,
      })
    : [];

  const profileLoaded =
    session.phase === "profile" || session.phase === "assumption"
      ? await loadProfile(session.id)
      : null;
  const acceptedScope = findAcceptedScope(events);
  const refreshItem =
    refreshView?.stage === "quiz" && refreshView.snapshot.currentItem
      ? publicItemView(refreshView.snapshot.currentItem, acceptedScope)
      : null;
  const skipReview = skipReviewState(events);

  const pathLoaded = session.phase === "plan" ? await loadPath(session.id) : null;
  const pathDiff =
    pathLoaded?.path && pathLoaded.previous
      ? diffPaths(pathLoaded.previous, pathLoaded.path)
      : null;
  const pathReason = findPathReason(events);

  const learnLoaded = session.phase === "learn" ? await loadLearn(session.id) : null;
  const learnExtension =
    session.phase === "learn" &&
    learnLoaded?.node &&
    learnLoaded.node.kind !== "optional" &&
    learnLoaded.node.status === "cleared"
      ? await loadLessonExtension(session.id, learnLoaded.node.id).catch(() => null)
      : null;
  const lessonView = learnLoaded?.lesson ? toLessonView(learnLoaded.lesson) : null;
  const lessonRepair =
    session.phase === "learn" && learnLoaded?.node && learnLoaded.lesson
      ? await loadOpportunityCostRepair(session.id, learnLoaded.node.id).catch(() => null)
      : null;
  const lessonPosition = learnLoaded?.path && learnLoaded.node
    ? learnLoaded.path.nodes.findIndex((node) => node.id === learnLoaded.node!.id) + 1
    : 0;
  const finalLoaded = session.phase === "final" ? await loadFinal(session.id) : null;
  const reportLoaded =
    session.phase === "report" || session.phase === "explore" || session.phase === "complete"
      ? await loadReport(session.id)
      : null;
  const exploreLoaded = session.phase === "explore" ? await loadExplore(session.id) : null;
  const memorySnapshot =
    session.memoryPolicy.mode === "carry" ? await loadMemory() : null;
  const questView = exploreLoaded?.active?.lesson
    ? toLessonView(exploreLoaded.active.lesson)
    : null;
  const questPosition =
    exploreLoaded?.active && exploreLoaded.path
      ? exploreLoaded.path.nodes.findIndex((node) => node.id === exploreLoaded.active!.node.id) + 1
      : 0;
  const finalGame =
    session.phase === "final" ? await loadContextGame(session.id, "final") : null;
  const finalGameGate = readGameGate(events, { context: "final" });
  const finalGameView =
    session.phase === "final" && finalLoaded?.record.review && !finalLoaded.record.completed
      ? buildGamePanelView({
          outcome: finalGame?.outcome.kind === "game" ? finalGame.outcome : null,
          gate: finalGameGate,
          context: "final",
        })
      : null;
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
    ? toLessonArtifactView(learnLoaded.artifact.outcome)
    : null;
  const learnGame =
    learnLoaded?.node && learnLoaded.gameGate
      ? buildGamePanelView({
          outcome:
            learnLoaded.game?.outcome.kind === "game" ? learnLoaded.game.outcome : null,
          gate: learnLoaded.gameGate,
          context: learnLoaded.node.kind === "optional" ? "quest" : "lesson",
          nodeId: learnLoaded.node.id,
        })
      : null;
  const questArtifact: LessonArtifactView | null = exploreLoaded?.active?.artifact
    ? toLessonArtifactView(exploreLoaded.active.artifact.outcome)
    : null;
  const questGame = exploreLoaded?.active
    ? buildGamePanelView({
        outcome:
          exploreLoaded.active.game?.outcome.kind === "game"
            ? exploreLoaded.active.game.outcome
            : null,
        gate: exploreLoaded.active.gameGate,
        context: "quest",
        nodeId: exploreLoaded.active.node.id,
      })
    : null;

  return (
    <div className="mx-auto w-full max-w-5xl px-6 py-10 sm:px-10">
      <header data-reveal className="border-b border-border pb-5">
        <div className="flex items-baseline justify-between gap-4">
          <Link href="/" className="mono-label transition-colors hover:text-ink">
            ← Home
          </Link>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-surface/60 px-2.5 py-0.5 font-mono text-[0.625rem] uppercase tracking-[0.1em] text-ink-muted">
            <span
              aria-hidden
              className={`h-1.5 w-1.5 rounded-full ${
                session.status === "complete" ? "bg-success" : "bg-accent"
              }`}
            />
            {session.status === "complete" ? "Completed" : "Open"}
          </span>
        </div>
        <h1 className="t-section mt-4">{session.title}</h1>
        <p className="mt-2 max-w-2xl text-sm leading-relaxed text-ink-muted">
          {session.topic}
          {session.goal ? ` · ${session.goal}` : ""}
        </p>
        <div className="mt-5">
          <PhaseRail phase={session.phase} />
        </div>
      </header>

      <div className="mt-8 grid gap-6 lg:grid-cols-[minmax(0,1fr)_18rem]">
        <div key={session.phase} className="phase-enter min-w-0">
        {refreshView?.stage === "review_prompt" ? (
          <ReviewPrompt
            sessionId={session.id}
            variant="overdue"
            providerReady={providerConfigured}
            dueLabel={
              skipReview ? `Overdue since ${shortDate(skipReview.dueAt)}` : "Overdue"
            }
            nextStepLabel={PHASE_LABELS[session.phase]}
          />
        ) : refreshView?.stage === "prompt" ? (
          <WarmUpPrompt
            sessionId={session.id}
            idleFor={relativeTime(session.lastActivityAt)}
            clearedCount={refreshView.clearedNodes.length}
            phaseLabel={PHASE_LABELS[session.phase]}
            providerReady={providerConfigured}
          />
        ) : refreshView?.stage === "quiz" && refreshItem ? (
          <RefreshWorkbench
            key={refreshItem.id}
            sessionId={session.id}
            kind={refreshView.run?.quiz.kind ?? "warm_up"}
            item={refreshItem}
            index={refreshView.snapshot.index + 1}
            total={refreshView.snapshot.total}
          />
        ) : refreshView?.stage === "summary" && refreshView.run?.completed ? (
          <RefreshSummary
            sessionId={session.id}
            kind={refreshView.run.completed.kind}
            correctCount={refreshView.run.completed.correctCount}
            answeredCount={refreshView.run.completed.answeredCount}
            refreshedLabels={refreshView.run.completed.refreshedNodeIds.map(
              (id) =>
                refreshView.path?.nodes.find((node) => node.id === id)?.label ?? id,
            )}
            needsRefreshLabels={refreshView.run.completed.needsRefreshNodeIds.map(
              (id) =>
                refreshView.path?.nodes.find((node) => node.id === id)?.label ?? id,
            )}
            phaseLabel={PHASE_LABELS[session.phase]}
          />
        ) : session.phase === "scope" ? (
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
              insights={diagnosticInsightLines}
              game={diagnosticGameView}
              gameGraded={diagnosticGameGraded}
            />
          ) : !diagnostic.record.started || !diagnostic.record.blueprint ? (
            <>
              {orientation ? <OrientationProbe view={orientation} /> : null}
              {!orientation || orientation.completed ? (
                <DiagnosticStart
                  sessionId={session.id}
                  minutes={Math.round((diagnostic.record.scope?.diagnosticBudgetSeconds ?? 1200) / 60)}
                  providerReady={providerReady}
                  itemCount={diagnostic.record.blueprint?.items.length ?? null}
                />
              ) : null}
            </>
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
              reading={<LessonReadingContent reading={lessonView.reading} />}
              artifact={artifactView}
              game={learnGame}
              providerReady={providerReady}
              position={lessonPosition}
              requiredTotal={learnLoaded.requiredTotal}
              cleared={learnLoaded.requiredCleared}
              extension={learnExtension}
              repair={lessonRepair}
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
        ) : session.phase === "complete" && reportLoaded ? (
          <section className="quiet-panel p-6">
            <div className="flex flex-wrap items-baseline justify-between gap-3">
              <div>
                <p className="mono-label">Prove</p>
                <h2 className="serif-title mt-1.5 text-2xl">Complete</h2>
              </div>
              <span className="inline-flex items-center rounded-full border border-success/40 bg-success/10 px-2.5 py-0.5 font-mono text-[0.625rem] uppercase tracking-[0.08em] text-success">
                Completed
              </span>
            </div>
            <h3 className="mt-4 text-lg leading-snug text-ink">{session.title}</h3>
            {acceptedScope?.goal ? (
              <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-ink-muted">
                {acceptedScope.goal}
              </p>
            ) : null}
            <dl className="mt-5 grid gap-3 border-t border-border pt-4 text-sm sm:grid-cols-3">
              <div>
                <dt className="mono-label">Nodes held</dt>
                <dd className="mt-1 font-mono text-xl tabular-nums text-ink">
                  {reportLoaded.report.nodes.filter((node) => node.held).length} /{" "}
                  {reportLoaded.report.nodes.length}
                </dd>
              </div>
              <div>
                <dt className="mono-label">Evidence</dt>
                <dd className="mt-1 font-mono text-xl tabular-nums text-ink">
                  {reportLoaded.report.evidence.length}
                </dd>
              </div>
              <div>
                <dt className="mono-label">Review due</dt>
                <dd className="mt-1 text-sm text-ink-muted">
                  {shortDate(reviewDueAt(session.updatedAt))}{" "}
                  · seven days after the last review, surfaced on Home only.
                </dd>
              </div>
            </dl>
            <div className="mt-5 flex flex-wrap items-center gap-3 border-t border-border pt-4">
              {isReviewDue(session.updatedAt) ? (
                <Link
                  href={`/sessions/${session.id}/review`}
                  className="btn btn-plein"
                >
                  Review what held
                </Link>
              ) : null}
              <Link
                href="/"
                className="btn btn-creux"
              >
                Back to Home
              </Link>
              <span className="font-mono text-[0.6875rem] text-ink-faint">
                Report kept at sessions/{session.id}/report.md
              </span>
            </div>
          </section>
        ) : session.phase === "explore" && exploreLoaded ? (
          exploreLoaded.active && questView ? (
            <LessonWorkbench
              key={`${exploreLoaded.active.node.id}:${questView.packageAt}`}
              sessionId={session.id}
              node={exploreLoaded.active.node}
              lesson={questView}
              reading={<LessonReadingContent reading={questView.reading} />}
              artifact={questArtifact}
              game={questGame}
              providerReady={providerReady}
              position={questPosition}
              requiredTotal={exploreLoaded.path.nodes.length}
              cleared={exploreLoaded.path.nodes.filter((node) => node.status === "cleared").length}
              questLabel={exploreLoaded.active.kind}
            />
          ) : exploreLoaded.active ? (
            <LessonStart
              sessionId={session.id}
              node={exploreLoaded.active.node}
              providerReady={providerReady}
              position={questPosition}
              requiredTotal={exploreLoaded.path.nodes.length}
              cleared={exploreLoaded.path.nodes.filter((node) => node.status === "cleared").length}
              questLabel={exploreLoaded.active.kind}
            />
          ) : (
            <ExploreWorkbench
              sessionId={session.id}
              topic={session.topic}
              goal={acceptedScope?.goal ?? session.goal ?? null}
              offers={exploreLoaded.offers}
              history={exploreLoaded.quests.map((quest) => ({
                kind: quest.kind,
                label: quest.node.label,
                status: quest.node.status,
              }))}
              lastCleared={
                exploreLoaded.lastCleared
                  ? {
                      kind: exploreLoaded.lastCleared.kind,
                      label: exploreLoaded.lastCleared.node.label,
                      status: exploreLoaded.lastCleared.node.status,
                    }
                  : null
              }
              reportFile={`sessions/${session.id}/report.md`}
            />
          )
        ) : session.phase === "report" && reportLoaded ? (
          <ReportSummary
            sessionId={session.id}
            title={reportLoaded.report.session.title}
            goal={reportLoaded.report.scope?.goal ?? null}
            passed={reportLoaded.report.passed}
            completedAt={reportLoaded.report.completedAt}
            nodes={reportLoaded.report.nodes.map((node) => ({
              nodeId: node.nodeId,
              label: node.label,
              targetTier: node.targetTier,
              held: node.held,
              atTarget: node.atTarget,
              applied: node.applied,
              misconceptions: node.misconceptions,
              items: node.items.map((item) => ({
                itemId: item.itemId,
                tier: item.tier,
                capability: item.capability,
                type: item.type,
                status: item.status,
                misconception: item.misconception,
              })),
            }))}
            shifts={reportLoaded.report.shifts}
            uncertainties={reportLoaded.report.uncertainties.map((uncertainty) => ({
              summary: uncertainty.summary,
              confidence: uncertainty.confidence,
              disambiguator: uncertainty.disambiguator,
            }))}
            unknowns={reportLoaded.report.unknowns}
            evidenceCount={reportLoaded.report.evidence.length}
            reportFile={`sessions/${session.id}/report.md`}
          />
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
          ) : finalDeadline &&
            finalGameView &&
            finalLoaded.record.review &&
            finalLoaded.snapshot.currentItem === null ? (
            <FinalGameStage
              sessionId={session.id}
              game={finalGameView}
              deadlineAt={finalDeadline}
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
          <p className="mono-label">Stage</p>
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
        </div>

        <aside className="space-y-4">
          <div data-reveal className="quiet-panel p-4">
            <p className="mono-label">Session</p>
            <dl className="mt-2 space-y-2 text-xs">
              <Meta label="Id" value={session.id} mono />
              <Meta label="Memory" value={session.memoryPolicy.mode === "carry" ? "Carry" : "Fresh"} />
              <Meta label="Events" value={String(events.length)} />
              <Meta label="Created" value={new Date(session.createdAt).toLocaleString()} />
              <Meta label="Updated" value={new Date(session.updatedAt).toLocaleString()} />
            </dl>
          </div>

          {memorySnapshot ? (
            <div data-reveal className="quiet-panel p-4">
              <div className="flex items-baseline justify-between gap-2">
                <p className="mono-label">Memory</p>
                <Link href="/memory" className="font-mono text-[0.625rem] text-ink-faint hover:text-accent">
                  Open
                </Link>
              </div>
              {memorySnapshot.activePatterns.length > 0 ? (
                <>
                  <p className="mt-2 text-xs leading-relaxed text-ink-muted">
                    {memorySnapshot.activePatterns.length} active pattern
                    {memorySnapshot.activePatterns.length === 1 ? "" : "s"} from earlier carry
                    sessions, shown as hypotheses only.
                  </p>
                  <p className="mt-2 text-xs leading-relaxed text-ink-faint">
                    {memorySnapshot.activePatterns[0]!.summary}
                  </p>
                </>
              ) : (
                <p className="mt-2 text-xs leading-relaxed text-ink-faint">
                  No active pattern yet. This carry session can add evidence to memory.
                </p>
              )}
              <p className="mt-2 font-mono text-[0.625rem] text-ink-faint">
                {memorySnapshot.gate.completedSessions}/{memorySnapshot.gate.threshold.sessions}{" "}
                completed · {memorySnapshot.gate.conceptHistories}/
                {memorySnapshot.gate.threshold.conceptHistories} histories
              </p>
            </div>
          ) : (
            <div data-reveal className="quiet-panel p-4">
              <p className="mono-label">Fresh start</p>
              <p className="mt-2 text-xs leading-relaxed text-ink-faint">
                This session neither reads nor writes learner memory.
              </p>
            </div>
          )}

          <div data-reveal className="quiet-panel p-4">
            <p className="mono-label">Housekeeping</p>
            <p className="mt-2 text-xs leading-relaxed text-ink-faint">
              Archiving keeps the record. Deleting removes the session directory from local disk.
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              <form action={archiveSessionAction}>
                <input type="hidden" name="sessionId" value={session.id} />
                <button
                  type="submit"
                  className="btn btn-creux btn-sm"
                >
                  Archive
                </button>
              </form>
              <form action={deleteSessionAction}>
                <input type="hidden" name="sessionId" value={session.id} />
                <button
                  type="submit"
                  className="btn btn-danger btn-sm"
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
