// Where cards come from. A source is a function that takes a Ref and resolves to
// a Found, to null if the item isn't available, or to undefined if the source
// can't say. After undefined, the next source gets a turn.

import { isCard } from "./card.js";
import { ask, readCard, SERVICES } from "./services.js";

/** @typedef {import("./card.js").Card} Card */
/** @typedef {import("./ref.js").Ref} Ref */

/**
 * A card, and when its facts were looked up, in epoch milliseconds.
 * @typedef {{ card: Card, checkedAt: number }} Found
 */
/** @typedef {(ref: Ref) => Promise<Found | null | undefined>} Source */

const TIMEOUT_MS = 8000;
// The version of the data file that src/collect.js writes.
const FILE_VERSION = 1;

/**
 * When to ask a service again after a response, in epoch milliseconds, or 0 for now.
 * @param {Ref} ref
 * @param {Response} res
 * @param {number} now
 */
function retryAt({ service }, res, now) {
  if (res.headers.get("x-ratelimit-remaining") === "0") {
    return Number(res.headers.get("x-ratelimit-reset")) * 1000 || now + 60_000;
  }
  if (res.status === 429 || (res.status === 403 && service === "github")) {
    // GitHub's advice is to wait at least a minute if it doesn't say how long.
    return now + (Number(res.headers.get("retry-after")) || 60) * 1000;
  }
  return 0;
}

/**
 * Ask each item's own service, without signing in.
 * @returns {Source}
 */
export function liveSource() {
  /**
   * When each host can be asked again.
   * @type {Map<string, number>}
   */
  const blockedUntil = new Map();
  return async (ref) => {
    const { service, host } = ref;
    if (SERVICES[service].serverOnly || Date.now() < (blockedUntil.get(host) ?? 0)) {
      return undefined;
    }
    const res = await ask(ref);
    const checkedAt = Date.now();
    // Another request may have set a later time.
    blockedUntil.set(host, Math.max(blockedUntil.get(host) ?? 0, retryAt(ref, res, checkedAt)));
    const card = await readCard(ref, res);
    return card && { card, checkedAt };
  };
}

/**
 * Read cards from a JSON file, such as the one that src/collect.js writes.
 * @param {string} url
 * @returns {Source}
 */
export function fileSource(url) {
  /** @type {Promise<any> | undefined} */
  let loaded;
  const load = async () => {
    const res = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
    return res.ok ? res.json() : undefined;
  };
  return async ({ key }) => {
    // Load the file at most once a page, even if that fails.
    loaded ??= load().catch(() => undefined);
    const data = await loaded;
    if (!data?.cards || (data.version ?? FILE_VERSION) > FILE_VERSION) {
      return undefined;
    }
    const card = Object.hasOwn(data.cards, key) ? data.cards[key] : undefined;
    // A card has its own time if it's older than the rest of the file.
    const checkedAt = Date.parse(card?.checkedAt) || Date.parse(data.checkedAt) || Date.now();
    return card && { card, checkedAt };
  };
}

/**
 * Use the site's own function as a source.
 * @param {(ref: Ref) => Card | null | undefined | Promise<Card | null | undefined>} fn
 * @returns {Source}
 */
export function functionSource(fn) {
  return async (ref) => {
    const card = await fn(ref);
    return card && { card, checkedAt: Date.now() };
  };
}

/**
 * Try each source in turn. A source that fails, or returns something that isn't
 * a card, is the same as one that can't say.
 * @param {Source[]} sources
 * @returns {Source}
 */
export function chain(sources) {
  return async (ref) => {
    for (const source of sources) {
      try {
        const found = await source(ref);
        if (found === null || isCard(found?.card)) {
          return found;
        }
      } catch {
        // Try the next source.
      }
    }
    return undefined;
  };
}

/**
 * Remember what a source says about each item until the reader leaves the page.
 * It's asked again if it couldn't say.
 * @param {Source} source
 * @returns {Source}
 */
export function remember(source) {
  /** @type {Map<string, ReturnType<Source>>} */
  const results = new Map();
  return (ref) => {
    let result = results.get(ref.key);
    if (!result) {
      result = source(ref).then((found) => {
        if (found === undefined) {
          results.delete(ref.key);
        }
        return found;
      });
      results.set(ref.key, result);
    }
    return result;
  };
}
