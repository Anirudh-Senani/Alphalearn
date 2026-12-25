import { describe, expect, it } from "vitest";

import {
  attachPatternReviews,
  buildActivityObservation,
  correctObservation,
  deriveActivityPreferences,
  deriveRepeatedPatterns,
  prunePatternReviews,
  recommendActivity,
  selectAttentionMove,
  type NewObservationInput,
} from "@/lib/activity/derive";
import {
  ActivityObservationSchema,
  defaultActivityPreferences,
  type ActivityObservation,
  type RepeatedPatternHypothesis,
} from "@/lib/activity/schemas";

const now = "2026-12-20T10:00:00.000Z";

function observationInput(
  overrides: Partial<NewObservationInput> & { id: string; sessionId: string; context?: ActivityObservation["context"] },
): NewObservationInput {
  return {
    activityId: "act_test_activity",
    adapterId: "response_check",
    context: overrides.context ?? "lesson",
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
  };
}

function observation(
  overrides: Partial<NewObservationInput> & { id: string; sessionId: string; context?: ActivityObservation["context"] },
): ActivityObservation {
  return buildActivityObservation(observationInput(overrides));
}

describe("repeated reasoning pattern derivation", () => {
  it("waits for three independent traces across two sessions and two contexts", () => {
    const tooFew = [
      observation({ id: "eva_a", sessionId: "ses_a", context: "lesson" }),
      observation({ id: "eva_b", sessionId: "ses_a", context: "lesson" }),
      observation({ id: "eva_c", sessionId: "ses_b", context: "lesson" }),
    ];
    expect(deriveRepeatedPatterns(tooFew, now)).toEqual([]);

    const oneSession = [
      observation({ id: "eva_a", sessionId: "ses_a", context: "lesson" }),
      observation({ id: "eva_b", sessionId: "ses_a", context: "diagnostic" }),
      observation({ id: "eva_c", sessionId: "ses_a", context: "quest" }),
    ];
    expect(deriveRepeatedPatterns(oneSession, now)).toEqual([]);

    const oneContext = [
      observation({ id: "eva_a", sessionId: "ses_a", context: "lesson" }),
      observation({ id: "eva_b", sessionId: "ses_b", context: "lesson" }),
      observation({ id: "eva_c", sessionId: "ses_c", context: "lesson" }),
    ];
    expect(deriveRepeatedPatterns(oneContext, now)).toEqual([]);

    const enough = [
      observation({ id: "eva_a", sessionId: "ses_a", context: "lesson" }),
      observation({ id: "eva_b", sessionId: "ses_b", context: "diagnostic" }),
      observation({ id: "eva_c", sessionId: "ses_b", context: "lesson" }),
    ];
    const patterns = deriveRepeatedPatterns(enough, now);
    expect(patterns).toHaveLength(1);
    expect(patterns[0]).toMatchObject({
      kind: "repeated_reasoning_pattern",
      patternKey: "response:cpt_momentum:interpret",
      review: "unreviewed",
      threshold: "3 independent traces across 2 sessions and 2 contexts",
      traceIds: ["eva_a", "eva_b", "eva_c"],
      sessionIds: ["ses_a", "ses_b"],
      contexts: ["diagnostic", "lesson"],
      conceptIds: ["cpt_momentum"],
      derivedAt: now,
    });
    expect(patterns[0]!.id).toMatch(/^arp_[a-z0-9]+$/);
    expect(patterns[0]!.confidence).toBeLessThanOrEqual(0.62);
  });

  it("excludes skipped, unanswered, playing and non-evidence traces", () => {
    const base = [
      observation({ id: "eva_a", sessionId: "ses_a", context: "lesson" }),
      observation({ id: "eva_b", sessionId: "ses_b", context: "diagnostic" }),
    ];
    for (const outcome of ["skipped", "unknown", "playing", "unanswered"]) {
      const traces = [
        ...base,
        observation({
          id: "eva_c",
          sessionId: "ses_c",
          context: "quest",
          trace: { action: "Waited", consequence: "No outcome yet.", outcome },
        }),
      ];
      expect(deriveRepeatedPatterns(traces, now), outcome).toEqual([]);
    }

    for (const channel of [
      { channel: "concept_trace" as const, interpretation: "skip_not_evidence" as const },
      { channel: "concept_trace" as const, interpretation: "unknown" as const },
      { channel: "engagement" as const, interpretation: "unknown" as const },
    ]) {
      const traces = [
        ...base,
        observation({
          id: "eva_c",
          sessionId: "ses_c",
          context: "quest",
          channels: [{ ...channel, summary: "Not evidence." }],
        }),
      ];
      expect(deriveRepeatedPatterns(traces, now), channel.channel).toEqual([]);
    }
  });

  it("does not count the same observation id twice and ignores unrelated pattern keys", () => {
    const duplicate = [
      observation({ id: "eva_a", sessionId: "ses_a", context: "lesson" }),
      observation({ id: "eva_a", sessionId: "ses_b", context: "diagnostic" }),
      observation({ id: "eva_a", sessionId: "ses_c", context: "quest" }),
    ];
    expect(deriveRepeatedPatterns(duplicate, now)).toEqual([]);

    const unrelated = [
      observation({ id: "eva_a", sessionId: "ses_a", context: "lesson" }),
      observation({ id: "eva_b", sessionId: "ses_b", context: "diagnostic" }),
      observation({
        id: "eva_c",
        sessionId: "ses_c",
        context: "quest",
        patternKey: "response:cpt_other:interpret",
        conceptIds: ["cpt_other"],
      }),
    ];
    expect(deriveRepeatedPatterns(unrelated, now)).toEqual([]);
  });
});

