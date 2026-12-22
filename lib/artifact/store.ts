import "server-only";

import { readFile, rm } from "node:fs/promises";
import path from "node:path";

import { z } from "zod";

import { FORGE_VERSION, type ForgeOutcome } from "@/lib/artifact/forge";
import {
  ExplainModuleSchema,
  type ExplainModule,
} from "@/lib/artifact/explain-spec";
import {
  GameBriefSchema,
  GameModuleSchema,
} from "@/lib/artifact/game-spec";
import { InstrumentBriefSchema } from "@/lib/artifact/spec";
import { atomicWrite, ensureDir, isMissing } from "@/lib/store/files";

const KEY_PATTERN = /^[a-f0-9]{64}$/;
const HASH_PATTERN = /^[a-f0-9]{64}$/;

const VerificationSummarySchema = z.object({
  ok: z.boolean(),
  failures: z.array(z.string()),
  warnings: z.array(z.string()),
  runMs: z.number(),
  networkRequests: z.array(z.string()),
  consoleErrors: z.array(z.string()),
});

const StoredAttemptSchema = z.object({
  index: z.number().int().positive(),
  outcome: z.enum(["verified", "failed", "rejected"]),
  failures: z.array(z.string()),
  runMs: z.number(),
});

const StoredBaseSchema = z.object({
  forge: z.string(),
  key: z.string().regex(KEY_PATTERN),
  status: z.enum(["verified", "failed"]),
  htmlHash: z.string().regex(HASH_PATTERN).nullable(),
  model: z.string(),
  promptVersion: z.string(),
  attempts: z.array(StoredAttemptSchema),
  verification: VerificationSummarySchema.nullable(),
  failure: z.array(z.string()).default([]),
  createdAt: z.iso.datetime(),
});

const StoredExplainSpecSchema = StoredBaseSchema.extend({
  kind: z.literal("explain"),
  brief: InstrumentBriefSchema,
  module: ExplainModuleSchema.nullable().default(null),
});

const StoredGameSpecSchema = StoredBaseSchema.extend({
  kind: z.literal("game"),
  brief: GameBriefSchema,
  module: GameModuleSchema.nullable(),
  blind: z.boolean().default(false),
});

const StoredSpecSchema = z.discriminatedUnion("kind", [
  StoredExplainSpecSchema,
  StoredGameSpecSchema,
]);

export function assertArtifactKey(key: string): string {
  if (!KEY_PATTERN.test(key)) throw new Error("Invalid artifact key.");
  return key;
}

export function artifactDir(root: string, key: string): string {
  return path.join(root, "artifacts", assertArtifactKey(key));
}

/** Read a cached forge, if both the metadata and (for verified) the document are intact. */
export async function readStoredArtifact(
  root: string,
  key: string,
): Promise<ForgeOutcome | null> {
  const dir = artifactDir(root, key);
  try {
    const spec = StoredSpecSchema.parse(
      JSON.parse(await readFile(path.join(dir, "spec.json"), "utf8")),
    );
    if (spec.forge !== FORGE_VERSION || spec.key !== key) return null;

    let html: string | null = null;
    if (spec.status === "verified") {
      html = await readFile(path.join(dir, "artifact.html"), "utf8");
    }

    if (spec.kind === "explain") {
      return {
        kind: "explain",
        key: spec.key,
        status: spec.status,
        html,
        htmlHash: spec.htmlHash,
        brief: spec.brief,
        model: spec.model,
        promptVersion: spec.promptVersion,
        attempts: spec.attempts,
        verification: spec.verification,
        failure: spec.failure,
        createdAt: spec.createdAt,
        module: spec.module as ExplainModule | null,
      };
    }

    return {
      kind: "game",
      key: spec.key,
      status: spec.status,
      html,
      htmlHash: spec.htmlHash,
      brief: spec.brief,
      model: spec.model,
      promptVersion: spec.promptVersion,
      attempts: spec.attempts,
      verification: spec.verification,
      failure: spec.failure,
      createdAt: spec.createdAt,
      module: spec.module,
      blind: spec.blind,
    };
  } catch {
    return null;
  }
}

export async function writeStoredArtifact(root: string, outcome: ForgeOutcome): Promise<void> {
  const dir = artifactDir(root, outcome.key);
  await ensureDir(dir);
  const spec =
    outcome.kind === "explain"
      ? {
          forge: FORGE_VERSION,
          kind: outcome.kind,
          key: outcome.key,
          status: outcome.status,
          htmlHash: outcome.htmlHash,
          brief: outcome.brief,
          model: outcome.model,
          promptVersion: outcome.promptVersion,
          attempts: outcome.attempts,
          verification: outcome.verification,
          failure: outcome.failure,
          createdAt: outcome.createdAt,
          module: outcome.module,
        }
      : {
          forge: FORGE_VERSION,
          kind: outcome.kind,
          key: outcome.key,
          status: outcome.status,
          htmlHash: outcome.htmlHash,
          brief: outcome.brief,
          model: outcome.model,
          promptVersion: outcome.promptVersion,
          attempts: outcome.attempts,
          verification: outcome.verification,
          failure: outcome.failure,
          createdAt: outcome.createdAt,
          module: outcome.module,
          blind: outcome.blind,
        };

  const htmlPath = path.join(dir, "artifact.html");
  if (outcome.status === "verified" && outcome.html !== null) {
    await atomicWrite(htmlPath, outcome.html);
  } else {
    await rm(htmlPath, { force: true });
  }
  await atomicWrite(path.join(dir, "spec.json"), `${JSON.stringify(spec, null, 2)}\n`);
}

/** Path used by the artifact viewer route; the caller serves the file read-only. */
export function storedArtifactHtmlPath(root: string, key: string): string {
  return path.join(artifactDir(root, key), "artifact.html");
}

/** Only a verified document is served; failed forges never expose stale HTML. */
export async function readStoredArtifactHtml(root: string, key: string): Promise<string | null> {
  try {
    const outcome = await readStoredArtifact(root, key);
    if (!outcome || outcome.status !== "verified" || outcome.html === null) return null;
    return outcome.html;
  } catch (error) {
    if (isMissing(error)) return null;
    throw error;
  }
}
