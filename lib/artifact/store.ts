import "server-only";

import { readFile } from "node:fs/promises";
import path from "node:path";

import { z } from "zod";

import { FORGE_VERSION, type ForgeOutcome } from "@/lib/artifact/forge";
import { InstrumentBriefSchema } from "@/lib/artifact/spec";
import { atomicWrite, ensureDir, isMissing } from "@/lib/store/files";

const KEY_PATTERN = /^[a-f0-9]{64}$/;

const VerificationSummarySchema = z.object({
  ok: z.boolean(),
  failures: z.array(z.string()),
  warnings: z.array(z.string()),
  runMs: z.number(),
  networkRequests: z.array(z.string()),
  consoleErrors: z.array(z.string()),
});

const StoredSpecSchema = z.object({
  forge: z.string(),
  key: z.string().regex(KEY_PATTERN),
  status: z.enum(["verified", "fallback"]),
  htmlHash: z.string().regex(/^[a-f0-9]{64}$/),
  brief: InstrumentBriefSchema,
  model: z.string(),
  promptVersion: z.string(),
  attempts: z.array(
    z.object({
      index: z.number().int().positive(),
      outcome: z.enum(["verified", "failed", "rejected"]),
      failures: z.array(z.string()),
      runMs: z.number(),
    }),
  ),
  verification: VerificationSummarySchema.nullable(),
  createdAt: z.iso.datetime(),
});

export function assertArtifactKey(key: string): string {
  if (!KEY_PATTERN.test(key)) throw new Error("Invalid artifact key.");
  return key;
}

export function artifactDir(root: string, key: string): string {
  return path.join(root, "artifacts", assertArtifactKey(key));
}

/** Read a cached forge, if both the metadata and the document are intact. */
export async function readStoredArtifact(
  root: string,
  key: string,
): Promise<ForgeOutcome | null> {
  const dir = artifactDir(root, key);
  try {
    const spec = StoredSpecSchema.parse(
      JSON.parse(await readFile(path.join(dir, "spec.json"), "utf8")),
    );
    const html = await readFile(path.join(dir, "artifact.html"), "utf8");
    if (spec.forge !== FORGE_VERSION) return null;
    return {
      key: spec.key,
      status: spec.status,
      html,
      htmlHash: spec.htmlHash,
      brief: spec.brief,
      model: spec.model,
      promptVersion: spec.promptVersion,
      attempts: spec.attempts,
      verification: spec.verification,
      createdAt: spec.createdAt,
    };
  } catch (error) {
    if (isMissing(error)) return null;
    return null;
  }
}

export async function writeStoredArtifact(root: string, outcome: ForgeOutcome): Promise<void> {
  const dir = artifactDir(root, outcome.key);
  await ensureDir(dir);
  const spec = {
    forge: FORGE_VERSION,
    key: outcome.key,
    status: outcome.status,
    htmlHash: outcome.htmlHash,
    brief: outcome.brief,
    model: outcome.model,
    promptVersion: outcome.promptVersion,
    attempts: outcome.attempts,
    verification: outcome.verification,
    createdAt: outcome.createdAt,
  };
  await atomicWrite(path.join(dir, "artifact.html"), outcome.html);
  await atomicWrite(path.join(dir, "spec.json"), `${JSON.stringify(spec, null, 2)}\n`);
}

/** Path used by the artifact viewer route; the caller serves the file read-only. */
export function storedArtifactHtmlPath(root: string, key: string): string {
  return path.join(artifactDir(root, key), "artifact.html");
}

export async function readStoredArtifactHtml(root: string, key: string): Promise<string | null> {
  try {
    return await readFile(storedArtifactHtmlPath(root, key), "utf8");
  } catch (error) {
    if (isMissing(error)) return null;
    throw error;
  }
}
