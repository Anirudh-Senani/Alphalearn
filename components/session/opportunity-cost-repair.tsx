"use client";

import Link from "next/link";
import { useEffect, useRef, useState, useTransition } from "react";

import { submitOpportunityCostAction } from "@/app/sessions/[id]/opportunity-cost-actions";
import { ActivityFrame } from "@/components/session/activity-frame";
import styles from "@/components/prototype/opportunity-cost-prototype.module.css";
import {
  INITIAL_OPPORTUNITY_STATE,
  OPPORTUNITY_COST_CASE_ORDER,
  OPPORTUNITY_FULL_EXPLANATION,
  OPPORTUNITY_SOURCE_NOTE,
  currentOpportunityCase,
  isOpportunityEvidenceAction,
  opportunityActionKey,
  opportunityReducer,
  parseOpportunityActionKey,
  type OpportunityAction,
  type OpportunityChoice,
  type OpportunityDestination,
  type OpportunityEvidenceAction,
  type OpportunityState,
  type OpportunityViewMode,
} from "@/lib/activity/opportunity-cost";
import type {
  OpportunityCostEvidenceRow,
  OpportunityCostRepairView,
} from "@/lib/activity/opportunity-cost-view";
import type { OpportunityHandoff } from "@/lib/activity/opportunity-cost";

function consequenceCue(state: OpportunityState): string {
  if (state.stage === "choose") {
    return "Choose one use; both options stay visible so the cost can be marked next.";
  }
  const current = currentOpportunityCase(state);
  if (state.preview || state.skipped) {
    return "Preview shown: “Not sure yet” is not recorded as a miss, preference or trait.";
  }
  if (state.marker === "chosen") {
    return `Marker sits on CHOSEN (${current.chosen.title}); opportunity cost is the value left behind (${current.alternative.title}).`;
  }
  if (state.marker === "alternative") {
    return `Marker sits on LEFT BEHIND (${current.alternative.title}); the chosen use stays ${current.chosen.title}. The relationship changed on the same board.`;
  }
  return "Both uses stay visible; no marker is placed yet.";
}

function channelLabel(channel: string): string {
  switch (channel) {
    case "concept_trace":
      return "Observation";
    case "inferred_intent":
      return "Tentative reading";
    case "stated_intent":
      return "Explicit statement";
    case "preference":
      return "Explicit preference";
    case "engagement":
      return "Engagement (unknown unless explicit)";
    default:
      return channel;
  }
}

