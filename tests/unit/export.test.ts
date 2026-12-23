import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { writeStoredArtifact } from "@/lib/artifact/store";
import { GET } from "@/app/api/export/route";

const globals = globalThis as unknown as {
  __alphalearnStore?: unknown;
  __alphalearnLearner?: unknown;
  __alphalearnSettings?: unknown;
};

let root: string;
let previousDataDir: string | undefined;

beforeEach(async () => {
  root = await mkdtemp(path.join(tmpdir(), "alphalearn-export-"));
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

describe("data export", () => {
  it("includes verified and failed artifacts without provider secrets", async () => {
    await writeStoredArtifact(root, {
      kind: "explain",
      key: "a".repeat(64),
      status: "failed",
      html: null,
      htmlHash: null,
      brief: {
        concept: "Gradient descent",
        objective: "Show the update direction.",
        causalClaim: "The gradient sets the direction.",
        parameters: [{ name: "alpha", label: "Learning rate", min: 0.01, max: 1, step: 0.01 }],
        predictionQuestion: "Which way does a positive gradient move the parameter?",
        misconception: "The learning rate sets the direction.",
        successCriteria: ["The parameter decreases for a positive gradient."],
        probes: [{ param: "alpha", from: 0.1, to: 0.2, key: "delta", direction: "increases" }],
      },
      model: "local-test-model",
      promptVersion: "test",
      attempts: [{ index: 1, outcome: "failed", failures: ["probe failed"], runMs: 1 }],
      verification: null,
      failure: ["probe failed"],
      createdAt: "2026-12-23T00:00:00.000Z",
      module: null,
    });
    await mkdir(path.join(root, "knowledge"), { recursive: true });
    await writeFile(
      path.join(root, "knowledge", "concepts.jsonl"),
      '{"id":"cpt_gradient","label":"Gradient"}\n',
      "utf8",
    );

    const response = await GET();
    const payload = (await response.json()) as {
      format: string;
      artifacts: Array<{ key: string; status: string; failure: string[] }>;
      knowledge: { concepts?: unknown[] };
      settings: { provider?: Record<string, unknown> };
    };

    expect(response.status).toBe(200);
    expect(response.headers.get("content-disposition")).toContain("alphalearn-export.json");
    expect(payload.format).toBe("alphalearn-export");
    expect(payload.artifacts).toMatchObject([
      { key: "a".repeat(64), status: "failed", failure: ["probe failed"] },
    ]);
    expect(payload.knowledge.concepts).toEqual([{ id: "cpt_gradient", label: "Gradient" }]);
    expect(payload.settings.provider).not.toHaveProperty("apiKey");
  });
});
