import fs from 'fs';
import path from 'path';
import type {
  ConceptGraphFile,
  LearningSession,
  QuizFile,
} from '../shared/types.ts';

const DATA_ROOT = path.resolve(process.cwd(), 'data');
const MEMORY_DIR = path.resolve(DATA_ROOT, 'memory');
const SESSIONS_DIR = path.resolve(DATA_ROOT, 'sessions');

const LEARNER_PROFILE_PATH = path.resolve(MEMORY_DIR, 'learner-profile.md');
const META_LEARNING_PATH = path.resolve(MEMORY_DIR, 'meta-learning.md');
const CONCEPT_GRAPH_PATH = path.resolve(MEMORY_DIR, 'concept-graph.json');

const SAFE_ID_REGEX = /^[a-z0-9][a-z0-9-]{0,80}$/;

const DEFAULT_LEARNER_PROFILE_MD = `# Learner Profile

> Auto-maintained longitudinal record of verified subject depth, breadth, foundational strengths, and persistent gaps across sessions.

## Current Subject Mastery
- No sessions completed yet. Start your first topic in Episteme to establish a baseline profile.

## Verified Foundations
- Pending initial diagnostic evidence.

## Recurring Knowledge Gaps
- Pending initial diagnostic evidence.
`;

const DEFAULT_META_LEARNING_MD = `# Meta-Learning Profile

> Tracks how you approach new concepts, deliberate challenge strategies to optimize internalization, and how those challenges are met over time.

## How the Learner Approaches Learning
- Baseline observation not yet recorded. Episteme will synthesize your reasoning style, pacing, and intuition-vs-memorization patterns after your first diagnostic and calibration check.

## Productive Challenge Strategies
- Probe prerequisite links explicitly to distinguish genuine intuition from surface pattern matching.
- Alternate between explanation, construction (code/math), and transfer edge cases to test mental model flexibility.

## How Challenges Were Met (Chronological Log)
- _No calibration checkpoints recorded yet._

## Learner Self-Reflections & Notes
- _Add your own notes here via the Memory Files inspector to guide how Episteme challenges you._
`;

function createDefaultConceptGraph(): ConceptGraphFile {
  return {
    updatedAt: new Date().toISOString(),
    totalSessions: 0,
    assumptionsTotal: 0,
    assumptionsAccurate: 0,
    assumptionsPartiallyRight: 0,
    assumptionsWrong: 0,
    concepts: {},
  };
}

function assertSafeId(id: string, label: string): string {
  if (typeof id !== 'string' || !SAFE_ID_REGEX.test(id)) {
    throw new Error(`Invalid ${label} identifier.`);
  }
  return id;
}

function resolveInside(baseDir: string, ...segments: string[]): string {
  const target = path.resolve(baseDir, ...segments);
  const normalizedBase = baseDir.endsWith(path.sep) ? baseDir : baseDir + path.sep;
  if (target !== baseDir && !target.startsWith(normalizedBase)) {
    throw new Error('Path escapes allowed storage root.');
  }
  return target;
}

export function ensureStorageInitialized(): void {
  fs.mkdirSync(MEMORY_DIR, { recursive: true });
  fs.mkdirSync(SESSIONS_DIR, { recursive: true });

  if (!fs.existsSync(LEARNER_PROFILE_PATH)) {
    fs.writeFileSync(LEARNER_PROFILE_PATH, DEFAULT_LEARNER_PROFILE_MD, 'utf8');
  }
  if (!fs.existsSync(META_LEARNING_PATH)) {
    fs.writeFileSync(META_LEARNING_PATH, DEFAULT_META_LEARNING_MD, 'utf8');
  }
  if (!fs.existsSync(CONCEPT_GRAPH_PATH)) {
    fs.writeFileSync(
      CONCEPT_GRAPH_PATH,
      JSON.stringify(createDefaultConceptGraph(), null, 2),
      'utf8',
    );
  }
}