export function OpportunityCostRepair({
  view,
  sessionId,
  nodeId,
}: {
  view: OpportunityCostRepairView;
  sessionId: string;
  nodeId: string;
}) {
  const [state, setState] = useState<OpportunityState>(view.initialState);
  const [handoff, setHandoff] = useState<OpportunityHandoff>(view.handoff);
  const [attention, setAttention] = useState(view.attention);
  const [evidence, setEvidence] = useState<OpportunityCostEvidenceRow[]>(view.evidence);
  const [latestObservationId, setLatestObservationId] = useState<string | null>(
    view.latestObservationId,
  );
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const savedRef = useRef<OpportunityState>(view.initialState);
  const priorActionsRef = useRef<OpportunityEvidenceAction[]>(
    view.evidence
      .map((row) => parseOpportunityActionKey(row.actionKey))
      .filter((action): action is OpportunityEvidenceAction => action !== null),
  );
  const currentCase = currentOpportunityCase(state);
  const chosenRef = useRef<HTMLButtonElement>(null);
  const alternativeRef = useRef<HTMLButtonElement>(null);
  const stageHeadingRef = useRef<HTMLHeadingElement>(null);
  const previousStage = useRef(state.stage);
  const previousCaseId = useRef(state.caseId);

  useEffect(() => {
    const stageChanged = previousStage.current !== state.stage;
    const caseChanged = previousCaseId.current !== state.caseId;
    const enteredCompare =
      state.stage === "compare" &&
      ((stageChanged && previousStage.current === "choose") || caseChanged);
    const resetToChoose =
      stageChanged && state.stage === "choose" && previousStage.current === "compare";
    if (enteredCompare || resetToChoose) {
      stageHeadingRef.current?.focus();
    }
    previousStage.current = state.stage;
    previousCaseId.current = state.caseId;
  }, [state.stage, state.caseId]);

  function localDispatch(action: OpportunityAction): void {
    setState((previous) => opportunityReducer(previous, action));
  }

  function place(destination: OpportunityDestination) {
    if (state.stage !== "compare" || !state.choice) return;
    run({ type: "place_marker", marker: destination });
  }

  function moveWithArrow(from: OpportunityDestination, key: string) {
    if (state.stage !== "compare" || !state.choice) return;
    if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(key)) return;
    const to: OpportunityDestination = from === "chosen" ? "alternative" : "chosen";
    place(to);
    (to === "chosen" ? chosenRef : alternativeRef).current?.focus();
  }

  function run(action: OpportunityAction) {
    if (pending) return;
    if (!isOpportunityEvidenceAction(action)) {
      setError(null);
      localDispatch(action);
      return;
    }
    const optimistic = opportunityReducer(state, action);
    if (optimistic === state) return;
    setError(null);
    setState(optimistic);
    const priorActions = view.fresh ? priorActionsRef.current : undefined;
    startTransition(async () => {
      const result = await submitOpportunityCostAction({
        sessionId,
        nodeId,
        action,
        ...(priorActions ? { priorActions } : {}),
      });
      if (result.status === "error") {
        setState(savedRef.current);
        setError(result.message);
        return;
      }
      setState(result.state);
      savedRef.current = result.state;
      setHandoff(result.handoff);
      setAttention(result.attention);
      setLatestObservationId(result.observationId);
      if (result.fresh) {
        priorActionsRef.current = [...priorActionsRef.current, action];
        setEvidence((previous) =>
          result.observation ? [...previous, result.observation] : previous,
        );
      } else {
        setEvidence(result.evidence);
      }
    });
  }

  function selectChoice(choice: OpportunityChoice) {
    run({ type: "choose_use", choice });
  }

  const firstPlacement =
    state.responses.find((response) => response.firstForCase)?.marker ?? state.firstMarker;
  const firstResponseRow = evidence.find((row) => row.firstResponse) ?? null;
  const routeKind =
    state.stage === "choose"
      ? "choice"
      : state.preview || state.skipped
        ? "preview"
        : state.correctionMode
          ? "repair"
          : state.marker === "alternative"
            ? "transfer"
            : state.marker === "chosen"
              ? "repair"
              : "compare";
  const routeLabel =
    routeKind === "choice"
      ? "Start with an explicit choice"
      : routeKind === "preview"
        ? "Not sure yet stays open"
        : routeKind === "repair"
          ? "Move the marker on the same board"
          : routeKind === "transfer"
            ? "Try the same distinction in new values"
            : "Point at the value given up";
  const firstPlacementForCase = state.firstAnswerByCase[state.caseId] ?? null;

  return (
    <section
      className="quiet-panel p-6"
      aria-label="Opportunity-cost repair activity"
      data-activity-adapter={view.adapterId}
      data-activity-context={view.target.context}
      data-activity-phase={view.target.acceptedPhase}
      data-activity-gate={view.target.gate}
    >
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <div>
          <p className="mono-label">Repair activity · in this lesson</p>
          <h3 className="serif-title mt-1.5 text-xl">
            Opportunity cost: chosen use or value left behind?
          </h3>
        </div>
        <span className="mono-label text-ink-faint">
          Verified slice · concept {view.target.conceptId} · gate unchanged
        </span>
      </div>
      <p className="mt-2 max-w-2xl text-sm leading-relaxed text-ink-muted">
        {view.target.conceptLabel}: {view.target.relationship} This repair sits beside the lesson
        checks and never clears or blocks a node by itself.
      </p>

      <ActivityFrame
        variant="opportunity"
        purpose={`${view.purpose.goal} (${view.target.conceptLabel})`}
        action={
          state.stage === "choose"
            ? "Choose one use, or preview if unsure; both options stay visible."
            : currentCase.prompt
        }
        consequence={consequenceCue(state)}
        handoff={`${handoff.kind} · ${handoff.label} — ${handoff.routeReason} Lesson checks and gates stay unchanged.`}
        handoffKind={handoff.kind}
        liveHandoff
        note="Purpose · Action · Consequence · Handoff"
      />

      {error ? (
        <p
          role="alert"
          className="mt-3 rounded-md border border-danger/40 bg-danger/10 px-3 py-2 text-xs leading-relaxed text-danger"
        >
          {error}
        </p>
      ) : null}

      <div className={styles.workbench} data-activity-board>
        {state.stage === "choose" ? (
          <div className={styles.stage}>
            <div className={styles.stageIntro}>
              <p className={styles.eyebrow}>A small choice, with a real trade-off</p>
              <h4 ref={stageHeadingRef} tabIndex={-1} className={styles.stageHeading}>
                You have one free hour before dinner.
              </h4>
              <p>
                Pick the use you want most right now. There is no “best” personal choice here — both
                options stay visible next so you can mark the cost.
              </p>
            </div>

            <div className={styles.choiceGrid} role="group" aria-label="Choose one use for the hour">
              <ChoiceButton
                title="Finish a paid design task"
                detail="Earn $30"
                icon="↗"
                onClick={() => selectChoice("task")}
              />
              <ChoiceButton
                title="Meet Maya"
                detail="Catch up with a friend"
                icon="◌"
                onClick={() => selectChoice("maya")}
              />
            </div>

            <div
              className={styles.resourceTrack}
              role="img"
              aria-label="One hour can be used for either the paid design task or meeting Maya, not both."
            >
              <div className={styles.hourToken}>1 hr</div>
              <div className={styles.trackBranch} aria-hidden="true">
                <span />
                <span />
              </div>
              <div className={styles.trackOptions}>
                <span>Paid task</span>
                <span>See Maya</span>
              </div>
            </div>

            <div className={styles.controlsRow}>
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => run({ type: "not_sure" })}
              >
                Not sure yet — show a small preview
              </button>
            </div>
            <p className={styles.discoverPrompt}>
              <span className={styles.spark} aria-hidden="true">✳</span>
              After you choose, both options stay on this board so you can move the cost marker
              between them.
            </p>
          </div>
        ) : (
          <div className={styles.stage}>
            <div className={styles.routeBanner} data-route={routeKind}>
              <div className={styles.routeIcon} aria-hidden="true">
                {routeKind === "transfer" ? "↗" : routeKind === "preview" ? "◌" : "↺"}
              </div>
              <div>
                <p className={styles.eyebrow}>Why this move · {routeLabel}</p>
                <strong>{state.routeReason}</strong>
              </div>
            </div>

            <div className={styles.stageIntro}>
              <p className={styles.eyebrow}>{currentCase.eyebrow}</p>
              <h4 ref={stageHeadingRef} tabIndex={-1} className={styles.stageHeading}>
                {currentCase.prompt}
              </h4>
              <p>
                {currentCase.context} {currentCase.sourceNote}
              </p>
            </div>

            <div className={styles.modeRow}>
              <span>Show this board as</span>
              <div className={styles.segmented} role="group" aria-label="Display format">
                <button
                  type="button"
                  aria-pressed={state.viewMode === "visual"}
                  onClick={() => localDispatch({ type: "set_view", viewMode: "visual" })}
                >
                  Diagram
                </button>
                <button
                  type="button"
                  aria-pressed={state.viewMode === "text"}
                  onClick={() => localDispatch({ type: "set_view", viewMode: "text" })}
                >
                  Text equivalent
                </button>
              </div>
            </div>

            {state.preview || state.skipped ? (
              <p className={styles.casePill} role="status">
                Preview only — “Not sure yet” is not a miss and records no penalty. Move the marker
                when you want; both uses stay visible.
              </p>
            ) : null}

            <div
              className={styles.board}
              data-view={state.viewMode}
              role="group"
              aria-label={`Same board with two options. Chosen: ${currentCase.chosen.title}. Left behind: ${currentCase.alternative.title}.`}
            >
              <div className={styles.boardHead}>
                <span className={styles.caseBadge}>
                  {state.caseId === "initial"
                    ? "Original case"
                    : state.caseId === "parallel"
                      ? "Parallel case"
                      : "Transfer context"}
                </span>
                <span className={styles.boardHint}>
                  Choose an option card to place the marker. Arrow keys move it between cards.
                </span>
              </div>

              <div className={styles.boardOptions}>
                <OptionCard
                  ref={chosenRef}
                  destination="chosen"
                  eyebrow="CHOSEN"
                  option={currentCase.chosen}
                  state={state}
                  onPlace={place}
                  onArrow={moveWithArrow}
                />
                <div className={styles.boardLink} aria-hidden="true">
                  <span>one use only</span>
                  <span className={styles.notEqual}>↔</span>
                </div>
                <OptionCard
                  ref={alternativeRef}
                  destination="alternative"
                  eyebrow="LEFT BEHIND"
                  option={currentCase.alternative}
                  state={state}
                  onPlace={place}
                  onArrow={moveWithArrow}
                />
              </div>

              <p className={styles.boardMeta}>
                Marker position:{" "}
                <strong>
                  {state.marker === "chosen"
                    ? `CHOSEN — ${currentCase.chosen.title}`
                    : state.marker === "alternative"
                      ? `LEFT BEHIND — ${currentCase.alternative.title}`
                      : "not placed yet"}
                </strong>
                {firstPlacementForCase ? (
                  <>
                    {" "}
                    · First placement on record:{" "}
                    {firstPlacementForCase === "chosen" ? "CHOSEN" : "LEFT BEHIND"}
                  </>
                ) : null}
                {state.correctionMode
                  ? " · Moving the marker now preserves that first placement."
                  : ""}
              </p>

              {state.viewMode === "text" ? (
                <dl className={styles.textEquivalent}>
                  <div>
                    <dt>Chosen use</dt>
                    <dd>
                      {currentCase.chosen.title} — {currentCase.chosen.value}
                    </dd>
                  </div>
                  <div>
                    <dt>Option left behind</dt>
                    <dd>
                      {currentCase.alternative.title} — {currentCase.alternative.value}
                    </dd>
                  </div>
                  <div>
                    <dt>Marker</dt>
                    <dd>
                      {state.marker === "chosen"
                        ? "On the chosen option"
                        : state.marker === "alternative"
                          ? "On the option left behind"
                          : "Not placed"}
                    </dd>
                  </div>
                  <div>
                    <dt>Concept</dt>
                    <dd>
                      Opportunity cost is the value of the best option you gave up, not the option
                      you chose.
                    </dd>
                  </div>
                </dl>
              ) : null}
            </div>

            <div className={styles.feedbackRow} role="status" aria-live="polite">
              {state.feedback ? (
                <div
                  className={
                    state.marker === "alternative" && !state.preview
                      ? styles.successInsight
                      : styles.repairInsight
                  }
                >
                  <span className={styles.insightMark} aria-hidden="true">
                    {state.marker === "alternative" ? "✓" : "↺"}
                  </span>
                  <div>
                    <strong>{state.feedback}</strong>
                    <p>{state.routeReason}</p>
                  </div>
                </div>
              ) : (
                <p className={styles.quietNote}>
                  Move the marker to the value you gave up. Nothing here is scored or labeled as a
                  trait; your first placement stays on record.
                </p>
              )}
            </div>

            <div className={styles.controlsRow}>
              {state.marker !== null ? (
                <button
                  type="button"
                  className="btn btn-ghost"
                  onClick={() => run({ type: "change_first_answer" })}
                >
                  Change my first answer
                </button>
              ) : null}
              {state.choice ? (
                <button
                  type="button"
                  className="btn btn-ghost"
                  onClick={() =>
                    run({
                      type: "try_other_choice",
                      choice: state.choice === "task" ? "maya" : "task",
                    })
                  }
                >
                  Try the other choice
                </button>
              ) : null}
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => localDispatch({ type: "toggle_condition" })}
                aria-expanded={state.showCondition}
              >
                {state.showCondition ? "Hide the changed condition" : "Change one condition"}
              </button>
            </div>
            <p className={styles.inlineHint}>
              “Try the other choice” changes the underlying hour choice and starts the marker fresh;
              “Change my first answer” moves this marker and keeps your first placement.
            </p>

            {state.showCondition ? (
              <p className={styles.conditionNote} role="status">
                Maya has to cancel, and a neighbor offers $10 for a quick errand. If the $30 task is
                still your choice, compare it with the best available alternative now. The
                opportunity cost can change when the options change — the right marker is not a
                fixed personal label.
              </p>
            ) : null}

            {state.responses.length > 0 ? (
              <div
                className={styles.caseTabs}
                role="group"
                aria-label="Try the same distinction in another case"
              >
                <span className={styles.caseTabsLabel}>Same board, new values:</span>
                {OPPORTUNITY_COST_CASE_ORDER.filter((caseId) => caseId !== state.caseId).map(
                  (caseId) => (
                    <button
                      key={caseId}
                      type="button"
                      className={styles.caseTab}
                      onClick={() => run({ type: "next_case", caseId })}
                    >
                      {caseId === "parallel"
                        ? "Parallel case: $20 lunch budget"
                        : caseId === "transfer"
                          ? "Transfer context: two paid tasks"
                          : "Original hour choice"}
                    </button>
                  ),
                )}
              </div>
            ) : null}

            <div className={styles.explanationRow}>
              <button
                type="button"
                className={styles.explainButton}
                onClick={() => localDispatch({ type: "toggle_full_explanation" })}
                aria-expanded={state.showFullExplanation}
              >
                {state.showFullExplanation ? "Hide the fuller explanation" : "Explain the full idea"}
              </button>
              <button
                type="button"
                className={styles.explainButton}
                onClick={() => localDispatch({ type: "toggle_why" })}
                aria-expanded={state.showWhy}
              >
                {state.showWhy ? "Hide why this activity" : "Why this activity?"}
              </button>
            </div>
            {state.showFullExplanation ? (
              <p className={styles.fullExplanation}>{OPPORTUNITY_FULL_EXPLANATION}</p>
            ) : null}
            {state.showWhy ? (
              <p className={styles.fullExplanation}>
                {view.purpose.whyThisMove} It is a session-local repair slice, not a score,
                placement or trait label. {OPPORTUNITY_SOURCE_NOTE}
              </p>
            ) : null}
          </div>
        )}
      </div>

      <details className="mt-3 rounded-md border border-border bg-background/30 p-3 text-xs leading-relaxed text-ink-muted">
        <summary className="cursor-pointer font-mono text-[0.625rem] uppercase tracking-[0.08em] text-accent">
          Inspect evidence, source and correction
        </summary>
        <div className="mt-3 grid gap-3">
          <div>
            <p className="mono-label">First response preserved</p>
            <p className="mt-1">
              {firstResponseRow?.firstResponse
                ? firstResponseRow.firstResponse
                : firstPlacement
                  ? `First marker placement: ${firstPlacement === "chosen" ? "CHOSEN" : "LEFT BEHIND"}`
                  : "No marker placement yet. Choosing the hour use is separate from a cost answer."}
            </p>
          </div>
          <div>
            <p className="mono-label">Observation vs tentative reading</p>
            <p className="mt-1">
              <strong className="text-ink">Observation:</strong> the marker moved to{" "}
              {state.marker === "chosen"
                ? `the chosen option (${currentCase.chosen.title})`
                : state.marker === "alternative"
                  ? `the option left behind (${currentCase.alternative.title})`
                  : "no option yet"}
              .
            </p>
            <p className="mt-1">
              <strong className="text-ink">Tentative reading:</strong> {handoff.routeReason} This
              is a next-move reading only, never a trait, preference or engagement claim inferred
              from clicks, speed or time.
            </p>
          </div>
          <div>
            <p className="mono-label">Source and concept evidence</p>
            <p className="mt-1">{view.target.relationship}</p>
            <p className="mt-1">{view.fullExplanation}</p>
            <p className="mt-1 text-ink-faint">{view.sourceNote}</p>
            <ul className="mt-1.5 list-disc space-y-1 pl-4 text-ink-faint">
              {view.provenance.claims.map((claim) => (
                <li key={claim.id}>
                  {claim.text} ({claim.kind}
                  {claim.grounded ? ", grounded" : ", illustrative"})
                </li>
              ))}
            </ul>
            <p className="mt-1 break-all font-mono text-[0.625rem] text-ink-faint">
              Grounded in{" "}
              {view.provenance.sourceRefs.map((ref) => `${ref.kind}:${ref.id}`).join(", ")}
            </p>
          </div>
          <div>
            <p className="mono-label">Activity evidence log</p>
            {evidence.length === 0 ? (
              <p className="mt-1">No responses recorded yet.</p>
            ) : (
              <ol className="mt-1.5 space-y-2">
                {evidence.map((row, index) => (
                  <li
                    key={`${row.id}:${index}`}
                    className="rounded-md border border-border/70 bg-background/25 p-2"
                  >
                    <p className="font-mono text-[0.625rem] text-ink-faint">
                      {view.fresh
                        ? "not stored — fresh session"
                        : row.id.startsWith("eva_")
                          ? row.id
                          : "not stored"}{" "}
                      · {row.action}
                    </p>
                    <p className="mt-0.5">
                      Consequence: {row.consequence} Outcome: {row.outcome}.
                    </p>
                    {row.correctedFrom ? (
                      <p className="mt-0.5">Corrected from: {row.correctedFrom}.</p>
                    ) : null}
                    {row.statedIntent ? (
                      <p className="mt-0.5">Explicit learner statement: “{row.statedIntent}”.</p>
                    ) : null}
                    <ul className="mt-1 space-y-0.5">
                      {row.channels.map((channel, channelIndex) => (
                        <li key={channelIndex}>
                          <span className="font-mono text-[0.625rem] uppercase tracking-[0.06em] text-ink-faint">
                            {channelLabel(channel.channel)}:
                          </span>{" "}
                          {channel.summary} ({channel.interpretation})
                        </li>
                      ))}
                    </ul>
                  </li>
                ))}
              </ol>
            )}
          </div>
          <div>
            <p className="mono-label">Correction</p>
            <p className="mt-1">
              Use “Change my first answer” to move the same marker while keeping your first
              placement on record. Your lesson checks and gates are never changed by this activity.
            </p>
            {view.fresh ? (
              <p className="mt-1.5 text-ink-faint">
                Fresh-start session: this response stays in this page and is not written to learner
                memory.
              </p>
            ) : latestObservationId ? (
              <p className="mt-1.5 flex flex-wrap items-center gap-2">
                <Link href="/memory" className="text-accent hover:underline">
                  Inspect or correct this evidence in Memory
                </Link>
                <span className="break-all font-mono text-[0.625rem] text-ink-faint">
                  {latestObservationId}
                </span>
              </p>
            ) : (
              <p className="mt-1.5 text-ink-faint">
                Your first response will be saved as activity evidence when you place the marker.
              </p>
            )}
          </div>
          <div>
            <p className="mono-label">Attention at this boundary</p>
            <p className="mt-1">
              {attention.kind} — {attention.reason}
            </p>
          </div>
        </div>
      </details>
    </section>
  );
}

