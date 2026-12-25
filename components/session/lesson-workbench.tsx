"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useActionState, useEffect, useRef, useState, useTransition, type ReactNode } from "react";
import { useFormStatus } from "react-dom";

import {
  answerLessonAction,
  forgeArtifactAction,
  startLessonAction,
  type LessonActionState,
  type LessonAnswerState,
} from "@/app/sessions/[id]/lesson-actions";
import type { AttemptAnswer, PathNode } from "@/lib/domain/schemas";
import { ARTIFACT_FAILURE_COPY } from "@/lib/domain/handoff";
import type { LessonCheckView, LessonView } from "@/lib/lesson/view";
import { ActivityFrame } from "@/components/session/activity-frame";
import { MasteryLadder } from "@/components/session/mastery-ladder";
import { GamePanel } from "@/components/session/game-panel";
import { LessonExtension } from "@/components/session/lesson-extension";
import { OpportunityCostRepair } from "@/components/session/opportunity-cost-repair";
import type { OpportunityCostLoad } from "@/lib/activity/opportunity-cost-view";
import type { GamePanelView } from "@/lib/artifact/game-view";
import type { ExtensionView } from "@/lib/server/extension";

const initialActionState: LessonActionState = { status: "idle" };

type LessonResult = Extract<LessonAnswerState, { status: "idle" | "ok" }>["result"];

export type LessonArtifactView = LessonArtifactViewBase &
  (
    | {
        kind: "explain";
        subtitle: string;
        causalClaim: string;
        predictionQuestion: string;
      }
    | {
        kind: "game";
        subtitle: string;
        goal: string;
        howTo: string;
        blind: boolean;
      }
  );

interface LessonArtifactViewBase {
  key: string;
  status: "verified" | "failed";
  title: string;
  objective: string;
}

