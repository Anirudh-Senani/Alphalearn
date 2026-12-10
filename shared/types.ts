export type LoopStep = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10;

export type QuestionTier = 'prerequisite' | 'core' | 'extension';

export type ExerciseType =
  | 'mcq'
  | 'written'
  | 'matching'
  | 'math'
  | 'code_completion'
  | 'boilerplate_project'
  | 'sequence_order'
  | 'predict_output';

export type CodeExecutionMode = 'browser_sandbox' | 'ai_trace';

export interface MatchingPair {
  id: string;
  left: string;
  right: string;
}

export interface StarterFile {
  filename: string;
  code: string;
  description?: string;
}

export interface CodeTestCase {
  id: string;
  name: string;
  inputDescription: string;
  expectedDescription: string;
  /** Executable JS assertion snippet evaluated after user code in browser_sandbox mode */
  assertionCode?: string;
}

export interface QuizQuestion {
  id: string;
  type: ExerciseType;
  tier: QuestionTier;
  conceptId: string;
  conceptName: string;
  /** IDs of prerequisite questions in the same quiz that this question depends on */
  dependsOn: string[];
  prompt: string;
  context?: string;
  hint?: string;
  /** For mcq */
  options?: string[];
  correctOptionIndex?: number;
  /** For written, math, predict_output */
  expectedKeyPoints?: string[];
  /** For math */
  equationPrompt?: string;
  expectedFinalAnswer?: string;
  /** For matching */
  matchingPairs?: MatchingPair[];
  /** For sequence_order */
  sequenceItems?: string[];
  /** For predict_output */
  codeSnippet?: string;
  /** For code_completion and boilerplate_project */
  language?: string;
  executionMode?: CodeExecutionMode;
  starterFiles?: StarterFile[];
  testCases?: CodeTestCase[];
  /** Authoritative reference solution / explanation revealed in Step 5 */
  explanation?: string;
}

export interface QuizFile {
  quizKey: string;
  title: string;
  purpose: 'diagnostic' | 'module' | 'final';
  moduleId?: string;
  conceptBrief?: string;
  challengeStrategy?: string;
  createdAt: string;
  questions: QuizQuestion[];
  submission?: QuizSubmission;
  evaluation?: QuizEvaluation;
}

export interface UserAnswer {
  questionId: string;
  selectedOptionIndex?: number;
  writtenText?: string;
  mathSteps?: string;
  mathFinalAnswer?: string;
  /** Maps left item string -> chosen right item string */
  matchedPairs?: Record<string, string>;
  /** Ordered array of strings */
  orderedSequence?: string[];
  /** Maps filename -> edited code */
  codeFiles?: Record<string, string>;
  /** Optional browser sandbox output attached at submission time */
  sandboxResult?: SandboxRunResult;
}

export interface SandboxTestOutcome {
  testId: string;
  name: string;
  passed: boolean;
  message: string;
}

export interface SandboxRunResult {
  ranInBrowser: boolean;
  language: string;
  passedCount: number;
  totalCount: number;
  logs: string[];
  error?: string;
  outcomes: SandboxTestOutcome[];
}

export interface QuizSubmission {
  submittedAt: string;
  answers: UserAnswer[];
}

export type InferenceClassification =
  | 'verified_mastery'
  | 'probable_guess'
  | 'rote_memorization'
  | 'extension_gap'
  | 'foundational_gap';

export interface QuestionResult {
  questionId: string;
  conceptId: string;
  conceptName: string;
  tier: QuestionTier;
  dependsOn: string[];
  correct: boolean;
  score: number; // 0..100
  classification: InferenceClassification;
  feedback: string;
  idealAnswerSummary: string;
  /** For non-JS languages evaluated via AI dry-run trace */
  aiTestTraces?: SandboxTestOutcome[];
  /** Specific explanation when classified as probable_guess, rote_memorization, or extension_gap */
  causalNote: string;
}

export interface CausalLinkInsight {
  fromQuestionId: string;
  fromConcept: string;
  fromCorrect: boolean;
  toQuestionId: string;
  toConcept: string;
  toCorrect: boolean;
  pattern: 'verified_transfer' | 'probable_guess_or_rote' | 'intuition_extension_gap' | 'shared_foundation_gap';
  summary: string;
}