function ChoiceButton({
  title,
  detail,
  icon,
  onClick,
}: {
  title: string;
  detail: string;
  icon: string;
  onClick: () => void;
}) {
  return (
    <button type="button" className={styles.choiceCard} onClick={onClick}>
      <span className={styles.choiceIcon} aria-hidden="true">{icon}</span>
      <span className={styles.choiceText}>
        <strong>{title}</strong>
        <small>{detail}</small>
      </span>
      <span className={styles.choiceArrow} aria-hidden="true">↗</span>
    </button>
  );
}

function OptionCard({
  ref,
  destination,
  eyebrow,
  option,
  state,
  onPlace,
  onArrow,
}: {
  ref: React.RefObject<HTMLButtonElement | null>;
  destination: OpportunityDestination;
  eyebrow: string;
  option: { title: string; detail: string; value: string; short: string };
  state: OpportunityState;
  onPlace: (destination: OpportunityDestination) => void;
  onArrow: (from: OpportunityDestination, key: string) => void;
}) {
  const hasMarker = state.marker === destination;
  const showsConsequence = state.consequenceMarker === destination;
  return (
    <button
      ref={ref}
      type="button"
      className={styles.boardOption}
      data-destination={destination}
      data-marker={hasMarker}
      data-consequence={showsConsequence}
      aria-pressed={hasMarker}
      aria-label={`${eyebrow}: ${option.title}, ${option.value}. ${
        hasMarker ? "Opportunity-cost marker is here." : "Place opportunity-cost marker here."
      }`}
      onClick={() => onPlace(destination)}
      onKeyDown={(event) => onArrow(destination, event.key)}
    >
      <span className={styles.boardOptionTop}>
        <small>{eyebrow}</small>
        {showsConsequence && !hasMarker ? (
          <span className={styles.consequenceBadge}>best alternative given up</span>
        ) : null}
      </span>
      <strong>{option.title}</strong>
      <em>{option.detail}</em>
      <span className={styles.optionValue}>{option.value}</span>
      <span className={styles.markerSlot} aria-hidden="true">
        {hasMarker ? (
          <span className={styles.markerToken}>opportunity cost</span>
        ) : (
          <span className={styles.markerGhost}>place marker</span>
        )}
      </span>
      {showsConsequence && hasMarker ? (
        <span className={styles.markerNote}>that is the option left behind</span>
      ) : null}
    </button>
  );
}
