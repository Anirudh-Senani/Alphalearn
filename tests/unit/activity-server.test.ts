import { existsSync } from "node:fs";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { GET } from "@/app/api/export/route";
import { buildActivityObservation } from "@/lib/activity/derive";
import type { ActivityObservation } from "@/lib/activity/schemas";
import type {
  AssessmentItem,
  Attempt,
  LearningPath,
  LessonPackage,
  PathNode,
  Scope,
} from "@/lib/domain/schemas";
import { ActivityStore } from "@/lib/store/activity-store";
import {
  correctActivityObservation,
  loadActivitySnapshot,
  loadOrientation,
  recordActivityObservation,
  recordCheckActivity,
  recordGameActivity,
  recordOrientationChoice,
  removeSessionActivity,
  reviewActivityPattern,
} from "@/lib/server/activity";
import { loadLessonExtension, submitLessonExtension } from "@/lib/server/extension";
import {
  loadOpportunityCostRepair,
  recordOpportunityCostAction,
} from "@/lib/server/opportunity-cost";
import { buildOpportunityCostActivity } from "@/lib/activity/opportunity-cost";
import { ARTIFACT_FAILURE_COPY } from "@/lib/domain/handoff";
import { resetLearnerData } from "@/lib/server/memory";
import { getActivityStore, getLearnerStore, getSessionStore } from "@/lib/server/store";

const now = "2026-12-20T10:00:00.000Z";
const globals = globalThis as unknown as {
  __alphalearnStore?: unknown;
  __alphalearnLearner?: unknown;
  __alphalearnSettings?: unknown;
};

let root: string;
let previousDataDir: string | undefined;

beforeEach(async () => {
  root = await mkdtemp(path.join(tmpdir(), "alphalearn-activity-server-"));
  previousDataDir = process.env.ALPHALEARN_DATA_DIR;
  process.env.ALPHALEARN_DATA_DIR = root;
  delete globals.__alphalearnStore;
  delete globals.__alphalearnLearner;
  delete globals.__alphalearnSettings;
});

afterEach(async () => {
  if (previousDataDir === undefined) delete process.env.ALPHALEARN_DATA_DIR;
  else process.env.ALPHALEARN_DATA_DIR = previousDataDir;
  delete globals.__alphalearnStore;
  delete globals.__alphalearnLearner;
  delete globals.__alphalearnSettings;
  await rm(root, { recursive: true, force: true });
});

async function createSession(mode: "carry" | "fresh" = "carry") {
  return getSessionStore().createSession({
    title: "Momentum",
    topic: "gradient descent with momentum",
    memoryPolicy: mode === "carry" ? { mode: "carry", persistSession: true } : { mode: "fresh", persistSession: false },
  });
}

const scope: Scope = {
  version: 1,
  goal: "be able to predict how momentum changes a descent path",
  strands: [
    { id: "strand_1", label: "The update rule" },
    { id: "strand_2", label: "Why it helps" },
  ],
  prerequisites: [],
  verdict: "accepted",
  diagnosticBudgetSeconds: 900,
};

const node: PathNode = {
  id: "nod_1",
  conceptId: "cpt_momentum",
  label: "The update rule",
  kind: "critical",
  status: "cleared",
  targetTier: 2,
  reason: "The goal depends on it.",
  activityTypes: ["mcq"],
  requires: [],
};

const item: AssessmentItem = {
  version: 1,
  id: "itm_check_1",
  conceptIds: ["cpt_momentum"],
  strandId: "strand_1",
  capability: "interpret",
  tier: 2,
  type: "mcq",
  prompt: "Which quantity carries across a step?",
  options: [
    { id: "a", label: "Previous velocity", misconception: "" },
    { id: "b", label: "Previous loss", misconception: "Confuses loss with velocity." },
  ],
  correctOptionId: "a",
  rubric: [],
  sourceIds: [],
};

const lesson: LessonPackage = {
  version: 1,
  nodeId: "nod_1",
  reading: {
    title: "Velocity carries across steps",
    paragraphs: [
      "Momentum keeps a running velocity across updates.",
      "The coefficient controls how much of the previous direction survives.",
    ],
    keyPoints: [
      "Momentum is a running average of past gradients.",
      "A larger coefficient remembers more of the previous direction.",
    ],
    equations: [],
    keyTerms: [{ term: "velocity", meaning: "A running average of past gradients." }],
  },
  checks: [{ item, explanation: "Momentum adds a fraction of the previous velocity." }],
  repair: "Separate the state from the settings.",
  createdAt: now,
  model: "mock",
};

function pathFor(sessionId: string): LearningPath {
  return {
    version: 1,
    sessionId,
    revision: 1,
    createdAt: now,
    updatedAt: now,
    nodes: [{ ...node, sessionId } as PathNode],
  } as LearningPath;
}

