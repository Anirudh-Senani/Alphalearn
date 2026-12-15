import { mkdir, rename, stat, writeFile } from "node:fs/promises";
import path from "node:path";

/** Write a file by renaming a temporary sibling, so readers never see a partial file. */
export async function atomicWrite(target: string, contents: string): Promise<void> {
  const dir = path.dirname(target);
  const temporary = path.join(dir, `.${path.basename(target)}.${process.pid}.${Date.now()}.tmp`);
  await writeFile(temporary, contents, "utf8");
  await rename(temporary, target);
}

export async function ensureDir(target: string): Promise<void> {
  await mkdir(target, { recursive: true });
}

export async function pathExists(target: string): Promise<boolean> {
  try {
    await stat(target);
    return true;
  } catch (error) {
    if (isMissing(error)) return false;
    throw error;
  }
}

export function isMissing(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: string }).code === "ENOENT"
  );
}
