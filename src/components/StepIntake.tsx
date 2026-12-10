import React, { useState } from 'react';
import { ArrowRight, BookOpen, Compass, Layers } from 'lucide-react';
import type { MemoryBundle } from '../../shared/types.ts';

interface StepIntakeProps {
  memory: MemoryBundle | null;
  loading: boolean;
  onStartSession: (topic: string, goal: string) => void;
  onInspectMemory: () => void;
}

const STARTER_TOPICS = [
  {
    topic: 'JavaScript Closures & Lexical Scope',
    goal: 'Build deep intuition for execution contexts, memory retention, and closure traps in callbacks.',
    category: 'Programming · JS Sandbox',
  },
  {
    topic: 'Rust Ownership, Borrowing & Lifetimes',
    goal: 'Stop fighting the borrow checker by internalizing aliasing vs. mutability invariants.',
    category: 'Systems · Rust Trace',
  },
  {
    topic: 'Bayes Theorem & Conditional Probability',
    goal: 'Move beyond plugging numbers into formulas to geometric and base-rate intuition.',
    category: 'Mathematics · Derivation',
  },
  {
    topic: 'SQL Window Functions & Query Execution Order',
    goal: 'Reason accurately about PARTITION BY, framing clauses, and logical evaluation order.',
    category: 'Data · SQL Trace',
  },
];

