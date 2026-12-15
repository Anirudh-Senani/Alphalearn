import { readFile, rm } from "node:fs/promises";
import path from "node:path";

import { atomicWrite, ensureDir, isMissing } from "@/lib/store/files";
import { withLock } from "@/lib/store/lock";
import {
  DEFAULT_SETTINGS,
  SettingsSchema,
  SETTINGS_VERSION,
  type Settings,
} from "@/lib/settings/schema";

/** Reads and writes `settings.json` in the data directory. Secrets never live here. */
export class SettingsStore {
  readonly root: string;
  private readonly now: () => Date;

  constructor(options: { root: string; now?: () => Date }) {
    this.root = path.resolve(options.root);
    this.now = options.now ?? (() => new Date());
  }

  get filePath(): string {
    return path.join(this.root, "settings.json");
  }

  async read(): Promise<Settings> {
    try {
      const raw = await readFile(this.filePath, "utf8");
      return SettingsSchema.parse(JSON.parse(raw));
    } catch (error) {
      if (isMissing(error)) return structuredClone(DEFAULT_SETTINGS);
      throw error;
    }
  }

  async write(settings: Settings): Promise<Settings> {
    return withLock(this.filePath, async () => {
      const next = SettingsSchema.parse({
        ...settings,
        version: SETTINGS_VERSION,
        updatedAt: this.now().toISOString(),
      });
      await ensureDir(this.root);
      await atomicWrite(this.filePath, `${JSON.stringify(next, null, 2)}\n`);
      return next;
    });
  }

  async update(patch: Partial<Settings>): Promise<Settings> {
    const current = await this.read();
    return this.write({ ...current, ...patch });
  }

  async reset(): Promise<Settings> {
    await rm(this.filePath, { force: true });
    return structuredClone(DEFAULT_SETTINGS);
  }
}
