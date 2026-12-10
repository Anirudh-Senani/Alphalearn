import React, { useState } from 'react';
import { ArrowRight, FolderOpen, Search, Trash2 } from 'lucide-react';
import type { LearningSession } from '../../shared/types.ts';

interface SessionsArchiveProps {
  sessions: LearningSession[];
  activeSessionId?: string;
  loading: boolean;
  onResumeSession: (id: string) => void;
  onDeleteSession: (id: string) => void;
  onNewSession: () => void;
}

const STEP_LABELS: Record<number, string> = {
  1: '01 Topic Intake',
  2: '02 Diagnostic Gauge',
  3: '03 Cognitive Profile',
  4: '04 Active Module',
  5: '05 Causal Reveal',
  6: '06 Assumption Review',
  7: '07 Calibration',
  8: '08 Path Adapted',
  9: '09 Final Mastery Quiz',
  10: '10 Completed · Explore',
};

export const SessionsArchive: React.FC<SessionsArchiveProps> = ({
  sessions,
  activeSessionId,
  loading,
  onResumeSession,
  onDeleteSession,
  onNewSession,
}) => {
  const [query, setQuery] = useState('');
  const [filterStatus, setFilterStatus] = useState<'all' | 'active' | 'completed'>('all');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const filtered = sessions.filter((s) => {
    const matchesQuery =
      !query.trim() ||
      s.topic.toLowerCase().includes(query.toLowerCase()) ||
      s.goal.toLowerCase().includes(query.toLowerCase());
    const matchesStatus =
      filterStatus === 'all' ||
      (filterStatus === 'completed' ? s.completed : !s.completed);
    return matchesQuery && matchesStatus;
  });

  return (
    <div className="max-w-[1440px] mx-auto px-4 sm:px-8 py-8 sm:py-10 space-y-6">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-6 border-b border-[#E4E4E7]">
        <div className="space-y-1.5">
          <div className="text-xs font-mono text-[#1D4ED8]">
            File-Backed Session Archive · data/sessions/
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold text-[#111827]">Learning Sessions</h1>
          <p className="text-sm text-[#52525B]">
            Every session stores its profile, adaptive path, and quiz JSON files on disk for
            instant resumption and cross-session memory synthesis.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="relative">
            <Search
              className="w-4 h-4 text-[#71717A] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filter topics..."
              className="pl-9 pr-3 py-2 text-sm bg-[#FFFFFF] border border-[#E4E4E7] rounded-sm focus:outline-none focus:border-[#1D4ED8] w-56"
            />
          </div>

          <div className="flex items-center p-0.5 bg-[#F4F4F5] border border-[#E4E4E7] rounded-sm text-xs">
            {(['all', 'active', 'completed'] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setFilterStatus(tab)}
                className={`px-3 py-1.5 font-medium rounded-sm capitalize transition-colors cursor-pointer whitespace-nowrap ${
                  filterStatus === tab
                    ? 'bg-[#FFFFFF] text-[#111827] shadow-xs'
                    : 'text-[#52525B] hover:text-[#111827]'
                }`}
              >
                {tab}
              </button>
            ))}
          </div>
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="bg-[#FFFFFF] border border-[#E4E4E7] rounded-sm p-12 text-center space-y-4">
          <FolderOpen className="w-8 h-8 text-[#A1A1AA] mx-auto" aria-hidden="true" />
          <div className="space-y-1">
            <h2 className="text-base font-semibold text-[#111827]">No matching sessions</h2>
            <p className="text-sm text-[#52525B]">
              {sessions.length === 0
                ? 'Start your first topic to initialize your persistent learning log.'
                : 'Try adjusting your search query or status filter.'}
            </p>
          </div>
          {sessions.length === 0 && (
            <button
              type="button"
              onClick={onNewSession}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-sm transition-colors cursor-pointer"
            >
              <span>Start First Session</span>
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </button>
          )}
        </div>
      ) : (
        <div className="bg-[#FFFFFF] border border-[#E4E4E7] rounded-sm divide-y divide-[#E4E4E7]">
          {filtered.map((s) => {
            const cleared = s.learningPath.filter((m) => m.status === 'completed').length;
            const isCurrent = s.id === activeSessionId;
            return (
              <div
                key={s.id}
                className="p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4 hover:bg-[#FAFAF9] transition-colors"
              >
                <div className="space-y-1.5 min-w-0">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-[#52525B]">
                    <span className="font-mono text-[#1D4ED8] tabular-nums">
                      {STEP_LABELS[s.currentStep] || `Step ${s.currentStep}`}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">
                      Updated {new Date(s.updatedAt).toLocaleDateString()}
                    </span>
                    {isCurrent && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-semibold text-[#111827]">Currently Open</span>
                      </>
                    )}
                  </div>
                  <h2 className="text-base sm:text-lg font-semibold text-[#111827] truncate">
                    {s.topic}
                  </h2>
                  <p className="text-xs text-[#52525B] line-clamp-1 max-w-2xl">{s.goal}</p>
                  <div className="flex flex-wrap items-center gap-3 text-xs text-[#52525B] font-mono tabular-nums pt-1">
                    {s.cognitiveProfile && (
                      <>
                        <span>
                          Level: {s.cognitiveProfile.overallLevelLabel} (D:
                          {s.cognitiveProfile.depthScore} / B:{s.cognitiveProfile.breadthScore})
                        </span>
                        <span aria-hidden="true">·</span>
                      </>
                    )}
                    <span>
                      Path: {cleared}/{s.learningPath.length} modules
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>Revisions: {s.revisions.length}</span>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {confirmDeleteId === s.id ? (
                    <div className="flex items-center gap-2 text-xs">
                      <span className="text-[#B91C1C] font-medium">Delete files?</span>
                      <button
                        type="button"
                        onClick={() => {
                          onDeleteSession(s.id);
                          setConfirmDeleteId(null);
                        }}
                        className="px-2.5 py-1.5 bg-[#B91C1C] text-white rounded-sm font-medium cursor-pointer"
                      >
                        Confirm
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(null)}
                        className="px-2.5 py-1.5 border border-[#E4E4E7] text-[#52525B] rounded-sm cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      disabled={loading}
                      onClick={() => setConfirmDeleteId(s.id)}
                      aria-label={`Delete session ${s.topic}`}
                      className="p-2 text-[#71717A] hover:text-[#B91C1C] border border-[#E4E4E7] hover:border-[#FECACA] rounded-sm transition-colors cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}

                  <button
                    type="button"
                    disabled={loading}
                    onClick={() => onResumeSession(s.id)}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#111827] hover:bg-[#1D4ED8] rounded-sm transition-colors whitespace-nowrap cursor-pointer"
                  >
                    <span>{s.completed ? 'Review Session' : 'Resume'}</span>
                    <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
