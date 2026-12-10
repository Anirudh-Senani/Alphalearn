import {
  buildMemoryGroundingPrompt,
  readMemoryFiles,
  writeMemoryFiles,
} from './storage.ts';
import { generateStructuredJSON } from './llmProvider.ts';
import type {
  CalibrationFeedback,
  CausalLinkInsight,
  CognitiveProfile,
  ExerciseType,
  ExplorationMap,
  InferenceClassification,
  LearningModule,
  LearningSession,
  PathRevision,
  QuestionResult,
  QuizEvaluation,
  QuizFile,
  QuizQuestion,
  SandboxTestOutcome,
  UserAnswer,
} from '../shared/types.ts';

function normalizeTopicKey(topic: string): string {
  return topic.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'general';
}

function isJsOrTsLanguage(lang?: string): boolean {
  if (!lang) return false;
  const l = lang.trim().toLowerCase();
  return l === 'javascript' || l === 'js' || l === 'typescript' || l === 'ts';
}

/**
 * Step 1 -> 2: Generate a short, dependency-linked diagnostic quiz across depth & breadth
 * using MCQs and written answers.
 */
export async function generateDiagnosticQuiz(
  topic: string,
  goal: string,
): Promise<QuizFile> {
  const memoryContext = buildMemoryGroundingPrompt();

  const systemInstruction = `You are Episteme's diagnostic assessment architect.
Design a concise, high-signal diagnostic quiz (exactly 6 questions) to gauge a learner's true level across BOTH depth (foundations -> mechanics -> extension/transfer) and breadth (distinct sub-concepts of the topic).

CRITICAL PEDAGOGICAL RULES:
1. Mix ONLY 'mcq' (3 or 4 questions) and 'written' (2 or 3 questions) types for this initial diagnostic gauge.
2. Build explicit prerequisite dependency chains using 'tier' ('prerequisite' | 'core' | 'extension') and 'dependsOn' (referencing earlier question IDs in the same quiz, e.g. q2 dependsOn ["q1"], q4 dependsOn ["q2"], q6 dependsOn ["q3"]).
   - At least 2 questions MUST be 'prerequisite' (dependsOn: []).
   - At least 2 questions MUST be 'core' or 'extension' that depend on one of the prerequisite questions.
   This dependency graph is used to detect probable wild guesses / rote memorization (prerequisite wrong, dependent right) vs. intuition extension gaps (prerequisite right, dependent wrong).
3. Ground difficulty and framing in the learner's persistent file-based memory below—avoid re-testing things they already deeply mastered unless checking prerequisite transfer.
4. Keep prompts crisp, unambiguous, academic, and free of fluff.
5. Return strictly valid JSON matching this exact shape:
{
  "title": string,
  "conceptBrief": string,
  "questions": [
    {
      "id": "q1",
      "type": "mcq" | "written",
      "tier": "prerequisite" | "core" | "extension",
      "conceptId": "slug-id",
      "conceptName": "Short Sub-Concept Name",
      "dependsOn": [],
      "prompt": "Clear question text",
      "context": "Optional brief scenario or code snippet",
      "options": ["Option A", "Option B", "Option C", "Option D"],
      "correctOptionIndex": 0,
      "expectedKeyPoints": ["key point 1", "key point 2"],
      "explanation": "Concise authoritative explanation"
    }
  ]
}`;

  const prompt = `${memoryContext}

Target Topic / Concept: "${topic}"
Learner Goal / Context: "${goal || 'Build durable foundational intuition and practical mastery.'}"

Generate the 6-question diagnostic quiz JSON now.`;

  const raw = await generateStructuredJSON<{
    title: string;
    conceptBrief?: string;
    questions: QuizQuestion[];
  }>({
    systemInstruction,
    prompt,
    reasoningDepth: 'medium',
  });

  const questions: QuizQuestion[] = (raw.questions || []).slice(0, 6).map((q, idx) => ({
    ...q,
    id: q.id || `q${idx + 1}`,
    type: q.type === 'written' ? 'written' : 'mcq',
    tier: q.tier === 'prerequisite' || q.tier === 'extension' ? q.tier : 'core',
    dependsOn: Array.isArray(q.dependsOn) ? q.dependsOn : [],
    conceptId: q.conceptId || `concept-${idx + 1}`,
    conceptName: q.conceptName || `Concept ${idx + 1}`,
  }));

  return {
    quizKey: 'diagnostic',
    title: raw.title || `Diagnostic Gauge: ${topic}`,
    purpose: 'diagnostic',
    conceptBrief: raw.conceptBrief || `Assessing depth and breadth across ${topic}.`,
    createdAt: new Date().toISOString(),
    questions,
  };
}

/**
 * Deterministic prerequisite-dependency graph analysis paired with AI semantic grading.
 */
