// The optional cache, which keeps cards in the reader's browser between pages.

/** @typedef {import("./sources.js").Source} Source */

const PREFIX = "issue-hovercard:";
const UNITS = { s: 1000, m: 60_000, h: 3_600_000, d: 86_400_000 };

/**
 * Parse a duration: milliseconds, or a string such as "30s", "10m", "1h" or "7d".
 * @param {number | string} ttl
 * @returns {number} Milliseconds.
 */
export function parseTTL(ttl) {
  const match = /^(\d+)([smhd])$/.exec(String(ttl));
  const ms = match ? Number(match[1]) * UNITS[/** @type {keyof typeof UNITS} */ (match[2])] : ttl;
  if (typeof ms !== "number" || !Number.isFinite(ms) || ms <= 0) {
    throw new TypeError(`issue-hovercard: invalid cache.ttl: ${JSON.stringify(ttl)}`);
  }
  return ms;
}

/**
 * Remove expired entries, so that the cache doesn't grow forever.
 * @param {Storage} storage
 * @param {number} now
 */
function sweep(storage, now) {
  for (const key of Object.keys(storage).filter((name) => name.startsWith(PREFIX))) {
    let expires = 0;
    try {
      expires = JSON.parse(storage.getItem(key) ?? "").expires;
    } catch {
      // Not an entry that this wrote, so remove it.
    }
    if (!(expires > now)) {
      storage.removeItem(key);
    }
  }
}

/**
 * Keep what a source says in the browser's storage. If storage is off or full,
 * this is the same as the source.
 * @param {Source} source
 * @param {number} ttl In milliseconds.
 * @param {() => Storage} [getStorage]
 * @returns {Source}
 */
export function cached(source, ttl, getStorage = () => localStorage) {
  /** @type {Storage} */
  let storage;
  try {
    // Reading localStorage throws if the reader blocks it.
    storage = getStorage();
    sweep(storage, Date.now());
  } catch {
    return source;
  }
  return async (ref) => {
    const key = PREFIX + ref.key;
    try {
      const entry = JSON.parse(storage.getItem(key) ?? "null");
      if (entry?.expires > Date.now()) {
        return entry.found;
      }
    } catch {
      // Look it up instead.
    }
    const found = await source(ref);
    if (found !== undefined) {
      try {
        storage.setItem(key, JSON.stringify({ expires: Date.now() + ttl, found }));
      } catch {
        // The storage is full.
      }
    }
    return found;
  };
}
