import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  GitBranch,
  HelpCircle,
  RefreshCw,
  XCircle,
} from 'lucide-react';
import { ExerciseRenderer } from './ExerciseRenderer.tsx';
import type {
  CalibrationVerdict,
  InferenceClassification,
  LearningSession,
  PathRevision,
  QuizFile,
  UserAnswer,
} from '../../shared/types.ts';

interface StepModuleWorkspaceProps {
  session: LearningSession;
  activeQuiz: QuizFile | null;
  latestRevision: PathRevision | null;
  loading: boolean;
  loadingMessage: string;
  onSelectModule: (index: number) => void;
  onSubmitModule: (moduleIndex: number, answers: UserAnswer[]) => void;
  onCalibrate: (
    moduleIndex: number,
    verdict: CalibrationVerdict,
    userExplanation: string,
  ) => void;
  onProceedAfterAdapt: () => void;
}

const CLASSIFICATION_STYLES: Record<
  InferenceClassification,
  { label: string; colorClass: string; icon: 'check' | 'warn' | 'error' }
> = {
  verified_mastery: {
    label: 'Verified Mastery',
    colorClass: 'text-[#047857]',
    icon: 'check',
  },
  probable_guess: {
    label: 'Probable Wild Guess',
    colorClass: 'text-[#B45309]',
    icon: 'warn',
  },
  rote_memorization: {
    label: 'Rote Memorization Signal',
    colorClass: 'text-[#B45309]',
    icon: 'warn',
  },
  extension_gap: {
    label: 'Intuition Extension Gap',
    colorClass: 'text-[#B91C1C]',
    icon: 'error',
  },
  foundational_gap: {
    label: 'Foundational Gap',
    colorClass: 'text-[#B91C1C]',
    icon: 'error',
  },
};

const FORMAT_LABELS: Record<string, string> = {
  code_completion: 'Code Completion',
  boilerplate_project: 'Boilerplate Project',
  mcq: 'MCQ',
  written: 'Written',
  matching: 'Matching',
  math: 'Math',
  sequence_order: 'Sequence',
  predict_output: 'Predict',
};

