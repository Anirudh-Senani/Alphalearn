/**
 * A minimal in-process mutex keyed by string.
 *
 * AlphaLearn assumes one server process owns a data directory (ADR 0001), so
 * in-process serialization is sufficient for read-modify-write operations.
 */
const tails = new Map<string, Promise<unknown>>();

export async function withLock<T>(key: string, task: () => Promise<T>): Promise<T> {
  const previous = tails.get(key) ?? Promise.resolve();
  const run = previous.then(task, task);
  const tail = run.catch(() => undefined);
  tails.set(key, tail);
  try {
    return await run;
  } finally {
    if (tails.get(key) === tail) tails.delete(key);
  }
}