export function LessonWorkbench({
  sessionId,
  node,
  lesson,
  reading,
  artifact,
  game,
  providerReady,
  position,
  requiredTotal,
  cleared: clearedNodes,
  questLabel,
  extension,
  repair,
}: {
  sessionId: string;
  node: PathNode;
  lesson: LessonView;
  /** Server-rendered reading so KaTeX never ships to the client bundle. */
  reading: ReactNode;
  artifact: LessonArtifactView | null;
  game: GamePanelView | null;
  providerReady: boolean;
  position: number;
  requiredTotal: number;
  cleared: number;
  questLabel?: string;
  extension?: ExtensionView | null;
  /** Host-loaded opportunity-cost repair slice, only when the accepted lesson supports it. */
  repair?: OpportunityCostLoad | null;
}) {
  const router = useRouter();
  const [check, setCheck] = useState<LessonCheckView | null>(lesson.check);
  const [feedback, setFeedback] = useState<LessonResult | null>(
    lesson.lastFeedback
      ? {
          ...lesson.lastFeedback,
          repair: lesson.repair,
          insight: "",
          completedNode: lesson.completed,
          checksSolved: lesson.solved,
          gamePending: lesson.solved && !lesson.completed,
          gameGateOpen: game?.open ?? true,
          failedRuns: game?.failedRuns ?? 0,
          needsDecision: game?.needsDecision ?? false,
          needsFreshChecks: lesson.needsFreshChecks,
          nextCheck: null,
          answeredCount: lesson.answeredCount,
          correctCount: lesson.correctCount,
          packageMisses: lesson.packageMisses,
          cleanSweep: lesson.solved && lesson.packageMisses === 0,
          checkTotal: lesson.checkTotal,
          checkNumber: lesson.checkNumber,
        }
      : null,
  );
  const [exhausted, setExhausted] = useState(lesson.needsFreshChecks);
  const [checksSolved, setChecksSolved] = useState(lesson.solved);
  const [cleared, setCleared] = useState(lesson.completed);
  const [answeredCount, setAnsweredCount] = useState(lesson.answeredCount);
  const [correctCount, setCorrectCount] = useState(lesson.correctCount);
  const [packageMisses, setPackageMisses] = useState(lesson.packageMisses);
  const [checkNumber, setCheckNumber] = useState(Math.min(lesson.checkNumber, lesson.checkTotal));
  const [selected, setSelected] = useState("");
  const [numeric, setNumeric] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const startedAt = useRef(Date.now());

  useEffect(() => {
    if (lesson.completed) setCleared(true);
  }, [lesson.completed]);

  useEffect(() => {
    startedAt.current = Date.now();
    setSelected("");
    setNumeric("");
    setError(null);
  }, [check?.id]);

  const canSubmit =
    check !== null &&
    (check.type === "mcq" ? selected !== "" : numeric.trim() !== "" && Number.isFinite(Number(numeric)));

  function submit() {
    if (!check || !canSubmit) return;
    const answer: AttemptAnswer =
      check.type === "mcq"
        ? { kind: "mcq", optionId: selected }
        : { kind: "numeric", value: Number(numeric) };

    startTransition(async () => {
      const state = await answerLessonAction({
        sessionId,
        nodeId: node.id,
        itemId: check.id,
        answer,
        totalMs: Date.now() - startedAt.current,
      });
      if (state.status === "error") {
        setError(state.message);
        return;
      }
      if (!state.result) {
        setError("The check could not be recorded.");
        return;
      }
      const result = state.result;
      setFeedback(result);
      setCheck(result.nextCheck);
      setExhausted(result.needsFreshChecks);
      setChecksSolved(result.checksSolved);
      setCleared(result.completedNode);
      setAnsweredCount(result.answeredCount);
      setCorrectCount(result.correctCount);
      setPackageMisses(result.packageMisses);
      setCheckNumber(Math.min(result.checkNumber, result.checkTotal));
    });
  }

  const progressPercent = Math.round((clearedNodes / Math.max(requiredTotal, 1)) * 100);

  return (
    <div className="space-y-6">
      <section className="quiet-panel p-6">
        <div className="flex flex-wrap items-baseline justify-between gap-3">
          <div>
            <p className="mono-label">Learn</p>
            <h2 className="serif-title mt-1.5 text-2xl">{node.label}</h2>
          </div>
          <span className="mono-label text-ink-faint tabular-nums">
            {questLabel ? `Side quest · ${questLabel}` : `${clearedNodes} of ${requiredTotal} required cleared`}
          </span>
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2 font-mono text-[0.625rem] uppercase tracking-[0.08em] text-ink-faint">
          <span>Challenge {String(position).padStart(2, "0")}</span>
          <span className="inline-flex items-center gap-1.5 text-accent">
            Entry tier {lesson.challenge?.tier ?? node.targetTier}
          </span>
          <span className={node.kind === "verify" ? "text-warning" : "text-accent"}>
            {node.kind === "verify" ? "Verify" : "Critical"}
          </span>
          <span>Untimed · checks and game goal must hold</span>
        </div>
        <div className="mt-3 flex flex-wrap items-end justify-between gap-4">
          <p className="max-w-2xl text-sm leading-relaxed text-ink-muted">{node.reason}</p>
          <MasteryLadder
            tier={lesson.challenge?.tier ?? node.targetTier}
            target={lesson.challenge?.baseTier ?? node.targetTier}
          />
        </div>
        {lesson.challenge?.reason ? (
          <p className="mt-3 max-w-2xl rounded-md border border-accent/25 bg-accent/5 px-3 py-2 text-xs leading-relaxed text-ink-muted">
            <span className="font-mono text-[0.625rem] uppercase tracking-[0.08em] text-accent">
              Adaptive
            </span>{" "}
            {lesson.challenge.reason}
          </p>
        ) : null}

        {!questLabel ? (
          <div className="mt-4 max-w-md">
            <div className="flex items-baseline justify-between text-[0.6875rem] text-ink-faint">
              <span>Path progress</span>
              <span className="font-mono tabular-nums">{progressPercent}%</span>
            </div>
            <div className="mt-1.5 h-1 w-full overflow-hidden rounded bg-border/60">
              <div
                className="h-full rounded bg-accent/70 transition-[width] duration-500"
                style={{ width: `${progressPercent}%` }}
              />
            </div>
          </div>
        ) : null}
      </section>

      <section className="quiet-panel p-6">
        <p className="mono-label">Reading</p>
        <h3 className="serif-title mt-1.5 text-xl">{lesson.reading.title}</h3>
        {reading}
      </section>

      {repair?.status === "available" ? (
        <OpportunityCostRepair view={repair} sessionId={sessionId} nodeId={node.id} />
      ) : repair?.status === "failed" ? (
        <section
          className="quiet-panel p-6"
          aria-label="Lesson activity unavailable"
          data-activity-failure
        >
          <p className="mono-label">Lesson activity</p>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-ink-muted">{repair.copy}</p>
          <p className="mt-2 max-w-2xl text-xs leading-relaxed text-ink-faint">
            Your lesson reading, checks, decision game and node gate are unchanged. Continue with
            the regular lesson steps below.
          </p>
        </section>
      ) : null}

      {game ? (
        <GamePanel
          sessionId={sessionId}
          initial={game}
          onGraded={(result) => {
            if (result.open && checksSolved) setCleared(true);
            if (result.open) setExhausted(false);
          }}
          onDecided={({ cleared: nodeCleared }) => {
            if (nodeCleared) setCleared(true);
            setExhausted(false);
          }}
        />
      ) : null}

      <section className="quiet-panel p-6">
        <div className="flex flex-wrap items-baseline justify-between gap-3">
          <div>
            <p className="mono-label">{artifact?.kind === "game" ? "Decision game" : "Interactive"}</p>
            <h3 className="serif-title mt-1.5 text-xl">
              {artifact ? artifact.title : "A model you can manipulate"}
            </h3>
          </div>
          {artifact ? (
            <span className="mono-label text-ink-faint">
              {artifact.status === "verified"
                ? artifact.kind === "game"
                  ? "Verified game"
                  : "Verified interactive"
                : "Not built"}
            </span>
          ) : null}
        </div>

        {artifact ? (
          <>
            <p className="mt-2 max-w-2xl text-sm leading-relaxed text-ink-muted">
              {artifact.subtitle || artifact.objective}
            </p>
            {artifact.status === "failed" ? (
              <p className="mt-4 max-w-2xl rounded-md border border-warning/40 bg-warning/10 px-3 py-2 text-sm leading-relaxed text-warning">
                {ARTIFACT_FAILURE_COPY}
              </p>
            ) : (
              <>
                <div className="mt-4 overflow-hidden rounded-md border border-border bg-background">
                  <iframe
                    key={artifact.key}
                    src={`/api/artifacts/${artifact.key}`}
                    title={
                      artifact.kind === "game"
                        ? `Decision game: ${artifact.title}`
                        : `Interactive: ${artifact.title}`
                    }
                    sandbox="allow-scripts"
                    className={artifact.kind === "game" ? "h-[42rem] w-full" : "h-[46rem] w-full"}
                  />
                </div>
                <p className="mt-2 max-w-2xl text-xs leading-relaxed text-ink-faint">
                  {artifact.kind === "game"
                    ? artifact.blind
                      ? "Runs offline in a sandbox. Choices are recorded and graded after you finish."
                      : "Runs offline in a sandbox. Choices here are not graded."
                    : "Runs in a sandbox with no network access. What you change here is not graded."}{" "}
                  {artifact.kind === "explain"
                    ? artifact.predictionQuestion
                    : artifact.goal
                      ? `Goal: ${artifact.goal}`
                      : ""}
                </p>
                {artifact.kind === "game" && artifact.howTo ? (
                  <details className="mt-2 max-w-2xl text-xs leading-relaxed text-ink-muted">
                    <summary className="cursor-pointer font-mono text-[0.625rem] uppercase tracking-[0.08em] text-ink-faint">
                      How to play
                    </summary>
                    <p className="mt-1.5">{artifact.howTo}</p>
                  </details>
                ) : null}
              </>
            )}
          </>
        ) : providerReady ? (
          <ArtifactForge sessionId={sessionId} nodeId={node.id} />
        ) : (
          <p className="mt-3 rounded-md border border-warning/40 bg-warning/10 px-3 py-2 text-xs text-warning">
            Add a provider in{" "}
            <Link href="/settings" className="underline">
              Settings
            </Link>{" "}
            to build the interactive.
          </p>
        )}
      </section>

      <section className="quiet-panel p-6">
        <div className="flex flex-wrap items-baseline justify-between gap-3">
          <div>
            <p className="mono-label">Check</p>
            <h3 className="serif-title mt-1.5 text-xl">
              {cleared ? "Cleared" : checksSolved ? "Checks right" : exhausted ? "Repair" : "Checks for this node"}
            </h3>
          </div>
          {!cleared ? (
            <div className="text-right">
              <span className="mono-label text-ink-faint tabular-nums">
                {answeredCount} of {lesson.checkTotal} answered · {correctCount} right
              </span>
              <div className="mt-1.5 flex justify-end gap-1" aria-hidden="true">
                {Array.from({ length: lesson.checkTotal }, (_, index) => (
                  <span
                    key={index}
                    className={`h-1.5 w-5 rounded-sm ${
                      index < answeredCount ? "bg-accent/75" : "bg-border"
                    }`}
                  />
                ))}
              </div>
            </div>
          ) : null}
        </div>

        {repair?.status !== "available" ? (
          <div className="mt-4">
            <LessonStepFrame
              node={node}
              lesson={lesson}
              cleared={cleared}
              checksSolved={checksSolved}
              exhausted={exhausted}
              check={check}
            />
          </div>
        ) : null}

        {cleared ? (
          <div className="mt-4">
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-sm leading-relaxed text-success">
                Every check for this node is right and the game requirement is settled — this node
                is cleared.
              </p>
              <span className="inline-flex items-center rounded-full border border-success/40 bg-success/10 px-2 py-0.5 font-mono text-[0.625rem] uppercase tracking-[0.08em] text-success">
                {packageMisses === 0 ? "Clean sweep" : "Cleared after repair"}
              </span>
            </div>
            {feedback?.explanation ? (
              <p className="mt-2 max-w-2xl text-sm leading-relaxed text-ink-muted">
                {feedback.explanation}
              </p>
            ) : null}
            {!questLabel ? (
              <LessonExtension
                sessionId={sessionId}
                nodeId={node.id}
                nodeLabel={node.label}
                initial={extension ?? null}
              />
            ) : null}
            <button
              type="button"
              onClick={() => startTransition(() => router.refresh())}
              disabled={pending}
              className="mt-4 btn btn-plein"
            >
              Continue
            </button>
          </div>
        ) : checksSolved ? (
          <div className="mt-4">
            <p className="max-w-2xl text-sm leading-relaxed text-ink-muted">
              Every check in this lesson is right. The decision game goal is still open, so this
              node stays open until the game goal is met, or you let the checks decide after three
              failed runs.
            </p>
            {feedback?.explanation ? (
              <p className="mt-2 max-w-2xl text-sm leading-relaxed text-ink-muted">
                {feedback.explanation}
              </p>
            ) : null}
            {game ? null : (
              <p className="mt-2 text-xs text-ink-faint">
                The game for this node is not available yet. Reload to pick up the latest state.
              </p>
            )}
          </div>
        ) : (
          <>
            {feedback ? (
              feedback.correct ? (
                <div className="mt-4 rounded-md border border-success/40 bg-success/10 p-4">
                  <p className="font-mono text-[0.625rem] uppercase tracking-[0.08em] text-success">
                    That check passed
                  </p>
                  <p className="mt-1.5 text-sm leading-relaxed text-ink">
                    {correctCount} of {lesson.checkTotal} checks are right. Keep going — the node
                    clears only when every check holds and the decision game goal is met.
                  </p>
                  <p className="mt-2 text-sm leading-relaxed text-ink-muted">
                    {feedback.explanation}
                  </p>
                  {feedback.insight ? <InsightNote insight={feedback.insight} /> : null}
                </div>
              ) : (
                <div className="mt-4 rounded-md border border-warning/40 bg-warning/10 p-4">
                  <p className="font-mono text-[0.625rem] uppercase tracking-[0.08em] text-warning">
                    Not yet
                  </p>
                  {feedback.rationale ? (
                    <p className="mt-1.5 text-sm leading-relaxed text-ink-muted">
                      {feedback.rationale}
                    </p>
                  ) : null}
                  <p className="mt-2 text-sm leading-relaxed text-ink">{feedback.explanation}</p>
                  {feedback.insight ? <InsightNote insight={feedback.insight} /> : null}
                  <p className="mt-3 border-t border-warning/30 pt-3 text-sm leading-relaxed text-ink-muted">
                    {feedback.repair}
                  </p>
                </div>
              )
            ) : null}

            {check ? (
              <form
                className="mt-4"
                onSubmit={(event) => {
                  event.preventDefault();
                  submit();
                }}
              >
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-[0.6875rem] uppercase tracking-[0.08em] text-accent">
                    Check {Math.min(checkNumber, lesson.checkTotal)} of {lesson.checkTotal}
                  </span>
                  <span className="font-mono text-[0.625rem] uppercase tracking-[0.08em] text-ink-faint">
                    Tier {check.tier} · {check.capability}
                  </span>
                </div>
                <p className="mt-2 max-w-2xl text-[0.9375rem] leading-relaxed text-ink">
                  {check.prompt}
                </p>

                {check.type === "mcq" ? (
                  <fieldset className="mt-4 space-y-2">
                    <legend className="sr-only">Options</legend>
                    {check.options.map((option) => (
                      <label
                        key={option.id}
                        className={`flex cursor-pointer items-start gap-3 rounded-md border px-3 py-2.5 text-sm leading-relaxed transition-colors ${
                          selected === option.id
                            ? "border-accent/60 bg-accent/10 text-ink"
                            : "border-border bg-background/40 text-ink-muted hover:border-accent/40"
                        }`}
                      >
                        <input
                          type="radio"
                          name="option"
                          value={option.id}
                          checked={selected === option.id}
                          onChange={() => setSelected(option.id)}
                          className="mt-1 accent-accent"
                        />
                        <span>{option.label}</span>
                      </label>
                    ))}
                  </fieldset>
                ) : (
                  <div className="mt-4 flex max-w-xs items-center gap-2">
                    <label htmlFor="lesson-numeric" className="sr-only">
                      Your answer
                    </label>
                    <input
                      id="lesson-numeric"
                      type="text"
                      inputMode="decimal"
                      value={numeric}
                      onChange={(event) => setNumeric(event.target.value)}
                      className="field field-mono mt-0 max-w-xs"
                      placeholder="Number"
                      autoComplete="off"
                    />
                  </div>
                )}

                {error ? (
                  <p className="mt-3 rounded-md border border-danger/40 bg-danger/10 px-3 py-2 text-xs text-danger">
                    {error}
                  </p>
                ) : null}

                <button
                  type="submit"
                  disabled={!canSubmit || pending}
                  className="mt-4 btn btn-plein"
                >
                  {pending ? "Checking…" : "Submit check"}
                </button>
              </form>
            ) : null}

            {exhausted && !check ? (
              <div className="mt-4 border-t border-border pt-4">
                <p className="max-w-2xl text-sm leading-relaxed text-ink-muted">
                  Every check in this lesson has been tried. A miss does not erase the evidence; it
                  shows which idea needs another angle. A fresh set tests the same idea in new
                  cases, and the node stays open until every check in the new set passes and the
                  decision game goal is met.
                </p>
                <FreshLessonForm sessionId={sessionId} nodeId={node.id} />
              </div>
            ) : !check ? (
              <p className="mt-3 text-sm leading-relaxed text-ink-muted">
                This lesson has no open check. Reload to pick up the latest state.
              </p>
            ) : null}
          </>
        )}
      </section>
    </div>
  );
}

