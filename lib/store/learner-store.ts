import { mkdir, readFile, readdir, rm, stat } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";

import {
  LearnerBeliefRecordSchema,
  LearnerPatternSchema,
  LearnerPreferencesSchema,
  AdvancedHypothesisSchema,
  defaultPreferences,
  type AdvancedAnalysisFile,
  type LearnerBeliefRecord,
  type LearnerPattern,
  type LearnerPreferences,
} from "@/lib/memory/schemas";
import { atomicWrite, ensureDir, isMissing } from "@/lib/store/files";

const AdvancedHypothesisListSchema = z.array(AdvancedHypothesisSchema);

/**
 * File-backed learner memory.
 *
 * Layout under `<dataDir>/learner/`:
 * - beliefs.jsonl — deduplicated belief snapshots from carry sessions
 * - patterns.jsonl — thresholded, labelled automatic patterns
 * - preferences.json — dismissed patterns and advanced-analysis thresholds
 * - advanced/<id>.md — evidence-cited hypotheses the learner asked to generate
 */
export class LearnerStore {
  constructor(private readonly root: string) {}

  get dir(): string {
    return path.join(this.root, "learner");
  }

  get beliefsPath(): string {
    return path.join(this.dir, "beliefs.jsonl");
  }

  get patternsPath(): string {
    return path.join(this.dir, "patterns.jsonl");
  }

  get preferencesPath(): string {
    return path.join(this.dir, "preferences.json");
  }

  get advancedDir(): string {
    return path.join(this.dir, "advanced");
  }

  async init(): Promise<void> {
    await ensureDir(this.dir);
    await ensureDir(this.advancedDir);
  }

  async readPreferences(): Promise<LearnerPreferences> {
    try {
      const raw = await readFile(this.preferencesPath, "utf8");
      return LearnerPreferencesSchema.parse(JSON.parse(raw));
    } catch (error) {
      if (isMissing(error)) return defaultPreferences();
      throw error;
    }
  }

  async writePreferences(preferences: LearnerPreferences): Promise<void> {
    await this.init();
    await atomicWrite(this.preferencesPath, `${JSON.stringify(preferences, null, 2)}\n`);
  }

  async readBeliefs(): Promise<LearnerBeliefRecord[]> {
    return readJsonl(this.beliefsPath, (value) => LearnerBeliefRecordSchema.parse(value));
  }

  async writeBeliefs(records: LearnerBeliefRecord[]): Promise<void> {
    await this.init();
    await atomicWrite(this.beliefsPath, toJsonl(records));
  }

  async readPatterns(): Promise<LearnerPattern[]> {
    return readJsonl(this.patternsPath, (value) => LearnerPatternSchema.parse(value));
  }

  async writePatterns(patterns: LearnerPattern[]): Promise<void> {
    await this.init();
    await atomicWrite(this.patternsPath, toJsonl(patterns));
  }

  async listAdvanced(): Promise<AdvancedAnalysisFile[]> {
    let names: string[];
    try {
      names = await readdir(this.advancedDir);
    } catch (error) {
      if (isMissing(error)) return [];
      throw error;
    }
    const files: AdvancedAnalysisFile[] = [];
    for (const name of names.filter((entry) => entry.endsWith(".md")).sort().reverse()) {
      const target = path.join(this.advancedDir, name);
      const [markdown, info] = await Promise.all([readFile(target, "utf8"), stat(target)]);
      let hypotheses: AdvancedAnalysisFile["hypotheses"];
      try {
        const raw = JSON.parse(await readFile(target.replace(/\.md$/, ".json"), "utf8")) as unknown;
        const parsed = AdvancedHypothesisListSchema.safeParse(raw);
        if (parsed.success) hypotheses = parsed.data;
      } catch (error) {
        if (!isMissing(error)) throw error;
      }
      files.push({
        id: name.replace(/\.md$/, ""),
        markdown,
        createdAt: info.mtime.toISOString(),
        ...(hypotheses ? { hypotheses } : {}),
      });
    }
    return files;
  }

  async writeAdvanced(
    id: string,
    markdown: string,
    hypotheses: AdvancedAnalysisFile["hypotheses"] = [],
  ): Promise<void> {
    await this.init();
    const safe = id.replace(/[^a-zA-Z0-9_-]/g, "_");
    await atomicWrite(path.join(this.advancedDir, `${safe}.md`), markdown);
    await atomicWrite(
      path.join(this.advancedDir, `${safe}.json`),
      `${JSON.stringify(AdvancedHypothesisListSchema.parse(hypotheses), null, 2)}\n`,
    );
  }

  /** Remove all learner memory files. Session records stay untouched. */
  async reset(): Promise<void> {
    await rm(this.dir, { recursive: true, force: true });
  }

  /** Create the directory shape without overwriting anything. */
  async ensureLayout(): Promise<void> {
    await mkdir(this.dir, { recursive: true });
    await mkdir(this.advancedDir, { recursive: true });
  }
}

async function readJsonl<T>(target: string, parse: (value: unknown) => T): Promise<T[]> {
  let raw: string;
  try {
    raw = await readFile(target, "utf8");
  } catch (error) {
    if (isMissing(error)) return [];
    throw error;
  }
  const records: T[] = [];
  for (const [index, line] of raw.split("\n").entries()) {
    if (line.trim() === "") continue;
    try {
      records.push(parse(JSON.parse(line)));
    } catch (error) {
      throw new Error(`Corrupt learner file at ${target}:${index + 1}`, { cause: error });
    }
  }
  return records;
}

function toJsonl(records: unknown[]): string {
  if (records.length === 0) return "";
  return `${records.map((record) => JSON.stringify(record)).join("\n")}\n`;
}