function activityObservation(
  overrides: Partial<ActivityObservation> & { id: string; sessionId: string },
): ActivityObservation {
  return buildActivityObservation({
    activityId: "act_test_activity",
    adapterId: "response_check",
    context: "lesson",
    role: "practice",
    pattern: "response_check",
    topic: "momentum",
    conceptIds: ["cpt_momentum"],
    relationship: "A response on momentum.",
    patternKey: "response:cpt_momentum:interpret",
    occurredAt: now,
    trace: {
      action: "Chose the distractor",
      consequence: "The host keeps the target open for repair.",
      outcome: "incorrect",
    },
    channels: [
      {
        channel: "concept_trace",
        interpretation: "needs_condition",
        summary: "One response pointing at a different idea.",
      },
    ],
    sourceRefs: [{ kind: "concept", id: "cpt_momentum" }],
    ...overrides,
  });
}

describe("orientation host flow", () => {
  async function diagnosticSession(mode: "carry" | "fresh" = "carry") {
    const store = getSessionStore();
    const session = await createSession(mode);
    await store.setPhase(session.id, "diagnostic");
    await store.appendEvent(session.id, "scope.accepted", { scope });
    return session;
  }

  it("offers untimed orientation before the diagnostic and records one explicit focus", async () => {
    const session = await diagnosticSession();
    const initial = await loadOrientation(session.id);
    expect(initial).toMatchObject({
      sessionId: session.id,
      completed: false,
      chosenOptionId: null,
      skipActionId: "not_sure",
      skipLabel: "Not sure yet — go to the diagnostic",
    });
    expect(initial?.options.map((option) => option.id)).toEqual(["strand_1", "strand_2"]);
    expect(initial?.textEquivalent).toContain("Skipping has no penalty");

    const recorded = await recordOrientationChoice(session.id, "strand_1");
    expect(recorded).toMatchObject({
      completed: true,
      chosenOptionId: "strand_1",
      chosenLabel: "The update rule",
      skipped: false,
    });
    expect(recorded?.feedback).toContain("The update rule");
    expect(recorded?.routeReason).toContain("diagnostic is unchanged");
    expect(recorded?.observationId).toMatch(/^eva_/);

    const reloaded = await loadOrientation(session.id);
    expect(reloaded?.chosenOptionId).toBe("strand_1");

    const snapshot = await loadActivitySnapshot();
    expect(snapshot.observations).toHaveLength(1);
    expect(snapshot.observations[0]?.context).toBe("orientation");
    expect(snapshot.preferences.preferences).toMatchObject([
      {
        key: "presentation",
        value: "strand_1",
        source: "explicit_choice",
        choiceCount: 1,
      },
    ]);

    // Changing focus keeps the first choice in the evidence log.
    const changed = await recordOrientationChoice(session.id, "strand_2");
    expect(changed?.chosenOptionId).toBe("strand_2");
    expect((await getActivityStore().readObservations())).toHaveLength(2);

    // Choosing orientation stays presentation-only: no phase change or diagnostic start.
    const events = await getSessionStore().readEvents(session.id);
    expect(events.some((event) => event.type === "diagnostic.started")).toBe(false);
    expect((await getSessionStore().getSession(session.id))?.phase).toBe("diagnostic");
  });

  it("records a skip as non-evidence without a penalty or preference", async () => {
    const session = await diagnosticSession();
    const skipped = await recordOrientationChoice(session.id, "not_sure");
    expect(skipped).toMatchObject({
      completed: true,
      skipped: true,
      chosenOptionId: null,
    });
    const observations = await getActivityStore().readObservations();
    expect(observations).toHaveLength(1);
    expect(observations[0]?.trace.outcome).toBe("skipped");
    expect(observations[0]?.channels.every((channel) => channel.channel !== "preference")).toBe(true);
    const snapshot = await loadActivitySnapshot();
    expect(snapshot.patterns).toEqual([]);
    expect(snapshot.preferences.preferences).toEqual([]);
  });

  it("rejects unknown orientation actions and still reports started diagnostics as complete", async () => {
    const session = await diagnosticSession();
    await expect(recordOrientationChoice(session.id, "deleted_option")).rejects.toThrow(
      "not available",
    );
    await getSessionStore().appendEvent(session.id, "diagnostic.started", {
      blueprintId: "bp_1",
      budgetSeconds: 900,
      plannedItemCount: 2,
    });
    expect(await loadOrientation(session.id)).toBeNull();
    expect(await recordOrientationChoice(session.id, "strand_1")).toBeNull();
  });

  it("does not read or write learner memory for fresh-start sessions", async () => {
    const session = await diagnosticSession("fresh");
    const initial = await loadOrientation(session.id);
    expect(initial?.completed).toBe(false);
    const recorded = await recordOrientationChoice(session.id, "strand_1");
    expect(recorded).toMatchObject({
      completed: true,
      chosenOptionId: "strand_1",
      observationId: null,
    });
    expect(existsSync(getActivityStore().observationsPath)).toBe(false);
    expect(existsSync(getActivityStore().preferencesPath)).toBe(false);

    // A direct write attempt is also ignored for a fresh session.
    await recordActivityObservation(
      activityObservation({ id: "eva_fresh", sessionId: session.id }),
    );
    expect(await getActivityStore().readObservations()).toEqual([]);
  });
});

