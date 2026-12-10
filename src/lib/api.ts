import type {
  CalibrationVerdict,
  LearningSession,
  MemoryBundle,
  PathRevision,
  QuizFile,
  UserAnswer,
} from '../../shared/types.ts';

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers || {}),
    },
  });
  const text = await res.text();
  let data: unknown = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    throw new Error(`Unexpected response from server (${res.status}).`);
  }
  if (!res.ok) {
    const errObj = data as { error?: string } | null;
    throw new Error(errObj?.error || `Request failed (${res.status}).`);
  }
  return data as T;
}

export const api = {
  getMemory(): Promise<MemoryBundle> {
    return requestJson<MemoryBundle>('/api/memory');
  },

  appendMemoryNote(note: string): Promise<{ metaLearningMd: string }> {
    return requestJson('/api/memory/note', {
      method: 'POST',
      body: JSON.stringify({ note }),
    });
  },

  saveMemoryFiles(payload: {
    learnerProfileMd?: string;
    metaLearningMd?: string;
  }): Promise<MemoryBundle> {
    return requestJson('/api/memory/files', {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  },

  exportMemoryArchive(): Promise<Record<string, unknown>> {
    return requestJson('/api/memory/export');
  },

  listSessions(): Promise<{ sessions: LearningSession[] }> {
    return requestJson('/api/sessions');
  },

  getSession(id: string): Promise<{ session: LearningSession; quizzes: QuizFile[] }> {
    return requestJson(`/api/sessions/${encodeURIComponent(id)}`);
  },

  deleteSession(id: string): Promise<{ deleted: boolean }> {
    return requestJson(`/api/sessions/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
  },

  startSession(payload: {
    topic: string;
    goal?: string;
    parentSessionId?: string;
  }): Promise<{ session: LearningSession; quizzes: QuizFile[] }> {
    return requestJson('/api/sessions', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  submitDiagnostic(
    sessionId: string,
    answers: UserAnswer[],
  ): Promise<{ session: LearningSession; quizzes: QuizFile[] }> {
    return requestJson(`/api/sessions/${encodeURIComponent(sessionId)}/diagnostic/submit`, {
      method: 'POST',
      body: JSON.stringify({ answers }),
    });
  },

  prepareModule(
    sessionId: string,
    moduleIndex: number,
  ): Promise<{ session: LearningSession; quiz: QuizFile; quizzes: QuizFile[] }> {
    return requestJson(
      `/api/sessions/${encodeURIComponent(sessionId)}/modules/${moduleIndex}/prepare`,
      { method: 'POST' },
    );
  },

  submitModule(
    sessionId: string,
    moduleIndex: number,
    answers: UserAnswer[],
  ): Promise<{ session: LearningSession; quiz: QuizFile; quizzes: QuizFile[] }> {
    return requestJson(
      `/api/sessions/${encodeURIComponent(sessionId)}/modules/${moduleIndex}/submit`,
      {
        method: 'POST',
        body: JSON.stringify({ answers }),
      },
    );
  },

  calibrateModule(
    sessionId: string,
    moduleIndex: number,
    payload: { verdict: CalibrationVerdict; userExplanation: string },
  ): Promise<{
    session: LearningSession;
    revision: PathRevision;
    quizzes: QuizFile[];
    memory: MemoryBundle;
  }> {
    return requestJson(
      `/api/sessions/${encodeURIComponent(sessionId)}/modules/${moduleIndex}/calibrate`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
    );
  },

  prepareFinalQuiz(
    sessionId: string,
  ): Promise<{ session: LearningSession; quiz: QuizFile; quizzes: QuizFile[] }> {
    return requestJson(`/api/sessions/${encodeURIComponent(sessionId)}/final/prepare`, {
      method: 'POST',
    });
  },

  submitFinalQuiz(
    sessionId: string,
    answers: UserAnswer[],
  ): Promise<{
    session: LearningSession;
    quiz: QuizFile;
    quizzes: QuizFile[];
    memory: MemoryBundle;
  }> {
    return requestJson(`/api/sessions/${encodeURIComponent(sessionId)}/final/submit`, {
      method: 'POST',
      body: JSON.stringify({ answers }),
    });
  },
};
