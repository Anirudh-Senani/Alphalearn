"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";

import { finishFinalAction } from "@/app/sessions/[id]/final-actions";
import { GamePanel } from "@/components/session/game-panel";
import type { GamePanelView } from "@/lib/artifact/game-view";

/**
 * The composite three-phase game that closes the final review. The countdown
 * still applies; if it runs out, the final closes with whatever held so far.
 */
export function FinalGameStage({
  sessionId,
  game,
  deadlineAt,
}: {
  sessionId: string;
  game: GamePanelView;
  deadlineAt: string;
}) {
  const router = useRouter();
  const deadline = useMemo(() => new Date(deadlineAt).getTime(), [deadlineAt]);
  const [remaining, setRemaining] = useState(() =>
    Math.max(0, Math.ceil((deadline - Date.now()) / 1000)),
  );
  const expired = useRef(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const tick = () => setRemaining(Math.max(0, Math.ceil((deadline - Date.now()) / 1000)));
    tick();
    const id = window.setInterval(tick, 500);
    return () => window.clearInterval(id);
  }, [deadline]);

  useEffect(() => {
    if (remaining > 0 || expired.current) return;
    expired.current = true;
    void (async () => {
      try {
        const state = await finishFinalAction({ sessionId, reason: "timeout" });
        if (state.status === "error") {
          setError(state.message);
          return;
        }
        router.refresh();
      } catch {
        setError("The final review could not be closed. Try again.");
      }
    })();
  }, [remaining, router, sessionId]);

  const timerLabel = `${String(Math.floor(remaining / 60)).padStart(2, "0")}:${String(
    remaining % 60,
  ).padStart(2, "0")}`;

  return (
    <div className="space-y-6">
      <section className="quiet-panel p-6">
        <div className="flex flex-wrap items-baseline justify-between gap-3">
          <div>
            <p className="mono-label">Final review · composite game</p>
            <h2 className="serif-title mt-1.5 text-2xl">One decision game across the critical nodes</h2>
          </div>
          <span
            role="timer"
            aria-label="Time remaining"
            className={`font-mono text-sm tabular-nums ${
              remaining <= 30 ? "text-warning" : "text-ink-muted"
            }`}
          >
            {timerLabel}
          </span>
        </div>
        {game.status === "verified" && (game.title || game.subtitle) ? (
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-ink-muted">
            {game.subtitle || game.goal || "Meet the goal across all three phases."}
          </p>
        ) : null}
        {error ? (
          <p className="mt-3 rounded-md border border-danger/40 bg-danger/10 px-3 py-2 text-xs text-danger">
            {error}
          </p>
        ) : null}
      </section>
      <GamePanel sessionId={sessionId} initial={game} />
    </div>
  );
}