function buildCausalLinksAndRefineResults(
  questions: QuizQuestion[],
  results: QuestionResult[],
): { refinedResults: QuestionResult[]; causalLinks: CausalLinkInsight[] } {
  const questionMap = new Map(questions.map((q) => [q.id, q]));
  const resultMap = new Map(results.map((r) => [r.questionId, { ...r }]));
  const causalLinks: CausalLinkInsight[] = [];

  for (const q of questions) {
    const targetRes = resultMap.get(q.id);
    if (!targetRes || !q.dependsOn || q.dependsOn.length === 0) continue;

    for (const prereqId of q.dependsOn) {
      const prereqQ = questionMap.get(prereqId);
      const prereqRes = resultMap.get(prereqId);
      if (!prereqQ || !prereqRes) continue;

      if (!prereqRes.correct && targetRes.correct) {
        causalLinks.push({
          fromQuestionId: prereqId,
          fromConcept: prereqQ.conceptName,
          fromCorrect: false,
          toQuestionId: q.id,
          toConcept: q.conceptName,
          toCorrect: true,
          pattern: 'probable_guess_or_rote',
          summary: `Missed prerequisite "${prereqQ.conceptName}" but answered dependent "${q.conceptName}" correctly — strong signal of a lucky guess or memorized surface pattern.`,
        });
        if (targetRes.classification === 'verified_mastery') {
          targetRes.classification =
            q.type === 'mcq' ? 'probable_guess' : 'rote_memorization';
        }
        if (!targetRes.causalNote) {
          targetRes.causalNote = `Flagged because prerequisite "${prereqQ.conceptName}" was missed, suggesting this correct answer may rely on guessing or memorization rather than grounded intuition.`;
        }
      } else if (prereqRes.correct && !targetRes.correct) {
        causalLinks.push({
          fromQuestionId: prereqId,
          fromConcept: prereqQ.conceptName,
          fromCorrect: true,
          toQuestionId: q.id,
          toConcept: q.conceptName,
          toCorrect: false,
          pattern: 'intuition_extension_gap',
          summary: `Solid on prerequisite "${prereqQ.conceptName}" but missed its extension "${q.conceptName}" — foundation exists, yet intuition did not transfer to the extension.`,
        });
        targetRes.classification = 'extension_gap';
        if (!targetRes.causalNote) {
          targetRes.causalNote = `Prerequisite "${prereqQ.conceptName}" was correct, indicating the gap is specifically in extending that intuition forward.`;
        }
      } else if (prereqRes.correct && targetRes.correct) {
        causalLinks.push({
          fromQuestionId: prereqId,
          fromConcept: prereqQ.conceptName,
          fromCorrect: true,
          toQuestionId: q.id,
          toConcept: q.conceptName,
          toCorrect: true,
          pattern: 'verified_transfer',
          summary: `Both prerequisite "${prereqQ.conceptName}" and extension "${q.conceptName}" were answered correctly, confirming coherent intuition transfer.`,
        });
      } else {
        causalLinks.push({
          fromQuestionId: prereqId,
          fromConcept: prereqQ.conceptName,
          fromCorrect: false,
          toQuestionId: q.id,
          toConcept: q.conceptName,
          toCorrect: false,
          pattern: 'shared_foundation_gap',
          summary: `Both prerequisite "${prereqQ.conceptName}" and "${q.conceptName}" were missed — rebuild the underlying mental model first.`,
        });
        targetRes.classification = 'foundational_gap';
      }
    }
  }

  return {
    refinedResults: questions
      .map((q) => resultMap.get(q.id))
      .filter((r): r is QuestionResult => Boolean(r)),
    causalLinks,
  };
}

/**
 * Deterministic pre-check for objective question types (MCQ, matching, sequence_order)
 * so grading is exact while AI enriches written, math, code, and causal synthesis.
 */
function buildAnswerPacketForModel(
  quiz: QuizFile,
  answers: UserAnswer[],
): Array<Record<string, unknown>> {
  const answerMap = new Map(answers.map((a) => [a.questionId, a]));
  return quiz.questions.map((q) => {
    const ans = answerMap.get(q.id);
    let deterministicCheck: { evaluated: boolean; correct?: boolean; detail?: string } = {
      evaluated: false,
    };

    if (q.type === 'mcq' && typeof q.correctOptionIndex === 'number') {
      const selected = ans?.selectedOptionIndex;
      deterministicCheck = {
        evaluated: true,
        correct: selected === q.correctOptionIndex,
        detail: `Selected option ${selected ?? 'none'}, expected option ${q.correctOptionIndex}`,
      };
    } else if (q.type === 'matching' && q.matchingPairs?.length) {
      const pairs = ans?.matchedPairs || {};
      let matchedRight = 0;
      for (const p of q.matchingPairs) {
        if (pairs[p.left] === p.right) matchedRight++;
      }
      deterministicCheck = {
        evaluated: true,
        correct: matchedRight === q.matchingPairs.length,
        detail: `Matched ${matchedRight}/${q.matchingPairs.length} pairs accurately.`,
      };
    } else if (q.type === 'sequence_order' && q.sequenceItems?.length) {
      const submittedSeq = ans?.orderedSequence || [];
      const exactMatch =
        submittedSeq.length === q.sequenceItems.length &&
        submittedSeq.every((item, i) => item === q.sequenceItems![i]);
      deterministicCheck = {
        evaluated: true,
        correct: exactMatch,
        detail: exactMatch
          ? 'Exact sequence order matched.'
          : `Submitted order differed from canonical sequence.`,
      };
    }

    return {
      question: {
        id: q.id,
        type: q.type,
        tier: q.tier,
        conceptId: q.conceptId,
        conceptName: q.conceptName,
        dependsOn: q.dependsOn,
        prompt: q.prompt,
        language: q.language,
        executionMode: q.executionMode,
        options: q.options,
        correctOptionIndex: q.correctOptionIndex,
        expectedKeyPoints: q.expectedKeyPoints,
        expectedFinalAnswer: q.expectedFinalAnswer,
        matchingPairs: q.matchingPairs,
        sequenceItems: q.sequenceItems,
        testCases: q.testCases?.map((t) => ({
          id: t.id,
          name: t.name,
          inputDescription: t.inputDescription,
          expectedDescription: t.expectedDescription,
        })),
        explanation: q.explanation,
      },
      userAnswer: ans || null,
      deterministicCheck,
    };
  });
}

/**
 * Step 2 -> 3 & 4: Evaluate diagnostic quiz, build accurate Cognitive Profile,
 * and generate an adaptive 3 to 5 module learning path.
 */
