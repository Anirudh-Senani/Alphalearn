import { mkdtemp, readFile, rm, stat, writeFile, mkdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import {
  FileSecretStore,
  KeychainSecretStore,
  maskSecret,
  SecretStorageError,
  type CommandRunner,
} from "@/lib/settings/secrets";
import { buildGateway, providerOverview } from "@/lib/settings/service";
import { SettingsStore } from "@/lib/settings/store";
import { DEFAULT_SETTINGS } from "@/lib/settings/schema";

let root: string;

beforeEach(async () => {
  root = await mkdtemp(path.join(tmpdir(), "alphalearn-settings-"));
});

afterEach(async () => {
  await rm(root, { recursive: true, force: true });
});

describe("SettingsStore", () => {
  it("returns defaults when no settings file exists", async () => {
    const store = new SettingsStore({ root });
    const settings = await store.read();
    expect(settings).toEqual(DEFAULT_SETTINGS);
    expect(settings.provider.baseUrl).toBe("https://api.openai.com/v1");
  });

  it("round-trips settings with a timestamp", async () => {
    const store = new SettingsStore({ root, now: () => new Date("2026-12-15T10:00:00.000Z") });
    await store.write({
      ...DEFAULT_SETTINGS,
      provider: { baseUrl: "https://example.test/v1", authoringModel: "m1", visionModel: "" },
      budgets: { dailyUsd: 2 },
    });

    const raw = await readFile(path.join(root, "settings.json"), "utf8");
    expect(raw).not.toContain("apiKey");
    const reloaded = await new SettingsStore({ root }).read();
    expect(reloaded.provider.authoringModel).toBe("m1");
    expect(reloaded.budgets.dailyUsd).toBe(2);
    expect(reloaded.updatedAt).toBe("2026-12-15T10:00:00.000Z");
  });

  it("rejects a non-http base URL", async () => {
    const store = new SettingsStore({ root });
    await expect(
      store.write({
        ...DEFAULT_SETTINGS,
        provider: { baseUrl: "ftp://nope", authoringModel: "m", visionModel: "" },
      }),
    ).rejects.toThrow();
  });

  it("merges patches without dropping other settings", async () => {
    const store = new SettingsStore({ root });
    await store.write({
      ...DEFAULT_SETTINGS,
      provider: { baseUrl: "https://a.test/v1", authoringModel: "a", visionModel: "" },
      budgets: { monthlyUsd: 10 },
    });
    await store.update({ provider: { baseUrl: "https://b.test/v1", authoringModel: "b", visionModel: "" } });
    const settings = await store.read();
    expect(settings.provider.baseUrl).toBe("https://b.test/v1");
    expect(settings.budgets.monthlyUsd).toBe(10);
  });

  it("reports corruption instead of silently resetting", async () => {
    await writeFile(path.join(root, "settings.json"), "{\"version\":99}", "utf8");
    await expect(new SettingsStore({ root }).read()).rejects.toThrow();
  });
});

describe("FileSecretStore", () => {
  it("stores a key with owner-only permissions and clears it", async () => {
    const store = new FileSecretStore({ dir: path.join(root, "config") });
    expect(await store.get()).toBeNull();

    await store.set("sk-secret");
    expect(await store.get()).toBe("sk-secret");

    const mode = (await stat(store.filePath)).mode & 0o777;
    expect(mode).toBe(0o600);

    await store.clear();
    expect(await store.get()).toBeNull();
  });

  it("refuses to store an empty key", async () => {
    const store = new FileSecretStore({ dir: path.join(root, "config") });
    await expect(store.set("  ")).rejects.toBeInstanceOf(SecretStorageError);
  });

  it("keeps the secret outside the data directory by default", async () => {
    const store = new FileSecretStore({ dir: path.join(root, "config") });
    await mkdir(path.join(root, "data"), { recursive: true });
    expect(store.filePath.startsWith(path.join(root, "data"))).toBe(false);
  });
});

describe("KeychainSecretStore", () => {
  function runnerWith(code: number, stdout = "", stderr = "") {
    const calls: Array<{ command: string; args: string[] }> = [];
    const runner: CommandRunner = async (command, args) => {
      calls.push({ command, args });
      return { stdout, stderr, code };
    };
    return { calls, runner };
  }

  it("returns null when the item is missing", async () => {
    const { runner, calls } = runnerWith(44);
    expect(await new KeychainSecretStore({ runner }).get()).toBeNull();
    expect(calls[0]!.args).toContain("find-generic-password");
  });

  it("returns a trimmed key", async () => {
    const { runner } = runnerWith(0, "sk-abc\n");
    expect(await new KeychainSecretStore({ runner }).get()).toBe("sk-abc");
  });

  it("throws a typed error when the keychain fails", async () => {
    const { runner } = runnerWith(1, "", "denied");
    await expect(new KeychainSecretStore({ runner }).get()).rejects.toBeInstanceOf(SecretStorageError);
  });

  it("passes the key as an argument, not through a shell", async () => {
    const { runner, calls } = runnerWith(0);
    await new KeychainSecretStore({ runner }).set("sk-x");
    expect(calls[0]!.command).toBe("/usr/bin/security");
    expect(calls[0]!.args).toEqual([
      "add-generic-password",
      "-U",
      "-s",
      "alphalearn",
      "-a",
      "provider-api-key",
      "-w",
      "sk-x",
    ]);
  });

  it("tolerates a missing item when clearing", async () => {
    const { runner } = runnerWith(44);
    await expect(new KeychainSecretStore({ runner }).clear()).resolves.toBeUndefined();
  });
});

describe("masking", () => {
  it("keeps only the edges of a key", () => {
    expect(maskSecret("sk-1234567890abcd")).toBe("sk-1••••abcd");
    expect(maskSecret("short")).toBe("••••••••");
    expect(maskSecret(null)).toBeNull();
  });
});

describe("provider overview", () => {
  it("is configured only with a model and a stored key", async () => {
    const settings = new SettingsStore({ root });
    const secrets = new FileSecretStore({ dir: path.join(root, "config") });

    expect((await providerOverview(settings, secrets)).configured).toBe(false);

    await settings.write({
      ...DEFAULT_SETTINGS,
      provider: { baseUrl: "https://example.test/v1", authoringModel: "m", visionModel: "" },
    });
    expect((await providerOverview(settings, secrets)).configured).toBe(false);

    await secrets.set("sk-secret");
    const overview = await providerOverview(settings, secrets);
    expect(overview.configured).toBe(true);
    expect(overview.maskedKey).toBe("••••••••");
    expect(overview.backend).toBe("file");
  });

  it("refuses to build a gateway without configuration", async () => {
    const settings = new SettingsStore({ root });
    const secrets = new FileSecretStore({ dir: path.join(root, "config") });
    await expect(buildGateway(settings, secrets)).rejects.toMatchObject({ kind: "unsupported" });
  });

  it("refuses to build a gateway without a key", async () => {
    const settings = new SettingsStore({ root });
    const secrets = new FileSecretStore({ dir: path.join(root, "config") });
    await settings.write({
      ...DEFAULT_SETTINGS,
      provider: { baseUrl: "https://example.test/v1", authoringModel: "m", visionModel: "" },
    });
    await expect(buildGateway(settings, secrets)).rejects.toMatchObject({ kind: "auth" });
  });
});
