import React, { useMemo, useState } from 'react';
import { ArrowRight, Check } from 'lucide-react';
import { ExerciseRenderer } from './ExerciseRenderer.tsx';
import type { QuizFile, UserAnswer } from '../../shared/types.ts';

interface StepDiagnosticProps {
  quiz: QuizFile;
  loading: boolean;
  onSubmit: (answers: UserAnswer[]) => void;
}

function isAnswerProvided(answer: UserAnswer | undefined): boolean {
  if (!answer) return false;
  if (typeof answer.selectedOptionIndex === 'number') return true;
  if (answer.writtenText && answer.writtenText.trim().length > 0) return true;
  if (answer.mathFinalAnswer && answer.mathFinalAnswer.trim().length > 0) return true;
  if (answer.matchedPairs && Object.keys(answer.matchedPairs).length > 0) return true;
  if (answer.orderedSequence && answer.orderedSequence.length > 0) return true;
  if (answer.codeFiles && Object.values(answer.codeFiles).some((v) => v.trim().length > 0)) {
    return true;
  }
  return false;
}

export const StepDiagnostic: React.FC<StepDiagnosticProps> = ({
  quiz,
  loading,
  onSubmit,
}) => {
  const [answersMap, setAnswersMap] = useState<Record<string, UserAnswer>>(() => {
    const initial: Record<string, UserAnswer> = {};
    for (const q of quiz.questions) {
      const existing = quiz.submission?.answers.find((a) => a.questionId === q.id);
      initial[q.id] = existing || { questionId: q.id };
    }
    return initial;
  });

  const answeredCount = useMemo(
    () => quiz.questions.filter((q) => isAnswerProvided(answersMap[q.id])).length,
    [quiz.questions, answersMap],
  );

  const handleUpdate = (questionId: string, updated: UserAnswer) => {
    setAnswersMap((prev) => ({ ...prev, [questionId]: updated }));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (loading) return;
    const ordered = quiz.questions.map((q) => answersMap[q.id] || { questionId: q.id });
    onSubmit(ordered);
  };

  return (
    <div className="max-w-[1440px] mx-auto px-4 sm:px-8 py-8 sm:py-10">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Left 4 columns: Sticky Swiss Diagnostic Index */}
        <aside className="lg:col-span-4 lg:sticky lg:top-24 space-y-6">
          <div className="bg-[#FFFFFF] border border-[#E4E4E7] rounded-sm p-6 space-y-4">
            <div className="text-xs font-mono text-[#1D4ED8] tabular-nums">
              02 · Depth & Breadth Gauge
            </div>
            <h1 className="text-2xl font-bold text-[#111827] leading-tight">
              {quiz.title}
            </h1>
            {quiz.conceptBrief && (
              <p className="text-sm text-[#52525B] leading-relaxed">{quiz.conceptBrief}</p>
            )}

            <div className="pt-4 border-t border-[#E4E4E7] space-y-3">
              <div className="flex items-center justify-between text-xs text-[#52525B]">
                <span>Completion</span>
                <span className="font-mono font-semibold text-[#111827] tabular-nums">
                  {answeredCount} / {quiz.questions.length}
                </span>
              </div>
              <div className="w-full h-1.5 bg-[#F4F4F5] overflow-hidden">
                <div
                  className="h-full bg-[#1D4ED8] transition-all duration-200"
                  style={{
                    width: `${
                      quiz.questions.length > 0
                        ? Math.round((answeredCount / quiz.questions.length) * 100)
                        : 0
                    }%`,
                  }}
                />
              </div>
            </div>

            <div className="pt-2 divide-y divide-[#E4E4E7] text-xs">
              {quiz.questions.map((q, idx) => {
                const done = isAnswerProvided(answersMap[q.id]);
                return (
                  <a
                    key={q.id}
                    href={`#diag-${q.id}`}
                    className="py-2.5 flex items-center justify-between gap-3 text-[#52525B] hover:text-[#111827] transition-colors"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="font-mono tabular-nums text-[#71717A]">
                        {String(idx + 1).padStart(2, '0')}
                      </span>
                      <span className="truncate">{q.conceptName}</span>
                    </div>
                    <span className="shrink-0 font-mono text-[11px]">
                      {done ? (
                        <Check className="w-3.5 h-3.5 text-[#047857]" aria-label="Answered" />
                      ) : (
                        <span className="text-[#A1A1AA]">{q.tier.slice(0, 4)}</span>
                      )}
                    </span>
                  </a>
                );
              })}
            </div>
          </div>
        </aside>

        {/* Right 8 columns: Dynamic Question Stack */}
        <form onSubmit={handleSubmit} className="lg:col-span-8 space-y-6">
          {quiz.questions.map((q, idx) => (
            <div key={q.id} id={`diag-${q.id}`} className="scroll-mt-24">
              <ExerciseRenderer
                question={q}
                index={idx}
                answer={answersMap[q.id] || { questionId: q.id }}
                onChange={(updated) => handleUpdate(q.id, updated)}
                disabled={loading}
              />
            </div>
          ))}

          <div className="bg-[#FFFFFF] border border-[#E4E4E7] rounded-sm p-6 flex flex-wrap items-center justify-between gap-4">
            <div className="text-sm text-[#52525B]">
              {answeredCount < quiz.questions.length ? (
                <span>
                  {quiz.questions.length - answeredCount} item(s) still unanswered—honest blank or
                  uncertain answers produce a more accurate profile than guessing.
                </span>
              ) : (
                <span className="text-[#111827] font-medium">
                  All diagnostic items answered. Ready to generate your cognitive profile and path.
                </span>
              )}
            </div>
            <button
              type="submit"
              disabled={loading || answeredCount === 0}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-sm transition-colors disabled:opacity-50 cursor-pointer whitespace-nowrap"
            >
              <span>
                {loading ? 'Profiling & Building Path…' : 'Submit & Build Cognitive Profile'}
              </span>
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