export const StepIntake: React.FC<StepIntakeProps> = ({
  memory,
  loading,
  onStartSession,
  onInspectMemory,
}) => {
  const [topic, setTopic] = useState('');
  const [goal, setGoal] = useState('');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!topic.trim() || loading) return;
    onStartSession(topic.trim(), goal.trim());
  };

  const trackedConcepts = memory ? Object.values(memory.conceptGraph.concepts) : [];
  const accuracyRate =
    memory && memory.conceptGraph.assumptionsTotal > 0
      ? Math.round(
          (memory.conceptGraph.assumptionsAccurate / memory.conceptGraph.assumptionsTotal) * 100,
        )
      : null;

  return (
    <div className="max-w-[1440px] mx-auto px-4 sm:px-8 py-10 sm:py-14">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-start">
        {/* Left 7 columns: Primary Intake Stage */}
        <section className="lg:col-span-7 space-y-8">
          <div className="space-y-4">
            <div className="text-xs font-mono text-[#52525B] tabular-nums">
              01 · Topic Intake & Cognitive Calibration
            </div>
            <h1 className="text-3xl sm:text-5xl font-bold tracking-tight text-[#111827] leading-[1.1] max-w-2xl">
              Separate what you truly understand from what you guessed.
            </h1>
            <p className="text-base text-[#52525B] leading-relaxed max-w-[65ch]">
              Enter any concept, language, or discipline. Episteme gauges your depth and breadth,
              builds a 3 to 5 module adaptive path, tests prerequisite links to spot lucky guesses
              or extension gaps, and refines its model of how you learn across sessions.
            </p>
          </div>

          <form
            onSubmit={handleSubmit}
            className="bg-[#FFFFFF] border border-[#E4E4E7] rounded-sm p-6 sm:p-8 space-y-6"
          >
            <div className="space-y-2">
              <label
                htmlFor="episteme-topic"
                className="block text-sm font-medium text-[#111827]"
              >
                Topic or concept to master
              </label>
              <input
                id="episteme-topic"
                type="text"
                required
                maxLength={240}
                disabled={loading}
                value={topic}
                onChange={(e) => setTopic(e.target.value)}
                placeholder="e.g., Backpropagation & Chain Rule, Async Event Loop, TCP Congestion Control..."
                className="w-full px-4 py-3 text-base text-[#111827] bg-[#FAFAF9] border border-[#E4E4E7] rounded-sm focus:bg-[#FFFFFF] focus:outline-none focus:border-[#1D4ED8] transition-colors"
              />
            </div>

            <div className="space-y-2">
              <label
                htmlFor="episteme-goal"
                className="block text-sm font-medium text-[#111827]"
              >
                Learning intent <span className="text-[#71717A] font-normal">(optional)</span>
              </label>
              <textarea
                id="episteme-goal"
                rows={2}
                maxLength={500}
                disabled={loading}
                value={goal}
                onChange={(e) => setGoal(e.target.value)}
                placeholder="e.g., Focus on edge cases in production code, or build intuitive proofs from first principles..."
                className="w-full px-4 py-2.5 text-sm text-[#111827] bg-[#FAFAF9] border border-[#E4E4E7] rounded-sm focus:bg-[#FFFFFF] focus:outline-none focus:border-[#1D4ED8] transition-colors resize-none"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-4 pt-2 border-t border-[#E4E4E7]">
              <span className="text-xs text-[#52525B]">
                Starts with a 6-item diagnostic across depth and breadth.
              </span>
              <button
                type="submit"
                disabled={loading || !topic.trim()}
                className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-sm transition-colors disabled:opacity-50 cursor-pointer"
              >
                <span>{loading ? 'Generating Diagnostic…' : 'Begin Diagnostic Gauge'}</span>
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
          </form>

          {/* Suggested Starters */}
          <div className="space-y-3">
            <h2 className="text-sm font-semibold text-[#111827]">Structured starting points</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {STARTER_TOPICS.map((starter) => (
                <button
                  key={starter.topic}
                  type="button"
                  disabled={loading}
                  onClick={() => {
                    setTopic(starter.topic);
                    setGoal(starter.goal);
                  }}
                  className="text-left bg-[#FFFFFF] border border-[#E4E4E7] hover:border-[#1D4ED8] rounded-sm p-4 transition-colors space-y-1.5 cursor-pointer"
                >
                  <div className="text-xs text-[#52525B] font-mono">{starter.category}</div>
                  <div className="text-sm font-semibold text-[#111827]">{starter.topic}</div>
                  <div className="text-xs text-[#52525B] leading-relaxed line-clamp-2">
                    {starter.goal}
                  </div>
                </button>
              ))}
            </div>
          </div>
        </section>

        {/* Right 5 columns: File-Based Longitudinal Memory Grounding */}
        <aside className="lg:col-span-5 space-y-6">
          <div className="bg-[#FFFFFF] border border-[#E4E4E7] rounded-sm divide-y divide-[#E4E4E7]">
            <div className="p-6 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-base font-semibold text-[#111827]">
                  Longitudinal Memory Grounding
                </h2>
                <button
                  type="button"
                  onClick={onInspectMemory}
                  className="text-xs font-medium text-[#1D4ED8] hover:underline cursor-pointer whitespace-nowrap"
                >
                  Inspect files
                </button>
              </div>
              <p className="text-xs text-[#52525B] leading-relaxed">
                Every session reads your on-disk Markdown & JSON memory files so diagnostics,
                assumptions, and challenge formats adapt to your long-term learning patterns.
              </p>
            </div>

            <div className="grid grid-cols-3 divide-x divide-[#E4E4E7] text-center">
              <div className="p-4">
                <div className="font-mono text-xl font-semibold text-[#111827] tabular-nums">
                  {memory?.conceptGraph.totalSessions ?? 0}
                </div>
                <div className="text-xs text-[#52525B] mt-0.5">Sessions</div>
              </div>
              <div className="p-4">
                <div className="font-mono text-xl font-semibold text-[#111827] tabular-nums">
                  {trackedConcepts.length}
                </div>
                <div className="text-xs text-[#52525B] mt-0.5">Concepts</div>
              </div>
              <div className="p-4">
                <div className="font-mono text-xl font-semibold text-[#111827] tabular-nums">
                  {accuracyRate !== null ? `${accuracyRate}%` : '—'}
                </div>
                <div className="text-xs text-[#52525B] mt-0.5">Model Calib.</div>
              </div>
            </div>

            {trackedConcepts.length > 0 ? (
              <div className="p-6 space-y-3">
                <div className="text-xs font-medium text-[#52525B]">Recent tracked concepts</div>
                <div className="divide-y divide-[#E4E4E7]">
                  {trackedConcepts.slice(0, 4).map((c) => (
                    <div
                      key={c.topic}
                      className="py-2.5 first:pt-0 last:pb-0 flex items-center justify-between gap-3 text-xs"
                    >
                      <button
                        type="button"
                        onClick={() => setTopic(c.topic)}
                        className="font-medium text-[#111827] hover:text-[#1D4ED8] text-left truncate cursor-pointer"
                      >
                        {c.topic}
                      </button>
                      <span className="font-mono text-[#52525B] tabular-nums shrink-0">
                        D:{c.depthScore} · B:{c.breadthScore}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <div className="p-6 space-y-3 text-xs text-[#52525B]">
                <div className="flex items-start gap-2.5">
                  <Compass className="w-4 h-4 text-[#1D4ED8] shrink-0 mt-0.5" aria-hidden="true" />
                  <span>
                    <strong className="text-[#111827]">Depth & breadth mapping:</strong> Initial
                    diagnostic isolates foundational gaps from missing extensions.
                  </span>
                </div>
                <div className="flex items-start gap-2.5">
                  <Layers className="w-4 h-4 text-[#1D4ED8] shrink-0 mt-0.5" aria-hidden="true" />
                  <span>
                    <strong className="text-[#111827]">Causal inference:</strong> Cross-checks
                    prerequisite items to separate real intuition from lucky guesses.
                  </span>
                </div>
                <div className="flex items-start gap-2.5">
                  <BookOpen className="w-4 h-4 text-[#1D4ED8] shrink-0 mt-0.5" aria-hidden="true" />
                  <span>
                    <strong className="text-[#111827]">Meta-learning memory:</strong> Records how
                    you approach challenges and updates future strategies on disk.
                  </span>
                </div>
              </div>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
};
