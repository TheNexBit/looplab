/**
 * The UI's preferences, kept in the library (libreria.db) so they are backed up with the rest of
 * the work. `startStorage` gives them all at start (`main.tsx`), before any store reads them;
 * reading is then instant, and each change is sent to the library. If the library is unavailable
 * the app still starts, with the defaults.
 */

/** Sends a change to the library; its promise says when it is written. */
type Persist = (key: string, json: string | null) => unknown;

let values = new Map<string, string>();
let persist: Persist = () => {};
/** Writes sent to the library and not confirmed yet (`saved` waits for them). */
const pending = new Set<Promise<unknown>>();
/**
 * The last write of each key still on its way. The library takes commands on several threads:
 * two quick changes of one key (a wheel turned over a value) could land the other way round
 * and leave the older value. Each write of a key waits for the one before it.
 */
const last = new Map<string, Promise<unknown>>();

/** Called once at start with the stored values and how to save a change. */
export function startStorage(stored: Record<string, string>, save: Persist) {
  values = new Map(Object.entries(stored));
  last.clear();
  persist = (key, json) => {
    // Sent at once, unless a write of the same key is still on its way
    const before = last.get(key);
    const sent = before ? before.then(() => save(key, json)) : Promise.resolve(save(key, json));
    const write = sent.catch(() => {});
    pending.add(write);
    last.set(key, write);
    void write.finally(() => {
      pending.delete(write);
      if (last.get(key) === write) last.delete(key);
    });
    return write;
  };
}

/** Resolves once every change sent so far is written in the library (before a reload). */
export async function saved(): Promise<void> {
  await Promise.all([...pending]);
}

/** The JSON value stored under `key`, or `undefined` if there is none or it cannot be read. */
export function readStored(key: string): unknown {
  const text = values.get(key);
  if (text === undefined) return undefined;
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

/** Saves `value` as JSON (`undefined` removes it); unchanged values are not sent again. */
export function writeStored(key: string, value: unknown) {
  const text = JSON.stringify(value) as string | undefined;
  if (text === undefined) {
    if (!values.delete(key)) return;
    persist(key, null);
    return;
  }
  if (values.get(key) === text) return;
  values.set(key, text);
  persist(key, text);
}

/**
 * Forgets every stored preference but `keep` (the factory state), and resolves once the library
 * has them all written: the app is then reloaded to start from its factory values.
 */
export async function forgetAllBut(keep: ReadonlySet<string>): Promise<void> {
  const gone = [...values.keys()].filter((key) => !keep.has(key));
  for (const key of gone) values.delete(key);
  await Promise.all(gone.map((key) => persist(key, null)));
}

/** Stored preferences over `fallback`: missing fields keep their default. */
export function readPrefs<T extends object>(key: string, fallback: T): T {
  const stored = readStored(key);
  return stored && typeof stored === "object" ? { ...fallback, ...stored } : fallback;
}