export function readMemoryFiles(): {
  learnerProfileMd: string;
  metaLearningMd: string;
  conceptGraph: ConceptGraphFile;
} {
  ensureStorageInitialized();
  const learnerProfileMd = fs.readFileSync(LEARNER_PROFILE_PATH, 'utf8');
  const metaLearningMd = fs.readFileSync(META_LEARNING_PATH, 'utf8');
  let conceptGraph: ConceptGraphFile;
  try {
    conceptGraph = JSON.parse(fs.readFileSync(CONCEPT_GRAPH_PATH, 'utf8')) as ConceptGraphFile;
  } catch {
    conceptGraph = createDefaultConceptGraph();
  }
  return { learnerProfileMd, metaLearningMd, conceptGraph };
}

export function writeMemoryFiles(updates: {
  learnerProfileMd?: string;
  metaLearningMd?: string;
  conceptGraph?: ConceptGraphFile;
}): void {
  ensureStorageInitialized();
  if (typeof updates.learnerProfileMd === 'string') {
    fs.writeFileSync(LEARNER_PROFILE_PATH, updates.learnerProfileMd, 'utf8');
  }
  if (typeof updates.metaLearningMd === 'string') {
    fs.writeFileSync(META_LEARNING_PATH, updates.metaLearningMd, 'utf8');
  }
  if (updates.conceptGraph) {
    updates.conceptGraph.updatedAt = new Date().toISOString();
    fs.writeFileSync(
      CONCEPT_GRAPH_PATH,
      JSON.stringify(updates.conceptGraph, null, 2),
      'utf8',
    );
  }
}

export function appendLearnerNoteToMeta(note: string): string {
  ensureStorageInitialized();
  const cleanNote = note.trim().slice(0, 2000);
  if (!cleanNote) {
    return fs.readFileSync(META_LEARNING_PATH, 'utf8');
  }
  const current = fs.readFileSync(META_LEARNING_PATH, 'utf8');
  const dateStamp = new Date().toISOString().slice(0, 10);
  const entry = `- [${dateStamp}] ${cleanNote}`;
  const updated = current.includes('_Add your own notes here')
    ? current.replace(/- _Add your own notes here[^\n]*/, entry)
    : `${current.trimEnd()}\n${entry}\n`;
  fs.writeFileSync(META_LEARNING_PATH, updated, 'utf8');
  return updated;
}

export function getSessionDir(sessionId: string): string {
  const safeId = assertSafeId(sessionId, 'session');
  return resolveInside(SESSIONS_DIR, safeId);
}

export function getSessionFilePath(sessionId: string): string {
  const dir = getSessionDir(sessionId);
  return resolveInside(dir, 'session.json');
}

export function getQuizzesDir(sessionId: string): string {
  const dir = getSessionDir(sessionId);
  return resolveInside(dir, 'quizzes');
}

export function getQuizFilePath(sessionId: string, quizKey: string): string {
  const safeKey = assertSafeId(quizKey, 'quiz');
  const quizzesDir = getQuizzesDir(sessionId);
  return resolveInside(quizzesDir, `${safeKey}.json`);
}

export function saveSession(session: LearningSession): void {
  ensureStorageInitialized();
  const dir = getSessionDir(session.id);
  const quizzesDir = getQuizzesDir(session.id);
  fs.mkdirSync(dir, { recursive: true });
  fs.mkdirSync(quizzesDir, { recursive: true });

  session.updatedAt = new Date().toISOString();
  const sessionPath = getSessionFilePath(session.id);
  fs.writeFileSync(sessionPath, JSON.stringify(session, null, 2), 'utf8');
}

export function readSession(sessionId: string): LearningSession | null {
  ensureStorageInitialized();
  const sessionPath = getSessionFilePath(sessionId);
  if (!fs.existsSync(sessionPath)) {
    return null;
  }
  const raw = fs.readFileSync(sessionPath, 'utf8');
  return JSON.parse(raw) as LearningSession;
}