function LessonStepFrame({
  node,
  lesson,
  cleared,
  checksSolved,
  exhausted,
  check,
}: {
  node: PathNode;
  lesson: LessonView;
  cleared: boolean;
  checksSolved: boolean;
  exhausted: boolean;
  check: LessonCheckView | null;
}) {
  const purpose = `Practice ${node.label} so the reading's idea can be applied beyond this step.`;
  const action = cleared
    ? "Continue to the next path step, or add an optional connection."
    : check
      ? "Answer the active check on this node."
      : exhausted
        ? "Build a fresh set of checks for the same idea in new cases."
        : "Reload to pick up the current lesson step.";
  const consequence = cleared
    ? "The node is cleared and the evidence is saved; the next path step is open."
    : checksSolved
      ? "Every check is right. The node still waits for the decision-game goal to be met or settled."
      : "A correct check records evidence toward clearing; a miss leaves this node open so repair or a fresh set can target it.";
  const handoff = cleared
    ? "continue · Next path step — lesson evidence is complete and no gate changed."
    : checksSolved
      ? "continue · Settle the decision game — the node clears once its goal is met, failed, or decided by checks."
      : exhausted
        ? "repair · Fresh checks — the same idea is tested in new cases while the node stays open."
        : check
          ? "continue · Next check — stay on this node until every check holds and the game goal is met."
          : "pause · Reload the step — no check is active right now.";
  return (
    <ActivityFrame
      variant="fallback"
      purpose={purpose}
      action={action}
      consequence={consequence}
      handoff={handoff}
      note="Purpose · Action · Consequence · Handoff"
    />
  );
}

