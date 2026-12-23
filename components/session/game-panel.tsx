"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";

import {
  answerGameInsightAction,
  decideGameAction,
  submitGameAction,
} from "@/app/sessions/[id]/game-actions";
import type { GameInsightView, GamePanelView, GameRunResultView } from "@/lib/artifact/game-view";
import { GameMessageSchema, type GameMessage } from "@/lib/artifact/game-spec";

function seedForKey(key: string | null): number {
  if (!key) return 1;
  const value = Number.parseInt(key.slice(0, 8), 16);
  return Number.isFinite(value) ? (value % 900_000) + 1 : 1;
}

/**
 * Host-side frame for a verified decision game. The sandbox owns only the
 * scene and choices; this panel listens to the frame's run messages, asks the
 * server to replay and grade the action ids, and shows the derived insight.
 */
export function GamePanel({
  sessionId,
  initial,
  variant = "section",
  onGraded,
  onDecided,
}: {
  sessionId: string;
  initial: GamePanelView;
  variant?: "section" | "plain";
  onGraded?: (result: GameRunResultView) => void;
  onDecided?: (result: { open: boolean; cleared: boolean }) => void;
}) {
  const router = useRouter();
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const [view, setView] = useState(initial);
  const [message, setMessage] = useState<GameMessage | null>(null);
  const [result, setResult] = useState<GameRunResultView | null>(null);
  const [insight, setInsight] = useState<GameInsightView | null>(initial.insight);
  const [answered, setAnswered] = useState(initial.answered);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [decided, setDecided] = useState(false);
  const [gradedSig, setGradedSig] = useState<string | null>(null);

  useEffect(() => {
    setView(initial);
    setInsight(initial.insight);
    setAnswered(initial.answered);
    setDecided(false);
  }, [initial]);

  useEffect(() => {
    setMessage(null);
    setResult(null);
    setGradedSig(null);
    setError(null);
  }, [initial.key]);

  useEffect(() => {
    if (message && message.trace.length === 0) {
      setGradedSig(null);
    }
  }, [message]);

  useEffect(() => {
    function onMessage(event: MessageEvent) {
      const frame = iframeRef.current;
      if (!frame || event.source !== frame.contentWindow) return;
      const parsed = GameMessageSchema.safeParse(event.data);
      if (!parsed.success) return;
      setMessage(parsed.data);
    }
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [view.key, view.status]);

  const seed = useMemo(() => seedForKey(view.key), [view.key]);
  const ready = Boolean(message && (message.ready === true || message.status !== "playing"));
  const signature = message
    ? `${message.seed}:${message.trace.map((entry) => entry.id).join(",")}`
    : null;
  const justGraded = Boolean(signature && gradedSig === signature);

  async function grade() {
    if (!message || !view.key || busy) return;
    setBusy(true);
    setError(null);
    try {
      const state = await submitGameAction({
        sessionId,
        gameKey: view.key,
        context: view.context,
        ...(view.nodeId ? { nodeId: view.nodeId } : {}),
        seed: message.seed,
        actionIds: message.trace.map((entry) => entry.id),
      });
      if (state.status === "error") {
        setError(state.message);
        return;
      }
      if (state.status === "playing") {
        setError("That run was not finished yet. Keep playing until the choices run out.");
        return;
      }
      setResult(state.result);
      setInsight(state.result.insight);
      setAnswered(null);
      setGradedSig(signature);
      setView((current) => ({
        ...current,
        won: state.result.won,
        failedRuns: state.result.failedRuns,
        needsDecision: state.result.needsDecision,
        decided: state.result.decided,
        failed: state.result.failed,
        open: state.result.open,
        insight: state.result.insight,
        runs: current.runs + 1,
      }));
      onGraded?.(state.result);
      router.refresh();
    } catch {
      setError("The connection dropped. Try grading the run again.");
    } finally {
      setBusy(false);
    }
  }

  async function decide() {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const state = await decideGameAction({
        sessionId,
        context: view.context,
        ...(view.nodeId ? { nodeId: view.nodeId } : {}),
      });
      if (state.status === "error") {
        setError(state.message);
        return;
      }
      setDecided(true);
      setView((current) => ({ ...current, decided: true, open: true, needsDecision: false }));
      onDecided?.({ open: true, cleared: state.cleared === true });
      if (view.context === "final" || view.context === "diagnostic") router.refresh();
    } catch {
      setError("The checks could not be recorded. Try again.");
    } finally {
      setBusy(false);
    }
  }

  const open = view.open || decided;

  if (view.status === "absent" && !view.key) return null;

  const body = (
    <>
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <div>
          <p className="mono-label">
            {view.context === "diagnostic"
              ? "Blind decision game"
              : view.context === "final"
                ? "Composite decision game"
                : view.context === "quest"
                  ? "Side-quest game"
                  : "Decision game"}
          </p>
          <h3 className="serif-title mt-1.5 text-xl">{view.title}</h3>
        </div>
        <span className="mono-label text-ink-faint">
          {view.status === "failed"
            ? "Not built"
            : view.context === "diagnostic"
              ? view.runs > 0
                ? "Run recorded"
                : "Verified game"
              : view.open && view.failedRuns > 0 && !view.won
                ? "Checks decide"
                : view.won
                  ? "Goal met"
                  : view.runs > 0
                    ? `${view.failedRuns} run${view.failedRuns === 1 ? "" : "s"} recorded`
                    : "Verified game"}
        </span>
      </div>

      {view.status === "failed" ? (
        <p className="mt-3 max-w-2xl rounded-md border border-warning/40 bg-warning/10 px-3 py-2 text-sm leading-relaxed text-warning">
          {view.failureCopy ??
            "We couldn't build an interaction for this lesson. We'll fix this in the next version and get back to you."}
        </p>
      ) : (
        <>
          {view.subtitle ? (
            <p className="mt-2 max-w-2xl text-sm leading-relaxed text-ink-muted">{view.subtitle}</p>
          ) : null}
          {view.goal ? (
            <p className="mt-2 max-w-2xl text-xs leading-relaxed text-ink-faint">
              Goal: {view.goal}
            </p>
          ) : null}

          <div className="mt-4 overflow-hidden rounded-md border border-border bg-background">
            <iframe
              ref={iframeRef}
              key={view.key}
              src={`/api/artifacts/${view.key}?seed=${seed}`}
              title={`Decision game: ${view.title}`}
              sandbox="allow-scripts"
              className="h-[42rem] w-full"
            />
          </div>

          <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 font-mono text-[0.625rem] uppercase tracking-[0.08em] text-ink-faint">
            <span>
              {view.blind
                ? "Choices are recorded and graded after the run."
                : "Choices here are checked against the goal."}
            </span>
            {message && message.trace.length > 0 ? (
              <>
                <span className="tabular-nums">
                  {message.trace.length} decision{message.trace.length === 1 ? "" : "s"} made
                </span>
                {message.phase && message.phase !== "all" ? <span>{message.phase}</span> : null}
              </>
            ) : null}
          </div>
          {message ? (
            <div className="mt-2 h-1 w-full max-w-md overflow-hidden rounded bg-border/60" aria-hidden="true">
              <div
                className="h-full rounded bg-accent/70 transition-[width] duration-300"
                style={{ width: `${Math.round((message.progress ?? 0) * 100)}%` }}
              />
            </div>
          ) : null}

          <div className="mt-3 flex flex-wrap items-center gap-3">
            {ready && !justGraded ? (
              <button type="button" onClick={() => void grade()} disabled={busy} className="btn btn-plein">
                {busy ? "Checking the run…" : view.blind ? "Check my choices" : "Record this run"}
              </button>
            ) : null}
            {justGraded && result && !result.won ? (
              <p className="max-w-xl text-xs leading-relaxed text-ink-muted">
                {result.failed
                  ? "The game could not be built for this step; its checks decide alone."
                  : view.blind
                    ? "This run is graded. You can run the game again from its reset button for another attempt."
                    : "This run fell short of the goal. Use the game's reset button for another attempt."}
              </p>
            ) : null}
            {view.needsDecision && !open && view.context !== "diagnostic" ? (
              <button type="button" onClick={() => void decide()} disabled={busy} className="btn btn-creux">
                Let the checks decide
              </button>
            ) : null}
          </div>

          {view.needsDecision && !open && view.context !== "diagnostic" ? (
            <p className="mt-2 max-w-xl text-xs leading-relaxed text-ink-faint">
              Three runs have not met the goal. You can play again, or let the checks decide.
            </p>
          ) : null}

          {view.howTo ? (
            <details className="mt-2 max-w-2xl text-xs leading-relaxed text-ink-muted">
              <summary className="cursor-pointer font-mono text-[0.625rem] uppercase tracking-[0.08em] text-ink-faint">
                How to play
              </summary>
              <p className="mt-1.5">{view.howTo}</p>
            </details>
          ) : null}
        </>
      )}

      {error ? (
        <p className="mt-3 max-w-2xl rounded-md border border-danger/40 bg-danger/10 px-3 py-2 text-xs text-danger">
          {error}
        </p>
      ) : null}

      {insight && view.status === "verified" ? (
        <InsightCard
          sessionId={sessionId}
          context={view.context}
          nodeId={view.nodeId}
          gameKey={view.key ?? undefined}
          insight={insight}
          answered={answered}
          onAnswered={setAnswered}
        />
      ) : null}
    </>
  );

  if (variant === "plain") return <div className="mt-5 border-t border-border pt-4">{body}</div>;
  return <section className="quiet-panel p-6">{body}</section>;
}