describe("explicit preferences and pattern reviews", () => {
  const preferenceChannel = {
    channel: "preference" as const,
    interpretation: "explicit" as const,
    summary: "Learner chose a presentation format.",
  };

  it("derives preferences only from explicit preference channels", () => {
    const observations = [
      observation({
        id: "eva_a",
        sessionId: "ses_a",
        context: "orientation",
        preference: { key: "presentation", value: "visual" },
        channels: [preferenceChannel],
      }),
      observation({
        id: "eva_b",
        sessionId: "ses_b",
        context: "lesson",
        preference: { key: "presentation", value: "visual" },
        channels: [preferenceChannel],
      }),
      observation({
        id: "eva_c",
        sessionId: "ses_c",
        context: "lesson",
        preference: { key: "pace", value: "fast" },
        channels: [
          {
            channel: "preference",
            interpretation: "tentative",
            summary: "Only an inferred pace preference.",
          },
        ],
      }),
      observation({
        id: "eva_d",
        sessionId: "ses_d",
        context: "lesson",
        preference: { key: "explanation", value: "short" },
        channels: [
          {
            channel: "engagement",
            interpretation: "tentative",
            summary: "Clicks alone are not a preference.",
          },
        ],
      }),
    ];
    const preferences = deriveActivityPreferences(observations);
    expect(preferences).toEqual([
      {
        key: "presentation",
        value: "visual",
        source: "repeated_choice",
        choiceCount: 2,
        lastChosenAt: now,
        traceIds: ["eva_a", "eva_b"],
      },
    ]);
  });

  it("marks a single explicit choice separately from a repeated choice", () => {
    const preferences = deriveActivityPreferences([
      observation({
        id: "eva_a",
        sessionId: "ses_a",
        context: "orientation",
        preference: { key: "presentation", value: "text" },
        channels: [preferenceChannel],
      }),
    ]);
    expect(preferences[0]).toMatchObject({
      key: "presentation",
      value: "text",
      source: "explicit_choice",
      choiceCount: 1,
    });
  });

  it("attaches reviews and prunes reviews whose pattern falls below threshold", () => {
    const traces = [
      observation({ id: "eva_a", sessionId: "ses_a", context: "lesson" }),
      observation({ id: "eva_b", sessionId: "ses_b", context: "diagnostic" }),
      observation({ id: "eva_c", sessionId: "ses_c", context: "quest" }),
    ];
    const [pattern] = deriveRepeatedPatterns(traces, now);
    const preferences = {
      ...defaultActivityPreferences(),
      patternReviews: [
        { patternId: pattern!.id, review: "confirmed" as const, note: "Fits my pattern.", reviewedAt: now },
        { patternId: "arp_stale0000000000", review: "dismissed" as const, reviewedAt: now },
      ],
    };
    const attached = attachPatternReviews([pattern!], preferences);
    expect(attached[0]).toMatchObject({ review: "confirmed", reviewNote: "Fits my pattern." });

    const pruned = prunePatternReviews([pattern!], preferences);
    expect(pruned.patternReviews.map((entry) => entry.patternId)).toEqual([pattern!.id]);

    const withoutPattern = prunePatternReviews([], preferences);
    expect(withoutPattern.patternReviews).toEqual([]);
  });
});

