import React, { useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  Play,
  RotateCcw,
  Terminal,
  XCircle,
} from 'lucide-react';
import { runInBrowserSandbox } from '../lib/jsSandbox.ts';
import type {
  QuizQuestion,
  SandboxRunResult,
  UserAnswer,
} from '../../shared/types.ts';

interface ExerciseRendererProps {
  question: QuizQuestion;
  index: number;
  answer: UserAnswer;
  onChange: (updated: UserAnswer) => void;
  disabled?: boolean;
}

const FORMAT_LABELS: Record<QuizQuestion['type'], string> = {
  mcq: 'Multiple Choice',
  written: 'Written Explanation',
  matching: 'Concept Matching',
  math: 'Mathematical Derivation',
  code_completion: 'Code Completion',
  boilerplate_project: 'Boilerplate Implementation',
  sequence_order: 'Sequence Ordering',
  predict_output: 'Predict & Explain',
};

const TIER_LABELS: Record<QuizQuestion['tier'], string> = {
  prerequisite: 'Prerequisite Foundation',
  core: 'Core Application',
  extension: 'Extension & Transfer',
};

/** Deterministic shuffle based on question ID so shuffled order stays stable across re-renders */
function deterministicShuffle<T>(items: T[], seedStr: string): T[] {
  const arr = [...items];
  let seed = 0;
  for (let i = 0; i < seedStr.length; i++) {
    seed = (seed * 31 + seedStr.charCodeAt(i)) >>> 0;
  }
  for (let i = arr.length - 1; i > 0; i--) {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    const j = seed % (i + 1);
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

export const ExerciseRenderer: React.FC<ExerciseRendererProps> = ({
  question,
  index,
  answer,
  onChange,
  disabled = false,
}) => {
  const [activeFile, setActiveFile] = useState<string>(
    question.starterFiles?.[0]?.filename || 'solution.js',
  );
  const [runningSandbox, setRunningSandbox] = useState(false);
  const [selectedLeft, setSelectedLeft] = useState<string | null>(null);

  const shuffledRightOptions = useMemo(() => {
    if (!question.matchingPairs) return [];
    return deterministicShuffle(
      question.matchingPairs.map((p) => p.right),
      question.id + '-right',
    );
  }, [question.id, question.matchingPairs]);

  const initialSequence = useMemo(() => {
    if (!question.sequenceItems) return [];
    const shuffled = deterministicShuffle(question.sequenceItems, question.id + '-seq');
    // Ensure not accidentally identical if > 1 item
    if (
      shuffled.length > 1 &&
      shuffled.every((v, i) => v === question.sequenceItems![i])
    ) {
      const copy = [...shuffled];
      const first = copy.shift()!;
      copy.push(first);
      return copy;
    }
    return shuffled;
  }, [question.id, question.sequenceItems]);

  const currentCodeFiles = useMemo(() => {
    const base: Record<string, string> = {};
    for (const f of question.starterFiles || []) {
      base[f.filename] = f.code;
    }
    return { ...base, ...(answer.codeFiles || {}) };
  }, [question.starterFiles, answer.codeFiles]);

  const currentSequence = answer.orderedSequence?.length
    ? answer.orderedSequence
    : initialSequence;

  const handleRunTests = async () => {
    if (!question.testCases?.length) return;
    setRunningSandbox(true);
    try {
      const result: SandboxRunResult = await runInBrowserSandbox(
        currentCodeFiles,
        question.testCases,
        question.language || 'javascript',
      );
      onChange({
        ...answer,
        codeFiles: currentCodeFiles,
        sandboxResult: result,
      });
    } finally {
      setRunningSandbox(false);
    }
  };

  const handleResetBoilerplate = () => {
    const resetFiles: Record<string, string> = {};
    for (const f of question.starterFiles || []) {
      resetFiles[f.filename] = f.code;
    }
    onChange({
      ...answer,
      codeFiles: resetFiles,
      sandboxResult: undefined,
    });
  };

  const handleCodeTabKey = (
    e: React.KeyboardEvent<HTMLTextAreaElement>,
    filename: string,
  ) => {
    if (e.key !== 'Tab') return;
    e.preventDefault();
    const target = e.currentTarget;
    const start = target.selectionStart;
    const end = target.selectionEnd;
    const value = currentCodeFiles[filename] ?? '';
    const next = value.substring(0, start) + '  ' + value.substring(end);
    onChange({
      ...answer,
      codeFiles: { ...currentCodeFiles, [filename]: next },
    });
    window.requestAnimationFrame(() => {
      target.selectionStart = target.selectionEnd = start + 2;
    });
  };

  const moveSequenceItem = (idx: number, direction: -1 | 1) => {
    const nextIdx = idx + direction;
    if (nextIdx < 0 || nextIdx >= currentSequence.length) return;
    const copy = [...currentSequence];
    const tmp = copy[idx];
    copy[idx] = copy[nextIdx];
    copy[nextIdx] = tmp;
    onChange({ ...answer, orderedSequence: copy });
  };

  const handleMatchRight = (rightValue: string) => {
    if (!selectedLeft || disabled) return;
    const nextPairs = { ...(answer.matchedPairs || {}) };
    // Clear any prior left bound to this right value
    for (const [k, v] of Object.entries(nextPairs)) {
      if (v === rightValue) delete nextPairs[k];
    }
    nextPairs[selectedLeft] = rightValue;
    onChange({ ...answer, matchedPairs: nextPairs });
    setSelectedLeft(null);
  };

  const handleUnmatch = (leftValue: string) => {
    if (disabled) return;
    const nextPairs = { ...(answer.matchedPairs || {}) };
    delete nextPairs[leftValue];
    onChange({ ...answer, matchedPairs: nextPairs });
  };

  return (
    <article className="bg-[#FFFFFF] border border-[#E4E4E7] rounded-sm p-6 sm:p-8 space-y-5">
      {/* Unboxed quiet Swiss metadata line */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#52525B] pb-4 border-b border-[#E4E4E7]">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-mono tabular-nums font-semibold text-[#111827]">
            Item {String(index + 1).padStart(2, '0')}
          </span>
          <span aria-hidden="true">·</span>
          <span>{FORMAT_LABELS[question.type]}</span>
          <span aria-hidden="true">·</span>
          <span>{TIER_LABELS[question.tier]}</span>
          {question.language && (
            <>
              <span aria-hidden="true">·</span>
              <span className="font-mono text-[#1D4ED8]">{question.language}</span>
            </>
          )}
        </div>
        <span className="text-[#52525B] font-medium">{question.conceptName}</span>
      </div>

      {/* Question Prompt & Optional Context */}
      <div className="space-y-3">
        <h3 className="text-lg font-semibold text-[#111827] leading-snug max-w-[70ch]">
          {question.prompt}
        </h3>
        {question.context && (
          <p className="text-sm text-[#52525B] leading-relaxed max-w-[70ch] whitespace-pre-line">
            {question.context}
          </p>
        )}
      </div>

      {/* === 1. MCQ === */}
      {question.type === 'mcq' && question.options && (
        <div className="space-y-2.5 pt-1" role="radiogroup" aria-label={question.prompt}>
          {question.options.map((option, optIdx) => {
            const isSelected = answer.selectedOptionIndex === optIdx;
            const letter = String.fromCharCode(65 + optIdx);
            return (
              <button
                key={optIdx}
                type="button"
                disabled={disabled}
                onClick={() => onChange({ ...answer, selectedOptionIndex: optIdx })}
                className={`w-full text-left px-4 py-3.5 border rounded-sm transition-colors flex items-start gap-3.5 cursor-pointer disabled:opacity-60 ${
                  isSelected
                    ? 'border-[#1D4ED8] bg-[#1D4ED8]/[0.04] text-[#111827]'
                    : 'border-[#E4E4E7] hover:border-[#A1A1AA] bg-[#FFFFFF] text-[#111827]'
                }`}
              >
                <span
                  className={`font-mono text-xs font-semibold tabular-nums mt-0.5 shrink-0 ${
                    isSelected ? 'text-[#1D4ED8]' : 'text-[#71717A]'
                  }`}
                >
                  {letter}.
                </span>
                <span className="text-sm leading-relaxed">{option}</span>
              </button>
            );
          })}
        </div>
      )}

      {/* === 2. WRITTEN === */}
      {question.type === 'written' && (
        <div className="space-y-2 pt-1">
          <label className="block text-xs font-medium text-[#52525B]">
            Explain in your own words (focus on why, not just definitions)
          </label>
          <textarea
            rows={4}
            disabled={disabled}
            value={answer.writtenText || ''}
            onChange={(e) => onChange({ ...answer, writtenText: e.target.value })}
            placeholder="Write your reasoning clearly..."
            className="w-full px-4 py-3 text-sm leading-relaxed text-[#111827] bg-[#FAFAF9] border border-[#E4E4E7] rounded-sm focus:bg-[#FFFFFF] focus:outline-none focus:border-[#1D4ED8] transition-colors resize-y"
          />
          <div className="flex justify-between text-xs text-[#71717A] tabular-nums">
            <span>{question.hint ? `Hint: ${question.hint}` : 'Be concise and specific.'}</span>
            <span>
              {(answer.writtenText || '').trim().split(/\s+/).filter(Boolean).length} words
            </span>
          </div>
        </div>
      )}

      {/* === 3. PREDICT OUTPUT === */}
      {question.type === 'predict_output' && (
        <div className="space-y-4 pt-1">
          {question.codeSnippet && (
            <pre className="p-4 bg-[#18181B] text-[#F4F4F5] text-xs sm:text-sm font-mono rounded-sm overflow-x-auto leading-relaxed">
              <code>{question.codeSnippet}</code>
            </pre>
          )}
          <div className="space-y-2">
            <label className="block text-xs font-medium text-[#52525B]">
              Predicted outcome and step-by-step trace
            </label>
            <textarea
              rows={4}
              disabled={disabled}
              value={answer.writtenText || ''}
              onChange={(e) => onChange({ ...answer, writtenText: e.target.value })}
              placeholder="State the exact output or behavior and briefly trace why it happens..."
              className="w-full px-4 py-3 text-sm font-mono leading-relaxed text-[#111827] bg-[#FAFAF9] border border-[#E4E4E7] rounded-sm focus:bg-[#FFFFFF] focus:outline-none focus:border-[#1D4ED8] transition-colors"
            />
          </div>
        </div>
      )}

      {/* === 4. MATH SOLVING === */}
      {question.type === 'math' && (
        <div className="space-y-4 pt-1">
          {question.equationPrompt && (
            <div className="p-4 bg-[#F4F4F5] border border-[#E4E4E7] rounded-sm font-mono text-sm sm:text-base text-[#111827] overflow-x-auto">
              {question.equationPrompt}
            </div>
          )}
          <div className="space-y-2">
            <label className="block text-xs font-medium text-[#52525B]">
              Derivation / Working Steps
            </label>
            <textarea
              rows={4}
              disabled={disabled}
              value={answer.mathSteps || ''}
              onChange={(e) => onChange({ ...answer, mathSteps: e.target.value })}
              placeholder="Show your intermediate steps or reasoning..."
              className="w-full px-4 py-3 text-sm font-mono leading-relaxed text-[#111827] bg-[#FAFAF9] border border-[#E4E4E7] rounded-sm focus:bg-[#FFFFFF] focus:outline-none focus:border-[#1D4ED8]"
            />
          </div>
          <div className="space-y-2">
            <label className="block text-xs font-medium text-[#52525B]">
              Final Answer
            </label>
            <input
              type="text"
              disabled={disabled}
              value={answer.mathFinalAnswer || ''}
              onChange={(e) => onChange({ ...answer, mathFinalAnswer: e.target.value })}
              placeholder="e.g. 42, O(n log n), 3x^2 + 2"
              className="w-full sm:w-96 px-4 py-2.5 text-sm font-mono text-[#111827] bg-[#FAFAF9] border border-[#E4E4E7] rounded-sm focus:bg-[#FFFFFF] focus:outline-none focus:border-[#1D4ED8]"
            />
          </div>
        </div>
      )}

      {/* === 5. MATCHING === */}
      {question.type === 'matching' && question.matchingPairs && (
        <div className="space-y-4 pt-1">
          <p className="text-xs text-[#52525B]">
            Select an item on the left, then click its corresponding match on the right.
          </p>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Left column */}
            <div className="space-y-2">
              <div className="text-xs font-medium text-[#71717A] pb-1">Concepts</div>
              {question.matchingPairs.map((pair, pIdx) => {
                const matchedRight = answer.matchedPairs?.[pair.left];
                const isSelecting = selectedLeft === pair.left;
                return (
                  <div
                    key={pair.id || pIdx}
                    className={`border rounded-sm p-3 transition-colors ${
                      isSelecting
                        ? 'border-[#1D4ED8] bg-[#1D4ED8]/[0.04]'
                        : matchedRight
                          ? 'border-[#047857]/40 bg-[#047857]/[0.02]'
                          : 'border-[#E4E4E7] bg-[#FFFFFF]'
                    }`}
                  >
                    <button
                      type="button"
                      disabled={disabled}
                      onClick={() => setSelectedLeft(isSelecting ? null : pair.left)}
                      className="w-full text-left flex items-start justify-between gap-2 cursor-pointer"
                    >
                      <span className="text-sm font-medium text-[#111827]">
                        <span className="font-mono text-xs text-[#71717A] mr-2 tabular-nums">
                          {pIdx + 1}.
                        </span>
                        {pair.left}
                      </span>
                    </button>
                    {matchedRight && (
                      <div className="mt-2 pt-2 border-t border-[#E4E4E7] flex items-center justify-between gap-2 text-xs text-[#047857]">
                        <span className="truncate">→ {matchedRight}</span>
                        {!disabled && (
                          <button
                            type="button"
                            onClick={() => handleUnmatch(pair.left)}
                            className="text-[#52525B] hover:text-[#B91C1C] underline shrink-0 cursor-pointer"
                          >
                            Clear
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Right column */}
            <div className="space-y-2">
              <div className="text-xs font-medium text-[#71717A] pb-1">
                Mechanisms / Definitions
              </div>
              {shuffledRightOptions.map((rightText, rIdx) => {
                const boundEntry = Object.entries(answer.matchedPairs || {}).find(
                  ([, v]) => v === rightText,
                );
                return (
                  <button
                    key={rIdx}
                    type="button"
                    disabled={disabled || !selectedLeft}
                    onClick={() => handleMatchRight(rightText)}
                    className={`w-full text-left border rounded-sm p-3 text-sm transition-colors ${
                      selectedLeft
                        ? 'border-[#1D4ED8]/50 hover:border-[#1D4ED8] hover:bg-[#1D4ED8]/[0.04] cursor-pointer'
                        : 'border-[#E4E4E7] bg-[#FAFAF9] cursor-default'
                    } ${boundEntry ? 'opacity-65' : ''}`}
                  >
                    <div className="text-[#111827] leading-snug">{rightText}</div>
                    {boundEntry && (
                      <div className="mt-1 text-xs text-[#52525B]">
                        Matched to: {boundEntry[0]}
                      </div>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* === 6. SEQUENCE ORDERING (GAMIFIED INTUITION) === */}
      {question.type === 'sequence_order' && currentSequence.length > 0 && (
        <div className="space-y-3 pt-1">
          <p className="text-xs text-[#52525B]">
            Arrange these steps into the exact causal or algorithmic order from first to last.
          </p>
          <div className="divide-y divide-[#E4E4E7] border border-[#E4E4E7] rounded-sm">
            {currentSequence.map((item, sIdx) => (
              <div
                key={`${item}-${sIdx}`}
                className="flex items-center justify-between gap-4 px-4 py-3 bg-[#FFFFFF]"
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <span className="font-mono text-xs font-semibold text-[#1D4ED8] tabular-nums shrink-0">
                    {String(sIdx + 1).padStart(2, '0')}
                  </span>
                  <span className="text-sm text-[#111827]">{item}</span>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    disabled={disabled || sIdx === 0}
                    onClick={() => moveSequenceItem(sIdx, -1)}
                    aria-label="Move step up"
                    className="p-1.5 border border-[#E4E4E7] rounded-sm text-[#52525B] hover:text-[#111827] hover:border-[#A1A1AA] disabled:opacity-30 cursor-pointer"
                  >
                    <ArrowUp className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={disabled || sIdx === currentSequence.length - 1}
                    onClick={() => moveSequenceItem(sIdx, 1)}
                    aria-label="Move step down"
                    className="p-1.5 border border-[#E4E4E7] rounded-sm text-[#52525B] hover:text-[#111827] hover:border-[#A1A1AA] disabled:opacity-30 cursor-pointer"
                  >
                    <ArrowDown className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* === 7 & 8. CODE COMPLETION & BOILERPLATE PROJECT (MULTI-LANGUAGE) === */}
      {(question.type === 'code_completion' || question.type === 'boilerplate_project') && (
        <div className="space-y-4 pt-1">
          {/* File tabs + actions bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E4E4E7] pb-2">
            <div className="flex items-center gap-1 overflow-x-auto">
              {(question.starterFiles || [{ filename: 'solution.js', code: '' }]).map((f) => {
                const isTabActive = activeFile === f.filename;
                return (
                  <button
                    key={f.filename}
                    type="button"
                    onClick={() => setActiveFile(f.filename)}
                    className={`px-3 py-1.5 font-mono text-xs rounded-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      isTabActive
                        ? 'bg-[#111827] text-white'
                        : 'text-[#52525B] hover:bg-[#F4F4F5] hover:text-[#111827]'
                    }`}
                  >
                    {f.filename}
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                disabled={disabled}
                onClick={handleResetBoilerplate}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#52525B] border border-[#E4E4E7] hover:border-[#A1A1AA] rounded-sm transition-colors cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Reset</span>
              </button>

              {question.executionMode === 'browser_sandbox' && (
                <button
                  type="button"
                  disabled={disabled || runningSandbox}
                  onClick={handleRunTests}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-sm transition-colors disabled:opacity-50 cursor-pointer"
                >
                  <Play className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{runningSandbox ? 'Running…' : 'Run Tests'}</span>
                </button>
              )}
            </div>
          </div>

          {/* Code Editor */}
          <textarea
            rows={12}
            spellCheck={false}
            disabled={disabled}
            value={currentCodeFiles[activeFile] ?? ''}
            onKeyDown={(e) => handleCodeTabKey(e, activeFile)}
            onChange={(e) =>
              onChange({
                ...answer,
                codeFiles: { ...currentCodeFiles, [activeFile]: e.target.value },
              })
            }
            className="w-full p-4 font-mono text-xs sm:text-sm leading-relaxed text-[#F4F4F5] bg-[#18181B] border border-[#27272A] rounded-sm focus:outline-none focus:border-[#1D4ED8] resize-y"
          />

          {/* Execution mode note + Test Cases Spec / Live Results */}
          {question.testCases && question.testCases.length > 0 && (
            <div className="border border-[#E4E4E7] rounded-sm bg-[#FAFAF9]">
              <div className="px-4 py-2.5 border-b border-[#E4E4E7] flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-medium text-[#111827] inline-flex items-center gap-1.5">
                  <Terminal className="w-3.5 h-3.5 text-[#52525B]" aria-hidden="true" />
                  {question.executionMode === 'browser_sandbox'
                    ? 'Browser Sandbox Test Suite (Live JS/TS + AI Review)'
                    : `Test Specifications (AI Dry-Run Trace + Semantic Review · ${question.language || 'Code'})`}
                </span>
                {answer.sandboxResult && (
                  <span
                    className={`font-mono font-semibold tabular-nums ${
                      answer.sandboxResult.passedCount === answer.sandboxResult.totalCount
                        ? 'text-[#047857]'
                        : 'text-[#B91C1C]'
                    }`}
                  >
                    {answer.sandboxResult.passedCount}/{answer.sandboxResult.totalCount} passed
                  </span>
                )}
              </div>

              {answer.sandboxResult?.error && (
                <div className="px-4 py-2.5 bg-[#FEF2F2] border-b border-[#FECACA] text-xs font-mono text-[#B91C1C]">
                  Error: {answer.sandboxResult.error}
                </div>
              )}

              <div className="divide-y divide-[#E4E4E7]">
                {question.testCases.map((tc) => {
                  const outcome = answer.sandboxResult?.outcomes.find(
                    (o) => o.testId === tc.id,
                  );
                  return (
                    <div
                      key={tc.id}
                      className="px-4 py-2.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 text-xs"
                    >
                      <div className="space-y-0.5">
                        <div className="font-medium text-[#111827]">{tc.name}</div>
                        <div className="font-mono text-[#52525B]">
                          Input: {tc.inputDescription} → Expected: {tc.expectedDescription}
                        </div>
                      </div>
                      {outcome && (
                        <div
                          className={`inline-flex items-center gap-1.5 font-medium shrink-0 ${
                            outcome.passed ? 'text-[#047857]' : 'text-[#B91C1C]'
                          }`}
                        >
                          {outcome.passed ? (
                            <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                          ) : (
                            <XCircle className="w-3.5 h-3.5" aria-hidden="true" />
                          )}
                          <span>{outcome.passed ? 'Passed' : outcome.message}</span>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              {answer.sandboxResult && answer.sandboxResult.logs.length > 0 && (
                <div className="px-4 py-2.5 border-t border-[#E4E4E7] bg-[#18181B] text-[#D4D4D8] font-mono text-xs space-y-1">
                  <div className="text-[#71717A]">Console output:</div>
                  {answer.sandboxResult.logs.map((line, i) => (
                    <div key={i}>{line}</div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </article>
  );
};