export const StepModuleWorkspace: React.FC<StepModuleWorkspaceProps> = ({
  session,
  activeQuiz,
  latestRevision,
  loading,
  loadingMessage,
  onSelectModule,
  onSubmitModule,
  onCalibrate,
  onProceedAfterAdapt,
}) => {
  const activeIdx = session.activeModuleIndex;
  const activeModule = session.learningPath[activeIdx];
  const evaluation = activeQuiz?.evaluation;
  const isCalibrated = Boolean(activeModule?.calibration);

  const [answersMap, setAnswersMap] = useState<Record<string, UserAnswer>>({});
  const [verdict, setVerdict] = useState<CalibrationVerdict | null>(null);
  const [explanation, setExplanation] = useState('');

  // Reset local form state whenever quiz changes
  useEffect(() => {
    if (!activeQuiz) return;
    const next: Record<string, UserAnswer> = {};
    for (const q of activeQuiz.questions) {
      const existing = activeQuiz.submission?.answers.find((a) => a.questionId === q.id);
      next[q.id] = existing || { questionId: q.id };
    }
    setAnswersMap(next);
    setVerdict(activeModule?.calibration?.verdict ?? null);
    setExplanation(activeModule?.calibration?.userExplanation ?? '');
  }, [activeQuiz?.quizKey, activeModule?.id]);

  const handleSubmitAnswers = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeQuiz || loading) return;
    const ordered = activeQuiz.questions.map(
      (q) => answersMap[q.id] || { questionId: q.id },
    );
    onSubmitModule(activeIdx, ordered);
  };

  const handleSubmitCalibration = (e: React.FormEvent) => {
    e.preventDefault();
    if (!verdict || loading) return;
    onCalibrate(activeIdx, verdict, explanation.trim());
  };

  const allModulesCompleted =
    session.learningPath.length > 0 &&
    session.learningPath.every((m) => m.status === 'completed');

  const nextPendingIndex = session.learningPath.findIndex(
    (m, i) => i > activeIdx && m.status !== 'completed',
  );

  return (
    <div className="max-w-[1440px] mx-auto px-4 sm:px-8 py-8 sm:py-10">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Left 4 columns (35% Rail): Adaptive Module Queue & Path Revision Log */}
        <aside className="lg:col-span-4 lg:sticky lg:top-24 space-y-6">
          <div className="bg-[#FFFFFF] border border-[#E4E4E7] rounded-sm overflow-hidden">
            <div className="px-5 py-4 border-b border-[#E4E4E7] flex items-center justify-between">
              <h2 className="text-sm font-semibold text-[#111827]">Learning Path</h2>
              <span className="font-mono text-xs text-[#52525B] tabular-nums">
                {session.learningPath.filter((m) => m.status === 'completed').length}/
                {session.learningPath.length} cleared
              </span>
            </div>

            <div className="divide-y divide-[#E4E4E7]">
              {session.learningPath.map((mod, idx) => {
                const isCurrent = idx === activeIdx;
                const isDone = mod.status === 'completed';
                return (
                  <button
                    key={mod.id}
                    type="button"
                    disabled={loading}
                    onClick={() => onSelectModule(idx)}
                    className={`w-full text-left p-4 transition-colors cursor-pointer ${
                      isCurrent ? 'bg-[#1D4ED8]/[0.05]' : 'hover:bg-[#FAFAF9]'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-baseline gap-2 min-w-0">
                        <span
                          className={`font-mono text-xs font-semibold tabular-nums shrink-0 ${
                            isCurrent
                              ? 'text-[#1D4ED8]'
                              : isDone
                                ? 'text-[#047857]'
                                : 'text-[#71717A]'
                          }`}
                        >
                          {String(idx + 1).padStart(2, '0')}
                        </span>
                        <span className="text-sm font-medium text-[#111827] leading-snug">
                          {mod.title}
                        </span>
                      </div>
                      {isDone && (
                        <CheckCircle2
                          className="w-4 h-4 text-[#047857] shrink-0 mt-0.5"
                          aria-label="Completed"
                        />
                      )}
                    </div>
                    <div className="mt-1.5 pl-6 flex flex-wrap items-center gap-1.5 text-xs text-[#52525B]">
                      <span>{FORMAT_LABELS[mod.primaryFormat] || mod.primaryFormat}</span>
                      {mod.language && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono text-[#1D4ED8]">{mod.language}</span>
                        </>
                      )}
                      {typeof mod.lastScore === 'number' && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums text-[#111827]">
                            {mod.lastScore}%
                          </span>
                        </>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Path Revision History */}
          {session.revisions.length > 0 && (
            <div className="bg-[#FFFFFF] border border-[#E4E4E7] rounded-sm p-5 space-y-3">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-[#111827]">
                <RefreshCw className="w-3.5 h-3.5 text-[#1D4ED8]" aria-hidden="true" />
                <span>Path Adaptation Log ({session.revisions.length})</span>
              </div>
              <div className="divide-y divide-[#E4E4E7] text-xs">
                {session.revisions
                  .slice()
                  .reverse()
                  .map((rev) => (
                    <div key={rev.id} className="py-2.5 first:pt-0 last:pb-0 space-y-1">
                      <div className="text-[#111827] font-medium">{rev.summary}</div>
                      <div className="text-[#52525B]">
                        Strategy: {rev.updatedChallengeStrategy}
                      </div>
                    </div>
                  ))}
              </div>
            </div>
          )}
        </aside>

        {/* Right 8 columns (65% Stage): Dynamic Step 4 -> 5 -> 6 -> 7 -> 8 */}
        <div className="lg:col-span-8 space-y-6">
          {loading && !activeQuiz ? (
            <div className="bg-[#FFFFFF] border border-[#E4E4E7] rounded-sm p-10 text-center space-y-2">
              <div className="text-sm font-medium text-[#111827]">
                {loadingMessage || 'Preparing adaptive module schema…'}
              </div>
              <p className="text-xs text-[#52525B]">
                Generating interactive exercises grounded in your file-based memory.
              </p>
            </div>
          ) : activeQuiz && activeModule ? (
            <>
              {/* Module Header & Minimal Mental Model Brief */}
              <section className="bg-[#FFFFFF] border border-[#E4E4E7] rounded-sm p-6 sm:p-8 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#52525B]">
                  <span className="font-mono text-[#1D4ED8] tabular-nums">
                    Module {String(activeIdx + 1).padStart(2, '0')} of{' '}
                    {String(session.learningPath.length).padStart(2, '0')} · Stored in{' '}
                    {activeQuiz.quizKey}.json
                  </span>
                  <span>Target: {activeModule.targetConcepts.join(', ')}</span>
                </div>
                <h1 className="text-2xl font-bold text-[#111827]">{activeQuiz.title}</h1>
                {activeQuiz.conceptBrief && (
                  <p className="text-sm text-[#52525B] leading-relaxed max-w-[70ch]">
                    {activeQuiz.conceptBrief}
                  </p>
                )}
                {activeQuiz.challengeStrategy && (
                  <div className="pt-3 border-t border-[#E4E4E7] text-xs text-[#52525B]">
                    <span className="font-semibold text-[#111827]">Challenge focus: </span>
                    {activeQuiz.challengeStrategy}
                  </div>
                )}
              </section>

              {/* === STEP 4: ACTIVE INTERACTIVE EXERCISE STAGE === */}
              {!evaluation && (
                <form onSubmit={handleSubmitAnswers} className="space-y-6">
                  {activeQuiz.questions.map((q, qIdx) => (
                    <ExerciseRenderer
                      key={q.id}
                      question={q}
                      index={qIdx}
                      answer={answersMap[q.id] || { questionId: q.id }}
                      onChange={(updated) =>
                        setAnswersMap((prev) => ({ ...prev, [q.id]: updated }))
                      }
                      disabled={loading}
                    />
                  ))}

                  <div className="bg-[#FFFFFF] border border-[#E4E4E7] rounded-sm p-6 flex flex-wrap items-center justify-between gap-4">
                    <span className="text-xs sm:text-sm text-[#52525B]">
                      Results reveal immediately with prerequisite-to-extension causal analysis.
                    </span>
                    <button
                      type="submit"
                      disabled={loading}
                      className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-sm transition-colors disabled:opacity-50 cursor-pointer whitespace-nowrap"
                    >
                      <span>
                        {loading
                          ? 'Grading & Running Causal Inference…'
                          : 'Submit for Immediate Reveal'}
                      </span>
                      <ArrowRight className="w-4 h-4" aria-hidden="true" />
                    </button>
                  </div>
                </form>
              )}

              {/* === STEP 5: IMMEDIATE REVEAL & CAUSAL INFERENCE === */}
              {evaluation && (
                <div className="space-y-6">
                  <section className="bg-[#FFFFFF] border border-[#E4E4E7] rounded-sm overflow-hidden">
                    <div className="px-6 py-5 border-b border-[#E4E4E7] flex flex-wrap items-center justify-between gap-4">
                      <div>
                        <div className="text-xs font-mono text-[#1D4ED8] tabular-nums">
                          05 · Immediate Reveal & Causal Inference
                        </div>
                        <h2 className="text-xl font-bold text-[#111827] mt-1">
                          {evaluation.correctCount} of {evaluation.totalCount} Correct ·{' '}
                          <span className="font-mono tabular-nums">{evaluation.overallScore}%</span>
                        </h2>
                      </div>
                      <span className="text-xs text-[#52525B] max-w-sm">
                        {evaluation.approachObservation}
                      </span>
                    </div>

                    {/* Per-question graded breakdown */}
                    <div className="divide-y divide-[#E4E4E7]">
                      {evaluation.results.map((res, rIdx) => {
                        const meta = CLASSIFICATION_STYLES[res.classification];
                        const qObj = activeQuiz.questions.find((q) => q.id === res.questionId);
                        return (
                          <div key={res.questionId} className="p-6 space-y-3">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex items-center gap-2.5 text-sm font-semibold text-[#111827]">
                                <span className="font-mono text-xs text-[#71717A] tabular-nums">
                                  {String(rIdx + 1).padStart(2, '0')}
                                </span>
                                <span>{res.conceptName}</span>
                                <span className="text-xs font-normal text-[#71717A]">
                                  ({res.tier})
                                </span>
                              </div>
                              <div
                                className={`inline-flex items-center gap-1.5 text-xs font-semibold ${meta.colorClass}`}
                              >
                                {meta.icon === 'check' && (
                                  <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                                )}
                                {meta.icon === 'warn' && (
                                  <HelpCircle className="w-4 h-4" aria-hidden="true" />
                                )}
                                {meta.icon === 'error' && (
                                  <AlertTriangle className="w-4 h-4" aria-hidden="true" />
                                )}
                                <span>{meta.label}</span>
                                <span className="font-mono tabular-nums">· {res.score}%</span>
                              </div>
                            </div>

                            {qObj && (
                              <p className="text-xs text-[#71717A]">{qObj.prompt}</p>
                            )}

                            <p className="text-sm text-[#111827] leading-relaxed">{res.feedback}</p>

                            {res.causalNote && (
                              <div className="p-3 bg-[#FAFAF9] border border-[#E4E4E7] rounded-sm text-xs text-[#52525B]">
                                <strong className="text-[#111827]">Causal diagnosis: </strong>
                                {res.causalNote}
                              </div>
                            )}

                            {/* AI Dry-Run Test Traces for non-JS languages */}
                            {res.aiTestTraces && res.aiTestTraces.length > 0 && (
                              <div className="border border-[#E4E4E7] rounded-sm divide-y divide-[#E4E4E7] text-xs">
                                <div className="px-3 py-2 bg-[#F4F4F5] font-medium text-[#111827]">
                                  AI Step-by-Step Test Case Trace
                                </div>
                                {res.aiTestTraces.map((trace) => (
                                  <div
                                    key={trace.testId}
                                    className="px-3 py-2 flex items-start justify-between gap-3"
                                  >
                                    <div>
                                      <span className="font-medium text-[#111827]">
                                        {trace.name}:{' '}
                                      </span>
                                      <span className="font-mono text-[#52525B]">
                                        {trace.message}
                                      </span>
                                    </div>
                                    {trace.passed ? (
                                      <CheckCircle2
                                        className="w-3.5 h-3.5 text-[#047857] shrink-0 mt-0.5"
                                        aria-label="Passed"
                                      />
                                    ) : (
                                      <XCircle
                                        className="w-3.5 h-3.5 text-[#B91C1C] shrink-0 mt-0.5"
                                        aria-label="Failed"
                                      />
                                    )}
                                  </div>
                                ))}
                              </div>
                            )}

                            {res.idealAnswerSummary && (
                              <div className="text-xs text-[#52525B]">
                                <span className="font-semibold text-[#111827]">
                                  Reference mental model:{' '}
                                </span>
                                {res.idealAnswerSummary}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>

                    {/* Prerequisite -> Extension Causal Graph */}
                    {evaluation.causalLinks.length > 0 && (
                      <div className="p-6 bg-[#FAFAF9] border-t border-[#E4E4E7] space-y-3">
                        <div className="text-xs font-semibold text-[#111827] inline-flex items-center gap-1.5">
                          <GitBranch className="w-3.5 h-3.5 text-[#1D4ED8]" aria-hidden="true" />
                          <span>Prerequisite → Extension Dependency Analysis</span>
                        </div>
                        <div className="space-y-2">
                          {evaluation.causalLinks.map((link, idx) => (
                            <div
                              key={idx}
                              className="p-3.5 bg-[#FFFFFF] border border-[#E4E4E7] rounded-sm text-xs space-y-1"
                            >
                              <div className="flex flex-wrap items-center gap-2 font-mono">
                                <span
                                  className={
                                    link.fromCorrect ? 'text-[#047857]' : 'text-[#B91C1C]'
                                  }
                                >
                                  {link.fromConcept} ({link.fromCorrect ? 'Right' : 'Wrong'})
                                </span>
                                <span className="text-[#71717A]">→</span>
                                <span
                                  className={
                                    link.toCorrect ? 'text-[#047857]' : 'text-[#B91C1C]'
                                  }
                                >
                                  {link.toConcept} ({link.toCorrect ? 'Right' : 'Wrong'})
                                </span>
                              </div>
                              <p className="text-[#52525B] leading-relaxed">{link.summary}</p>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </section>

                  {/* === STEP 6 & 7: PLAIN-LANGUAGE ASSUMPTION + USER CALIBRATION === */}
                  <section className="bg-[#FFFFFF] border border-[#E4E4E7] rounded-sm p-6 sm:p-8 space-y-6">
                    <div className="space-y-3">
                      <div className="text-xs font-mono text-[#1D4ED8] tabular-nums">
                        06 · Plain-Language Assumption (Memory-Grounded)
                      </div>
                      <h2 className="text-xl font-bold text-[#111827]">
                        What these results suggest about your understanding
                      </h2>
                      <p className="text-base text-[#111827] leading-relaxed max-w-[68ch]">
                        {evaluation.plainLanguageAssumption}
                      </p>
                      {evaluation.memoryPatternNote && (
                        <div className="pt-2 text-xs text-[#52525B] leading-relaxed">
                          <span className="font-semibold text-[#111827]">
                            Cross-session memory context:{' '}
                          </span>
                          {evaluation.memoryPatternNote}
                        </div>
                      )}
                    </div>

                    {/* Step 7 Form */}
                    {!isCalibrated ? (
                      <form
                        onSubmit={handleSubmitCalibration}
                        className="pt-6 border-t border-[#E4E4E7] space-y-5"
                      >
                        <div className="space-y-2">
                          <div className="text-xs font-mono text-[#1D4ED8] tabular-nums">
                            07 · Verify This Assumption
                          </div>
                          <p className="text-sm font-medium text-[#111827]">
                            Is this assumption accurate, or did I misread what happened?
                          </p>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                          {(
                            [
                              {
                                id: 'accurate',
                                label: 'Right — Accurate',
                                sub: 'Matches my actual thinking',
                              },
                              {
                                id: 'partially_right',
                                label: 'Partially Right',
                                sub: 'Close, needs nuance',
                              },
                              {
                                id: 'wrong',
                                label: 'Wrong — Off the Mark',
                                sub: 'Here is what really happened',
                              },
                            ] as const
                          ).map((opt) => {
                            const active = verdict === opt.id;
                            return (
                              <button
                                key={opt.id}
                                type="button"
                                disabled={loading}
                                onClick={() => setVerdict(opt.id)}
                                className={`text-left p-4 border rounded-sm transition-colors cursor-pointer ${
                                  active
                                    ? 'border-[#1D4ED8] bg-[#1D4ED8]/[0.05]'
                                    : 'border-[#E4E4E7] hover:border-[#A1A1AA]'
                                }`}
                              >
                                <div className="text-sm font-semibold text-[#111827]">
                                  {opt.label}
                                </div>
                                <div className="text-xs text-[#52525B] mt-0.5">{opt.sub}</div>
                              </button>
                            );
                          })}
                        </div>

                        {verdict && (
                          <div className="space-y-2">
                            <label className="block text-xs font-medium text-[#111827]">
                              {verdict === 'accurate'
                                ? 'Optional note on what clicked or felt tricky'
                                : 'What was the actual mistake or mental model behind your answer?'}
                            </label>
                            <textarea
                              rows={3}
                              required={verdict !== 'accurate'}
                              disabled={loading}
                              value={explanation}
                              onChange={(e) => setExplanation(e.target.value)}
                              placeholder={
                                verdict === 'accurate'
                                  ? 'Optional reflection to save into your meta-learning memory...'
                                  : 'e.g., I understood the prerequisite, I just misread the edge case in Q1—or I actually did guess Q2...'
                              }
                              className="w-full px-4 py-3 text-sm text-[#111827] bg-[#FAFAF9] border border-[#E4E4E7] rounded-sm focus:bg-[#FFFFFF] focus:outline-none focus:border-[#1D4ED8]"
                            />
                          </div>
                        )}

                        <div className="flex justify-end">
                          <button
                            type="submit"
                            disabled={
                              loading ||
                              !verdict ||
                              (verdict !== 'accurate' && !explanation.trim())
                            }
                            className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-sm transition-colors disabled:opacity-50 cursor-pointer"
                          >
                            <span>
                              {loading
                                ? 'Updating Path & Memory Files…'
                                : 'Update Path & Save to Memory'}
                            </span>
                            <ArrowRight className="w-4 h-4" aria-hidden="true" />
                          </button>
                        </div>
                      </form>
                    ) : (
                      /* === STEP 8: ADAPTATION CONFIRMATION & NEXT ACTION === */
                      <div className="pt-6 border-t border-[#E4E4E7] space-y-4">
                        <div className="text-xs font-mono text-[#047857] tabular-nums">
                          08 · Path Adapted & Persistent Memory Updated
                        </div>

                        {latestRevision && (
                          <div className="p-5 bg-[#FAFAF9] border border-[#E4E4E7] rounded-sm space-y-2.5">
                            <div className="text-sm font-semibold text-[#111827]">
                              {latestRevision.summary}
                            </div>
                            {latestRevision.changes.length > 0 && (
                              <ul className="space-y-1 text-xs text-[#52525B]">
                                {latestRevision.changes.map((ch, idx) => (
                                  <li key={idx}>• {ch}</li>
                                ))}
                              </ul>
                            )}
                            <div className="text-xs text-[#52525B] pt-1">
                              <strong className="text-[#111827]">
                                Updated challenge strategy:{' '}
                              </strong>
                              {latestRevision.updatedChallengeStrategy}
                            </div>
                          </div>
                        )}

                        <div className="flex flex-wrap items-center justify-between gap-4">
                          <span className="text-xs text-[#52525B]">
                            Written to <code className="text-[#111827]">learner-profile.md</code>{' '}
                            and <code className="text-[#111827]">meta-learning.md</code>.
                          </span>
                          <button
                            type="button"
                            disabled={loading}
                            onClick={onProceedAfterAdapt}
                            className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-sm transition-colors disabled:opacity-50 cursor-pointer"
                          >
                            <span>
                              {loading
                                ? 'Preparing Next Stage…'
                                : allModulesCompleted || nextPendingIndex === -1
                                  ? 'Proceed to Step 09 · Final Mastery Quiz'
                                  : `Continue to Module ${String(nextPendingIndex + 1).padStart(2, '0')}`}
                            </span>
                            <ArrowRight className="w-4 h-4" aria-hidden="true" />
                          </button>
                        </div>
                      </div>
                    )}
                  </section>
                </div>
              )}
            </>
          ) : null}
        </div>
      </div>
    </div>
  );
};