export async function evaluateDiagnosticAndCreatePath(
  session: LearningSession,
  diagnosticQuiz: QuizFile,
  answers: UserAnswer[],
): Promise<{
  evaluation: QuizEvaluation;
  profile: CognitiveProfile;
  learningPath: LearningModule[];
}> {
  const memoryContext = buildMemoryGroundingPrompt();
  const packet = buildAnswerPacketForModel(diagnosticQuiz, answers);

  const systemInstruction = `You are Episteme's cognitive profiler and adaptive curriculum designer.
Evaluate the learner's diagnostic responses, infer verified mastery vs. probable guesses/rote vs. extension gaps, create an accurate Cognitive Profile, and design an adaptive 3 to 5 module Learning Path.

RULES:
1. Respect 'deterministicCheck.correct' whenever deterministicCheck.evaluated is true.
2. Apply strict causal inference across 'dependsOn':
   - Prerequisite wrong + dependent right => probable_guess or rote_memorization.
   - Prerequisite right + dependent wrong => extension_gap.
   - Both right => verified_mastery.
   - Both wrong => foundational_gap.
3. Build a 3 to 5 module learning path (adaptive count: 3 if nearly proficient, 4 typical, 5 if multiple foundational gaps).
4. Vary 'primaryFormat' across modules to maximize internalization! Choose from:
   'code_completion', 'boilerplate_project', 'mcq', 'written', 'matching', 'math', 'sequence_order', 'predict_output'.
   - If the topic involves programming, computer science, algorithms, databases, or software engineering, include at least one 'code_completion' and/or 'boilerplate_project' module with the appropriate 'language' (e.g. 'javascript', 'typescript', 'python', 'rust', 'go', 'cpp', 'java', 'sql').
   - If the topic involves math, physics, finance, or quantitative reasoning, include 'math' and 'predict_output' / 'written' drills.
   - Include 'matching' or 'sequence_order' where structural relationships or causal pipelines help build intuition.
5. Ground the profile and challenge strategy in the learner's persistent file-based memory.
6. Return strictly valid JSON with shape:
{
  "evaluation": {
    "results": [
      {
        "questionId": "q1",
        "correct": true,
        "score": 100,
        "classification": "verified_mastery" | "probable_guess" | "rote_memorization" | "extension_gap" | "foundational_gap",
        "feedback": "Specific explanation of what was right or wrong",
        "idealAnswerSummary": "Crisp reference answer",
        "causalNote": "Why this classification was inferred"
      }
    ],
    "plainLanguageAssumption": "2-3 simple, jargon-free sentences stating what we assume about the learner's current understanding.",
    "memoryPatternNote": "How past sessions or meta-learning patterns informed this assessment (or baseline note if first session).",
    "approachObservation": "How the learner seemed to approach these questions."
  },
  "profile": {
    "summary": "2-3 concise sentences capturing the learner's cognitive profile.",
    "overallLevelLabel": "Novice" | "Developing" | "Intermediate" | "Proficient" | "Advanced",
    "depthScore": 0-100,
    "breadthScore": 0-100,
    "subConcepts": [
      {
        "conceptId": "slug",
        "conceptName": "Name",
        "depthLevel": 0-100,
        "breadthCoverage": 0-100,
        "status": "strong" | "shaky" | "missing" | "memorized",
        "evidence": "Brief factual evidence from responses"
      }
    ],
    "verifiedStrengths": ["..."],
    "intuitionGaps": ["..."],
    "suspectedGuessesOrRote": ["..."],
    "metaGroundingNote": "How this builds on or contrasts with file-based memory"
  },
  "learningPath": [
    {
      "id": "mod-1",
      "title": "Crisp Module Title",
      "objective": "What mental model or intuition this module builds",
      "targetConcepts": ["Concept A"],
      "primaryFormat": "code_completion" | "boilerplate_project" | "matching" | "math" | "sequence_order" | "predict_output" | "written" | "mcq",
      "language": "Optional language if coding topic, e.g. python, rust, javascript, typescript, sql",
      "challengeFocus": "How this module specifically challenges the learner's habit to boost absorption",
      "estimatedMinutes": 5
    }
  ]
}`;

  const prompt = `${memoryContext}

Topic: "${session.topic}"
Goal: "${session.goal}"

Diagnostic Questions & Learner Responses:
${JSON.stringify(packet, null, 2)}

Produce the evaluation, cognitive profile, and 3-5 module adaptive learning path JSON.`;

  const raw = await generateStructuredJSON<{
    evaluation: {
      results: Array<Omit<QuestionResult, 'conceptId' | 'conceptName' | 'tier' | 'dependsOn'>>;
      plainLanguageAssumption: string;
      memoryPatternNote: string;
      approachObservation: string;
    };
    profile: CognitiveProfile;
    learningPath: Array<Omit<LearningModule, 'index' | 'status'>>;
  }>({
    systemInstruction,
    prompt,
    reasoningDepth: 'high',
  });

  const qMap = new Map(diagnosticQuiz.questions.map((q) => [q.id, q]));
  const rawResults: QuestionResult[] = diagnosticQuiz.questions.map((q) => {
    const found = raw.evaluation.results.find((r) => r.questionId === q.id);
    const fallbackCorrect = false;
    return {
      questionId: q.id,
      conceptId: q.conceptId,
      conceptName: q.conceptName,
      tier: q.tier,
      dependsOn: q.dependsOn,
      correct: found ? Boolean(found.correct) : fallbackCorrect,
      score: found ? Math.max(0, Math.min(100, Math.round(found.score))) : 0,
      classification: (found?.classification ||
        (found?.correct ? 'verified_mastery' : 'foundational_gap')) as InferenceClassification,
      feedback: found?.feedback || q.explanation || 'Evaluated against concept rubric.',
      idealAnswerSummary: found?.idealAnswerSummary || q.explanation || '',
      causalNote: found?.causalNote || '',
    };
  });

  const { refinedResults, causalLinks } = buildCausalLinksAndRefineResults(
    diagnosticQuiz.questions,
    rawResults,
  );

  const correctCount = refinedResults.filter((r) => r.correct).length;
  const overallScore =
    refinedResults.length > 0
      ? Math.round(refinedResults.reduce((sum, r) => sum + r.score, 0) / refinedResults.length)
      : 0;

  const evaluation: QuizEvaluation = {
    evaluatedAt: new Date().toISOString(),
    overallScore,
    correctCount,
    totalCount: refinedResults.length,
    results: refinedResults,
    causalLinks,
    plainLanguageAssumption: raw.evaluation.plainLanguageAssumption,
    memoryPatternNote: raw.evaluation.memoryPatternNote,
    approachObservation: raw.evaluation.approachObservation,
  };

  // Clamp module count to 3..5
  const modulesRaw = (raw.learningPath || []).slice(0, 5);
  const learningPath: LearningModule[] = modulesRaw.map((m, idx) => ({
    id: m.id || `mod-${idx + 1}`,
    index: idx,
    title: m.title,
    objective: m.objective,
    targetConcepts: Array.isArray(m.targetConcepts) ? m.targetConcepts : [session.topic],
    primaryFormat: m.primaryFormat || 'written',
    language: m.language || undefined,
    challengeFocus: m.challengeFocus || 'Build active intuition before extending.',
    estimatedMinutes: Math.max(3, Math.min(20, Number(m.estimatedMinutes) || 6)),
    status: idx === 0 ? 'in_progress' : 'pending',
  }));

  // Ensure profile uses known question concept fallback if empty
  const profile: CognitiveProfile = {
    ...raw.profile,
    depthScore: Math.max(0, Math.min(100, Math.round(raw.profile.depthScore ?? overallScore))),
    breadthScore: Math.max(0, Math.min(100, Math.round(raw.profile.breadthScore ?? overallScore))),
    subConcepts:
      raw.profile.subConcepts && raw.profile.subConcepts.length > 0
        ? raw.profile.subConcepts
        : Array.from(qMap.values()).map((q) => ({
            conceptId: q.conceptId,
            conceptName: q.conceptName,
            depthLevel: 50,
            breadthCoverage: 50,
            status: 'shaky' as const,
            evidence: 'Derived from diagnostic response.',
          })),
    verifiedStrengths: raw.profile.verifiedStrengths || [],
    intuitionGaps: raw.profile.intuitionGaps || [],
    suspectedGuessesOrRote: raw.profile.suspectedGuessesOrRote || [],
    metaGroundingNote: raw.profile.metaGroundingNote || evaluation.memoryPatternNote,
  };

  return { evaluation, profile, learningPath };
}

