import React, { useEffect, useState } from 'react';
import {
  Check,
  Download,
  FileCode2,
  FileText,
  Plus,
  Save,
  Server,
} from 'lucide-react';
import type { MemoryBundle, QuizFile } from '../../shared/types.ts';

interface MemoryInspectorProps {
  memory: MemoryBundle | null;
  activeSessionQuizzes: QuizFile[];
  activeSessionTopic?: string;
  onSaveMemoryFiles: (payload: {
    learnerProfileMd?: string;
    metaLearningMd?: string;
  }) => Promise<void>;
  onAppendNote: (note: string) => Promise<void>;
  onExportArchive: () => Promise<void>;
}

type SelectedFileId = 'meta-learning.md' | 'learner-profile.md' | 'concept-graph.json' | string;

export const MemoryInspector: React.FC<MemoryInspectorProps> = ({
  memory,
  activeSessionQuizzes,
  activeSessionTopic,
  onSaveMemoryFiles,
  onAppendNote,
  onExportArchive,
}) => {
  const [selectedFile, setSelectedFile] = useState<SelectedFileId>('meta-learning.md');
  const [draftMeta, setDraftMeta] = useState(memory?.metaLearningMd || '');
  const [draftProfile, setDraftProfile] = useState(memory?.learnerProfileMd || '');
  const [quickNote, setQuickNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [savedFeedback, setSavedFeedback] = useState<string | null>(null);

  useEffect(() => {
    if (!memory) return;
    setDraftMeta(memory.metaLearningMd);
    setDraftProfile(memory.learnerProfileMd);
  }, [memory?.metaLearningMd, memory?.learnerProfileMd]);

  const showSaved = (msg: string) => {
    setSavedFeedback(msg);
    window.setTimeout(() => setSavedFeedback(null), 2500);
  };

  const handleSaveCurrentFile = async () => {
    setSaving(true);
    try {
      if (selectedFile === 'meta-learning.md') {
        await onSaveMemoryFiles({ metaLearningMd: draftMeta });
        showSaved('Saved data/memory/meta-learning.md');
      } else if (selectedFile === 'learner-profile.md') {
        await onSaveMemoryFiles({ learnerProfileMd: draftProfile });
        showSaved('Saved data/memory/learner-profile.md');
      }
    } finally {
      setSaving(false);
    }
  };

  const handleAddNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickNote.trim() || saving) return;
    setSaving(true);
    try {
      await onAppendNote(quickNote.trim());
      setQuickNote('');
      showSaved('Appended reflection to meta-learning.md');
    } finally {
      setSaving(false);
    }
  };

  if (!memory) {
    return (
      <div className="max-w-[1440px] mx-auto px-4 sm:px-8 py-12 text-sm text-[#52525B]">
        Loading file-based memory…
      </div>
    );
  }

  const activeQuizFile = activeSessionQuizzes.find(
    (q) => `quiz:${q.quizKey}` === selectedFile,
  );

  const conceptsList = Object.values(memory.conceptGraph.concepts).sort((a, b) =>
    b.lastStudiedAt.localeCompare(a.lastStudiedAt),
  );

  return (
    <div className="max-w-[1440px] mx-auto px-4 sm:px-8 py-8 sm:py-10 space-y-8">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-6 border-b border-[#E4E4E7]">
        <div className="space-y-1.5 max-w-3xl">
          <div className="text-xs font-mono text-[#1D4ED8]">
            Persistent File-Based Memory · data/memory/
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold text-[#111827]">
            Longitudinal Memory & Stored Schemas
          </h1>
          <p className="text-sm text-[#52525B] leading-relaxed">
            These files ground every diagnostic, causal inference, and plain-language assumption
            across sessions. Inspect or refine how Episteme models your learning approach, or
            inspect the raw JSON quiz files generated for your active session.
          </p>
        </div>

        <button
          type="button"
          onClick={onExportArchive}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-[#111827] bg-[#FFFFFF] border border-[#E4E4E7] hover:border-[#111827] rounded-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Download className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Export Full JSON Archive</span>
        </button>
      </div>

      {/* Main Split Explorer */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Left 4 cols: File Tree + Server Provider Info + Quick Reflection */}
        <aside className="lg:col-span-4 space-y-6">
          {/* File list */}
          <div className="bg-[#FFFFFF] border border-[#E4E4E7] rounded-sm overflow-hidden">
            <div className="px-4 py-3 border-b border-[#E4E4E7] text-xs font-semibold text-[#111827]">
              Memory Files
            </div>
            <div className="divide-y divide-[#E4E4E7]">
              {(
                [
                  {
                    id: 'meta-learning.md',
                    label: 'meta-learning.md',
                    desc: 'Learning style, challenge strategies & outcomes',
                    icon: 'md',
                  },
                  {
                    id: 'learner-profile.md',
                    label: 'learner-profile.md',
                    desc: 'Cross-session subject levels & gaps',
                    icon: 'md',
                  },
                  {
                    id: 'concept-graph.json',
                    label: 'concept-graph.json',
                    desc: 'Structured depth/breadth & calibration metrics',
                    icon: 'json',
                  },
                ] as const
              ).map((file) => {
                const isActive = selectedFile === file.id;
                return (
                  <button
                    key={file.id}
                    type="button"
                    onClick={() => setSelectedFile(file.id)}
                    className={`w-full text-left px-4 py-3.5 transition-colors cursor-pointer ${
                      isActive ? 'bg-[#1D4ED8]/[0.05]' : 'hover:bg-[#FAFAF9]'
                    }`}
                  >
                    <div className="flex items-center gap-2 font-mono text-xs font-semibold text-[#111827]">
                      {file.icon === 'md' ? (
                        <FileText className="w-3.5 h-3.5 text-[#1D4ED8]" aria-hidden="true" />
                      ) : (
                        <FileCode2 className="w-3.5 h-3.5 text-[#52525B]" aria-hidden="true" />
                      )}
                      <span>{file.label}</span>
                    </div>
                    <div className="text-xs text-[#52525B] mt-1 pl-5">{file.desc}</div>
                  </button>
                );
              })}
            </div>

            {activeSessionQuizzes.length > 0 && (
              <>
                <div className="px-4 py-2.5 border-y border-[#E4E4E7] bg-[#FAFAF9] text-xs font-semibold text-[#52525B] truncate">
                  Active Session Quizzes ({activeSessionTopic})
                </div>
                <div className="divide-y divide-[#E4E4E7]">
                  {activeSessionQuizzes.map((q) => {
                    const fileId = `quiz:${q.quizKey}`;
                    const isActive = selectedFile === fileId;
                    return (
                      <button
                        key={q.quizKey}
                        type="button"
                        onClick={() => setSelectedFile(fileId)}
                        className={`w-full text-left px-4 py-3 transition-colors cursor-pointer ${
                          isActive ? 'bg-[#1D4ED8]/[0.05]' : 'hover:bg-[#FAFAF9]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2 font-mono text-xs text-[#111827]">
                          <span className="inline-flex items-center gap-2">
                            <FileCode2 className="w-3.5 h-3.5 text-[#71717A]" aria-hidden="true" />
                            <span>{q.quizKey}.json</span>
                          </span>
                          <span className="text-[#71717A] tabular-nums">
                            {q.questions.length} items
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </>
            )}
          </div>

          {/* Quick Self-Reflection Append */}
          <form
            onSubmit={handleAddNote}
            className="bg-[#FFFFFF] border border-[#E4E4E7] rounded-sm p-5 space-y-3"
          >
            <div className="text-xs font-semibold text-[#111827]">
              Add Self-Reflection to meta-learning.md
            </div>
            <textarea
              rows={2}
              value={quickNote}
              onChange={(e) => setQuickNote(e.target.value)}
              placeholder="e.g., Push me harder with counter-examples; I tend to gloss over edge cases when confident."
              className="w-full px-3 py-2 text-xs text-[#111827] bg-[#FAFAF9] border border-[#E4E4E7] rounded-sm focus:bg-[#FFFFFF] focus:outline-none focus:border-[#1D4ED8]"
            />
            <button
              type="submit"
              disabled={saving || !quickNote.trim()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-[#111827] hover:bg-[#1D4ED8] rounded-sm transition-colors disabled:opacity-50 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Append Note</span>
            </button>
          </form>

          {/* Read-only Server BYOK Provider Info */}
          <div className="bg-[#FFFFFF] border border-[#E4E4E7] rounded-sm p-5 space-y-2.5 text-xs">
            <div className="flex items-center gap-2 font-semibold text-[#111827]">
              <Server className="w-3.5 h-3.5 text-[#52525B]" aria-hidden="true" />
              <span>Active Server LLM Client (BYOK via .env)</span>
            </div>
            <div className="space-y-1 text-[#52525B] font-mono">
              <div>
                Provider:{' '}
                <span className="text-[#111827] font-medium">
                  {memory.providerInfo.provider}
                </span>
              </div>
              <div>
                Model:{' '}
                <span className="text-[#111827] font-medium">{memory.providerInfo.model}</span>
              </div>
              {memory.providerInfo.baseUrl && (
                <div className="truncate">
                  Endpoint: <span className="text-[#111827]">{memory.providerInfo.baseUrl}</span>
                </div>
              )}
            </div>
            <p className="text-[#71717A] leading-relaxed pt-1">
              Configure <code>LLM_PROVIDER</code>, <code>LLM_MODEL</code>,{' '}
              <code>LLM_BASE_URL</code>, or provider keys in server environment secrets (never
              exposed to the browser).
            </p>
          </div>
        </aside>

        {/* Right 8 cols: Editor / Viewer Stage */}
        <section className="lg:col-span-8 bg-[#FFFFFF] border border-[#E4E4E7] rounded-sm overflow-hidden">
          <div className="px-6 py-4 border-b border-[#E4E4E7] flex flex-wrap items-center justify-between gap-3">
            <div className="font-mono text-xs font-semibold text-[#111827]">
              {activeQuizFile
                ? `data/sessions/.../quizzes/${activeQuizFile.quizKey}.json`
                : `data/memory/${selectedFile}`}
            </div>

            <div className="flex items-center gap-3">
              {savedFeedback && (
                <span className="inline-flex items-center gap-1 text-xs font-medium text-[#047857]">
                  <Check className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{savedFeedback}</span>
                </span>
              )}

              {(selectedFile === 'meta-learning.md' ||
                selectedFile === 'learner-profile.md') && (
                <button
                  type="button"
                  disabled={saving}
                  onClick={handleSaveCurrentFile}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-sm transition-colors disabled:opacity-50 cursor-pointer"
                >
                  <Save className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{saving ? 'Saving…' : 'Save File'}</span>
                </button>
              )}
            </div>
          </div>

          {selectedFile === 'meta-learning.md' && (
            <textarea
              rows={24}
              value={draftMeta}
              onChange={(e) => setDraftMeta(e.target.value)}
              className="w-full p-6 font-mono text-xs sm:text-sm leading-relaxed text-[#111827] bg-[#FFFFFF] focus:outline-none resize-y"
            />
          )}

          {selectedFile === 'learner-profile.md' && (
            <textarea
              rows={24}
              value={draftProfile}
              onChange={(e) => setDraftProfile(e.target.value)}
              className="w-full p-6 font-mono text-xs sm:text-sm leading-relaxed text-[#111827] bg-[#FFFFFF] focus:outline-none resize-y"
            />
          )}

          {selectedFile === 'concept-graph.json' && (
            <div className="divide-y divide-[#E4E4E7]">
              <div className="p-6 grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs">
                <div>
                  <div className="text-[#52525B]">Assumptions Verified</div>
                  <div className="font-mono text-lg font-bold text-[#111827] tabular-nums mt-0.5">
                    {memory.conceptGraph.assumptionsTotal}
                  </div>
                </div>
                <div>
                  <div className="text-[#52525B]">Accurate</div>
                  <div className="font-mono text-lg font-bold text-[#047857] tabular-nums mt-0.5">
                    {memory.conceptGraph.assumptionsAccurate}
                  </div>
                </div>
                <div>
                  <div className="text-[#52525B]">Partially Right</div>
                  <div className="font-mono text-lg font-bold text-[#B45309] tabular-nums mt-0.5">
                    {memory.conceptGraph.assumptionsPartiallyRight}
                  </div>
                </div>
                <div>
                  <div className="text-[#52525B]">Corrected by You</div>
                  <div className="font-mono text-lg font-bold text-[#B91C1C] tabular-nums mt-0.5">
                    {memory.conceptGraph.assumptionsWrong}
                  </div>
                </div>
              </div>

              {conceptsList.length > 0 && (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-[#FAFAF9] border-b border-[#E4E4E7] text-[#52525B]">
                      <tr>
                        <th className="px-6 py-3 font-medium">Topic</th>
                        <th className="px-4 py-3 font-medium">Depth</th>
                        <th className="px-4 py-3 font-medium">Breadth</th>
                        <th className="px-4 py-3 font-medium">Guess Flags</th>
                        <th className="px-4 py-3 font-medium">Ext. Gaps</th>
                        <th className="px-4 py-3 font-medium">Verified</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E4E4E7] font-mono tabular-nums">
                      {conceptsList.map((c) => (
                        <tr key={c.topic}>
                          <td className="px-6 py-3 font-sans font-medium text-[#111827]">
                            {c.topic}
                          </td>
                          <td className="px-4 py-3">{c.depthScore}%</td>
                          <td className="px-4 py-3">{c.breadthScore}%</td>
                          <td className="px-4 py-3 text-[#B45309]">{c.guessFlags}</td>
                          <td className="px-4 py-3 text-[#B91C1C]">{c.extensionGapFlags}</td>
                          <td className="px-4 py-3 text-[#047857]">{c.verifiedMasteryCount}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              <pre className="p-6 bg-[#FAFAF9] text-xs font-mono text-[#111827] overflow-x-auto max-h-[420px]">
                {JSON.stringify(memory.conceptGraph, null, 2)}
              </pre>
            </div>
          )}

          {activeQuizFile && (
            <pre className="p-6 bg-[#FAFAF9] text-xs font-mono text-[#111827] overflow-x-auto max-h-[680px]">
              {JSON.stringify(activeQuizFile, null, 2)}
            </pre>
          )}
        </section>
      </div>
    </div>
  );
};
