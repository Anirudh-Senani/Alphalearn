import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { defaultDataDir, SessionStore } from "@/lib/store/session-store";

let root: string;
let counter = 0;

function makeStore(overrides: { now?: () => Date } = {}) {
  counter = 0;
  return new SessionStore({
    root,
    generateId: (prefix) => `${prefix}_t${++counter}`,
    now: overrides.now ?? (() => new Date("2026-12-15T10:00:00.000Z")),
  });
}

beforeEach(async () => {
  root = await mkdtemp(path.join(tmpdir(), "alphalearn-store-"));
});

afterEach(async () => {
  await rm(root, { recursive: true, force: true });
});

describe("SessionStore", () => {
  it("creates the data layout and the first event", async () => {
    const store = makeStore();
    const session = await store.createSession({
      title: "Momentum",
      topic: "gradient descent with momentum",
    });

    expect(session.phase).toBe("scope");
    expect(session.stats.attempts).toBe(0);
    expect(existsSync(path.join(root, "sessions", session.id, "session.json"))).toBe(true);
    expect(existsSync(path.join(root, "knowledge"))).toBe(true);
    expect(existsSync(path.join(root, "learner"))).toBe(true);

    const events = await store.readEvents(session.id);
    expect(events).toHaveLength(1);
    expect(events[0]?.type).toBe("session.created");
    expect(events[0]?.seq).toBe(0);
  });

  it("appends events with monotonically increasing sequence numbers", async () => {
    const store = makeStore();
    const session = await store.createSession({ title: "Momentum", topic: "momentum" });

    await store.appendEvent(session.id, "diagnostic.started", {
      blueprintId: "bp_1",
      budgetSeconds: 900,
      plannedItemCount: 20,
    });
    const third = await store.appendEvent(session.id, "diagnostic.completed", {
      reason: "finished",
      answeredCount: 18,
      unansweredCount: 2,
    });

    expect(third.seq).toBe(2);
    const events = await store.readEvents(session.id);
    expect(events.map((e) => e.seq)).toEqual([0, 1, 2]);
  });

  it("continues sequence numbers after a fresh process reads the log", async () => {
    const first = makeStore();
    const session = await first.createSession({ title: "Momentum", topic: "momentum" });
    await first.appendEvent(session.id, "session.resumed", { fromPhase: "scope" });

    const second = new SessionStore({
      root,
      generateId: (prefix) => `${prefix}_second`,
      now: () => new Date("2026-12-16T10:00:00.000Z"),
    });
    const next = await second.appendEvent(session.id, "session.archived", {});
    expect(next.seq).toBe(2);
  });

  it("rejects a payload that does not match its event type", async () => {
    const store = makeStore();
    const session = await store.createSession({ title: "Momentum", topic: "momentum" });
    await expect(
      // @ts-expect-error deliberately wrong payload
      store.appendEvent(session.id, "diagnostic.started", { blueprintId: "bp_1" }),
    ).rejects.toThrow();
  });

  it("lists sessions by most recent activity", async () => {
    let tick = 0;
    const store = new SessionStore({
      root,
      generateId: (prefix) => `${prefix}_${++counter}`,
      now: () => new Date(Date.UTC(2026, 11, 15, 10, tick++)),
    });
    const older = await store.createSession({ title: "Older", topic: "a" });
    const newer = await store.createSession({ title: "Newer", topic: "b" });
    await store.updateSession(older.id, { phase: "diagnostic" });

    const list = await store.listSessions();
    expect(list.map((s) => s.id)).toEqual([older.id, newer.id]);
  });

  it("updates the manifest and preserves creation metadata", async () => {
    let minute = 0;
    const store = new SessionStore({
      root,
      generateId: (prefix) => `${prefix}_${++counter}`,
      now: () => new Date(Date.UTC(2026, 11, 15, 10, minute++)),
    });
    const session = await store.createSession({ title: "Momentum", topic: "momentum" });
    const updated = await store.setPhase(session.id, "diagnostic");

    expect(updated.phase).toBe("diagnostic");
    expect(updated.createdAt).toBe(session.createdAt);
    expect(updated.updatedAt).not.toBe(session.updatedAt);
    const reloaded = await store.getSession(session.id);
    expect(reloaded?.phase).toBe("diagnostic");
  });

  it("does not touch lastActivityAt when a background update opts out", async () => {
    const store = makeStore();
    const session = await store.createSession({ title: "Momentum", topic: "momentum" });
    const updated = await store.updateSession(session.id, { title: "Renamed", touch: false });
    expect(updated.lastActivityAt).toBe(session.lastActivityAt);
    expect(updated.title).toBe("Renamed");
  });

  it("refuses path traversal in session ids", async () => {
    const store = makeStore();
    await expect(store.getSession("../settings")).rejects.toThrow();
    await expect(store.readEvents("ses_../x")).rejects.toThrow();
  });

  it("deletes a session directory only inside the sessions root", async () => {
    const store = makeStore();
    const session = await store.createSession({ title: "Momentum", topic: "momentum" });
    await store.deleteSession(session.id);
    expect(existsSync(path.join(root, "sessions", session.id))).toBe(false);
    expect(await store.getSession(session.id)).toBeNull();
  });

  it("clears the shared artifact cache without deleting sessions", async () => {
    const store = makeStore();
    const session = await store.createSession({ title: "Momentum", topic: "momentum" });
    const artifactPath = path.join(root, "artifacts", "a".repeat(64), "artifact.html");
    await mkdir(path.dirname(artifactPath), { recursive: true });
    await writeFile(artifactPath, "verified artifact", "utf8");

    await store.clearArtifacts();

    expect(existsSync(path.join(root, "artifacts"))).toBe(false);
    expect(await store.getSession(session.id)).not.toBeNull();
  });

  it("writes and reads a report atomically", async () => {
    const store = makeStore();
    const session = await store.createSession({ title: "Momentum", topic: "momentum" });
    const target = await store.writeReport(session.id, "# Report\n\nEvidence.\n");
    expect(path.basename(target)).toBe("report.md");
    expect(await store.readReport(session.id)).toBe("# Report\n\nEvidence.\n");
    expect(await readFile(target, "utf8")).toContain("Evidence.");
  });

  it("reports a corrupt event line with its location", async () => {
    const store = makeStore();
    const session = await store.createSession({ title: "Momentum", topic: "momentum" });
    await writeFile(
      path.join(root, "sessions", session.id, "events.jsonl"),
      '{"version":1}\nnot json\n',
      "utf8",
    );
    await expect(store.readEvents(session.id)).rejects.toThrow(/Corrupt event log/);
  });

  it("returns null for an unknown session", async () => {
    const store = makeStore();
    expect(await store.getSession("ses_missing")).toBeNull();
    expect(await store.listSessions()).toEqual([]);
  });
});

describe("defaultDataDir", () => {
  it("honours the environment override", () => {
    expect(defaultDataDir({ ALPHALEARN_DATA_DIR: "/tmp/alphalearn-test" })).toBe(
      "/tmp/alphalearn-test",
    );
  });

  it("falls back to ./data", () => {
    expect(defaultDataDir({})).toBe(path.resolve("./data"));
  });

  it("ignores blank overrides", () => {
    expect(defaultDataDir({ ALPHALEARN_DATA_DIR: "  " })).toBe(path.resolve("./data"));
  });
});