/**
 * Step 4: Generate a schema-driven module quiz file stored in sessions/<id>/quizzes/module-<n>.json.
 * Includes prerequisite check + primary interactive drill (code/boilerplate/math/matching/sequence/etc.) + extension probe.
 */
export async function generateModuleQuiz(
  session: LearningSession,
  moduleIndex: number,
): Promise<QuizFile> {
  const mod = session.learningPath[moduleIndex];
  if (!mod) {
    throw new Error(`Module index ${moduleIndex} not found.`);
  }
  const memoryContext = buildMemoryGroundingPrompt();
  const isCodePrimary =
    mod.primaryFormat === 'code_completion' || mod.primaryFormat === 'boilerplate_project';
  const lang = mod.language || (isCodePrimary ? 'javascript' : undefined);
  const useSandbox = isCodePrimary && isJsOrTsLanguage(lang);

  const systemInstruction = `You are Episteme's interactive exercise designer.
Create a focused 3-question module exercise file for Step 4 of the learning loop.
The 3 questions MUST form a clear causal dependency chain:
- q1 (tier: "prerequisite", dependsOn: []): Quick foundational probe (can be 'mcq', 'matching', 'sequence_order', or 'predict_output') that verifies the core building block.
- q2 (tier: "core", dependsOn: ["q1"]): The primary hands-on exercise using type "${mod.primaryFormat}"${lang ? ` in language "${lang}"` : ''}.
- q3 (tier: "extension", dependsOn: ["q1", "q2"]): An intuition extension / edge-case transfer check ('written', 'predict_output', 'math', or 'mcq') that tests whether the learner truly internalized q1+q2 rather than memorizing.

FORMAT-SPECIFIC SCHEMA REQUIREMENTS:
- For 'mcq': provide 'options' (4 distinct choices) and 'correctOptionIndex' (0-3).
- For 'written' or 'predict_output': provide 'expectedKeyPoints' (2-4 bullet criteria); for 'predict_output' also provide 'codeSnippet' (scenario/code/trace to predict).
- For 'matching': provide 'matchingPairs' (4 pairs: [{ "id": "p1", "left": "...", "right": "..." }]).
- For 'sequence_order': provide 'sequenceItems' (4-5 steps in the TRUE CANONICAL CORRECT ORDER; the UI will shuffle them for the learner).
- For 'math': provide 'equationPrompt' (clean readable math expression), 'expectedFinalAnswer' (concise exact answer), and 'expectedKeyPoints' (key derivation steps).
- For 'code_completion' or 'boilerplate_project':
  - Set 'language' to "${lang || 'javascript'}".
  - Set 'executionMode' to "${useSandbox ? 'browser_sandbox' : 'ai_trace'}".
  - Provide 'starterFiles' (1 file for 'code_completion' with clear // TODO comments, or 2 small files for 'boilerplate_project').
  - Provide 'testCases' (3-4 clear test cases with id, name, inputDescription, expectedDescription).
  ${
    useSandbox
      ? `- CRITICAL FOR BROWSER SANDBOX (JavaScript/TypeScript):
    * Write clean standard JS/TS functions WITHOUT ES module 'import'/'export' statements (use plain top-level 'function name(...) {}' or 'const name = ...' so files concatenate cleanly in the sandbox!).
    * For EVERY test case, provide 'assertionCode': a short executable JS snippet using 'assertEqual(actual, expected, msg)' or 'assert(condition, msg)' calling the top-level functions defined in starterFiles!`
      : `- For non-JS languages (${lang || 'other'}): omit 'assertionCode' and write crisp 'inputDescription' and 'expectedDescription' so our AI dry-run tracer can trace each test case accurately.`
  }

Return strictly valid JSON:
{
  "title": string,
  "conceptBrief": "2-3 crisp sentences giving the minimal mental model framing WITHOUT giving away answers.",
  "challengeStrategy": "1 sentence explaining how this exercise challenges the learner's learning habits for stronger absorption.",
  "questions": [ ...3 QuizQuestion objects... ]
}`;

  const prompt = `${memoryContext}

Session Topic: "${session.topic}"
Cognitive Profile Summary: ${session.cognitiveProfile?.summary || 'N/A'}
Recent Path Revisions: ${JSON.stringify(session.revisions.slice(-2))}

Target Module (${moduleIndex + 1} of ${session.learningPath.length}):
${JSON.stringify(mod, null, 2)}

Generate the 3-question schema-driven module quiz JSON now.`;

  const raw = await generateStructuredJSON<{
    title: string;
    conceptBrief: string;
    challengeStrategy: string;
    questions: QuizQuestion[];
  }>({
    systemInstruction,
    prompt,
    reasoningDepth: 'medium',
  });

  const questions: QuizQuestion[] = (raw.questions || []).slice(0, 4).map((q, idx) => {
    const isCode = q.type === 'code_completion' || q.type === 'boilerplate_project';
    const qLang = q.language || (isCode ? lang || 'javascript' : undefined);
    return {
      ...q,
      id: q.id || `m${moduleIndex + 1}-q${idx + 1}`,
      tier:
        q.tier === 'prerequisite' || q.tier === 'core' || q.tier === 'extension'
          ? q.tier
          : idx === 0
            ? 'prerequisite'
            : idx === 1
              ? 'core'
              : 'extension',
      dependsOn: Array.isArray(q.dependsOn) ? q.dependsOn : [],
      language: qLang,
      executionMode: isCode
        ? isJsOrTsLanguage(qLang)
          ? 'browser_sandbox'
          : 'ai_trace'
        : undefined,
    };
  });

  const quizKey = `module-${moduleIndex + 1}`;
  return {
    quizKey,
    title: raw.title || mod.title,
    purpose: 'module',
    moduleId: mod.id,
    conceptBrief: raw.conceptBrief || mod.objective,
    challengeStrategy: raw.challengeStrategy || mod.challengeFocus,
    createdAt: new Date().toISOString(),
    questions,
  };
}