function InsightCard({
  sessionId,
  context,
  nodeId,
  gameKey,
  insight,
  answered,
  onAnswered,
}: {
  sessionId: string;
  context: GamePanelView["context"];
  nodeId?: string;
  gameKey?: string;
  insight: GameInsightView;
  answered: GamePanelView["answered"];
  onAnswered: (answer: GamePanelView["answered"]) => void;
}) {
  const [assumption, setAssumption] = useState(
    insight.patternStatement ?? insight.question ?? insight.summary,
  );
  const [draft, setDraft] = useState(
    insight.patternStatement ?? insight.question ?? insight.summary,
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const next = insight.patternStatement ?? insight.question ?? insight.summary;
    setAssumption(next);
    setDraft(next);
  }, [insight.patternStatement, insight.question, insight.summary]);

  async function answer(response: "confirmed" | "corrected") {
    if (busy) return;
    const text = response === "confirmed" ? assumption : draft;
    if (!text.trim()) {
      setError("Write what the run showed before saving.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const state = await answerGameInsightAction({
        sessionId,
        context,
        ...(nodeId ? { nodeId } : {}),
        ...(gameKey ? { gameKey } : {}),
        response,
        assumption: text.trim(),
        ...(insight.patternId ? { patternId: insight.patternId } : {}),
      });
      if (state.status === "error") {
        setError(state.message);
        return;
      }
      onAnswered({
        response: state.response,
        assumption: state.assumption,
        repair: state.repair,
      });
    } catch {
      setError("The reading could not be saved. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mt-4 rounded-md border border-border bg-background/50 p-4">
      <p className="mono-label">Reading this run</p>
      <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-ink">{insight.summary}</p>
      {insight.patternId && insight.patternStatement ? (
        <p className="mt-2 max-w-2xl text-xs leading-relaxed text-ink-muted">
          <span className="font-mono text-[0.625rem] uppercase tracking-[0.08em] text-accent">
            {insight.patternId}
          </span>{" "}
          {insight.patternStatement}
        </p>
      ) : null}
      {insight.question ? (
        <p className="mt-2 max-w-2xl text-xs leading-relaxed text-ink-muted">{insight.question}</p>
      ) : null}
      {insight.chosen ? (
        <ul className="mt-2 max-w-2xl space-y-1 text-xs leading-relaxed text-ink-muted">
          <li>
            Decision {insight.chosen.turn}: you chose “{insight.chosen.label}”.
          </li>
          {insight.strongMove ? (
            <li>
              Strong move at decision {insight.strongMove.turn}: “{insight.strongMove.label}”
              {insight.strongMove.kind ? ` (${insight.strongMove.kind})` : ""}.
            </li>
          ) : null}
          {insight.counterfactual ? (
            <li>
              Same seed with the informed line: decision {insight.counterfactual.turn} would choose
              “{insight.counterfactual.label}” — {insight.counterfactual.statement}
            </li>
          ) : null}
        </ul>
      ) : null}

      {answered ? (
        <div className="mt-3 border-t border-border pt-3">
          <p className="text-xs leading-relaxed text-ink-muted">
            <span className="font-mono text-[0.625rem] uppercase tracking-[0.08em] text-accent">
              {answered.response === "confirmed" ? "Confirmed" : "Corrected"}
            </span>{" "}
            {answered.assumption}
          </p>
          <p className="mt-2 rounded-md border border-border bg-surface/70 px-3 py-2 text-xs leading-relaxed text-ink-muted">
            {answered.repair}
          </p>
        </div>
      ) : (
        <form
          className="mt-3 border-t border-border pt-3"
          onSubmit={(event) => {
            event.preventDefault();
            void answer("confirmed");
          }}
        >
          <label htmlFor="game-insight-reading" className="mono-label">
            Does this reading fit the run?
          </label>
          <textarea
            id="game-insight-reading"
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            rows={2}
            maxLength={800}
            className="field mt-1.5 min-h-16 text-sm"
          />
          <div className="mt-2 flex flex-wrap gap-2">
            <button type="submit" disabled={busy} className="btn btn-plein">
              {busy ? "Saving…" : "Confirm this reading"}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void answer("corrected")}
              className="btn btn-creux"
            >
              Save correction
            </button>
          </div>
          {error ? (
            <p className="mt-2 text-xs leading-relaxed text-danger">{error}</p>
          ) : null}
        </form>
      )}
    </div>
  );
}
