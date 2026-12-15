import { appendFile, mkdir, readFile, readdir, rename, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";

import { newId, type IdPrefix } from "@/lib/domain/ids";
import {
  SessionEventSchema,
  SessionManifestSchema,
  SessionIdSchema,
  type SessionEvent,
  type SessionManifest,
  type SessionPhase,
} from "@/lib/domain/schemas";
import { withLock } from "@/lib/store/lock";

export interface SessionStoreOptions {
  /** Absolute data directory. Defaults to `ALPHALEARN_DATA_DIR` or `./data`. */
  root?: string;
  now?: () => Date;
  generateId?: (prefix: IdPrefix) => string;
}

export interface CreateSessionInput {
  title: string;
  topic: string;
  memoryPolicy?: { mode: "carry" | "fresh"; persistSession: boolean };
}

const SESSION_DIRS = ["sessions", "knowledge", "learner", "artifacts"] as const;

export function defaultDataDir(env: Record<string, string | undefined> = process.env): string {
  const configured = env.ALPHALEARN_DATA_DIR?.trim();
  return path.resolve(configured && configured.length > 0 ? configured : "./data");
}

/**
 * File-backed session persistence.
 *
 * Events are append-only and authoritative. `session.json` is a derived
 * snapshot that makes listing cheap; it is rewritten atomically after a change.
 */
export class SessionStore {
  readonly root: string;
  private readonly now: () => Date;
  private readonly generateId: (prefix: IdPrefix) => string;
  private readonly seqCache = new Map<string, number>();

  constructor(options: SessionStoreOptions = {}) {
    this.root = path.resolve(options.root ?? defaultDataDir());
    this.now = options.now ?? (() => new Date());
    this.generateId = options.generateId ?? newId;
  }

  private get sessionsDir() {
    return path.join(this.root, "sessions");
  }

  sessionDir(id: string) {
    return path.join(this.sessionsDir, SessionIdSchema.parse(id));
  }

  private manifestPath(id: string) {
    return path.join(this.sessionDir(id), "session.json");
  }

  private eventsPath(id: string) {
    return path.join(this.sessionDir(id), "events.jsonl");
  }

  reportPath(id: string) {
    return path.join(this.sessionDir(id), "report.md");
  }

  /** Create the data layout. Safe to call repeatedly. */
  async init(): Promise<void> {
    await mkdir(this.sessionsDir, { recursive: true });
    await Promise.all(
      SESSION_DIRS.filter((dir) => dir !== "sessions").map((dir) =>
        mkdir(path.join(this.root, dir), { recursive: true }),
      ),
    );
  }

  async createSession(input: CreateSessionInput): Promise<SessionManifest> {
    await this.init();
    const id = this.generateId("ses");
    const at = this.now().toISOString();
    const memoryPolicy = input.memoryPolicy ?? { mode: "carry" as const, persistSession: true };

    const manifest = SessionManifestSchema.parse({
      version: 1,
      id,
      title: input.title,
      topic: input.topic,
      phase: "scope",
      status: "active",
      createdAt: at,
      updatedAt: at,
      lastActivityAt: at,
      memoryPolicy,
    });

    await mkdir(this.sessionDir(id), { recursive: false });
    await this.appendEvent(id, "session.created", {
      title: manifest.title,
      topic: manifest.topic,
      memoryPolicy: manifest.memoryPolicy,
    });
    await this.writeManifest(manifest);
    return manifest;
  }

  async getSession(id: string): Promise<SessionManifest | null> {
    const target = this.manifestPath(id);
    try {
      const raw = await readFile(target, "utf8");
      return SessionManifestSchema.parse(JSON.parse(raw));
    } catch (error) {
      if (isNotFound(error)) return null;
      throw error;
    }
  }

  async listSessions(): Promise<SessionManifest[]> {
    let entries: string[];
    try {
      entries = await readdir(this.sessionsDir);
    } catch (error) {
      if (isNotFound(error)) return [];
      throw error;
    }

    const sessions: SessionManifest[] = [];
    for (const entry of entries) {
      if (!entry.startsWith("ses_")) continue;
      const manifest = await this.getSession(entry);
      if (manifest) sessions.push(manifest);
    }
    return sessions.sort((a, b) => b.lastActivityAt.localeCompare(a.lastActivityAt));
  }

  async readEvents(id: string): Promise<SessionEvent[]> {
    let raw: string;
    try {
      raw = await readFile(this.eventsPath(id), "utf8");
    } catch (error) {
      if (isNotFound(error)) return [];
      throw error;
    }

    const events: SessionEvent[] = [];
    for (const [index, line] of raw.split("\n").entries()) {
      if (line.trim() === "") continue;
      try {
        const parsed: unknown = JSON.parse(line);
        events.push(SessionEventSchema.parse(parsed));
      } catch (error) {
        throw new Error(`Corrupt event log at ${this.eventsPath(id)}:${index + 1}`, {
          cause: error,
        });
      }
    }
    return events;
  }

  /**
   * Append a validated event. The store owns `id`, `seq` and `at` so callers
   * cannot create gaps or duplicate sequence numbers.
   */
  async appendEvent<T extends SessionEvent["type"]>(
    sessionId: string,
    type: T,
    payload: Extract<SessionEvent, { type: T }>["payload"],
  ): Promise<Extract<SessionEvent, { type: T }>> {
    const id = SessionIdSchema.parse(sessionId);

    return withLock(this.sessionDir(id), async () => {
      const seq = await this.nextSeq(id);
      const event = SessionEventSchema.parse({
        version: 1,
        id: this.generateId("evt"),
        sessionId: id,
        seq,
        at: this.now().toISOString(),
        type,
        payload,
      }) as Extract<SessionEvent, { type: T }>;

      await mkdir(this.sessionDir(id), { recursive: true });
      await appendFile(this.eventsPath(id), `${JSON.stringify(event)}\n`, "utf8");
      this.seqCache.set(id, seq + 1);
      return event;
    });
  }

  /** Update the derived manifest snapshot atomically. */
  async updateSession(
    id: string,
    patch: Partial<Pick<SessionManifest, "title" | "goal" | "phase" | "status" | "stats">> & {
      touch?: boolean;
    },
  ): Promise<SessionManifest> {
    const sessionId = SessionIdSchema.parse(id);
    return withLock(sessionId, async () => {
      const current = await this.getSession(sessionId);
      if (!current) throw new Error(`Unknown session: ${sessionId}`);
      const stamp = this.now().toISOString();
      const next = SessionManifestSchema.parse({
        ...current,
        ...patch,
        id: current.id,
        createdAt: current.createdAt,
        updatedAt: stamp,
        lastActivityAt: patch.touch === false ? current.lastActivityAt : stamp,
      });
      await this.writeManifest(next);
      return next;
    });
  }

  async setPhase(id: string, phase: SessionPhase): Promise<SessionManifest> {
    return this.updateSession(id, { phase });
  }

  async writeReport(id: string, markdown: string): Promise<string> {
    const target = this.reportPath(id);
    await withLock(this.sessionDir(id), async () => {
      await mkdir(path.dirname(target), { recursive: true });
      await atomicWrite(target, markdown);
    });
    return target;
  }

  async readReport(id: string): Promise<string | null> {
    try {
      return await readFile(this.reportPath(id), "utf8");
    } catch (error) {
      if (isNotFound(error)) return null;
      throw error;
    }
  }

  async deleteSession(id: string): Promise<void> {
    const target = this.sessionDir(id);
    const sessionsRoot = path.resolve(this.sessionsDir);
    if (!path.resolve(target).startsWith(`${sessionsRoot}${path.sep}`)) {
      throw new Error("Refusing to delete outside the sessions directory");
    }
    this.seqCache.delete(id);
    await rm(target, { recursive: true, force: true });
  }

  private async writeManifest(manifest: SessionManifest) {
    await atomicWrite(this.manifestPath(manifest.id), `${JSON.stringify(manifest, null, 2)}\n`);
  }

  private async nextSeq(id: string): Promise<number> {
    const cached = this.seqCache.get(id);
    if (cached !== undefined) return cached;
    const events = await this.readEvents(id);
    const next = events.length === 0 ? 0 : Math.max(...events.map((e) => e.seq)) + 1;
    this.seqCache.set(id, next);
    return next;
  }
}

async function atomicWrite(target: string, contents: string): Promise<void> {
  const dir = path.dirname(target);
  const temporary = path.join(dir, `.${path.basename(target)}.${process.pid}.${Date.now()}.tmp`);
  await writeFile(temporary, contents, "utf8");
  await rename(temporary, target);
}

function isNotFound(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: string }).code === "ENOENT"
  );
}

export async function pathExists(target: string): Promise<boolean> {
  try {
    await stat(target);
    return true;
  } catch (error) {
    if (isNotFound(error)) return false;
    throw error;
  }
}