/**
 * Step 5 & 6: Immediately grade module quiz, run causal prerequisite/extension inference,
 * perform AI dry-run test traces for non-JS languages, and produce plain-language assumption
 * grounded in meta-learning memory.
 */
export async function evaluateQuizWithCausalInference(
  session: LearningSession,
  quiz: QuizFile,
  answers: UserAnswer[],
): Promise<QuizEvaluation> {
  const memoryContext = buildMemoryGroundingPrompt();
  const packet = buildAnswerPacketForModel(quiz, answers);

  const systemInstruction = `You are Episteme's Step 5 & Step 6 Causal Inference and Cognitive Assumption Engine.
Grade every question rigorously, analyze prerequisite-vs-extension patterns, and describe in SIMPLE, PLAIN, DIRECT HUMAN TERMS what assumption can be made about the learner's understanding.

CRITICAL RULES:
1. Respect 'deterministicCheck.correct' whenever deterministicCheck.evaluated is true.
2. For 'code_completion' or 'boilerplate_project':
   - If 'userAnswer.sandboxResult' exists (JS/TS ran in browser sandbox), review BOTH the test pass/fail results AND the semantic quality of the user's code (detect hardcoded hacks, missed edge cases, or memorized patterns even if tests passed!).
   - If executionMode is 'ai_trace' (Python, Rust, Go, C++, Java, SQL, etc.), trace the learner's code carefully against every testCase and populate 'aiTestTraces': [{ "testId", "name", "passed", "message" }] explaining the exact traced output or bug!
3. Apply causal inference rules:
   - Prerequisite wrong + dependent right => 'probable_guess' (if MCQ/matching) or 'rote_memorization' (if written/code).
   - Prerequisite right + dependent wrong => 'extension_gap' (could not extend learned concept).
   - Both right => 'verified_mastery'.
   - Both wrong => 'foundational_gap'.
4. Step 6 ('plainLanguageAssumption'):
   - Write 2-3 clear, direct, everyday sentences addressed to "You..." (zero academic jargon or robotic phrasing) summarizing what this result implies you understand, where you likely guessed or memorized, or where intuition didn't stretch yet.
   - Explicitly incorporate longitudinal patterns from 'meta-learning.md' if relevant (e.g., tendency to jump past prerequisites, strong procedural coding but shaky conceptual transfer, or responding well to edge-case challenges).
5. Return strictly valid JSON:
{
  "results": [
    {
      "questionId": string,
      "correct": boolean,
      "score": 0-100,
      "classification": "verified_mastery" | "probable_guess" | "rote_memorization" | "extension_gap" | "foundational_gap",
      "feedback": "Specific constructive feedback",
      "idealAnswerSummary": "Clear reference solution or mental model",
      "causalNote": "Why this classification was reached",
      "aiTestTraces": [{ "testId": string, "name": string, "passed": boolean, "message": string }]
    }
  ],
  "plainLanguageAssumption": "Simple, plain-language assumption for Step 6.",
  "memoryPatternNote": "How longitudinal file-based memory shaped this assumption.",
  "approachObservation": "How the learner approached this specific challenge."
}`;

  const prompt = `${memoryContext}

Topic: "${session.topic}"
Quiz Title: "${quiz.title}" (${quiz.purpose})
Challenge Strategy Used: "${quiz.challengeStrategy || 'Standard diagnostic'}"

Questions, Answers, Sandbox Results & Deterministic Checks:
${JSON.stringify(packet, null, 2)}

Produce the Step 5 evaluation and Step 6 plain-language assumption JSON.`;

  const raw = await generateStructuredJSON<{
    results: Array<{
      questionId: string;
      correct: boolean;
      score: number;
      classification: InferenceClassification;
      feedback: string;
      idealAnswerSummary: string;
      causalNote: string;
      aiTestTraces?: SandboxTestOutcome[];
    }>;
    plainLanguageAssumption: string;
    memoryPatternNote: string;
    approachObservation: string;
  }>({
    systemInstruction,
    prompt,
    reasoningDepth: 'high',
  });

  const rawResults: QuestionResult[] = quiz.questions.map((q) => {
    const found = raw.results.find((r) => r.questionId === q.id);
    return {
      questionId: q.id,
      conceptId: q.conceptId,
      conceptName: q.conceptName,
      tier: q.tier,
      dependsOn: q.dependsOn,
      correct: found ? Boolean(found.correct) : false,
      score: found ? Math.max(0, Math.min(100, Math.round(found.score))) : 0,
      classification:
        found?.classification || (found?.correct ? 'verified_mastery' : 'foundational_gap'),
      feedback: found?.feedback || q.explanation || 'Evaluated.',
      idealAnswerSummary: found?.idealAnswerSummary || q.explanation || '',
      causalNote: found?.causalNote || '',
      aiTestTraces: Array.isArray(found?.aiTestTraces) ? found.aiTestTraces : undefined,
    };
  });

  const { refinedResults, causalLinks } = buildCausalLinksAndRefineResults(
    quiz.questions,
    rawResults,
  );

  const correctCount = refinedResults.filter((r) => r.correct).length;
  const overallScore =
    refinedResults.length > 0
      ? Math.round(refinedResults.reduce((sum, r) => sum + r.score, 0) / refinedResults.length)
      : 0;

  return {
    evaluatedAt: new Date().toISOString(),
    overallScore,
    correctCount,
    totalCount: refinedResults.length,
    results: refinedResults,
    causalLinks,
    plainLanguageAssumption: raw.plainLanguageAssumption,
    memoryPatternNote: raw.memoryPatternNote,
    approachObservation: raw.approachObservation,
  };
}

