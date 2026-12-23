/**
 * Answers held in memory for about a minute, so opening a view twice, or the page and an agent
 * asking the same thing, costs the database one read. Requests that arrive while a read is running
 * share it. The app runs in a small container, so the answers are capped by number and by size, and
 * the oldest goes first.
 *
 * The key must hold everything the answer depends on. Permission is checked before the lookup,
 * never here.
 */
const MAX_ENTRIES = 60;

/** Of all the answers, as text. Strangers choose the names in them, so one can be a few million. */
const MAX_CHARACTERS = 8_000_000;

interface Entry {
  expiresAt: number;
  value: Promise<unknown>;
  characters: number;
}

const entries = new Map<string, Entry>();

function dropOldest() {
  let characters = 0;

  for (const entry of entries.values()) {
    characters += entry.characters;
  }

  for (const [id, entry] of entries) {
    if (entries.size <= MAX_ENTRIES && characters <= MAX_CHARACTERS) {
      return;
    }

    entries.delete(id);
    characters -= entry.characters;
  }
}

export function cached<T>(key: unknown[], seconds: number, load: () => Promise<T>): Promise<T> {
  const id = JSON.stringify(key);
  const existing = entries.get(id);

  if (existing && existing.expiresAt > Date.now()) {
    return existing.value as Promise<T>;
  }

  const value = load();
  const entry: Entry = { expiresAt: Date.now() + seconds * 1000, value, characters: 0 };

  // Most answers are for a range that ends now, so nobody asks for them again once they expire.
  for (const [old, { expiresAt }] of entries) {
    if (expiresAt <= Date.now()) {
      entries.delete(old);
    }
  }

  entries.set(id, entry);
  dropOldest();

  value.then(
    answer => {
      if (entries.get(id) === entry) {
        entry.characters = JSON.stringify(answer)?.length ?? 0;
        dropOldest();
      }
    },
    // A failed read is not an answer: the next request tries again.
    () => {
      if (entries.get(id) === entry) {
        entries.delete(id);
      }
    },
  );

  return value;
}

export function clearInsightsCache() {
  entries.clear();
}
