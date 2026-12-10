import React from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  GitBranch,
  HelpCircle,
} from 'lucide-react';
import type { LearningSession, QuizFile } from '../../shared/types.ts';

interface StepProfileProps {
  session: LearningSession;
  diagnosticQuiz?: QuizFile;
  loading: boolean;
  onStartModule: (moduleIndex: number) => void;
}

const STATUS_META = {
  strong: { label: 'Verified Strong', cls: 'text-[#047857]' },
  shaky: { label: 'Extension Gap', cls: 'text-[#B45309]' },
  memorized: { label: 'Likely Guessed / Rote', cls: 'text-[#B45309]' },
  missing: { label: 'Foundation Missing', cls: 'text-[#B91C1C]' },
};

const FORMAT_READABLE: Record<string, string> = {
  code_completion: 'Code Completion',
  boilerplate_project: 'Boilerplate Project',
  mcq: 'Conceptual MCQ',
  written: 'Written Explanation',
  matching: 'Concept Matching',
  math: 'Math Derivation',
  sequence_order: 'Sequence Ordering',
  predict_output: 'Predict & Trace',
};

export const StepProfile: React.FC<StepProfileProps> = ({
  session,
  diagnosticQuiz,
  loading,
  onStartModule,
}) => {
  const profile = session.cognitiveProfile;
  const evalData = diagnosticQuiz?.evaluation;

  if (!profile) {
    return null;
  }

  return (
    <div className="max-w-[1440px] mx-auto px-4 sm:px-8 py-8 sm:py-10 space-y-8">
      {/* Header Row */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-6 border-b border-[#E4E4E7]">
        <div className="space-y-2 max-w-3xl">
          <div className="text-xs font-mono text-[#1D4ED8] tabular-nums">
            03 · Cognitive Profile & Initial Path Blueprint
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold text-[#111827]">
            {session.topic} — {profile.overallLevelLabel} Level
          </h1>
          <p className="text-sm sm:text-base text-[#52525B] leading-relaxed">{profile.summary}</p>
        </div>

        <button
          type="button"
          disabled={loading}
          onClick={() => onStartModule(0)}
          className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-sm transition-colors disabled:opacity-50 cursor-pointer whitespace-nowrap shrink-0"
        >
          <span>{loading ? 'Preparing Module 01…' : 'Start Learning Path'}</span>
          <ArrowRight className="w-4 h-4" aria-hidden="true" />
        </button>
      </div>

      {/* Depth x Breadth Swiss Quantitative Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 bg-[#FFFFFF] border border-[#E4E4E7] rounded-sm divide-y sm:divide-y-0 sm:divide-x divide-[#E4E4E7]">
        <div className="p-6 space-y-2">
          <div className="flex items-center justify-between text-xs text-[#52525B]">
            <span>Depth Mastery</span>
            <span className="font-mono font-semibold text-[#111827] tabular-nums">
              {profile.depthScore}/100
            </span>
          </div>
          <div className="h-2 bg-[#F4F4F5]">
            <div className="h-full bg-[#1D4ED8]" style={{ width: `${profile.depthScore}%` }} />
          </div>
          <p className="text-xs text-[#52525B]">
            Mechanistic precision from prerequisites to transfer.
          </p>
        </div>

        <div className="p-6 space-y-2">
          <div className="flex items-center justify-between text-xs text-[#52525B]">
            <span>Breadth Coverage</span>
            <span className="font-mono font-semibold text-[#111827] tabular-nums">
              {profile.breadthScore}/100
            </span>
          </div>
          <div className="h-2 bg-[#F4F4F5]">
            <div className="h-full bg-[#111827]" style={{ width: `${profile.breadthScore}%` }} />
          </div>
          <p className="text-xs text-[#52525B]">
            Coverage across adjacent sub-concepts and trade-offs.
          </p>
        </div>

        <div className="p-6 space-y-2">
          <div className="flex items-center justify-between text-xs text-[#52525B]">
            <span>Diagnostic Raw Accuracy</span>
            <span className="font-mono font-semibold text-[#111827] tabular-nums">
              {evalData ? `${evalData.correctCount}/${evalData.totalCount} (${evalData.overallScore}%)` : '—'}
            </span>
          </div>
          <p className="text-xs text-[#52525B] leading-relaxed">
            {profile.metaGroundingNote}
          </p>
        </div>
      </div>

      {/* Main Two-Column Analytical Sheet */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Left 7 cols: Sub-Concept Matrix + Causal Diagnostic Signals */}
        <div className="lg:col-span-7 space-y-6">
          <section className="bg-[#FFFFFF] border border-[#E4E4E7] rounded-sm overflow-hidden">
            <div className="px-6 py-4 border-b border-[#E4E4E7] flex items-center justify-between">
              <h2 className="text-base font-semibold text-[#111827]">
                Sub-Concept Depth & Breadth Matrix
              </h2>
              <span className="text-xs font-mono text-[#52525B] tabular-nums">
                {profile.subConcepts.length} concepts mapped
              </span>
            </div>
            <div className="divide-y divide-[#E4E4E7]">
              {profile.subConcepts.map((sc) => {
                const st = STATUS_META[sc.status] || STATUS_META.shaky;
                return (
                  <div key={sc.conceptId} className="p-5 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-[#111827]">
                        {sc.conceptName}
                      </span>
                      <div className="flex items-center gap-3 text-xs">
                        <span className={`font-medium ${st.cls}`}>{st.label}</span>
                        <span className="text-[#D4D4D8]">·</span>
                        <span className="font-mono text-[#52525B] tabular-nums">
                          Depth {sc.depthLevel}% / Breadth {sc.breadthCoverage}%
                        </span>
                      </div>
                    </div>
                    <p className="text-xs text-[#52525B] leading-relaxed">{sc.evidence}</p>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Diagnostic Causal Findings */}
          {evalData && (
            <section className="bg-[#FFFFFF] border border-[#E4E4E7] rounded-sm p-6 space-y-5">
              <div className="space-y-1">
                <h2 className="text-base font-semibold text-[#111827]">
                  Initial Assumption & Causal Signals
                </h2>
                <p className="text-sm text-[#111827] leading-relaxed pt-1">
                  {evalData.plainLanguageAssumption}
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-3 border-t border-[#E4E4E7] text-xs">
                <div className="space-y-2">
                  <div className="font-semibold text-[#047857] inline-flex items-center gap-1.5">
                    <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Verified Strengths</span>
                  </div>
                  <ul className="space-y-1 text-[#52525B]">
                    {profile.verifiedStrengths.length > 0 ? (
                      profile.verifiedStrengths.map((s, i) => <li key={i}>• {s}</li>)
                    ) : (
                      <li>• Building baseline foundations first.</li>
                    )}
                  </ul>
                </div>

                <div className="space-y-2">
                  <div className="font-semibold text-[#B45309] inline-flex items-center gap-1.5">
                    <HelpCircle className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Suspected Guesses / Rote</span>
                  </div>
                  <ul className="space-y-1 text-[#52525B]">
                    {profile.suspectedGuessesOrRote.length > 0 ? (
                      profile.suspectedGuessesOrRote.map((s, i) => <li key={i}>• {s}</li>)
                    ) : (
                      <li>• None flagged in diagnostic.</li>
                    )}
                  </ul>
                </div>

                <div className="space-y-2">
                  <div className="font-semibold text-[#B91C1C] inline-flex items-center gap-1.5">
                    <AlertTriangle className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Intuition Gaps</span>
                  </div>
                  <ul className="space-y-1 text-[#52525B]">
                    {profile.intuitionGaps.length > 0 ? (
                      profile.intuitionGaps.map((s, i) => <li key={i}>• {s}</li>)
                    ) : (
                      <li>• Focus on advanced edge-case transfer.</li>
                    )}
                  </ul>
                </div>
              </div>

              {evalData.causalLinks.length > 0 && (
                <div className="pt-4 border-t border-[#E4E4E7] space-y-2">
                  <div className="text-xs font-medium text-[#52525B] inline-flex items-center gap-1.5">
                    <GitBranch className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Prerequisite Dependency Checks</span>
                  </div>
                  <div className="space-y-2">
                    {evalData.causalLinks.map((link, i) => (
                      <div
                        key={i}
                        className="p-3 bg-[#FAFAF9] border border-[#E4E4E7] rounded-sm text-xs text-[#52525B] leading-relaxed"
                      >
                        <span className="font-mono text-[#111827] font-medium">
                          {link.fromConcept} → {link.toConcept}:
                        </span>{' '}
                        {link.summary}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </section>
          )}
        </div>

        {/* Right 5 cols: Adaptive 3-5 Module Curriculum Blueprint */}
        <aside className="lg:col-span-5 bg-[#FFFFFF] border border-[#E4E4E7] rounded-sm overflow-hidden">
          <div className="px-6 py-4 border-b border-[#E4E4E7] flex items-center justify-between">
            <h2 className="text-base font-semibold text-[#111827]">
              Adaptive Learning Path
            </h2>
            <span className="text-xs font-mono text-[#52525B] tabular-nums">
              {session.learningPath.length} modules
            </span>
          </div>

          <div className="divide-y divide-[#E4E4E7]">
            {session.learningPath.map((mod, idx) => (
              <div key={mod.id} className="p-5 space-y-2">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-baseline gap-2.5">
                    <span className="font-mono text-xs font-semibold text-[#1D4ED8] tabular-nums">
                      {String(idx + 1).padStart(2, '0')}
                    </span>
                    <h3 className="text-sm font-semibold text-[#111827]">{mod.title}</h3>
                  </div>
                  <span className="font-mono text-xs text-[#71717A] tabular-nums shrink-0">
                    ~{mod.estimatedMinutes}m
                  </span>
                </div>
                <p className="text-xs text-[#52525B] leading-relaxed">{mod.objective}</p>
                <div className="text-xs text-[#52525B] flex flex-wrap items-center gap-2 pt-1">
                  <span className="font-medium text-[#111827]">
                    {FORMAT_READABLE[mod.primaryFormat] || mod.primaryFormat}
                  </span>
                  {mod.language && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono text-[#1D4ED8]">{mod.language}</span>
                    </>
                  )}
                  <span aria-hidden="true">·</span>
                  <span>{mod.targetConcepts.join(', ')}</span>
                </div>
              </div>
            ))}
          </div>

          <div className="p-5 bg-[#FAFAF9] border-t border-[#E4E4E7]">
            <button
              type="button"
              disabled={loading}
              onClick={() => onStartModule(0)}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-sm transition-colors disabled:opacity-50 cursor-pointer"
            >
              <span>{loading ? 'Generating Module 01 Quiz File…' : 'Begin Module 01'}</span>
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </aside>
      </div>
    </div>
  );
};
