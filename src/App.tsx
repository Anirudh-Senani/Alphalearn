/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useState } from 'react';
import { AlertCircle, X } from 'lucide-react';
import { api } from './lib/api.ts';
import { TopBar, type ActiveView } from './components/TopBar.tsx';
import { LoopRail } from './components/LoopRail.tsx';
import { StepIntake } from './components/StepIntake.tsx';
import { StepDiagnostic } from './components/StepDiagnostic.tsx';
import { StepProfile } from './components/StepProfile.tsx';
import { StepModuleWorkspace } from './components/StepModuleWorkspace.tsx';
import { StepFinalAndExplore } from './components/StepFinalAndExplore.tsx';
import { SessionsArchive } from './components/SessionsArchive.tsx';
import { MemoryInspector } from './components/MemoryInspector.tsx';
import type {
  CalibrationVerdict,
  ExplorationBranch,
  LearningSession,
  MemoryBundle,
  PathRevision,
  QuizFile,
  UserAnswer,
} from '../shared/types.ts';

export default function App() {
  const [activeView, setActiveView] = useState<ActiveView>('workspace');
  const [memory, setMemory] = useState<MemoryBundle | null>(null);
  const [sessions, setSessions] = useState<LearningSession[]>([]);
  const [activeSession, setActiveSession] = useState<LearningSession | null>(null);
  const [sessionQuizzes, setSessionQuizzes] = useState<QuizFile[]>([]);
  const [latestRevision, setLatestRevision] = useState<PathRevision | null>(null);

  const [loading, setLoading] = useState(false);
  const [loadingMessage, setLoadingMessage] = useState('');
  const [error, setError] = useState<string | null>(null);

  const refreshMemoryAndSessions = useCallback(async () => {
    try {
      const [memRes, sessRes] = await Promise.all([api.getMemory(), api.listSessions()]);
      setMemory(memRes);
      setSessions(sessRes.sessions);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load workspace state.');
    }
  }, []);

  useEffect(() => {
    refreshMemoryAndSessions();
  }, [refreshMemoryAndSessions]);

  const handleNewSession = () => {
    setError(null);
    setActiveSession(null);
    setSessionQuizzes([]);
    setLatestRevision(null);
    setActiveView('workspace');
  };

  // Step 1 -> 2
  const handleStartSession = async (
    topic: string,
    goal: string,
    parentSessionId?: string,
  ) => {
    setError(null);
    setLoading(true);
    setLoadingMessage('Generating depth & breadth diagnostic quiz…');
    try {
      const { session, quizzes } = await api.startSession({
        topic,
        goal,
        parentSessionId,
      });
      setActiveSession(session);
      setSessionQuizzes(quizzes);
      setLatestRevision(null);
      setActiveView('workspace');
      await refreshMemoryAndSessions();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not start session.');
    } finally {
      setLoading(false);
      setLoadingMessage('');
    }
  };

  // Step 2 -> 3 & 4
  const handleSubmitDiagnostic = async (answers: UserAnswer[]) => {
    if (!activeSession) return;
    setError(null);
    setLoading(true);
    setLoadingMessage('Profiling understanding and constructing adaptive learning path…');
    try {
      const { session, quizzes } = await api.submitDiagnostic(activeSession.id, answers);
      setActiveSession(session);
      setSessionQuizzes(quizzes);
      await refreshMemoryAndSessions();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to evaluate diagnostic.');
    } finally {
      setLoading(false);
      setLoadingMessage('');
    }
  };

  // Step 3 -> 4 (or select any module)
  const handlePrepareModule = async (moduleIndex: number) => {
    if (!activeSession) return;
    setError(null);
    setLoading(true);
    setLoadingMessage(`Preparing Module ${String(moduleIndex + 1).padStart(2, '0')} exercises…`);
    try {
      const { session, quizzes } = await api.prepareModule(activeSession.id, moduleIndex);
      setActiveSession(session);
      setSessionQuizzes(quizzes);
      const revForMod = session.revisions
        .slice()
        .reverse()
        .find((r) => r.afterModuleId === session.learningPath[moduleIndex]?.id);
      setLatestRevision(revForMod || null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to prepare module.');
    } finally {
      setLoading(false);
      setLoadingMessage('');
    }
  };

  // Step 4 -> 5 & 6
  const handleSubmitModule = async (moduleIndex: number, answers: UserAnswer[]) => {
    if (!activeSession) return;
    setError(null);
    setLoading(true);
    setLoadingMessage('Grading responses, checking prerequisite links, and forming assumption…');
    try {
      const { session, quizzes } = await api.submitModule(
        activeSession.id,
        moduleIndex,
        answers,
      );
      setActiveSession(session);
      setSessionQuizzes(quizzes);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to evaluate module.');
    } finally {
      setLoading(false);
      setLoadingMessage('');
    }
  };

  // Step 7 -> 8
  const handleCalibrateModule = async (
    moduleIndex: number,
    verdict: CalibrationVerdict,
    userExplanation: string,
  ) => {
    if (!activeSession) return;
    setError(null);
    setLoading(true);
    setLoadingMessage('Adapting remaining learning path and updating persistent memory files…');
    try {
      const { session, revision, quizzes, memory: updatedMem } = await api.calibrateModule(
        activeSession.id,
        moduleIndex,
        { verdict, userExplanation },
      );
      setActiveSession(session);
      setSessionQuizzes(quizzes);
      setLatestRevision(revision);
      setMemory(updatedMem);
      await refreshMemoryAndSessions();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update path and memory.');
    } finally {
      setLoading(false);
      setLoadingMessage('');
    }
  };

  // Step 8 -> Next Module or Step 9 Final Quiz
  const handleProceedAfterAdapt = async () => {
    if (!activeSession) return;
    const nextIdx = activeSession.learningPath.findIndex(
      (m, i) => i > activeSession.activeModuleIndex && m.status !== 'completed',
    );
    if (nextIdx !== -1) {
      await handlePrepareModule(nextIdx);
      return;
    }

    // Check if any earlier module is still pending
    const anyPendingIdx = activeSession.learningPath.findIndex((m) => m.status !== 'completed');
    if (anyPendingIdx !== -1) {
      await handlePrepareModule(anyPendingIdx);
      return;
    }

    // Path cleared -> Step 9 Final Mastery Quiz!
    setError(null);
    setLoading(true);
    setLoadingMessage('Generating Step 09 Final Mastery Quiz…');
    try {
      const { session, quizzes } = await api.prepareFinalQuiz(activeSession.id);
      setActiveSession(session);
      setSessionQuizzes(quizzes);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to generate final quiz.');
    } finally {
      setLoading(false);
      setLoadingMessage('');
    }
  };

  // Step 9 -> 10
  const handleSubmitFinal = async (answers: UserAnswer[]) => {
    if (!activeSession) return;
    setError(null);
    setLoading(true);
    setLoadingMessage('Evaluating Final Mastery Quiz and building Depth & Breadth frontiers…');
    try {
      const { session, quizzes, memory: updatedMem } = await api.submitFinalQuiz(
        activeSession.id,
        answers,
      );
      setActiveSession(session);
      setSessionQuizzes(quizzes);
      setMemory(updatedMem);
      await refreshMemoryAndSessions();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to evaluate final quiz.');
    } finally {
      setLoading(false);
      setLoadingMessage('');
    }
  };

  // Step 10 -> Launch new connected session
  const handleExploreBranch = async (branch: ExplorationBranch) => {
    await handleStartSession(
      branch.startingPrompt || branch.title,
      `${branch.axis === 'depth' ? 'Deepen' : 'Broaden'} from "${activeSession?.topic || 'previous session'}": ${branch.rationale}`,
      activeSession?.id,
    );
  };

  // Resume session from Archive
  const handleResumeSession = async (id: string) => {
    setError(null);
    setLoading(true);
    setLoadingMessage('Loading session files from disk…');
    try {
      const { session, quizzes } = await api.getSession(id);
      setActiveSession(session);
      setSessionQuizzes(quizzes);
      const lastRev = session.revisions[session.revisions.length - 1] || null;
      setLatestRevision(lastRev);
      setActiveView('workspace');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not open session.');
    } finally {
      setLoading(false);
      setLoadingMessage('');
    }
  };

  const handleDeleteSession = async (id: string) => {
    setError(null);
    try {
      await api.deleteSession(id);
      if (activeSession?.id === id) {
        setActiveSession(null);
        setSessionQuizzes([]);
      }
      await refreshMemoryAndSessions();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete session.');
    }
  };

  const handleSaveMemoryFiles = async (payload: {
    learnerProfileMd?: string;
    metaLearningMd?: string;
  }) => {
    const updated = await api.saveMemoryFiles(payload);
    setMemory(updated);
  };

  const handleAppendNote = async (note: string) => {
    const { metaLearningMd } = await api.appendMemoryNote(note);
    setMemory((prev) => (prev ? { ...prev, metaLearningMd } : prev));
  };

  const handleExportArchive = async () => {
    try {
      const archive = await api.exportMemoryArchive();
      const blob = new Blob([JSON.stringify(archive, null, 2)], {
        type: 'application/json',
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `episteme-memory-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Export failed.');
    }
  };

  // Derived active quiz objects
  const diagnosticQuiz = sessionQuizzes.find((q) => q.quizKey === 'diagnostic');
  const activeModule = activeSession?.learningPath[activeSession.activeModuleIndex];
  const activeModuleQuiz =
    activeModule
      ? sessionQuizzes.find(
          (q) =>
            q.quizKey === (activeModule.quizKey || `module-${activeSession.activeModuleIndex + 1}`),
        ) || null
      : null;
  const finalQuiz = sessionQuizzes.find((q) => q.quizKey === 'final') || null;

  const currentStep = activeSession ? activeSession.currentStep : 1;

  return (
    <div className="min-h-screen flex flex-col bg-[#FAFAF9] text-[#111827]">
      <TopBar
        activeView={activeView}
        onSelectView={setActiveView}
        onNewSession={handleNewSession}
      />

      {activeView === 'workspace' && (
        <LoopRail currentStep={currentStep} topic={activeSession?.topic} />
      )}

      {/* Global Inline Error Banner */}
      {error && (
        <div className="max-w-[1440px] w-full mx-auto px-4 sm:px-8 pt-5">
          <div
            role="alert"
            className="bg-[#FEF2F2] border border-[#FECACA] text-[#991B1B] rounded-sm px-4 py-3 flex items-start justify-between gap-4 text-sm"
          >
            <div className="flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{error}</span>
            </div>
            <button
              type="button"
              onClick={() => setError(null)}
              aria-label="Dismiss error"
              className="text-[#991B1B] hover:text-[#7F1D1D] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Main Content Area */}
      <main className="flex-1">
        {activeView === 'sessions' && (
          <SessionsArchive
            sessions={sessions}
            activeSessionId={activeSession?.id}
            loading={loading}
            onResumeSession={handleResumeSession}
            onDeleteSession={handleDeleteSession}
            onNewSession={handleNewSession}
          />
        )}

        {activeView === 'memory' && (
          <MemoryInspector
            memory={memory}
            activeSessionQuizzes={sessionQuizzes}
            activeSessionTopic={activeSession?.topic}
            onSaveMemoryFiles={handleSaveMemoryFiles}
            onAppendNote={handleAppendNote}
            onExportArchive={handleExportArchive}
          />
        )}

        {activeView === 'workspace' && (
          <>
            {!activeSession && (
              <StepIntake
                memory={memory}
                loading={loading}
                onStartSession={(t, g) => handleStartSession(t, g)}
                onInspectMemory={() => setActiveView('memory')}
              />
            )}

            {activeSession && activeSession.currentStep === 2 && diagnosticQuiz && (
              <StepDiagnostic
                quiz={diagnosticQuiz}
                loading={loading}
                onSubmit={handleSubmitDiagnostic}
              />
            )}

            {activeSession && activeSession.currentStep === 3 && (
              <StepProfile
                session={activeSession}
                diagnosticQuiz={diagnosticQuiz}
                loading={loading}
                onStartModule={handlePrepareModule}
              />
            )}

            {activeSession &&
              activeSession.currentStep >= 4 &&
              activeSession.currentStep <= 8 && (
                <StepModuleWorkspace
                  session={activeSession}
                  activeQuiz={activeModuleQuiz}
                  latestRevision={latestRevision}
                  loading={loading}
                  loadingMessage={loadingMessage}
                  onSelectModule={handlePrepareModule}
                  onSubmitModule={handleSubmitModule}
                  onCalibrate={handleCalibrateModule}
                  onProceedAfterAdapt={handleProceedAfterAdapt}
                />
              )}

            {activeSession &&
              (activeSession.currentStep === 9 || activeSession.currentStep === 10) && (
                <StepFinalAndExplore
                  session={activeSession}
                  finalQuiz={finalQuiz}
                  loading={loading}
                  onSubmitFinal={handleSubmitFinal}
                  onExploreBranch={handleExploreBranch}
                  onStartFreshSession={handleNewSession}
                />
              )}
          </>
        )}
      </main>
    </div>
  );
}
