import type { LessonPackage, PathNode } from "@/lib/domain/schemas";
import type { SourceRef } from "@/lib/activity/schemas";

export interface ExtensionFeedbackItem {
  text: string;
  localPhrase: string;
  groundedIn: SourceRef[];
}

export interface ExtensionFeedback {
  supported: ExtensionFeedbackItem[];
  needsCondition: ExtensionFeedbackItem[];
  newConnection: Array<{
    text: string;
    localPhrase: string;
    open: true;
    groundedIn: SourceRef[];
  }>;
  sourceNote: string;
  groundedIn: SourceRef[];
}

export interface ExtensionAnalysis {
  feedback: ExtensionFeedback;
  interpretedConceptLinks: SourceRef[];
  hasSupportedLink: boolean;
  needsCondition: boolean;
  openConnection: boolean;
}

const STOP_WORDS = new Set([
  "that", "this", "with", "from", "have", "when", "what", "your", "about", "there", "their",
  "would", "could", "should", "which", "because", "where", "these", "those", "then", "than",
  "also", "into", "over", "only", "just", "like", "does", "will", "more", "some", "very",
  "people", "thing", "things", "idea", "ideas", "using", "used", "make", "makes", "made",
  "cost", "costs", "learn", "lesson", "example", "another", "other", "choice", "choose",
]);

const CONDITION_CUES = [
  "if", "when", "depends", "depending", "next-best", "next best", "given up", "give up",
  "left behind", "forgiven", "instead", "unless", "provided", "assuming", "at the time",
  "in this case", "because",
];

const ABSOLUTE_CUES = ["always", "never", "every", "all", "must", "guaranteed", "without exception", "no matter"];

function includesCue(text: string, cue: string): boolean {
  const escaped = cue.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(?:^|[^a-z])${escaped}(?:$|[^a-z])`, "i").test(text);
}

function words(value: string): string[] {
  const seen = new Set<string>();
  const list: string[] = [];
  for (const token of value.toLowerCase().match(/[a-z][a-z-]{2,}/g) ?? []) {
    const cleaned = token.replace(/^-+|-+$/g, "");
    if (cleaned.length < 4 || STOP_WORDS.has(cleaned) || seen.has(cleaned)) continue;
    seen.add(cleaned);
    list.push(cleaned);
  }
  return list;
}

function sharedTerms(a: string[], b: string[]): string[] {
  const set = new Set(b);
  return a.filter((token) => set.has(token));
}

function firstMatchingSentence(response: string, terms: string[]): string {
  const sentences = response
    .split(/(?<=[.!?])\s+/)
    .map((sentence) => sentence.trim())
    .filter(Boolean);
  const lower = terms.map((term) => term.toLowerCase());
  const match = sentences.find((sentence) => {
    const sentenceWords = sentence.toLowerCase();
    return lower.some((term) => sentenceWords.includes(term));
  });
  return (match ?? response).slice(0, 240);
}

/**
 * Deterministic, lesson-grounded feedback for an optional extension response.
 * It never invents a correction: anything not tied to the lesson stays open
 * and testable, and every supported/condition claim cites accepted lesson
 * concepts and the lesson itself.
 */
export function analyzeLessonExtension(input: {
  sessionId: string;
  node: PathNode;
  lesson: LessonPackage;
  response: string;
}): ExtensionAnalysis {
  const lessonRef: SourceRef = { kind: "lesson", id: `${input.sessionId}:${input.node.id}` };
  const conceptRef: SourceRef = { kind: "concept", id: input.node.conceptId };
  const groundedIn = [conceptRef, lessonRef];
  const responseText = input.response.trim();
  const responseWords = words(responseText);

  if (responseText.length === 0) {
    return {
      feedback: {
        supported: [],
        needsCondition: [],
        newConnection: [
          {
            text: "No connection was written. You can skip this optional prompt at any time; later lessons will add more to build on.",
            localPhrase: "",
            open: true,
            groundedIn: [],
          },
        ],
        sourceNote: "Optional extension: skipping is normal and has no penalty.",
        groundedIn,
      },
      interpretedConceptLinks: [],
      hasSupportedLink: false,
      needsCondition: false,
      openConnection: true,
    };
  }

  const reading = input.lesson.reading;
  const lessonPoints = [
    ...reading.keyPoints.map((point) => ({ text: point, terms: words(point) })),
    ...reading.keyTerms.map((term) => ({
      text: `${term.term}: ${term.meaning}`,
      terms: words(`${term.term} ${term.meaning}`),
    })),
    ...reading.paragraphs.map((paragraph) => ({ text: paragraph, terms: words(paragraph) })),
  ];

  const supported: ExtensionFeedbackItem[] = [];
  const needsCondition: ExtensionFeedbackItem[] = [];
  const matchedTerms = new Set<string>();
  const hasConditionCue = CONDITION_CUES.some((cue) => includesCue(responseText, cue));
  const absoluteCue = ABSOLUTE_CUES.find((cue) => includesCue(responseText, cue));

  for (const point of lessonPoints) {
    const overlap = sharedTerms(responseWords, point.terms);
    if (overlap.length === 0) continue;
    for (const token of overlap) matchedTerms.add(token);
    const localPhrase = firstMatchingSentence(responseText, overlap);
    const sentence = point.text.length > 280 ? `${point.text.slice(0, 277)}…` : point.text;
    supported.push({
      text: `Follows from this lesson idea: ${sentence}`,
      localPhrase,
      groundedIn,
    });
    if (supported.length >= 3) break;
  }

  if (supported.length > 0 && (!hasConditionCue || absoluteCue)) {
    const point = supported[0]!;
    needsCondition.push({
      text: absoluteCue
        ? `"${absoluteCue}" removes a condition. Check the value, scope or case where the lesson idea still holds.`
        : "Your connection matches the lesson idea, but its truth can depend on the choice's values or context. State the condition or test it in a new case.",
      localPhrase: point.localPhrase,
      groundedIn,
    });
  }

  if (responseWords.length > 0 && supported.length === 0) {
    needsCondition.push({
      text: "This connection is not yet tied to an accepted idea from this lesson. Treat it as a claim to check against the lesson before relying on it.",
      localPhrase: responseText.slice(0, 240),
      groundedIn,
    });
  }

  const novelWords = responseWords.filter((token) => !matchedTerms.has(token));
  const newConnection = [];
  if (novelWords.length > 0 || supported.length === 0) {
    newConnection.push({
      text:
        supported.length > 0
          ? `Beyond the lesson, "${novelWords.slice(0, 4).join(", ")}" may be a useful new connection. It is open and not yet verified.`
          : `This idea goes beyond the current lesson and stays open. A useful next step is to test it with an example.`,
      localPhrase: responseText.slice(0, 240),
      open: true as const,
      groundedIn: [],
    });
  }

  return {
    feedback: {
      supported: supported.slice(0, 3),
      needsCondition: needsCondition.slice(0, 2),
      newConnection: newConnection.slice(0, 2),
      sourceNote: "Supported and condition feedback cite this lesson and its concept; open connections are not corrections.",
      groundedIn,
    },
    interpretedConceptLinks: supported.length > 0 ? [conceptRef] : [],
    hasSupportedLink: supported.length > 0,
    needsCondition: needsCondition.length > 0,
    openConnection: newConnection.length > 0,
  };
}
