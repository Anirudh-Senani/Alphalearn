import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { chmod, mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

export class SecretStorageError extends Error {
  constructor(message: string, options: { cause?: unknown } = {}) {
    super(message, options);
    this.name = "SecretStorageError";
  }
}

export type SecretBackend = "macos-keychain" | "file";

export interface SecretStore {
  readonly backend: SecretBackend;
  get(): Promise<string | null>;
  set(value: string): Promise<void>;
  clear(): Promise<void>;
}

export type CommandRunner = (
  command: string,
  args: string[],
) => Promise<{ stdout: string; stderr: string; code: number }>;

const defaultRunner: CommandRunner = async (command, args) => {
  try {
    const { stdout, stderr } = await execFileAsync(command, args, { encoding: "utf8" });
    return { stdout, stderr, code: 0 };
  } catch (error) {
    const code = typeof error === "object" && error !== null && "code" in error ? (error as { code?: unknown }).code : undefined;
    return {
      stdout: "",
      stderr: typeof error === "object" && error !== null && "stderr" in error ? String((error as { stderr?: unknown }).stderr ?? "") : "",
      code: typeof code === "number" ? code : 1,
    };
  }
};

/**
 * macOS Keychain storage through the `security` CLI.
 *
 * The key is passed as an argument rather than through a shell, so it cannot be
 * interpreted by a shell. It is briefly visible in the process table to the same
 * user, which is the standard trade-off for CLI keychain access.
 */
export class KeychainSecretStore implements SecretStore {
  readonly backend = "macos-keychain" as const;

  constructor(
    private readonly options: {
      service?: string;
      account?: string;
      runner?: CommandRunner;
    } = {},
  ) {}

  private get service() {
    return this.options.service ?? "alphalearn";
  }

  private get account() {
    return this.options.account ?? "provider-api-key";
  }

  private get runner() {
    return this.options.runner ?? defaultRunner;
  }

  async get(): Promise<string | null> {
    const result = await this.runner("/usr/bin/security", [
      "find-generic-password",
      "-s",
      this.service,
      "-a",
      this.account,
      "-w",
    ]);
    if (result.code === 44) return null;
    if (result.code !== 0) {
      throw new SecretStorageError("The macOS Keychain could not be read.", {
        cause: result.stderr,
      });
    }
    const value = result.stdout.trim();
    return value.length > 0 ? value : null;
  }

  async set(value: string): Promise<void> {
    if (value.trim() === "") throw new SecretStorageError("Refusing to store an empty key.");
    const result = await this.runner("/usr/bin/security", [
      "add-generic-password",
      "-U",
      "-s",
      this.service,
      "-a",
      this.account,
      "-w",
      value,
    ]);
    if (result.code !== 0) {
      throw new SecretStorageError("The macOS Keychain rejected the key.", {
        cause: result.stderr,
      });
    }
  }

  async clear(): Promise<void> {
    const result = await this.runner("/usr/bin/security", [
      "delete-generic-password",
      "-s",
      this.service,
      "-a",
      this.account,
    ]);
    if (result.code !== 0 && result.code !== 44) {
      throw new SecretStorageError("The key could not be removed from the Keychain.", {
        cause: result.stderr,
      });
    }
  }
}

/** A restricted file fallback for platforms without a supported keychain. */
export class FileSecretStore implements SecretStore {
  readonly backend = "file" as const;

  constructor(private readonly options: { dir: string; filename?: string }) {}

  get filePath(): string {
    return path.join(this.options.dir, this.options.filename ?? "provider.key");
  }

  async get(): Promise<string | null> {
    try {
      const value = await readFile(this.filePath, "utf8");
      const trimmed = value.trim();
      return trimmed.length > 0 ? trimmed : null;
    } catch (error) {
      if (typeof error === "object" && error !== null && "code" in error && (error as { code?: string }).code === "ENOENT") {
        return null;
      }
      throw new SecretStorageError("The local secret file could not be read.", { cause: error });
    }
  }

  async set(value: string): Promise<void> {
    if (value.trim() === "") throw new SecretStorageError("Refusing to store an empty key.");
    await mkdir(this.options.dir, { recursive: true, mode: 0o700 });
    const temporary = `${this.filePath}.${process.pid}.tmp`;
    await writeFile(temporary, value, { encoding: "utf8", mode: 0o600 });
    await chmod(temporary, 0o600);
    await rename(temporary, this.filePath);
  }

  async clear(): Promise<void> {
    await rm(this.filePath, { force: true });
  }
}

export function defaultConfigDir(env: Record<string, string | undefined> = process.env): string {
  if (env.ALPHALEARN_CONFIG_DIR?.trim()) return path.resolve(env.ALPHALEARN_CONFIG_DIR);
  if (process.platform === "darwin") {
    return path.join(homedir(), "Library", "Application Support", "alphalearn");
  }
  const xdg = env.XDG_CONFIG_HOME?.trim();
  return path.join(xdg && xdg.length > 0 ? xdg : path.join(homedir(), ".config"), "alphalearn");
}

export async function resolveSecretStore(
  env: Record<string, string | undefined> = process.env,
): Promise<SecretStore> {
  if (env.ALPHALEARN_SECRET_BACKEND === "file") {
    return new FileSecretStore({ dir: defaultConfigDir(env) });
  }
  if (process.platform === "darwin" && existsSync("/usr/bin/security")) {
    return new KeychainSecretStore();
  }
  return new FileSecretStore({ dir: defaultConfigDir(env) });
}

export function maskSecret(key: string | null): string | null {
  if (!key) return null;
  if (key.length <= 10) return "••••••••";
  return `${key.slice(0, 4)}••••${key.slice(-4)}`;
}