describe("activity evidence, reviews and deletion", () => {
  it("derives patterns and preferences from stored traces and removes stale state on deletion", async () => {
    const s1 = await createSession();
    const s2 = await createSession();
    const s3 = await createSession();
    await recordActivityObservation(activityObservation({ id: "eva_1", sessionId: s1.id, context: "lesson" }));
    await recordActivityObservation(activityObservation({ id: "eva_2", sessionId: s2.id, context: "diagnostic" }));
    await recordActivityObservation(activityObservation({ id: "eva_3", sessionId: s3.id, context: "quest" }));
    await recordActivityObservation(
      activityObservation({
        id: "eva_pref",
        sessionId: s1.id,
        context: "lesson",
        preference: { key: "response_mode", value: "marker" },
        channels: [
          {
            channel: "preference",
            interpretation: "explicit",
            summary: "Learner explicitly chose a marker response mode.",
            conceptIds: ["cpt_momentum"],
            sourceRefs: [{ kind: "concept", id: "cpt_momentum" }],
          },
        ],
      }),
    );

    const snapshot = await loadActivitySnapshot();
    expect(snapshot.observations).toHaveLength(4);
    expect(snapshot.patterns).toHaveLength(1);
    expect(snapshot.patterns[0]?.review).toBe("unreviewed");
    expect(snapshot.preferences.preferences).toMatchObject([
      { key: "response_mode", value: "marker", source: "explicit_choice" },
    ]);

    const patternId = snapshot.patterns[0]!.id;
    expect(
      await reviewActivityPattern({
        patternId,
        review: "confirmed",
        note: "This fits my approach.",
      }),
    ).toBe(true);
    const reviewed = await loadActivitySnapshot();
    expect(reviewed.patterns[0]).toMatchObject({
      id: patternId,
      review: "confirmed",
      reviewNote: "This fits my approach.",
    });
    expect(reviewed.patternReviews).toHaveLength(1);
    expect(await reviewActivityPattern({ patternId: "arp_missing", review: "confirmed" })).toBe(false);

    await removeSessionActivity(s3.id);
    const afterDelete = await loadActivitySnapshot();
    expect(afterDelete.observations.every((entry) => entry.sessionId !== s3.id)).toBe(true);
    expect(afterDelete.patterns).toEqual([]);
    expect(afterDelete.patternReviews).toEqual([]);
    expect((await getActivityStore().readPreferences()).patternReviews).toEqual([]);
  });

  it("drops a stale review when deletion changes a pattern's supporting trace set", async () => {
    const s1 = await createSession();
    const s2 = await createSession();
    const s3 = await createSession();
    await recordActivityObservation(activityObservation({ id: "eva_1", sessionId: s1.id, context: "lesson" }));
    await recordActivityObservation(activityObservation({ id: "eva_2", sessionId: s2.id, context: "diagnostic" }));
    await recordActivityObservation(activityObservation({ id: "eva_3", sessionId: s2.id, context: "quest" }));
    await recordActivityObservation(activityObservation({ id: "eva_4", sessionId: s3.id, context: "lesson" }));
    const before = await loadActivitySnapshot();
    expect(before.patterns).toHaveLength(1);
    const oldId = before.patterns[0]!.id;
    await reviewActivityPattern({ patternId: oldId, review: "dismissed" });

    await removeSessionActivity(s1.id);
    const after = await loadActivitySnapshot();
    expect(after.patterns).toHaveLength(1);
    expect(after.patterns[0]?.id).not.toBe(oldId);
    expect(after.patterns[0]?.review).toBe("unreviewed");
    expect(after.patternReviews).toEqual([]);
  });

  it("corrects an observation while keeping its first response and saves review state", async () => {
    const session = await createSession();
    await recordActivityObservation(
      activityObservation({
        id: "eva_correct",
        sessionId: session.id,
        firstResponse: "Previous loss",
      }),
    );
    const corrected = await correctActivityObservation("eva_correct", "  I meant the previous velocity.  ");
    expect(corrected?.firstResponse).toBe("Previous loss");
    expect(corrected?.correctedFrom).toBe("Chose the distractor");
    expect(corrected?.learnerCorrection?.note).toBe("I meant the previous velocity.");
    expect(await correctActivityObservation("eva_correct", "   ")).toBeNull();
    expect(await correctActivityObservation("eva_missing", "Note")).toBeNull();

    const reread = (await getActivityStore().readObservations())[0];
    expect(reread?.firstResponse).toBe("Previous loss");
    expect(reread?.learnerCorrection?.note).toBe("I meant the previous velocity.");
  });

  it("records check and game observations without touching accepted host gates or events", async () => {
    const session = await createSession();
    const store = getSessionStore();
    await store.appendEvent(session.id, "path.updated", {
      path: pathFor(session.id),
      reason: "Test path.",
    });
    const eventsBefore = await store.readEvents(session.id);

    const attempt: Attempt = {
      version: 1,
      id: "att_1",
      sessionId: session.id,
      itemId: item.id,
      conceptIds: item.conceptIds,
      capability: item.capability,
      tier: item.tier,
      startedAt: now,
      submittedAt: now,
      answer: { kind: "mcq", optionId: "b" },
      telemetry: { totalMs: 4000, selectionTrace: [], revisionCount: 0, rewriteCount: 0, skipped: false },
      grading: {
        status: "incorrect",
        score: 0,
        criterionScores: [],
        grader: "deterministic",
        gradedAt: now,
      },
    };
    const checkObservation = await recordCheckActivity({
      sessionId: session.id,
      node,
      check: lesson.checks[0]!,
      attempt,
      correct: false,
      misconception: "Confuses loss with velocity.",
    });
    expect(checkObservation.trace.action).toBe("Previous loss");
    expect(checkObservation.context).toBe("lesson");
    expect(checkObservation.channels[0]).toMatchObject({
      channel: "concept_trace",
      interpretation: "needs_condition",
    });

    const gameObservation = await recordGameActivity({
      sessionId: session.id,
      context: "lesson",
      nodeId: node.id,
      gameKey: "a".repeat(64),
      seed: 42,
      outcome: "won",
      trace: [{ turn: 1, id: "win", label: "Finish well" }],
      summary: "Finish well met the goal.",
      events: eventsBefore,
    });
    expect(gameObservation).toMatchObject({
      adapterId: "decision_game",
      pattern: "decision_simulation",
      conceptIds: ["cpt_momentum"],
      trace: { action: "Finish well", outcome: "correct" },
    });

    const after = await store.readEvents(session.id);
    expect(after).toEqual(eventsBefore);
    expect((await store.getSession(session.id))?.phase).toBe("scope");
  });

  it("resets sessions, artifacts and learner memory including activity evidence", async () => {
    const session = await createSession();
    await recordActivityObservation(
      activityObservation({
        id: "eva_reset",
        sessionId: session.id,
        preference: { key: "presentation", value: "visual" },
        channels: [
          {
            channel: "preference",
            interpretation: "explicit",
            summary: "Explicit presentation choice.",
            conceptIds: ["cpt_momentum"],
            sourceRefs: [{ kind: "concept", id: "cpt_momentum" }],
          },
        ],
      }),
    );
    const artifactPath = path.join(root, "artifacts", "a".repeat(64), "artifact.html");
    await mkdir(path.dirname(artifactPath), { recursive: true });
    await writeFile(artifactPath, "verified artifact", "utf8");
    await getLearnerStore().writePreferences({
      ...(await getLearnerStore().readPreferences()),
      advancedThreshold: { sessions: 7, conceptHistories: 12 },
    });

    await resetLearnerData();

    expect(await getSessionStore().listSessions()).toEqual([]);
    expect(existsSync(path.join(root, "artifacts"))).toBe(false);
    expect(existsSync(path.join(root, "learner"))).toBe(false);
    expect(await getActivityStore().readObservations()).toEqual([]);
    expect(await getActivityStore().readPreferences()).toEqual({
      version: 1,
      preferences: [],
      patternReviews: [],
    });
  });

  it("exports activity observations, patterns and preferences in the JSON export", async () => {
    const s1 = await createSession();
    const s2 = await createSession();
    const s3 = await createSession();
    await recordActivityObservation(activityObservation({ id: "eva_1", sessionId: s1.id, context: "lesson" }));
    await recordActivityObservation(activityObservation({ id: "eva_2", sessionId: s2.id, context: "diagnostic" }));
    await recordActivityObservation(activityObservation({ id: "eva_3", sessionId: s3.id, context: "quest" }));

    const response = await GET();
    const payload = (await response.json()) as {
      memory: {
        activity: {
          observations: Array<{ id: string }>;
          patterns: Array<{ id: string }>;
          preferences: { preferences: unknown[] };
          patternReviews: unknown[];
        };
      };
    };
    expect(payload.memory.activity.observations.map((entry) => entry.id)).toEqual([
      "eva_1",
      "eva_2",
      "eva_3",
    ]);
    expect(payload.memory.activity.patterns).toHaveLength(1);
    expect(payload.memory.activity.patternReviews).toEqual([]);
    expect(payload.memory.activity.preferences.preferences).toEqual([]);
  });
});

