import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  ArrowUpRight,
  CheckCircle2,
  Compass,
  GitBranch,
  Layers,
} from 'lucide-react';
import { ExerciseRenderer } from './ExerciseRenderer.tsx';
import type {
  ExplorationBranch,
  LearningSession,
  QuizFile,
  UserAnswer,
} from '../../shared/types.ts';

interface StepFinalAndExploreProps {
  session: LearningSession;
  finalQuiz: QuizFile | null;
  loading: boolean;
  onSubmitFinal: (answers: UserAnswer[]) => void;
  onExploreBranch: (branch: ExplorationBranch) => void;
  onStartFreshSession: () => void;
}

export const StepFinalAndExplore: React.FC<StepFinalAndExploreProps> = ({
  session,
  finalQuiz,
  loading,
  onSubmitFinal,
  onExploreBranch,
  onStartFreshSession,
}) => {
  const [answersMap, setAnswersMap] = useState<Record<string, UserAnswer>>({});

  useEffect(() => {
    if (!finalQuiz) return;
    const next: Record<string, UserAnswer> = {};
    for (const q of finalQuiz.questions) {
      const existing = finalQuiz.submission?.answers.find((a) => a.questionId === q.id);
      next[q.id] = existing || { questionId: q.id };
    }
    setAnswersMap(next);
  }, [finalQuiz?.quizKey]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!finalQuiz || loading) return;
    const ordered = finalQuiz.questions.map(
      (q) => answersMap[q.id] || { questionId: q.id },
    );
    onSubmitFinal(ordered);
  };

  // === STEP 9: FINAL MASTERY QUIZ ===
  if (session.currentStep === 9 && finalQuiz && !finalQuiz.evaluation) {
    return (
      <div className="max-w-[1100px] mx-auto px-4 sm:px-8 py-8 sm:py-10 space-y-6">
        <div className="bg-[#FFFFFF] border border-[#E4E4E7] rounded-sm p-6 sm:p-8 space-y-2">
          <div className="text-xs font-mono text-[#1D4ED8] tabular-nums">
            09 · Final Mastery Synthesis Quiz
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold text-[#111827]">{finalQuiz.title}</h1>
          {finalQuiz.conceptBrief && (
            <p className="text-sm text-[#52525B] leading-relaxed max-w-[68ch]">
              {finalQuiz.conceptBrief}
            </p>
          )}
        </div>

        <form onSubmit={handleSubmit} className="space-y-6">
          {finalQuiz.questions.map((q, idx) => (
            <ExerciseRenderer
              key={q.id}
              question={q}
              index={idx}
              answer={answersMap[q.id] || { questionId: q.id }}
              onChange={(updated) =>
                setAnswersMap((prev) => ({ ...prev, [q.id]: updated }))
              }
              disabled={loading}
            />
          ))}

          <div className="bg-[#FFFFFF] border border-[#E4E4E7] rounded-sm p-6 flex flex-wrap items-center justify-between gap-4">
            <span className="text-xs sm:text-sm text-[#52525B]">
              Submitting consolidates your final mastery level into persistent memory and unlocks
              Step 10 Breadth & Depth frontiers.
            </span>
            <button
              type="submit"
              disabled={loading}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-sm transition-colors disabled:opacity-50 cursor-pointer"
            >
              <span>
                {loading
                  ? 'Evaluating Final Quiz & Consolidating Memory…'
                  : 'Complete Final Mastery Quiz'}
              </span>
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </form>
      </div>
    );
  }

  // === STEP 10: MASTERY SYNTHESIS & EXPLORE FURTHER (DEPTH VS BREADTH) ===
  const evalData = finalQuiz?.evaluation;
  const explore = session.explorationMap;

  return (
    <div className="max-w-[1440px] mx-auto px-4 sm:px-8 py-8 sm:py-10 space-y-8">
      {/* Capstone Synthesis Banner */}
      <section className="bg-[#FFFFFF] border border-[#E4E4E7] rounded-sm p-6 sm:p-8 space-y-6">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div className="space-y-2 max-w-3xl">
            <div className="text-xs font-mono text-[#047857] tabular-nums">
              10 · Path Cleared · Explore Further Across Depth & Breadth
            </div>
            <h1 className="text-2xl sm:text-3xl font-bold text-[#111827]">
              {session.topic} — Mastery Consolidated
            </h1>
            <p className="text-sm sm:text-base text-[#52525B] leading-relaxed">
              {explore?.masterySynthesis || evalData?.plainLanguageAssumption}
            </p>
          </div>

          <button
            type="button"
            onClick={onStartFreshSession}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-[#111827] border border-[#E4E4E7] hover:border-[#111827] rounded-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <span>Enter Custom Topic</span>
          </button>
        </div>

        {/* Quantitative Outcome Strip */}
        <div className="grid grid-cols-1 sm:grid-cols-4 border-t border-[#E4E4E7] pt-5 gap-6">
          <div>
            <div className="text-xs text-[#52525B]">Final Synthesis Score</div>
            <div className="font-mono text-2xl font-bold text-[#111827] tabular-nums mt-1">
              {evalData ? `${evalData.overallScore}%` : '—'}
            </div>
          </div>
          <div>
            <div className="text-xs text-[#52525B]">Depth Gain</div>
            <div className="font-mono text-2xl font-bold text-[#047857] tabular-nums mt-1">
              +{explore?.depthDelta ?? 0}
            </div>
          </div>
          <div>
            <div className="text-xs text-[#52525B]">Breadth Gain</div>
            <div className="font-mono text-2xl font-bold text-[#1D4ED8] tabular-nums mt-1">
              +{explore?.breadthDelta ?? 0}
            </div>
          </div>
          <div>
            <div className="text-xs text-[#52525B]">Modules Cleared</div>
            <div className="font-mono text-2xl font-bold text-[#111827] tabular-nums mt-1">
              {session.learningPath.length}
            </div>
          </div>
        </div>
      </section>

      {/* Final Quiz Causal Summary (Collapsible-feeling structured review) */}
      {evalData && (
        <section className="bg-[#FFFFFF] border border-[#E4E4E7] rounded-sm p-6 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-semibold text-[#111827]">
              Final Verification Breakdown
            </h2>
            <span className="font-mono text-xs text-[#52525B] tabular-nums">
              {evalData.correctCount}/{evalData.totalCount} verified
            </span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {evalData.results.map((r) => (
              <div
                key={r.questionId}
                className="p-4 border border-[#E4E4E7] rounded-sm bg-[#FAFAF9] space-y-1.5 text-xs"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-[#111827] truncate">{r.conceptName}</span>
                  <span
                    className={`font-mono font-semibold tabular-nums ${
                      r.correct ? 'text-[#047857]' : 'text-[#B91C1C]'
                    }`}
                  >
                    {r.score}%
                  </span>
                </div>
                <p className="text-[#52525B] leading-relaxed">{r.feedback}</p>
              </div>
            ))}
          </div>
          {evalData.causalLinks.length > 0 && (
            <div className="pt-3 border-t border-[#E4E4E7] flex flex-wrap gap-2 text-xs text-[#52525B]">
              <GitBranch className="w-3.5 h-3.5 text-[#1D4ED8] shrink-0 mt-0.5" aria-hidden="true" />
              <span>
                {evalData.causalLinks[0].summary}
              </span>
            </div>
          )}
        </section>
      )}

      {/* Two-Column Swiss Frontier Map: Go Deeper vs. Branch Wider */}
      {explore && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
          {/* Depth Column */}
          <section className="space-y-4">
            <div className="flex items-center justify-between border-b border-[#E4E4E7] pb-3">
              <div className="flex items-center gap-2">
                <Layers className="w-4 h-4 text-[#1D4ED8]" aria-hidden="true" />
                <h2 className="text-lg font-bold text-[#111827]">Go Deeper (Depth)</h2>
              </div>
              <span className="text-xs text-[#52525B]">Internals · Proofs · Edge Cases</span>
            </div>

            <div className="space-y-3">
              {explore.depthBranches.map((branch) => (
                <button
                  key={branch.id}
                  type="button"
                  disabled={loading}
                  onClick={() => onExploreBranch(branch)}
                  className="w-full text-left bg-[#FFFFFF] border border-[#E4E4E7] hover:border-[#1D4ED8] rounded-sm p-5 transition-colors group cursor-pointer space-y-2"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="space-y-1">
                      <div className="text-xs font-mono text-[#1D4ED8]">
                        {branch.difficultyDelta}
                      </div>
                      <h3 className="text-base font-semibold text-[#111827] group-hover:text-[#1D4ED8] transition-colors">
                        {branch.title}
                      </h3>
                    </div>
                    <ArrowUpRight
                      className="w-4 h-4 text-[#71717A] group-hover:text-[#1D4ED8] shrink-0 mt-1"
                      aria-hidden="true"
                    />
                  </div>
                  <p className="text-xs sm:text-sm text-[#52525B] leading-relaxed">
                    {branch.rationale}
                  </p>
                </button>
              ))}
            </div>
          </section>

          {/* Breadth Column */}
          <section className="space-y-4">
            <div className="flex items-center justify-between border-b border-[#E4E4E7] pb-3">
              <div className="flex items-center gap-2">
                <Compass className="w-4 h-4 text-[#047857]" aria-hidden="true" />
                <h2 className="text-lg font-bold text-[#111827]">Branch Wider (Breadth)</h2>
              </div>
              <span className="text-xs text-[#52525B]">Adjacent Domains · Contrast</span>
            </div>

            <div className="space-y-3">
              {explore.breadthBranches.map((branch) => (
                <button
                  key={branch.id}
                  type="button"
                  disabled={loading}
                  onClick={() => onExploreBranch(branch)}
                  className="w-full text-left bg-[#FFFFFF] border border-[#E4E4E7] hover:border-[#047857] rounded-sm p-5 transition-colors group cursor-pointer space-y-2"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="space-y-1">
                      <div className="text-xs font-mono text-[#047857]">
                        {branch.difficultyDelta}
                      </div>
                      <h3 className="text-base font-semibold text-[#111827] group-hover:text-[#047857] transition-colors">
                        {branch.title}
                      </h3>
                    </div>
                    <ArrowUpRight
                      className="w-4 h-4 text-[#71717A] group-hover:text-[#047857] shrink-0 mt-1"
                      aria-hidden="true"
                    />
                  </div>
                  <p className="text-xs sm:text-sm text-[#52525B] leading-relaxed">
                    {branch.rationale}
                  </p>
                </button>
              ))}
            </div>
          </section>
        </div>
      )}

      {/* Confirmation footer */}
      <div className="text-xs text-[#52525B] flex items-center gap-2 pt-2">
        <CheckCircle2 className="w-4 h-4 text-[#047857]" aria-hidden="true" />
        <span>
          Your file-based memory (learner-profile.md, meta-learning.md, concept-graph.json) has
          been updated with this session&apos;s mastery and meta-learning insights.
        </span>
      </div>
    </div>
  );
};