/**
 * Step 7 -> 8: Incorporate user's verdict & correction on Step 6's assumption,
 * adapt the remaining learning path, and rewrite persistent file-based memory
 * (learner-profile.md, meta-learning.md, concept-graph.json).
 */
export async function adaptPathAndUpdateMemory(
  session: LearningSession,
  moduleIndex: number,
  quiz: QuizFile,
  evaluation: QuizEvaluation,
  calibration: CalibrationFeedback,
): Promise<{
  updatedLearningPath: LearningModule[];
  revision: PathRevision;
}> {
  const { learnerProfileMd, metaLearningMd, conceptGraph } = readMemoryFiles();
  const currentModule = session.learningPath[moduleIndex];
  const remainingModules = session.learningPath.slice(moduleIndex + 1);

  const systemInstruction = `You are Episteme's Step 8 Adaptive Path Re-Planner and Longitudinal File-Memory Architect.
The learner just reacted to your Step 6 assumption (verdict: "${calibration.verdict}") and explained their actual thinking/mistake.

YOUR TWO JOBS:
1. ADAPT THE REMAINING PATH:
   - Keep completed modules unchanged.
   - Update the remaining upcoming modules (and you may insert 1 targeted remediation module if a crucial foundational gap was revealed, keeping total path length <= 6).
   - Adjust exercise formats ('code_completion', 'boilerplate_project', 'matching', 'math', 'sequence_order', 'predict_output', 'written', 'mcq') and 'challengeFocus' to directly challenge the learner's habits and optimize absorption!
   - Produce a concise 'revision' summary and list of concrete 'changes'.

2. UPDATE THE PERSISTENT FILE-BASED MEMORY:
   - Rewrite 'learnerProfileMd' (clean Markdown with sections: # Learner Profile, ## Current Subject Mastery, ## Verified Foundations, ## Recurring Knowledge Gaps) reflecting cross-session subject levels.
   - Rewrite 'metaLearningMd' (clean Markdown with sections:
     # Meta-Learning Profile
     ## How the Learner Approaches Learning
     ## Productive Challenge Strategies
     ## How Challenges Were Met (Chronological Log)
     ## Learner Self-Reflections & Notes)
     * Critically preserve any existing entries under "## Learner Self-Reflections & Notes"!
     * Explicitly synthesize: (a) how this learner approaches new concepts, (b) concrete ways to challenge that process to optimize absorption, and (c) how they met this specific challenge (including what they corrected about our assumption!).

Return strictly valid JSON:
{
  "remainingModules": [
    {
      "id": string,
      "title": string,
      "objective": string,
      "targetConcepts": [string],
      "primaryFormat": "code_completion" | "boilerplate_project" | "matching" | "math" | "sequence_order" | "predict_output" | "written" | "mcq",
      "language": string | null,
      "challengeFocus": string,
      "estimatedMinutes": number
    }
  ],
  "revisionSummary": string,
  "revisionChanges": [string],
  "updatedChallengeStrategy": string,
  "learnerProfileMd": string,
  "metaLearningMd": string,
  "conceptKeyInsights": [string]
}`;

  const prompt = `Current learner-profile.md:
${learnerProfileMd}

Current meta-learning.md:
${metaLearningMd}

Topic: "${session.topic}"
Just-Completed Module (${moduleIndex + 1}): ${JSON.stringify(currentModule)}
Quiz Evaluation Summary:
- Score: ${evaluation.overallScore}% (${evaluation.correctCount}/${evaluation.totalCount})
- Causal Links: ${JSON.stringify(evaluation.causalLinks)}
- Step 6 Assumption: "${evaluation.plainLanguageAssumption}"
- Approach Observation: "${evaluation.approachObservation}"

Step 7 Learner Calibration:
- Verdict on Assumption: "${calibration.verdict}"
- Learner's Explanation / Actual Mistake: "${calibration.userExplanation || 'Confirmed without additional notes.'}"

Current Remaining Modules:
${JSON.stringify(remainingModules, null, 2)}

Produce the adapted remaining modules, revision diff, and updated Markdown memory files.`;

  const raw = await generateStructuredJSON<{
    remainingModules: Array<Omit<LearningModule, 'index' | 'status'>>;
    revisionSummary: string;
    revisionChanges: string[];
    updatedChallengeStrategy: string;
    learnerProfileMd: string;
    metaLearningMd: string;
    conceptKeyInsights: string[];
  }>({
    systemInstruction,
    prompt,
    reasoningDepth: 'high',
  });

  // Assemble updated learning path
  const pastAndCurrent: LearningModule[] = session.learningPath
    .slice(0, moduleIndex + 1)
    .map((m, i) =>
      i === moduleIndex
        ? {
            ...m,
            status: 'completed',
            calibration,
            lastScore: evaluation.overallScore,
          }
        : m,
    );

  const maxRemaining = Math.max(0, 6 - pastAndCurrent.length);
  const adaptedUpcoming: LearningModule[] = (raw.remainingModules || [])
    .slice(0, maxRemaining)
    .map((m, idx) => ({
      id: m.id || `mod-${pastAndCurrent.length + idx + 1}`,
      index: pastAndCurrent.length + idx,
      title: m.title,
      objective: m.objective,
      targetConcepts: Array.isArray(m.targetConcepts) ? m.targetConcepts : [session.topic],
      primaryFormat: (m.primaryFormat || 'written') as ExerciseType,
      language: m.language || undefined,
      challengeFocus: m.challengeFocus || 'Test transfer intuition.',
      estimatedMinutes: Math.max(3, Math.min(20, Number(m.estimatedMinutes) || 6)),
      status: idx === 0 ? 'in_progress' : 'pending',
    }));

  const updatedLearningPath = [...pastAndCurrent, ...adaptedUpcoming];

  const revision: PathRevision = {
    id: `rev-${Date.now()}`,
    timestamp: new Date().toISOString(),
    afterModuleId: currentModule.id,
    verdict: calibration.verdict,
    summary: raw.revisionSummary || 'Updated learning path based on your feedback.',
    changes: Array.isArray(raw.revisionChanges) ? raw.revisionChanges : [],
    updatedChallengeStrategy:
      raw.updatedChallengeStrategy || 'Continue calibrating intuition with transfer probes.',
  };

  // Update concept-graph.json metrics
  const topicKey = normalizeTopicKey(session.topic);
  const existing = conceptGraph.concepts[topicKey];
  const guessFlags = evaluation.results.filter(
    (r) => r.classification === 'probable_guess' || r.classification === 'rote_memorization',
  ).length;
  const extFlags = evaluation.results.filter(
    (r) => r.classification === 'extension_gap',
  ).length;
  const masteredCount = evaluation.results.filter(
    (r) => r.classification === 'verified_mastery',
  ).length;

  conceptGraph.assumptionsTotal += 1;
  if (calibration.verdict === 'accurate') conceptGraph.assumptionsAccurate += 1;
  else if (calibration.verdict === 'partially_right') conceptGraph.assumptionsPartiallyRight += 1;
  else conceptGraph.assumptionsWrong += 1;

  const baseDepth = existing?.depthScore ?? session.cognitiveProfile?.depthScore ?? 40;
  const baseBreadth = existing?.breadthScore ?? session.cognitiveProfile?.breadthScore ?? 40;
  const blendedDepth = Math.min(100, Math.round(baseDepth * 0.65 + evaluation.overallScore * 0.35));
  const blendedBreadth = Math.min(100, Math.round(baseBreadth * 0.75 + evaluation.overallScore * 0.25));

  conceptGraph.concepts[topicKey] = {
    topic: session.topic,
    lastStudiedAt: new Date().toISOString(),
    sessionsCount: existing ? existing.sessionsCount : 1,
    depthScore: blendedDepth,
    breadthScore: blendedBreadth,
    guessFlags: (existing?.guessFlags || 0) + guessFlags,
    extensionGapFlags: (existing?.extensionGapFlags || 0) + extFlags,
    verifiedMasteryCount: (existing?.verifiedMasteryCount || 0) + masteredCount,
    keyInsights: (raw.conceptKeyInsights || []).slice(0, 6),
  };

  writeMemoryFiles({
    learnerProfileMd: raw.learnerProfileMd || learnerProfileMd,
    metaLearningMd: raw.metaLearningMd || metaLearningMd,
    conceptGraph,
  });

  return { updatedLearningPath, revision };
}