describe("lesson extension host flow", () => {
  async function clearedLessonSession(mode: "carry" | "fresh" = "carry") {
    const store = getSessionStore();
    const session = await createSession(mode);
    await store.setPhase(session.id, "learn");
    const pathData: LearningPath = {
      version: 1,
      sessionId: session.id,
      revision: 1,
      createdAt: now,
      updatedAt: now,
      nodes: [{ ...node }],
    };
    await store.appendEvent(session.id, "path.updated", {
      path: pathData,
      reason: "Test cleared node.",
    });
    await store.appendEvent(session.id, "lesson.package", {
      nodeId: node.id,
      lesson: { ...lesson, nodeId: node.id },
    });
    return session;
  }

  it("stays optional and lesson-grounded, and does not alter events or gates", async () => {
    const session = await clearedLessonSession();
    const initial = await loadLessonExtension(session.id, node.id);
    expect(initial).toMatchObject({
      sessionId: session.id,
      nodeId: node.id,
      response: null,
      feedback: null,
      skipLabel: "No idea yet — continue",
    });
    expect(initial?.sourceNote).toContain("grounded in this lesson");
    expect(initial?.textEquivalent).toContain("Skipping is normal and has no penalty");

    const eventsBefore = await getSessionStore().readEvents(session.id);
    const submitted = await submitLessonExtension({
      sessionId: session.id,
      nodeId: node.id,
      response: "Momentum is a running average of past gradients. If updates keep direction, it carries that velocity.",
    });
    expect(submitted.response).toContain("running average");
    expect(submitted.feedback?.supported.length).toBeGreaterThan(0);
    expect(submitted.feedback?.supported[0]?.groundedIn).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ kind: "lesson", id: `${session.id}:${node.id}` }),
        expect.objectContaining({ kind: "concept", id: "cpt_momentum" }),
      ]),
    );
    expect(submitted.observationId).toMatch(/^eva_/);
    expect(submitted.feedback?.sourceNote).toContain("open connections are not corrections");

    const observations = await getActivityStore().readObservations();
    expect(observations).toHaveLength(1);
    expect(observations[0]).toMatchObject({
      adapterId: "lesson_extension",
      context: "extension",
      pattern: "extension_connection",
      extension: {
        lessonNodeId: node.id,
        confidence: "provisional",
        correctionStatus: "unreviewed",
      },
    });

    // Outside every gate: no new session events and the path node stays cleared.
    expect(await getSessionStore().readEvents(session.id)).toEqual(eventsBefore);
    expect((await loadActivitySnapshot()).patterns).toEqual([]);
  });

  it("returns unsupported extensions as open without inventing a correction", async () => {
    const session = await clearedLessonSession();
    const submitted = await submitLessonExtension({
      sessionId: session.id,
      nodeId: node.id,
      response: "A vortex always cancels a debt because of lunch queues.",
    });
    expect(submitted.feedback?.supported).toEqual([]);
    expect(submitted.feedback?.needsCondition.length).toBeGreaterThan(0);
    expect(submitted.feedback?.newConnection.length).toBeGreaterThan(0);
    expect(submitted.feedback?.newConnection[0]?.open).toBe(true);
    expect(submitted.feedback?.newConnection[0]?.groundedIn).toEqual([]);
  });

  it("rejects empty responses and non-cleared lessons", async () => {
    const session = await clearedLessonSession();
    await expect(
      submitLessonExtension({ sessionId: session.id, nodeId: node.id, response: "   " }),
    ).rejects.toThrow("No idea yet");

    const locked = await createSession();
    await getSessionStore().setPhase(locked.id, "learn");
    const lockedPath: LearningPath = {
      version: 1,
      sessionId: locked.id,
      revision: 1,
      createdAt: now,
      updatedAt: now,
      nodes: [{ ...node, status: "current" }],
    };
    await getSessionStore().appendEvent(locked.id, "path.updated", {
      path: lockedPath,
      reason: "Test locked node.",
    });
    await getSessionStore().appendEvent(locked.id, "lesson.package", {
      nodeId: node.id,
      lesson,
    });
    expect(await loadLessonExtension(locked.id, node.id)).toBeNull();
    await expect(
      submitLessonExtension({ sessionId: locked.id, nodeId: node.id, response: "A connection." }),
    ).rejects.toThrow("opens after this lesson is cleared");
  });

  it("keeps fresh-start extension responses ephemeral and out of learner memory", async () => {
    const session = await clearedLessonSession("fresh");
    expect((await loadLessonExtension(session.id, node.id))?.response).toBeNull();
    const submitted = await submitLessonExtension({
      sessionId: session.id,
      nodeId: node.id,
      response: "Momentum is a running average of past gradients.",
    });
    expect(submitted.feedback?.supported.length).toBeGreaterThan(0);
    expect(submitted.observationId).toBeNull();
    expect(existsSync(getActivityStore().observationsPath)).toBe(false);
    expect(await getActivityStore().readObservations()).toEqual([]);
  });
});