export interface QuizEvaluation {
  evaluatedAt: string;
  overallScore: number;
  correctCount: number;
  totalCount: number;
  results: QuestionResult[];
  causalLinks: CausalLinkInsight[];
  /** Step 6: Plain-language assumption grounded in this quiz + meta-learning memory */
  plainLanguageAssumption: string;
  /** Explicit reference to how cross-session memory shaped this assumption */
  memoryPatternNote: string;
  /** Specific hypothesis about how the learner approached the challenge */
  approachObservation: string;
}

export type CalibrationVerdict = 'accurate' | 'partially_right' | 'wrong';

export interface CalibrationFeedback {
  verdict: CalibrationVerdict;
  userExplanation: string;
  submittedAt: string;
}

export interface SubConceptMastery {
  conceptId: string;
  conceptName: string;
  depthLevel: number; // 0..100
  breadthCoverage: number; // 0..100
  status: 'strong' | 'shaky' | 'missing' | 'memorized';
  evidence: string;
}

export interface CognitiveProfile {
  summary: string;
  overallLevelLabel: 'Novice' | 'Developing' | 'Intermediate' | 'Proficient' | 'Advanced';
  depthScore: number; // 0..100
  breadthScore: number; // 0..100
  subConcepts: SubConceptMastery[];
  verifiedStrengths: string[];
  intuitionGaps: string[];
  suspectedGuessesOrRote: string[];
  metaGroundingNote: string;
}

export interface LearningModule {
  id: string;
  index: number;
  title: string;
  objective: string;
  targetConcepts: string[];
  primaryFormat: ExerciseType;
  language?: string;
  challengeFocus: string;
  estimatedMinutes: number;
  status: 'pending' | 'in_progress' | 'completed';
  quizKey?: string;
  calibration?: CalibrationFeedback;
  lastScore?: number;
}

export interface PathRevision {
  id: string;
  timestamp: string;
  afterModuleId: string;
  verdict: CalibrationVerdict;
  summary: string;
  changes: string[];
  updatedChallengeStrategy: string;
}

export interface ExplorationBranch {
  id: string;
  axis: 'depth' | 'breadth';
  title: string;
  rationale: string;
  startingPrompt: string;
  difficultyDelta: string;
}

export interface ExplorationMap {
  generatedAt: string;
  masterySynthesis: string;
  depthDelta: number;
  breadthDelta: number;
  depthBranches: ExplorationBranch[];
  breadthBranches: ExplorationBranch[];
}

export interface LearningSession {
  id: string;
  topic: string;
  goal: string;
  parentSessionId?: string;
  createdAt: string;
  updatedAt: string;
  currentStep: LoopStep;
  diagnosticQuizKey?: string;
  cognitiveProfile?: CognitiveProfile;
  learningPath: LearningModule[];
  activeModuleIndex: number;
  revisions: PathRevision[];
  finalQuizKey?: string;
  explorationMap?: ExplorationMap;
  completed: boolean;
}

export interface ConceptMemoryRecord {
  topic: string;
  lastStudiedAt: string;
  sessionsCount: number;
  depthScore: number;
  breadthScore: number;
  guessFlags: number;
  extensionGapFlags: number;
  verifiedMasteryCount: number;
  keyInsights: string[];
}

export interface ConceptGraphFile {
  updatedAt: string;
  totalSessions: number;
  assumptionsTotal: number;
  assumptionsAccurate: number;
  assumptionsPartiallyRight: number;
  assumptionsWrong: number;
  concepts: Record<string, ConceptMemoryRecord>;
}

export interface MemoryBundle {
  learnerProfileMd: string;
  metaLearningMd: string;
  conceptGraph: ConceptGraphFile;
  providerInfo: ProviderRuntimeInfo;
}

export interface ProviderRuntimeInfo {
  provider: 'gemini' | 'openai' | 'anthropic' | 'openai-compatible';
  model: string;
  baseUrl?: string;
  configured: boolean;
}