/**
 * Step 9: Generate comprehensive Final Mastery Quiz once the learning path is cleared.
 */
export async function generateFinalQuiz(session: LearningSession): Promise<QuizFile> {
  const memoryContext = buildMemoryGroundingPrompt();
  const codingModule = session.learningPath.find((m) => m.language);
  const lang = codingModule?.language;
  const useSandbox = isJsOrTsLanguage(lang);

  const systemInstruction = `You are Episteme's Step 9 Capstone Mastery Examiner.
The learner has completed all adaptive modules in their path. Build a 5-question Final Mastery Quiz that rigorously verifies:
1. Prerequisite stability (concepts that were previously shaky or guessed).
2. Cross-concept synthesis and intuition transfer (extension questions depending on prerequisites).
3. Diverse modalities matching the topic (mix 'mcq', 'written', 'predict_output', 'matching' or 'math', plus 1 'code_completion' if this is a programming/CS topic).

Set explicit 'dependsOn' links so Step 9 also verifies zero lingering guesses or extension blind spots.
${
  lang
    ? `If including a 'code_completion' question in "${lang}": set executionMode to "${useSandbox ? 'browser_sandbox' : 'ai_trace'}", provide starterFiles (no import/export if JS/TS), and 3 testCases${useSandbox ? ' with executable assertionCode using assertEqual/assert' : ''}.`
    : ''
}

Return strictly valid JSON:
{
  "title": string,
  "conceptBrief": string,
  "challengeStrategy": string,
  "questions": [ ...5 QuizQuestion objects... ]
}`;

  const prompt = `${memoryContext}

Topic: "${session.topic}"
Goal: "${session.goal}"
Initial Cognitive Profile: ${JSON.stringify(session.cognitiveProfile)}
Completed Modules: ${JSON.stringify(session.learningPath)}
Calibration Revisions During Session: ${JSON.stringify(session.revisions)}

Generate the 5-question Final Mastery Quiz JSON now.`;

  const raw = await generateStructuredJSON<{
    title: string;
    conceptBrief: string;
    challengeStrategy: string;
    questions: QuizQuestion[];
  }>({
    systemInstruction,
    prompt,
    reasoningDepth: 'high',
  });

  const questions: QuizQuestion[] = (raw.questions || []).slice(0, 5).map((q, idx) => {
    const isCode = q.type === 'code_completion' || q.type === 'boilerplate_project';
    const qLang = q.language || (isCode ? lang || 'javascript' : undefined);
    return {
      ...q,
      id: q.id || `final-q${idx + 1}`,
      dependsOn: Array.isArray(q.dependsOn) ? q.dependsOn : [],
      language: qLang,
      executionMode: isCode
        ? isJsOrTsLanguage(qLang)
          ? 'browser_sandbox'
          : 'ai_trace'
        : undefined,
    };
  });

  return {
    quizKey: 'final',
    title: raw.title || `Final Mastery Synthesis: ${session.topic}`,
    purpose: 'final',
    conceptBrief:
      raw.conceptBrief ||
      'Verifying prerequisite durability and independent intuition transfer across the complete topic.',
    challengeStrategy: raw.challengeStrategy || 'Synthesize concepts without scaffolding.',
    createdAt: new Date().toISOString(),
    questions,
  };
}