describe("opportunity-cost integrated repair host flow", () => {
  const opportunityScope: Scope = {
    version: 1,
    goal: "be able to explain the opportunity cost of a choice",
    strands: [
      {
        id: "strand_1",
        label: "Chosen use and forgone value",
        description: "Opportunity cost is the value of the next-best alternative given up.",
      },
    ],
    prerequisites: [],
    verdict: "accepted",
    diagnosticBudgetSeconds: 900,
  };

  const opportunityNode: PathNode = {
    id: "nod_1",
    conceptId: "cpt_strand_1",
    label: "Chosen use and forgone value",
    kind: "critical",
    status: "current",
    targetTier: 3,
    reason: "A diagnostic miss left this distinction open.",
    activityTypes: ["mcq"],
    requires: [],
  };

  const opportunityLesson: LessonPackage = {
    version: 1,
    nodeId: "nod_1",
    reading: {
      title: "Chosen use and value left behind",
      paragraphs: [
        "Opportunity cost is the value of the best alternative you give up when you choose.",
        "Keeping both uses visible shows the chosen use and the option left behind.",
      ],
      keyPoints: [
        "Opportunity cost points to the best option given up.",
        "The chosen option is not itself the opportunity cost.",
      ],
      equations: [],
      keyTerms: [
        { term: "opportunity cost", meaning: "The value of the next-best alternative forgone." },
      ],
    },
    checks: [
      {
        item: { ...item, conceptIds: ["cpt_strand_1"], prompt: "Which option is the opportunity cost?" },
        explanation: "Opportunity cost points to the best alternative left behind.",
      },
    ],
    repair: "Point the marker at the option left behind, not the option chosen.",
    createdAt: now,
    model: "mock",
  };

  async function opportunitySession(mode: "carry" | "fresh" = "carry") {
    const store = getSessionStore();
    const session = await store.createSession({
      title: "Opportunity cost",
      topic: "choosing how to spend one free hour",
      memoryPolicy:
        mode === "carry"
          ? { mode: "carry", persistSession: true }
          : { mode: "fresh", persistSession: false },
    });
    await store.setPhase(session.id, "learn");
    await store.appendEvent(session.id, "scope.accepted", { scope: opportunityScope });
    const pathData: LearningPath = {
      version: 1,
      sessionId: session.id,
      revision: 1,
      createdAt: now,
      updatedAt: now,
      nodes: [{ ...opportunityNode }],
    };
    await store.appendEvent(session.id, "path.updated", {
      path: pathData,
      reason: "Test opportunity-cost node.",
    });
    await store.appendEvent(session.id, "lesson.package", {
      nodeId: opportunityNode.id,
      lesson: { ...opportunityLesson, nodeId: opportunityNode.id },
    });
    return session;
  }

  it("loads from the ordinary lesson, records evidence and preserves the first response without touching gates", async () => {
    const session = await opportunitySession();
    const store = getSessionStore();
    const eventsBefore = await store.readEvents(session.id);

    const initial = await loadOpportunityCostRepair(session.id, opportunityNode.id);
    expect(initial).toMatchObject({
      status: "available",
      sessionId: session.id,
      nodeId: opportunityNode.id,
      adapterId: "opportunity_cost_marker",
      role: "repair",
      pattern: "compare_mark_match",
      fresh: false,
      attention: { kind: "continue" },
      evidence: [],
      latestObservationId: null,
      target: {
        conceptId: "cpt_strand_1",
        conceptLabel: "Chosen use and forgone value",
        context: "lesson",
        acceptedPhase: "learn",
        gate: "lesson_clear",
      },
    });
    if (initial?.status !== "available") throw new Error("Expected available repair view.");
    expect(initial.target.topic).toContain("choosing how to spend one free hour");
    expect(initial.target.relationship).toContain("best option left behind");
    expect(initial.handoff).toMatchObject({ branchId: "choose_use", kind: "continue" });
    expect(initial.provenance.sourceRefs).toEqual(
      expect.arrayContaining([{ kind: "concept", id: "cpt_strand_1" }]),
    );

    const chosen = await recordOpportunityCostAction({
      sessionId: session.id,
      nodeId: opportunityNode.id,
      action: { type: "choose_use", choice: "task" },
    });
    expect(chosen).toMatchObject({
      status: "ok",
      state: { stage: "compare", choice: "task", marker: null },
      handoff: { branchId: "choose_use", kind: "continue" },
      fresh: false,
      attention: { kind: "continue" },
    });
    if (chosen.status !== "ok") throw new Error("Expected choose action to succeed.");
    expect(chosen.observationId).toMatch(/^eva_/);
    expect(chosen.observation?.actionKey).toBe("choose_use:task");
    expect(chosen.observation?.consequence).toContain("Both uses stay visible");

    const placed = await recordOpportunityCostAction({
      sessionId: session.id,
      nodeId: opportunityNode.id,
      action: { type: "place_marker", marker: "chosen" },
    });
    if (placed.status !== "ok") throw new Error("Expected placement to succeed.");
    expect(placed.state).toMatchObject({ marker: "chosen", consequenceMarker: "alternative" });
    expect(placed.handoff).toMatchObject({
      branchId: "placed_chosen",
      kind: "repair",
      changesRequiredGate: false,
    });
    expect(placed.observation).toMatchObject({
      actionKey: "place_marker:chosen",
      firstResponse: "Marker on CHOSEN: Finish the paid design task",
      outcome: "incorrect",
    });
    expect(placed.evidence.at(-1)?.firstResponse).toContain("Marker on CHOSEN");

    const correcting = await recordOpportunityCostAction({
      sessionId: session.id,
      nodeId: opportunityNode.id,
      action: { type: "change_first_answer" },
    });
    if (correcting.status !== "ok") throw new Error("Expected correction action to succeed.");
    expect(correcting.state.correctionMode).toBe(true);
    expect(correcting.handoff).toMatchObject({ branchId: "corrected_marker", kind: "repair" });
    expect(correcting.observation?.firstResponse).toBe(
      "Marker on CHOSEN: Finish the paid design task",
    );

    const moved = await recordOpportunityCostAction({
      sessionId: session.id,
      nodeId: opportunityNode.id,
      action: { type: "place_marker", marker: "alternative" },
    });
    if (moved.status !== "ok") throw new Error("Expected correction placement to succeed.");
    expect(moved.state).toMatchObject({
      marker: "alternative",
      firstMarker: "chosen",
      firstAnswerByCase: { initial: "chosen" },
      consequenceMarker: null,
    });
    expect(moved.handoff).toMatchObject({
      branchId: "placed_alternative",
      kind: "transfer",
      changesRequiredGate: false,
    });
    expect(moved.observation).toMatchObject({
      actionKey: "place_marker:alternative",
      firstResponse: "Marker on CHOSEN: Finish the paid design task",
      correctedFrom: "chosen",
      outcome: "correct",
    });
    expect(moved.evidence).toHaveLength(4);

    const resumed = await loadOpportunityCostRepair(session.id, opportunityNode.id);
    if (resumed?.status !== "available") throw new Error("Expected resumed repair view.");
    expect(resumed.fresh).toBe(false);
    expect(resumed.latestObservationId).toBe(moved.observationId);
    expect(resumed.evidence).toHaveLength(4);
    expect(resumed.evidence[0]).toMatchObject({
      actionKey: "choose_use:task",
      channels: [
        expect.objectContaining({
          channel: "concept_trace",
          interpretation: "open",
        }),
      ],
    });
    expect(resumed.evidence[1]).toMatchObject({
      actionKey: "place_marker:chosen",
      channels: expect.arrayContaining([
        expect.objectContaining({
          channel: "concept_trace",
          interpretation: "needs_condition",
        }),
        expect.objectContaining({
          channel: "inferred_intent",
          interpretation: "tentative",
        }),
      ]),
    });
    expect(resumed.initialState).toMatchObject({
      stage: "compare",
      choice: "task",
      marker: "alternative",
      firstMarker: "chosen",
      firstAnswerByCase: { initial: "chosen" },
      responses: [
        { marker: "chosen", firstForCase: true },
        { marker: "alternative", firstForCase: false, correctedFrom: "chosen" },
      ],
    });
    expect(resumed.handoff).toMatchObject({
      branchId: "placed_alternative",
      kind: "transfer",
      changesRequiredGate: false,
    });
    expect(resumed.attention).toEqual({ kind: "continue", reason: expect.any(String) });

    // Host gates/progression are untouched: no session events were appended.
    expect(await store.readEvents(session.id)).toEqual(eventsBefore);
  });

  it("stays out of fresh learner memory and accepts ephemeral prior actions for fresh sessions", async () => {
    const session = await opportunitySession("fresh");
    const initial = await loadOpportunityCostRepair(session.id, opportunityNode.id);
    expect(initial).toMatchObject({ status: "available", fresh: true, evidence: [] });
    if (initial?.status !== "available") throw new Error("Expected fresh repair view.");
    expect(initial.initialState.stage).toBe("choose");
    expect(initial.latestObservationId).toBeNull();

    const first = await recordOpportunityCostAction({
      sessionId: session.id,
      nodeId: opportunityNode.id,
      action: { type: "choose_use", choice: "task" },
    });
    if (first.status !== "ok") throw new Error("Expected fresh choose action to succeed.");
    expect(first).toMatchObject({
      fresh: true,
      observationId: null,
      handoff: { branchId: "choose_use", kind: "continue" },
    });
    expect(first.observation?.id).toMatch(/^eva_/);

    // Actions with no available state are deterministic no-ops and record nothing.
    const earlyChange = await recordOpportunityCostAction({
      sessionId: session.id,
      nodeId: opportunityNode.id,
      action: { type: "change_first_answer" },
      priorActions: [{ type: "choose_use", choice: "task" }],
    });
    expect(earlyChange).toMatchObject({
      status: "ok",
      observation: null,
      observationId: null,
      fresh: true,
      state: { marker: null, correctionMode: false },
    });
    const earlyCase = await recordOpportunityCostAction({
      sessionId: session.id,
      nodeId: opportunityNode.id,
      action: { type: "next_case", caseId: "parallel" },
      priorActions: [{ type: "choose_use", choice: "task" }],
    });
    expect(earlyCase).toMatchObject({
      status: "ok",
      observation: null,
      observationId: null,
      fresh: true,
      state: { caseId: "initial", marker: null },
    });

    const second = await recordOpportunityCostAction({
      sessionId: session.id,
      nodeId: opportunityNode.id,
      action: { type: "place_marker", marker: "alternative" },
      priorActions: [{ type: "choose_use", choice: "task" }],
    });
    if (second.status !== "ok") throw new Error("Expected fresh placement to succeed.");
    expect(second).toMatchObject({
      fresh: true,
      observationId: null,
      handoff: { branchId: "placed_alternative", kind: "transfer" },
      state: { marker: "alternative", firstMarker: "alternative" },
    });
    expect(second.observation?.firstResponse).toContain("LEFT BEHIND: Meet Maya");
    expect(existsSync(getActivityStore().observationsPath)).toBe(false);
    expect(await getActivityStore().readObservations()).toEqual([]);
    // A fresh correction replays prior ephemeral actions and preserves the first placement.
    const freshCorrecting = await recordOpportunityCostAction({
      sessionId: session.id,
      nodeId: opportunityNode.id,
      action: { type: "change_first_answer" },
      priorActions: [
        { type: "choose_use", choice: "task" },
        { type: "place_marker", marker: "alternative" },
      ],
    });
    expect(freshCorrecting).toMatchObject({
      status: "ok",
      fresh: true,
      observationId: null,
      state: { correctionMode: true, marker: "alternative" },
    });
    const freshCorrected = await recordOpportunityCostAction({
      sessionId: session.id,
      nodeId: opportunityNode.id,
      action: { type: "place_marker", marker: "chosen" },
      priorActions: [
        { type: "choose_use", choice: "task" },
        { type: "place_marker", marker: "alternative" },
        { type: "change_first_answer" },
      ],
    });
    if (freshCorrected.status !== "ok") throw new Error("Expected fresh correction to succeed.");
    expect(freshCorrected.observation?.firstResponse).toContain("LEFT BEHIND: Meet Maya");
    expect(freshCorrected.observation?.correctedFrom).toBe("alternative");
    expect(existsSync(getActivityStore().observationsPath)).toBe(false);

    expect(await loadOpportunityCostRepair(session.id, opportunityNode.id)).toMatchObject({
      fresh: true,
      evidence: [],
      initialState: { marker: null, stage: "choose" },
    });
  });

  it("leaves unrelated lessons on their existing route and never writes activity evidence for them", async () => {
    const session = await createSession();
    const store = getSessionStore();
    await store.setPhase(session.id, "learn");
    await store.appendEvent(session.id, "scope.accepted", { scope });
    await store.appendEvent(session.id, "path.updated", {
      path: pathFor(session.id),
      reason: "Momentum path.",
    });
    await store.appendEvent(session.id, "lesson.package", { nodeId: node.id, lesson });

    expect(await loadOpportunityCostRepair(session.id, node.id)).toBeNull();
    const rejected = await recordOpportunityCostAction({
      sessionId: session.id,
      nodeId: node.id,
      action: { type: "choose_use", choice: "task" },
    });
    expect(rejected).toEqual({
      status: "error",
      message:
        "This lesson does not use the opportunity-cost activity. Lesson checks are unchanged.",
    });
    expect(existsSync(getActivityStore().observationsPath)).toBe(false);
  });

  it("reports the exact failure copy and logs verification failures without changing the lesson gate", async () => {
    const session = await opportunitySession();
    const eventsBefore = await getSessionStore().readEvents(session.id);

    const thrown = await loadOpportunityCostRepair(session.id, opportunityNode.id, {
      buildEnvelope: () => {
        throw new Error("Envelope builder unavailable.");
      },
    });
    expect(thrown).toEqual({
      status: "failed",
      activityId: "act_opportunity_cost_slice",
      copy: ARTIFACT_FAILURE_COPY,
    });

    const invalid = await recordOpportunityCostAction({
      sessionId: session.id,
      nodeId: opportunityNode.id,
      action: { type: "choose_use", choice: "task" },
      options: {
        buildEnvelope: ((entry) => {
          const built = buildOpportunityCostActivity(entry);
          return { ...built, branches: [] } as unknown as ReturnType<
            typeof buildOpportunityCostActivity
          >;
        }) as typeof buildOpportunityCostActivity,
      },
    });
    expect(invalid).toEqual({
      status: "error",
      message: ARTIFACT_FAILURE_COPY,
      failure: true,
    });

    const failureLines = (await readFile(getActivityStore().failuresPath, "utf8"))
      .trim()
      .split("\n")
      .map(
        (line) =>
          JSON.parse(line) as {
            sessionId: string;
            activityId: string;
            failures: string[];
          },
      );
    expect(failureLines).toHaveLength(2);
    expect(failureLines[0]).toMatchObject({
      sessionId: session.id,
      activityId: "act_opportunity_cost_slice",
    });
    expect(failureLines[0]?.failures[0]).toContain("Envelope builder unavailable");
    expect(failureLines[1]).toMatchObject({
      sessionId: session.id,
      activityId: "act_opportunity_cost_slice",
    });
    expect(failureLines[1]?.failures.length).toBeGreaterThan(0);
    expect(await getSessionStore().readEvents(session.id)).toEqual(eventsBefore);
    expect(existsSync(getActivityStore().observationsPath)).toBe(false);
  });
});

describe("ActivityStore persistence edge cases", () => {
  it("appends failures, is idempotent by observation id, and reports corrupt logs", async () => {
    const store = new ActivityStore(root);
    await store.appendFailure({
      at: now,
      sessionId: "ses_a",
      activityId: "act_a",
      failures: ["first failure"],
    });
    await store.appendFailure({
      at: now,
      sessionId: "ses_a",
      activityId: "act_b",
      failures: ["second failure"],
    });
    const failures = (await readFile(store.failuresPath, "utf8")).trim().split("\n").map((line) => JSON.parse(line));
    expect(failures).toHaveLength(2);
    expect(failures[0].failures).toEqual(["first failure"]);
    expect(failures[1].failures).toEqual(["second failure"]);

    const record = activityObservation({ id: "eva_store", sessionId: "ses_a" });
    expect(await store.appendObservation(record)).toEqual(record);
    expect(await store.appendObservation({ ...record, topic: "changed" })).toEqual(record);
    expect(await store.readObservations()).toHaveLength(1);

    await writeFile(store.observationsPath, '{"broken":true}\n', "utf8");
    await expect(store.readObservations()).rejects.toThrow(/Corrupt activity evidence/);
  });
});