function InsightNote({ insight }: { insight: string }) {
  return (
    <p className="mt-3 rounded-md border border-border bg-background/50 px-3 py-2 text-xs leading-relaxed text-ink-muted">
      <span className="font-mono text-[0.625rem] uppercase tracking-[0.08em] text-accent">
        Insight
      </span>{" "}
      {insight}
    </p>
  );
}

function ArtifactForge({ sessionId, nodeId }: { sessionId: string; nodeId: string }) {
  const [state, action] = useActionState(forgeArtifactAction, initialActionState);

  return (
    <div className="mt-3">
      <p className="max-w-2xl text-sm leading-relaxed text-ink-muted">
        The interactive is written for this node, then driven in a real browser before it appears
        here. That check rejects anything that does not respond to its controls, repeats
        consistently, or reaches the network.
      </p>
      <form action={action} className="mt-4">
        <input type="hidden" name="sessionId" value={sessionId} />
        <input type="hidden" name="nodeId" value={nodeId} />
        <ForgeButton />
      </form>
      {state.status === "error" ? (
        <div className="mt-3 rounded-md border border-danger/40 bg-danger/10 px-3 py-2 text-xs text-danger">
          <p>{state.message}</p>
          {state.detail ? <p className="mt-1 break-words text-ink-muted">{state.detail}</p> : null}
        </div>
      ) : null}
    </div>
  );
}

function FreshLessonForm({ sessionId, nodeId }: { sessionId: string; nodeId: string }) {
  const [state, action] = useActionState(startLessonAction, initialActionState);
  return (
    <div>
      <form action={action} className="mt-4">
        <input type="hidden" name="sessionId" value={sessionId} />
        <input type="hidden" name="nodeId" value={nodeId} />
        <input type="hidden" name="fresh" value="true" />
        <FreshButton />
      </form>
      {state.status === "error" ? (
        <p className="mt-3 rounded-md border border-danger/40 bg-danger/10 px-3 py-2 text-xs text-danger">
          {state.message}
        </p>
      ) : null}
    </div>
  );
}

function ForgeButton() {
  const { pending } = useFormStatus();
  return (
    <button type="submit" disabled={pending} className="btn btn-creux">
      {pending ? "Building and verifying…" : "Build the interactive"}
    </button>
  );
}

function FreshButton() {
  const { pending } = useFormStatus();
  return (
    <button type="submit" disabled={pending} className="btn btn-plein">
      {pending ? "Writing fresh checks…" : "Build a fresh set"}
    </button>
  );
}