describe("recommendation and attention rules", () => {
  function confirmedPattern(
    overrides: Partial<RepeatedPatternHypothesis> = {},
  ): RepeatedPatternHypothesis {
    const traces = [
      observation({ id: "eva_a", sessionId: "ses_a", context: "lesson" }),
      observation({ id: "eva_b", sessionId: "ses_b", context: "diagnostic" }),
      observation({ id: "eva_c", sessionId: "ses_c", context: "quest" }),
    ];
    return { ...deriveRepeatedPatterns(traces, now)[0]!, review: "confirmed", ...overrides };
  }

  it("only applies confirmed patterns with current-topic relevance and evidence", () => {
    const pattern = confirmedPattern();
    const current = observation({
      id: "eva_now",
      sessionId: "ses_now",
      context: "lesson",
    });
    const applied = recommendActivity({
      topicConceptIds: ["cpt_momentum"],
      currentSessionId: "ses_now",
      hypotheses: [pattern],
      currentObservations: [current],
    });
    expect(applied.applied.map((entry) => entry.id)).toEqual([pattern.id]);
    expect(applied.optionalCues).toEqual([]);

    const wrongTopic = recommendActivity({
      topicConceptIds: ["cpt_other"],
      currentSessionId: "ses_now",
      hypotheses: [pattern],
      currentObservations: [current],
    });
    expect(wrongTopic.applied).toEqual([]);

    const noCurrentEvidence = recommendActivity({
      topicConceptIds: ["cpt_momentum"],
      currentSessionId: "ses_now",
      hypotheses: [pattern],
      currentObservations: [],
    });
    expect(noCurrentEvidence.applied).toEqual([]);
    expect(noCurrentEvidence.optionalCues).toEqual([]);

    const differentPatternKey = recommendActivity({
      topicConceptIds: ["cpt_momentum"],
      currentSessionId: "ses_now",
      hypotheses: [pattern],
      currentObservations: [
        observation({
          id: "eva_now",
          sessionId: "ses_now",
          context: "lesson",
          patternKey: "response:cpt_momentum:compute",
        }),
      ],
    });
    expect(differentPatternKey.applied).toEqual([]);
  });

  it("keeps unreviewed and corrected patterns as optional cues and ignores dismissed ones", () => {
    const base = confirmedPattern();
    const current = observation({ id: "eva_now", sessionId: "ses_now", context: "lesson" });
    const unreviewed = recommendActivity({
      topicConceptIds: ["cpt_momentum"],
      currentSessionId: "ses_now",
      hypotheses: [{ ...base, review: "unreviewed" }],
      currentObservations: [current],
    });
    expect(unreviewed.applied).toEqual([]);
    expect(unreviewed.optionalCues).toHaveLength(1);

    const corrected = recommendActivity({
      topicConceptIds: ["cpt_momentum"],
      currentSessionId: "ses_now",
      hypotheses: [{ ...base, review: "corrected" }],
      currentObservations: [current],
    });
    expect(corrected.applied).toEqual([]);
    expect(corrected.optionalCues).toHaveLength(1);

    const dismissed = recommendActivity({
      topicConceptIds: ["cpt_momentum"],
      currentSessionId: "ses_now",
      hypotheses: [{ ...base, review: "dismissed" }],
      currentObservations: [current],
    });
    expect(dismissed.applied).toEqual([]);
    expect(dismissed.optionalCues).toEqual([]);
  });

  it("selects attention by evidence without escalating or reusing a recent invitation family", () => {
    expect(selectAttentionMove().kind).toBe("continue");
    expect(selectAttentionMove({ engagement: "unknown" }).kind).toBe("continue");
    expect(selectAttentionMove({ engagement: "strong" }).kind).toBe("quiet_bridge");
    expect(selectAttentionMove({ engagement: "unclear" }).kind).toBe("light_steering_choice");

    expect(selectAttentionMove({ engagement: "low" }).kind).toBe("ask_cause");
    expect(selectAttentionMove({ engagement: "low", causes: ["confused by notation"] }).kind).toBe(
      "repair",
    );
    expect(selectAttentionMove({ engagement: "low", causes: ["visual format"] }).kind).toBe(
      "format_switch",
    );
    expect(selectAttentionMove({ engagement: "low", causes: ["tired"] }).kind).toBe("pause");

    const candidate = {
      family: "concept_preview",
      invitation: "See one concrete case first",
      payoff: "Connect the rule to a familiar choice.",
    };
    const invitation = selectAttentionMove({
      engagement: "low",
      causes: ["unfamiliar example"],
      candidateInvitations: [candidate],
    });
    expect(invitation).toMatchObject({
      kind: "purposeful_invitation",
      family: "concept_preview",
    });

    const recent = selectAttentionMove({
      engagement: "low",
      causes: ["unfamiliar example"],
      recentInvitationFamilies: ["concept_preview"],
      candidateInvitations: [candidate],
    });
    expect(recent.kind).toBe("continue");
  });
});

describe("observation correction", () => {
  it("preserves the first response and keeps inferred intent tentative after correction", () => {
    const original = observation({
      id: "eva_a",
      sessionId: "ses_a",
      context: "orientation",
      firstResponse: "Chose velocity",
      channels: [
        {
          channel: "inferred_intent",
          interpretation: "supports",
          summary: "A guess about the learner's intent.",
        },
      ],
    });
    const corrected = correctObservation(original, {
      note: "I meant the direction, not speed.",
      at: now,
    });
    expect(corrected.firstResponse).toBe("Chose velocity");
    expect(corrected.correctedFrom).toBe("Chose the distractor");
    expect(corrected.learnerCorrection).toEqual({
      note: "I meant the direction, not speed.",
      at: now,
    });
    expect(corrected.channels[0]).toMatchObject({
      channel: "inferred_intent",
      interpretation: "tentative",
    });
    expect(corrected.channels[0]!.summary).toContain("Learner corrected");
    expect(ActivityObservationSchema.parse(corrected).id).toBe("eva_a");
  });
});
