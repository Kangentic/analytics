/**
 * Answers held in memory for about a minute, so opening a view twice, or the page and an agent
 * asking the same thing, costs the database one read. Requests that arrive while a read is running
 * share it. The app runs in a small container, so the number of answers is capped and the oldest
 * goes first.
 *
 * The key must hold everything the answer depends on. Permission is checked before the lookup,
 * never here.
 */
const MAX_ENTRIES = 60;

interface Entry {
  expiresAt: number;
  value: Promise<unknown>;
}

const entries = new Map<string, Entry>();

export function cached<T>(key: unknown[], seconds: number, load: () => Promise<T>): Promise<T> {
  const id = JSON.stringify(key);
  const existing = entries.get(id);

  if (existing && existing.expiresAt > Date.now()) {
    return existing.value as Promise<T>;
  }

  const value = load();
  const entry: Entry = { expiresAt: Date.now() + seconds * 1000, value };

  // Most answers are for a range that ends now, so nobody asks for them again once they expire.
  for (const [old, { expiresAt }] of entries) {
    if (expiresAt <= Date.now()) {
      entries.delete(old);
    }
  }

  entries.set(id, entry);

  // A failed read is not an answer: the next request tries again.
  value.catch(() => {
    if (entries.get(id) === entry) {
      entries.delete(id);
    }
  });

  while (entries.size > MAX_ENTRIES) {
    entries.delete(entries.keys().next().value as string);
  }

  return value;
}

export function clearInsightsCache() {
  entries.clear();
}
