import 'dotenv/config';
import express from 'express';
import crypto from 'crypto';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import {
  appendLearnerNoteToMeta,
  deleteSession,
  ensureStorageInitialized,
  exportFullArchive,
  listSessionQuizFiles,
  listSessions,
  readMemoryFiles,
  readQuizFile,
  readSession,
  saveQuizFile,
  saveSession,
  writeMemoryFiles,
} from './server/storage.ts';
import { getProviderRuntimeInfo } from './server/llmProvider.ts';
import {
  adaptPathAndUpdateMemory,
  evaluateDiagnosticAndCreatePath,
  evaluateQuizWithCausalInference,
  finalizeSessionAndBuildExploration,
  generateDiagnosticQuiz,
  generateFinalQuiz,
  generateModuleQuiz,
} from './server/learningEngine.ts';
import type {
  CalibrationFeedback,
  LearningSession,
  UserAnswer,
} from './shared/types.ts';

const PORT = Number(process.env.PORT) || 3000;

function makeSessionId(topic: string): string {
  const slug = topic
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 28);
  const rand = crypto.randomBytes(3).toString('hex');
  return `${slug || 'session'}-${rand}`;
}

async function startServer() {
  ensureStorageInitialized();

  const app = express();
  app.use(express.json({ limit: '2mb' }));

  // --- Memory & Provider Status Routes ---

  app.get('/api/memory', (_req, res) => {
    try {
      const memory = readMemoryFiles();
      res.json({
        ...memory,
        providerInfo: getProviderRuntimeInfo(),
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to load memory.' });
    }
  });

  app.post('/api/memory/note', (req, res) => {
    try {
      const note = typeof req.body?.note === 'string' ? req.body.note : '';
      if (!note.trim()) {
        res.status(400).json({ error: 'Reflection note cannot be empty.' });
        return;
      }
      const metaLearningMd = appendLearnerNoteToMeta(note);
      res.json({ metaLearningMd });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to append note.' });
    }
  });

  app.put('/api/memory/files', (req, res) => {
    try {
      const { learnerProfileMd, metaLearningMd } = req.body || {};
      if (
        (learnerProfileMd !== undefined && typeof learnerProfileMd !== 'string') ||
        (metaLearningMd !== undefined && typeof metaLearningMd !== 'string')
      ) {
        res.status(400).json({ error: 'Memory file contents must be strings.' });
        return;
      }
      writeMemoryFiles({
        learnerProfileMd: learnerProfileMd?.slice(0, 40000),
        metaLearningMd: metaLearningMd?.slice(0, 40000),
      });
      res.json({
        ...readMemoryFiles(),
        providerInfo: getProviderRuntimeInfo(),
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to update memory.' });
    }
  });

  app.get('/api/memory/export', (_req, res) => {
    try {
      const archive = exportFullArchive();
      res.json(archive);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to export archive.' });
    }
  });

  // --- Sessions CRUD Routes ---

  app.get('/api/sessions', (_req, res) => {
    try {
      res.json({ sessions: listSessions() });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to list sessions.' });
    }
  });

  app.get('/api/sessions/:id', (req, res) => {
    try {
      const session = readSession(req.params.id);
      if (!session) {
        res.status(404).json({ error: 'Session not found.' });
        return;
      }
      const quizzes = listSessionQuizFiles(session.id);
      res.json({ session, quizzes });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Invalid session request.' });
    }
  });

  app.delete('/api/sessions/:id', (req, res) => {
    try {
      const deleted = deleteSession(req.params.id);
      if (!deleted) {
        res.status(404).json({ error: 'Session not found.' });
        return;
      }
      res.json({ deleted: true });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to delete session.' });
    }
  });

  // --- 10-Step Learning Loop Routes ---

  // Step 1 -> 2: Create session & generate diagnostic quiz file
  app.post('/api/sessions', async (req, res) => {
    try {
      const topic = typeof req.body?.topic === 'string' ? req.body.topic.trim() : '';
      const goal = typeof req.body?.goal === 'string' ? req.body.goal.trim() : '';
      const parentSessionId =
        typeof req.body?.parentSessionId === 'string' ? req.body.parentSessionId.trim() : undefined;

      if (!topic || topic.length > 240) {
        res.status(400).json({ error: 'Please provide a valid topic or concept (1-240 characters).' });
        return;
      }

      const id = makeSessionId(topic);
      const now = new Date().toISOString();
      const diagnosticQuiz = await generateDiagnosticQuiz(topic, goal);

      const session: LearningSession = {
        id,
        topic,
        goal: goal || 'Build durable foundational intuition and practical mastery.',
        parentSessionId,
        createdAt: now,
        updatedAt: now,
        currentStep: 2,
        diagnosticQuizKey: diagnosticQuiz.quizKey,
        learningPath: [],
        activeModuleIndex: 0,
        revisions: [],
        completed: false,
      };

      saveSession(session);
      saveQuizFile(session.id, diagnosticQuiz);

      res.json({ session, quizzes: [diagnosticQuiz] });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to start learning session.',
      });
    }
  });

  // Step 2 -> 3 & 4: Submit diagnostic answers -> profile + 3-5 module path
  app.post('/api/sessions/:id/diagnostic/submit', async (req, res) => {
    try {
      const session = readSession(req.params.id);
      if (!session) {
        res.status(404).json({ error: 'Session not found.' });
        return;
      }
      const answers = Array.isArray(req.body?.answers) ? (req.body.answers as UserAnswer[]) : null;
      if (!answers) {
        res.status(400).json({ error: 'Answers array is required.' });
        return;
      }

      const quiz = readQuizFile(session.id, 'diagnostic');
      if (!quiz) {
        res.status(404).json({ error: 'Diagnostic quiz file not found.' });
        return;
      }

      const { evaluation, profile, learningPath } = await evaluateDiagnosticAndCreatePath(
        session,
        quiz,
        answers,
      );

      quiz.submission = {
        submittedAt: new Date().toISOString(),
        answers,
      };
      quiz.evaluation = evaluation;
      saveQuizFile(session.id, quiz);

      session.cognitiveProfile = profile;
      session.learningPath = learningPath;
      session.activeModuleIndex = 0;
      session.currentStep = 3;
      saveSession(session);

      res.json({ session, quizzes: listSessionQuizFiles(session.id) });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to evaluate diagnostic quiz.',
      });
    }
  });

  // Step 3 -> 4 (or advance to module): Load or generate module quiz file on demand
  app.post('/api/sessions/:id/modules/:index/prepare', async (req, res) => {
    try {
      const session = readSession(req.params.id);
      if (!session) {
        res.status(404).json({ error: 'Session not found.' });
        return;
      }
      const index = Number(req.params.index);
      if (!Number.isInteger(index) || index < 0 || index >= session.learningPath.length) {
        res.status(400).json({ error: 'Invalid module index.' });
        return;
      }

      const mod = session.learningPath[index];
      const existingKey = mod.quizKey || `module-${index + 1}`;
      let quiz = readQuizFile(session.id, existingKey);

      if (!quiz) {
        quiz = await generateModuleQuiz(session, index);
        saveQuizFile(session.id, quiz);
        mod.quizKey = quiz.quizKey;
      }

      if (mod.status === 'pending') {
        mod.status = 'in_progress';
      }
      session.activeModuleIndex = index;
      session.currentStep = quiz.evaluation ? (mod.calibration ? 8 : 5) : 4;
      saveSession(session);

      res.json({ session, quiz, quizzes: listSessionQuizFiles(session.id) });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to prepare module exercise.',
      });
    }
  });

  // Step 4 -> 5 & 6: Submit module exercise answers -> immediate reveal + causal inference + assumption
  app.post('/api/sessions/:id/modules/:index/submit', async (req, res) => {
    try {
      const session = readSession(req.params.id);
      if (!session) {
        res.status(404).json({ error: 'Session not found.' });
        return;
      }
      const index = Number(req.params.index);
      if (!Number.isInteger(index) || index < 0 || index >= session.learningPath.length) {
        res.status(400).json({ error: 'Invalid module index.' });
        return;
      }
      const answers = Array.isArray(req.body?.answers) ? (req.body.answers as UserAnswer[]) : null;
      if (!answers) {
        res.status(400).json({ error: 'Answers array is required.' });
        return;
      }

      const mod = session.learningPath[index];
      const quizKey = mod.quizKey || `module-${index + 1}`;
      const quiz = readQuizFile(session.id, quizKey);
      if (!quiz) {
        res.status(404).json({ error: 'Module quiz file not found.' });
        return;
      }

      const evaluation = await evaluateQuizWithCausalInference(session, quiz, answers);
      quiz.submission = {
        submittedAt: new Date().toISOString(),
        answers,
      };
      quiz.evaluation = evaluation;
      saveQuizFile(session.id, quiz);

      mod.lastScore = evaluation.overallScore;
      session.activeModuleIndex = index;
      session.currentStep = 6;
      saveSession(session);

      res.json({ session, quiz, quizzes: listSessionQuizFiles(session.id) });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to evaluate module responses.',
      });
    }
  });

  // Step 7 -> 8: Submit user's calibration verdict & correction -> adapt path + update file memory
  app.post('/api/sessions/:id/modules/:index/calibrate', async (req, res) => {
    try {
      const session = readSession(req.params.id);
      if (!session) {
        res.status(404).json({ error: 'Session not found.' });
        return;
      }
      const index = Number(req.params.index);
      if (!Number.isInteger(index) || index < 0 || index >= session.learningPath.length) {
        res.status(400).json({ error: 'Invalid module index.' });
        return;
      }

      const verdict = req.body?.verdict;
      if (verdict !== 'accurate' && verdict !== 'partially_right' && verdict !== 'wrong') {
        res.status(400).json({ error: 'Invalid calibration verdict.' });
        return;
      }
      const userExplanation =
        typeof req.body?.userExplanation === 'string' ? req.body.userExplanation.trim().slice(0, 2000) : '';

      const mod = session.learningPath[index];
      const quizKey = mod.quizKey || `module-${index + 1}`;
      const quiz = readQuizFile(session.id, quizKey);
      if (!quiz || !quiz.evaluation) {
        res.status(400).json({ error: 'Module must be evaluated before calibration.' });
        return;
      }

      const calibration: CalibrationFeedback = {
        verdict,
        userExplanation,
        submittedAt: new Date().toISOString(),
      };

      const { updatedLearningPath, revision } = await adaptPathAndUpdateMemory(
        session,
        index,
        quiz,
        quiz.evaluation,
        calibration,
      );

      session.learningPath = updatedLearningPath;
      session.revisions.push(revision);
      session.currentStep = 8;
      saveSession(session);

      res.json({
        session,
        revision,
        quizzes: listSessionQuizFiles(session.id),
        memory: {
          ...readMemoryFiles(),
          providerInfo: getProviderRuntimeInfo(),
        },
      });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to adapt path and update memory.',
      });
    }
  });

  // Step 8 -> 9: Prepare Final Mastery Quiz once path is cleared
  app.post('/api/sessions/:id/final/prepare', async (req, res) => {
    try {
      const session = readSession(req.params.id);
      if (!session) {
        res.status(404).json({ error: 'Session not found.' });
        return;
      }

      let quiz = readQuizFile(session.id, 'final');
      if (!quiz) {
        quiz = await generateFinalQuiz(session);
        saveQuizFile(session.id, quiz);
        session.finalQuizKey = quiz.quizKey;
      }

      session.currentStep = quiz.evaluation ? 10 : 9;
      saveSession(session);

      res.json({ session, quiz, quizzes: listSessionQuizFiles(session.id) });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to generate final mastery quiz.',
      });
    }
  });

  // Step 9 -> 10: Submit Final Mastery Quiz -> consolidate memory & generate Breadth/Depth map
  app.post('/api/sessions/:id/final/submit', async (req, res) => {
    try {
      const session = readSession(req.params.id);
      if (!session) {
        res.status(404).json({ error: 'Session not found.' });
        return;
      }
      const answers = Array.isArray(req.body?.answers) ? (req.body.answers as UserAnswer[]) : null;
      if (!answers) {
        res.status(400).json({ error: 'Answers array is required.' });
        return;
      }

      const quiz = readQuizFile(session.id, 'final');
      if (!quiz) {
        res.status(404).json({ error: 'Final quiz file not found.' });
        return;
      }

      const evaluation = await evaluateQuizWithCausalInference(session, quiz, answers);
      quiz.submission = {
        submittedAt: new Date().toISOString(),
        answers,
      };
      quiz.evaluation = evaluation;
      saveQuizFile(session.id, quiz);

      const explorationMap = await finalizeSessionAndBuildExploration(session, evaluation);
      session.explorationMap = explorationMap;
      session.completed = true;
      session.currentStep = 10;
      saveSession(session);

      res.json({
        session,
        quiz,
        quizzes: listSessionQuizFiles(session.id),
        memory: {
          ...readMemoryFiles(),
          providerInfo: getProviderRuntimeInfo(),
        },
      });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to finalize session.',
      });
    }
  });

  // --- Vite / Static Frontend Serving ---

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Episteme server running at http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Fatal server startup error:', err);
  process.exit(1);
});