export function listSessions(): LearningSession[] {
  ensureStorageInitialized();
  const entries = fs.readdirSync(SESSIONS_DIR, { withFileTypes: true });
  const sessions: LearningSession[] = [];
  for (const entry of entries) {
    if (!entry.isDirectory() || !SAFE_ID_REGEX.test(entry.name)) {
      continue;
    }
    try {
      const session = readSession(entry.name);
      if (session) {
        sessions.push(session);
      }
    } catch {
      // Skip malformed session files gracefully
    }
  }
  return sessions.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export function deleteSession(sessionId: string): boolean {
  ensureStorageInitialized();
  const dir = getSessionDir(sessionId);
  if (!fs.existsSync(dir)) {
    return false;
  }
  fs.rmSync(dir, { recursive: true, force: true });
  return true;
}

export function saveQuizFile(sessionId: string, quiz: QuizFile): void {
  ensureStorageInitialized();
  const quizzesDir = getQuizzesDir(sessionId);
  fs.mkdirSync(quizzesDir, { recursive: true });
  const quizPath = getQuizFilePath(sessionId, quiz.quizKey);
  fs.writeFileSync(quizPath, JSON.stringify(quiz, null, 2), 'utf8');
}

export function readQuizFile(sessionId: string, quizKey: string): QuizFile | null {
  ensureStorageInitialized();
  const quizPath = getQuizFilePath(sessionId, quizKey);
  if (!fs.existsSync(quizPath)) {
    return null;
  }
  return JSON.parse(fs.readFileSync(quizPath, 'utf8')) as QuizFile;
}

export function listSessionQuizFiles(sessionId: string): QuizFile[] {
  ensureStorageInitialized();
  const quizzesDir = getQuizzesDir(sessionId);
  if (!fs.existsSync(quizzesDir)) {
    return [];
  }
  const files = fs.readdirSync(quizzesDir).filter((f) => f.endsWith('.json'));
  const quizzes: QuizFile[] = [];
  for (const file of files) {
    const key = file.replace(/\.json$/, '');
    if (!SAFE_ID_REGEX.test(key)) continue;
    try {
      const q = readQuizFile(sessionId, key);
      if (q) quizzes.push(q);
    } catch {
      // Ignore corrupted quiz file
    }
  }
  return quizzes.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

export function exportFullArchive(): {
  exportedAt: string;
  memory: {
    learnerProfileMd: string;
    metaLearningMd: string;
    conceptGraph: ConceptGraphFile;
  };
  sessions: Array<{
    session: LearningSession;
    quizzes: QuizFile[];
  }>;
} {
  const memory = readMemoryFiles();
  const sessions = listSessions().map((session) => ({
    session,
    quizzes: listSessionQuizFiles(session.id),
  }));
  return {
    exportedAt: new Date().toISOString(),
    memory,
    sessions,
  };
}

export function buildMemoryGroundingPrompt(): string {
  const { learnerProfileMd, metaLearningMd, conceptGraph } = readMemoryFiles();
  const recentTopics = Object.values(conceptGraph.concepts)
    .sort((a, b) => b.lastStudiedAt.localeCompare(a.lastStudiedAt))
    .slice(0, 8);

  const accuracyPct =
    conceptGraph.assumptionsTotal > 0
      ? Math.round((conceptGraph.assumptionsAccurate / conceptGraph.assumptionsTotal) * 100)
      : null;

  return [
    '=== FILE-BASED LONGITUDINAL LEARNER MEMORY ===',
    '--- FILE: data/memory/learner-profile.md ---',
    learnerProfileMd.slice(0, 4000),
    '',
    '--- FILE: data/memory/meta-learning.md ---',
    metaLearningMd.slice(0, 4500),
    '',
    '--- FILE: data/memory/concept-graph.json (summary) ---',
    JSON.stringify(
      {
        totalSessions: conceptGraph.totalSessions,
        assumptionCalibration: {
          total: conceptGraph.assumptionsTotal,
          accurate: conceptGraph.assumptionsAccurate,
          partiallyRight: conceptGraph.assumptionsPartiallyRight,
          wrong: conceptGraph.assumptionsWrong,
          accuracyRatePct: accuracyPct,
        },
        recentConcepts: recentTopics,
      },
      null,
      2,
    ),
    '=== END MEMORY ===',
  ].join('\n');
}
