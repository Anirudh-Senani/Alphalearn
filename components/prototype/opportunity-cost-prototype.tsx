"use client";

import { useEffect, useReducer, useRef } from "react";

import {
  INITIAL_OPPORTUNITY_STATE,
  OPPORTUNITY_COST_CASE_ORDER,
  OPPORTUNITY_FULL_EXPLANATION,
  OPPORTUNITY_SOURCE_NOTE,
  currentOpportunityCase,
  opportunityReducer,
  type OpportunityChoice,
  type OpportunityDestination,
  type OpportunityState,
  type OpportunityViewMode,
} from "@/lib/activity/opportunity-cost";

import styles from "./opportunity-cost-prototype.module.css";

export function OpportunityCostPrototype() {
  const [state, dispatch] = useReducer(opportunityReducer, INITIAL_OPPORTUNITY_STATE);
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
    const resetToChoose = stageChanged && state.stage === "choose" && previousStage.current === "compare";
    if (enteredCompare || resetToChoose) {
      stageHeadingRef.current?.focus();
    }
    previousStage.current = state.stage;
    previousCaseId.current = state.caseId;
  }, [state.stage, state.caseId]);

  function place(destination: OpportunityDestination) {
    if (state.stage !== "compare" || !state.choice) return;
    dispatch({ type: "place_marker", marker: destination });
  }

  function moveWithArrow(from: OpportunityDestination, key: string) {
    if (state.stage !== "compare" || !state.choice) return;
    if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(key)) return;
    const to: OpportunityDestination = from === "chosen" ? "alternative" : "chosen";
    place(to);
    (to === "chosen" ? chosenRef : alternativeRef).current?.focus();
  }

  const routeKind =
    state.stage === "choose"
      ? "choice"
      : state.preview || state.skipped
        ? "preview"
        : state.correctionMode
          ? "repair"
          : state.marker === "alternative"
            ? state.caseId === "initial"
              ? "transfer"
              : "transfer"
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
    <div className={styles.page}>
      <header className={styles.topline}>
        <div>
          <p className="mono-label">AlphaLearn · activity engine slice</p>
          <h1 className={styles.heading}>What does a choice cost?</h1>
        </div>
        <span className={styles.prototypeTag}>Opportunity cost · compare / mark</span>
      </header>

      <nav className={styles.progress} aria-label="Activity steps">
        <Step number="01" label="Choose a use" current={state.stage === "choose"} done={state.stage !== "choose"} />
        <span aria-hidden="true" className={styles.progressLine} />
        <Step
          number="02"
          label="Place the cost marker"
          current={state.stage === "compare" && state.marker === null}
          done={state.marker !== null}
        />
        <span aria-hidden="true" className={styles.progressLine} />
        <Step
          number="03"
          label="Compare or correct"
          current={state.marker !== null}
          done={false}
        />
      </nav>

      <div className={styles.workbench}>
        {state.stage === "choose" ? (
          <div className={styles.stage}>
            <div className={styles.stageIntro}>
              <p className={styles.eyebrow}>A small choice, with a real trade-off</p>
              <h2 ref={stageHeadingRef} tabIndex={-1} className={styles.stageHeading}>
                You have one free hour before dinner.
              </h2>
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
                onClick={() => dispatch({ type: "choose_use", choice: "task" })}
              />
              <ChoiceButton
                title="Meet Maya"
                detail="Catch up with a friend"
                icon="◌"
                onClick={() => dispatch({ type: "choose_use", choice: "maya" })}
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
                onClick={() => dispatch({ type: "not_sure" })}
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
              <h2 ref={stageHeadingRef} tabIndex={-1} className={styles.stageHeading}>
                {currentCase.prompt}
              </h2>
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
                  onClick={() => dispatch({ type: "set_view", viewMode: "visual" })}
                >
                  Diagram
                </button>
                <button
                  type="button"
                  aria-pressed={state.viewMode === "text"}
                  onClick={() => dispatch({ type: "set_view", viewMode: "text" })}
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
              onKeyDown={(event) => {
                if (event.target === event.currentTarget) return;
              }}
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
                  className={state.marker === "alternative" && !state.preview ? styles.successInsight : styles.repairInsight}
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
                  Move the marker to the value you gave up. Nothing is scored or labeled here; your
                  first placement stays on record.
                </p>
              )}
            </div>

            <div className={styles.controlsRow}>
              {state.marker !== null ? (
                <button
                  type="button"
                  className="btn btn-ghost"
                  onClick={() => dispatch({ type: "change_first_answer" })}
                >
                  Change my first answer
                </button>
              ) : null}
              {state.choice ? (
                <button
                  type="button"
                  className="btn btn-ghost"
                  onClick={() =>
                    dispatch({
                      type: "try_other_choice",
                      choice: state.choice === "task" ? "maya" : "task",
                    } satisfies { type: "try_other_choice"; choice: OpportunityChoice })
                  }
                >
                  Try the other choice
                </button>
              ) : null}
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => dispatch({ type: "toggle_condition" })}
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
              <div className={styles.caseTabs} role="group" aria-label="Try the same distinction in another case">
                <span className={styles.caseTabsLabel}>Same board, new values:</span>
                {OPPORTUNITY_COST_CASE_ORDER.filter((caseId) => caseId !== state.caseId).map(
                  (caseId) => (
                    <button
                      key={caseId}
                      type="button"
                      className={styles.caseTab}
                      onClick={() => dispatch({ type: "next_case", caseId })}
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
                onClick={() => dispatch({ type: "toggle_full_explanation" })}
                aria-expanded={state.showFullExplanation}
              >
                {state.showFullExplanation ? "Hide the fuller explanation" : "Explain the full idea"}
              </button>
              <button
                type="button"
                className={styles.explainButton}
                onClick={() => dispatch({ type: "toggle_why" })}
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
                This board keeps both options visible so the distinction between the chosen use and
                the value left behind stays perceptible while you act. It is a session-local repair
                slice, not a score, placement or trait label. {OPPORTUNITY_SOURCE_NOTE}
              </p>
            ) : null}
          </div>
        )}
      </div>

      <footer className={styles.footer}>
        <p>
          Isolated prototype slice: verified envelope, no learner persistence. Answers stay in this
          page log and do not change a profile or gate.
        </p>
        <button
          type="button"
          className={styles.resetButton}
          onClick={() => dispatch({ type: "reset" })}
        >
          Start over
        </button>
      </footer>
    </div>
  );
}

function Step({
  number,
  label,
  current,
  done,
}: {
  number: string;
  label: string;
  current: boolean;
  done: boolean;
}) {
  return (
    <div
      className={styles.step}
      data-current={current}
      data-done={done}
      aria-current={current ? "step" : undefined}
    >
      <span className={styles.stepNumber} aria-hidden="true">{done ? "✓" : number}</span>
      <span>{label}</span>
      <span className="sr-only">{current ? " current step" : done ? " done" : " upcoming"}</span>
    </div>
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
