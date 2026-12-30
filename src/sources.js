// Where cards come from. A source is a function that takes a Ref and resolves to
// a Found, to null if the item isn't available, or to undefined if the source
// can't say. After undefined, the next source gets a turn.

import { isCard } from "./card.js";

/** @typedef {import("./card.js").Card} Card */
/** @typedef {import("./ref.js").Ref} Ref */

/**
 * A card, and when its facts were looked up, in epoch milliseconds.
 * @typedef {{ card: Card, checkedAt: number }} Found
 */
/** @typedef {(ref: Ref) => Promise<Found | null | undefined>} Source */

const API = "https://api.github.com";
const TIMEOUT_MS = 8000;
// The version of the data file that src/collect.js writes.
const FILE_VERSION = 1;

/**
 * Turn an issue or PR from GitHub's REST API into a card.
 * @param {any} item
 * @returns {Card}
 */
export function fromRest(item) {
  // The issues API puts a PR's merge date in pull_request, and the pulls API doesn't.
  const mergedAt = item.merged_at ?? item.pull_request?.merged_at;
  const isPR = Boolean(item.pull_request || item.head);
  /** @type {Card["state"]} */
  let state = "closed";
  let date = item.closed_at;
  if (mergedAt) {
    state = "merged";
    date = mergedAt;
  } else if (item.state === "open") {
    state = item.draft ? "draft" : "open";
    date = item.created_at;
  } else if (item.state_reason === "not_planned" || item.state_reason === "duplicate") {
    state = item.state_reason;
  }
  return {
    type: isPR ? "pr" : "issue",
    state,
    title: item.title,
    // GitHub shows a deleted user as "ghost".
    author: item.user?.login ?? "ghost",
    date,
    ...(Number.isInteger(item.additions) && {
      additions: item.additions,
      deletions: item.deletions,
    }),
  };
}

/**
 * When to ask GitHub again after a response, in epoch milliseconds, or 0 for now.
 * @param {Response} res
 * @param {number} now
 */
export function retryAt(res, now) {
  if (res.headers.get("x-ratelimit-remaining") === "0") {
    return Number(res.headers.get("x-ratelimit-reset")) * 1000 || now + 60_000;
  }
  if (res.status === 403 || res.status === 429) {
    // GitHub's advice is to wait at least a minute if it doesn't say how long.
    return now + (Number(res.headers.get("retry-after")) || 60) * 1000;
  }
  return 0;
}

/**
 * Ask GitHub about each item, without signing in.
 * @returns {Source}
 */
export function githubSource() {
  let blockedUntil = 0;
  return async ({ owner, repo, number, type }) => {
    if (Date.now() < blockedUntil) {
      return undefined;
    }
    // Only the pulls API has a PR's line counts.
    const kind = type === "pr" ? "pulls" : "issues";
    const res = await fetch(`${API}/repos/${owner}/${repo}/${kind}/${number}`, {
      headers: { Accept: "application/vnd.github+json" },
      credentials: "omit",
      // GitHub doesn't need to know which page the reader is on.
      referrerPolicy: "no-referrer",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const now = Date.now();
    blockedUntil = Math.max(blockedUntil, retryAt(res, now));
    if (res.status === 404 || res.status === 410) {
      return null;
    }
    return res.ok ? { card: fromRest(await res.json()), checkedAt: now } : undefined;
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
    return card && { card, checkedAt: Date.parse(data.checkedAt) || Date.now() };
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
