import "server-only";

import { createHash } from "node:crypto";

import { buildLessonExtensionActivity } from "@/lib/activity/adapters";
import { buildActivityObservation } from "@/lib/activity/derive";
import { analyzeLessonExtension, type ExtensionFeedback } from "@/lib/activity/extension";
import type { SourceRef } from "@/lib/activity/schemas";
import { verifyActivityEnvelope } from "@/lib/activity/verify";
import type { LessonPackage, PathNode } from "@/lib/domain/schemas";
import { readLesson } from "@/lib/lesson/state";
import { latestPath } from "@/lib/path/state";
import { logActivityFailure, recordActivityObservation } from "@/lib/server/activity";
import { getActivityStore, getSessionStore } from "@/lib/server/store";

export interface ExtensionView {
  sessionId: string;
  nodeId: string;
  activityId: string;
  prompt: string;
  skipLabel: string;
  response: string | null;
  feedback: ExtensionFeedback | null;
  observationId: string | null;
  sourceNote: string;
  textEquivalent: string;
}

function hash(value: string): string {
  return createHash("sha256").update(value).digest("hex").slice(0, 16);
}

async function loadLessonContext(sessionId: string, nodeId: string): Promise<{
  node: PathNode;
  lesson: LessonPackage;
  cleared: boolean;
  fresh: boolean;
}> {
  const store = getSessionStore();
  const session = await store.getSession(sessionId);
  if (!session) throw new Error("Unknown session.");
  const events = await store.readEvents(sessionId);
  const node = latestPath(events)?.nodes.find((entry) => entry.id === nodeId);
  if (!node) throw new Error("That path node does not exist.");
  const record = readLesson(events, nodeId);
  if (!record.lesson) throw new Error("Finish the lesson before the optional extension.");
  return {
    node,
    lesson: record.lesson,
    cleared: node.status === "cleared",
    fresh: session.memoryPolicy.mode === "fresh",
  };
}

function buildExtensionView(input: {
  sessionId: string;
  nodeId: string;
  nodeLabel: string;
  envelope: ReturnType<typeof buildLessonExtensionActivity>;
  response: string | null;
  analysis: ReturnType<typeof analyzeLessonExtension> | null;
  observationId: string | null;
}): ExtensionView {
  const skipAction = input.envelope.response.actions.find((action) => action.kind === "skip");
  return {
    sessionId: input.sessionId,
    nodeId: input.nodeId,
    activityId: input.envelope.id,
    prompt: `Where else could ${input.nodeLabel} help explain a choice? Share one connection in your own words, or skip.`,
    skipLabel: skipAction?.label ?? "No idea yet — continue",
    response: input.response,
    feedback: input.analysis?.feedback ?? null,
    observationId: input.observationId,
    sourceNote:
      input.analysis?.feedback.sourceNote ??
      "Feedback stays grounded in this lesson and its concepts; open connections remain open and testable.",
    textEquivalent: input.envelope.accessibility.textEquivalent,
  };
}

export async function loadLessonExtension(
  sessionId: string,
  nodeId: string,
): Promise<ExtensionView | null> {
  const { node, lesson, cleared, fresh } = await loadLessonContext(sessionId, nodeId);
  if (!cleared) return null;
  const envelope = buildLessonExtensionActivity({ sessionId, node, lesson });
  const verified = verifyActivityEnvelope(envelope);
  if (!verified.ok) {
    await logActivityFailure(sessionId, envelope.id, verified.failures);
    return null;
  }
  let existing: Awaited<ReturnType<ReturnType<typeof getActivityStore>["readObservations"]>>[number] | undefined;
  if (!fresh) {
    const observations = await getActivityStore().readObservations();
    existing = observations
      .filter(
        (entry) =>
          entry.sessionId === sessionId &&
          entry.adapterId === "lesson_extension" &&
          entry.extension?.lessonNodeId === nodeId,
      )
      .sort((a, b) => a.occurredAt.localeCompare(b.occurredAt))
      .at(-1);
  }
  const response = existing?.extension?.learnerWords ?? null;
  const analysis =
    response !== null
      ? analyzeLessonExtension({ sessionId, node, lesson, response })
      : null;
  return buildExtensionView({
    sessionId,
    nodeId,
    nodeLabel: node.label,
    envelope,
    response,
    analysis,
    observationId: fresh ? null : existing?.id ?? null,
  });
}

export async function submitLessonExtension(input: {
  sessionId: string;
  nodeId: string;
  response: string;
}): Promise<ExtensionView> {
  const response = input.response.replace(/\s+/g, " ").trim().slice(0, 1200);
  if (!response) throw new Error("Write a short connection, or skip with No idea yet.");
  const { node, lesson, cleared, fresh } = await loadLessonContext(input.sessionId, input.nodeId);
  if (!cleared) {
    throw new Error("The optional extension opens after this lesson is cleared.");
  }
  const envelope = buildLessonExtensionActivity({
    sessionId: input.sessionId,
    node,
    lesson,
  });
  const verified = verifyActivityEnvelope(envelope);
  if (!verified.ok) {
    await logActivityFailure(input.sessionId, envelope.id, verified.failures);
    throw new Error(
      "We couldn't build an interaction for this lesson. We'll fix this in the next version and get back to you.",
    );
  }
  const analysis = analyzeLessonExtension({
    sessionId: input.sessionId,
    node,
    lesson,
    response,
  });
  const branch = envelope.branches.find((entry) => entry.id === "connection") ?? envelope.branches[0]!;
  const groundedIn: SourceRef[] = analysis.feedback.groundedIn;
  const observation = buildActivityObservation({
    id: `eva_${hash(`${input.sessionId}:${input.nodeId}:${envelope.id}:${response}`)}`,
    activityId: envelope.id,
    adapterId: envelope.adapterId,
    sessionId: input.sessionId,
    context: "extension",
    role: envelope.role,
    pattern: envelope.pattern,
    topic: envelope.target.topic,
    conceptIds: envelope.target.conceptIds,
    relationship: envelope.target.relationship,
    patternKey: `extension:${node.conceptId}`,
    occurredAt: new Date().toISOString(),
    trace: {
      action: "respond",
      consequence:
        "Optional lesson-linked extension recorded with structured, lesson-grounded feedback.",
      outcome: analysis.hasSupportedLink ? "supported" : "open",
    },
    channels: [
      {
        channel: "concept_trace",
        interpretation: analysis.hasSupportedLink ? "tentative" : "open",
        summary: analysis.hasSupportedLink
          ? "One lesson-linked extension response; tentative and not a stable trait or gate."
          : "Unsupported extension stays open and testable; not treated as a correction or miss.",
        conceptIds: envelope.target.conceptIds,
        sourceRefs: groundedIn.length > 0 ? groundedIn : envelope.provenance.sourceRefs,
      },
    ],
    sourceRefs: envelope.provenance.sourceRefs,
    firstResponse: response,
    extension: {
      lessonNodeId: input.nodeId,
      learnerWords: response,
      interpretedConceptLinks: analysis.interpretedConceptLinks,
      confidence: "provisional",
      correctionStatus: "unreviewed",
      groundedIn,
    },
  });
  await recordActivityObservation(observation);
  if (fresh) {
    return buildExtensionView({
      sessionId: input.sessionId,
      nodeId: input.nodeId,
      nodeLabel: node.label,
      envelope,
      response,
      analysis,
      observationId: null,
    });
  }
  const view = await loadLessonExtension(input.sessionId, input.nodeId);
  if (!view) throw new Error("The optional extension could not be loaded.");
  return view;
}