/**
 * Step 10: Generate Breadth & Depth exploration map and finalize session memory update.
 */
export async function finalizeSessionAndBuildExploration(
  session: LearningSession,
  finalEvaluation: QuizEvaluation,
): Promise<ExplorationMap> {
  const { learnerProfileMd, metaLearningMd, conceptGraph } = readMemoryFiles();

  const systemInstruction = `You are Episteme's Step 10 Frontier Architect & Memory Consolidator.
The learner just completed the Final Mastery Quiz for "${session.topic}" with score ${finalEvaluation.overallScore}%.

1. Synthesize their session growth (depth and breadth delta) and propose:
   - 3 'depthBranches' (going deeper into internals, formal proofs, edge cases, performance, or advanced mechanics of this topic).
   - 3 'breadthBranches' (connecting horizontally to adjacent domains, contrasting paradigms, or real-world interdisciplinary applications).
2. Update 'learnerProfileMd' and 'metaLearningMd' with the completed session's verified mastery level and meta-learning takeaways (strictly preserving any user entries under "## Learner Self-Reflections & Notes").

Return strictly valid JSON:
{
  "masterySynthesis": "2-3 crisp sentences celebrating honest progress and naming what is now solid vs. still maturing.",
  "depthDelta": number,
  "breadthDelta": number,
  "depthBranches": [
    {
      "id": "depth-1",
      "axis": "depth",
      "title": "Focused Deeper Topic",
      "rationale": "Why this naturally deepens what you just mastered",
      "startingPrompt": "Exact concise topic string to launch a new session",
      "difficultyDelta": "e.g. +1 Depth · Internals"
    }
  ],
  "breadthBranches": [
    {
      "id": "breadth-1",
      "axis": "breadth",
      "title": "Connected Adjacent Topic",
      "rationale": "How this expands your conceptual map horizontally",
      "startingPrompt": "Exact concise topic string to launch a new session",
      "difficultyDelta": "e.g. Adjacent Domain"
    }
  ],
  "learnerProfileMd": string,
  "metaLearningMd": string
}`;

  const prompt = `Current learner-profile.md:
${learnerProfileMd}

Current meta-learning.md:
${metaLearningMd}

Topic: "${session.topic}"
Initial Depth/Breadth: ${session.cognitiveProfile?.depthScore ?? 40} / ${session.cognitiveProfile?.breadthScore ?? 40}
Final Quiz Score: ${finalEvaluation.overallScore}%
Final Assumption: "${finalEvaluation.plainLanguageAssumption}"
Final Causal Links: ${JSON.stringify(finalEvaluation.causalLinks)}

Generate the Step 10 Depth & Breadth Exploration Map and consolidated memory files.`;

  const raw = await generateStructuredJSON<{
    masterySynthesis: string;
    depthDelta: number;
    breadthDelta: number;
    depthBranches: ExplorationMap['depthBranches'];
    breadthBranches: ExplorationMap['breadthBranches'];
    learnerProfileMd: string;
    metaLearningMd: string;
  }>({
    systemInstruction,
    prompt,
    reasoningDepth: 'high',
  });

  const topicKey = normalizeTopicKey(session.topic);
  const prev = conceptGraph.concepts[topicKey];
  const initialDepth = session.cognitiveProfile?.depthScore ?? 40;
  const initialBreadth = session.cognitiveProfile?.breadthScore ?? 40;
  const newDepth = Math.min(100, Math.max(initialDepth, finalEvaluation.overallScore));
  const newBreadth = Math.min(
    100,
    Math.max(initialBreadth, Math.round((initialBreadth + finalEvaluation.overallScore) / 2)),
  );

  conceptGraph.totalSessions += 1;
  conceptGraph.concepts[topicKey] = {
    topic: session.topic,
    lastStudiedAt: new Date().toISOString(),
    sessionsCount: (prev?.sessionsCount || 0) + 1,
    depthScore: newDepth,
    breadthScore: newBreadth,
    guessFlags:
      (prev?.guessFlags || 0) +
      finalEvaluation.results.filter(
        (r) => r.classification === 'probable_guess' || r.classification === 'rote_memorization',
      ).length,
    extensionGapFlags:
      (prev?.extensionGapFlags || 0) +
      finalEvaluation.results.filter((r) => r.classification === 'extension_gap').length,
    verifiedMasteryCount:
      (prev?.verifiedMasteryCount || 0) +
      finalEvaluation.results.filter((r) => r.classification === 'verified_mastery').length,
    keyInsights: prev?.keyInsights || [raw.masterySynthesis],
  };

  writeMemoryFiles({
    learnerProfileMd: raw.learnerProfileMd || learnerProfileMd,
    metaLearningMd: raw.metaLearningMd || metaLearningMd,
    conceptGraph,
  });

  return {
    generatedAt: new Date().toISOString(),
    masterySynthesis: raw.masterySynthesis,
    depthDelta: Math.max(0, Math.round(raw.depthDelta ?? newDepth - initialDepth)),
    breadthDelta: Math.max(0, Math.round(raw.breadthDelta ?? newBreadth - initialBreadth)),
    depthBranches: (raw.depthBranches || []).slice(0, 3).map((b, i) => ({
      ...b,
      id: b.id || `depth-${i + 1}`,
      axis: 'depth',
    })),
    breadthBranches: (raw.breadthBranches || []).slice(0, 3).map((b, i) => ({
      ...b,
      id: b.id || `breadth-${i + 1}`,
      axis: 'breadth',
    })),
  };
}
