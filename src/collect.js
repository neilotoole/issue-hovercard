// Look up every issue and PR that some files link to, for a data file that
// the browser script can use as a source. This runs in Node, not in the browser.

import fs from "node:fs";
import path from "node:path";
import { isCard } from "./card.js";
import { parseRef } from "./ref.js";
import { ask, readCard } from "./services.js";

/** @typedef {import("./card.js").Card} Card */
/** @typedef {import("./ref.js").Ref} Ref */
/**
 * The data file. A card has its own checkedAt if it's older than the file's,
 * because its service didn't answer the last time.
 * @typedef {object} Data
 * @property {1} version
 * @property {string} checkedAt
 * @property {Record<string, (Card & { checkedAt?: string }) | null>} cards By Ref.key.
 */

const GRAPHQL_URL = "https://api.github.com/graphql";
const TIMEOUT_MS = 30_000;
const USER_AGENT = "link-hovercard";
// Without a language, Jira can name an item's status in any language it knows.
const HEADERS = { "User-Agent": USER_AGENT, "Accept-Language": "en" };
// GitHub can time out on a query for too many items.
const BATCH_SIZE = 100;
// How many items to look up at once on other services, which have no batches.
const CONCURRENCY = 4;
// How long to wait before each new try, when a query to GitHub fails.
const RETRY_DELAYS_MS = [2_000, 10_000];
// If GitHub says to wait longer than this, don't.
const MAX_WAIT_MS = 60_000;
// How long to keep a card when its service doesn't answer. The item, or the whole
// site, may not be public any more, so its title can't stay for good. This is a day
// more than a week, for a weekly job that starts late.
export const MAX_KEPT_DAYS = 8;
const DAY_MS = 24 * 60 * 60 * 1000;
const TEXT_FILE = /\.(adoc|astro|htm|html|ipynb|md|mdx|markdown|rst|txt)$/i;
const SKIP_DIRS = new Set([".git", "node_modules"]);

const QUERY_FRAGMENTS = `
fragment card on IssueOrPullRequest {
  __typename
  ... on Issue { title state stateReason createdAt closedAt author { login } }
  ... on PullRequest {
    title state isDraft createdAt closedAt mergedAt additions deletions author { login }
  }
}`;

/**
 * List the text files in some files and directories.
 * @param {string[]} paths
 * @returns {string[]}
 */
function listFiles(paths) {
  return paths.flatMap((file) => {
    if (!fs.statSync(file).isDirectory()) {
      return [file];
    }
    const entries = fs.readdirSync(file, { withFileTypes: true });
    return entries.flatMap((entry) => {
      const child = path.join(file, entry.name);
      if (entry.isDirectory()) {
        return SKIP_DIRS.has(entry.name) ? [] : listFiles([child]);
      }
      return entry.isFile() && TEXT_FILE.test(entry.name) ? [child] : [];
    });
  });
}

/**
 * Find the issues and PRs that some files link to.
 * @param {string[]} paths Files, or directories to search.
 * @param {import("./ref.js").ParseOptions} [options]
 * @returns {Ref[]} Each item once, in order.
 */
export function collectRefs(paths, options) {
  /** @type {Map<string, Ref>} */
  const refs = new Map();
  for (const file of listFiles(paths)) {
    const text = fs.readFileSync(file, "utf8");
    for (const [url] of text.matchAll(/https?:\/\/[\w.-]+(?::\d+)?\/[\w./-]+/gi)) {
      // Drop the period of a sentence that ends with a URL, or Markdown's underscore.
      const ref = parseRef(url.replace(/[._]+$/, ""), options);
      if (ref && !refs.has(ref.key)) {
        refs.set(ref.key, ref);
      }
    }
  }
  // Ignore case, as GitHub does.
  const order = new Intl.Collator("en", { numeric: true, sensitivity: "base" }).compare;
  return [...refs.values()].sort(
    (a, b) =>
      order(a.service, b.service) ||
      order(a.host, b.host) ||
      order(a.project, b.project) ||
      order(a.id, b.id),
  );
}

/**
 * Build one GraphQL query for some items on GitHub. Item N is at rN.item.
 * @param {Ref[]} refs
 */
export function buildQuery(refs) {
  const items = refs.map(({ project, id }, i) => {
    const [owner, name] = project.split("/").map((part) => JSON.stringify(part));
    return (
      `r${i}: repository(owner: ${owner}, name: ${name}) {` +
      ` visibility item: issueOrPullRequest(number: ${id}) { ...card } }`
    );
  });
  return `query {\n${items.join("\n")}\n}${QUERY_FRAGMENTS}`;
}

/**
 * @param {any} item From GraphQL.
 * @returns {Card}
 */
function toCard(item) {
  const isPR = item.__typename === "PullRequest";
  let state = item.state.toLowerCase();
  let date = item.closedAt;
  if (state === "merged") {
    date = item.mergedAt;
  } else if (state === "open") {
    date = item.createdAt;
    state = item.isDraft ? "draft" : "open";
  } else if (item.stateReason === "NOT_PLANNED" || item.stateReason === "DUPLICATE") {
    state = item.stateReason.toLowerCase();
  }
  return {
    type: isPR ? "pr" : "issue",
    state,
    title: item.title,
    // GitHub shows a deleted user as "ghost".
    author: item.author?.login ?? "ghost",
    date,
    ...(isPR && { additions: item.additions, deletions: item.deletions }),
  };
}

/**
 * Turn GitHub's response into cards. An item is null if it no longer exists, or
 * the token can't read it, or it's in a repo that isn't public.
 * @param {Ref[]} refs As passed to buildQuery.
 * @param {any} response
 * @param {{ includePrivate?: boolean }} [options]
 * @returns {Record<string, Card | null>} By Ref.key.
 * @throws {Error} If GitHub reports any other error.
 */
export function toCards(refs, response, { includePrivate = false } = {}) {
  const errors = (response.errors ?? []).filter(
    // An error with a path is about one item.
    (/** @type {any} */ { type, path }) =>
      !(path && (type === "NOT_FOUND" || type === "FORBIDDEN")),
  );
  if (errors.length > 0 || !response.data) {
    const messages = errors.map((/** @type {any} */ { message }) => message);
    throw new Error(`GitHub query failed: ${messages.join("; ") || response.message}`);
  }
  return Object.fromEntries(
    refs.map(({ key }, i) => {
      const repo = response.data[`r${i}`];
      const allowed = includePrivate || repo?.visibility === "PUBLIC";
      return [key, repo?.item && allowed ? toCard(repo.item) : null];
    }),
  );
}

/**
 * How long to wait before asking GitHub again after an error status.
 * @param {Response} res
 * @param {number} delay How long to wait if GitHub doesn't say.
 * @returns {number | undefined} Undefined if asking again wouldn't help.
 */
function retryDelay(res, delay) {
  if (res.status >= 500) {
    return delay;
  }
  // GitHub uses both of these for its rate limits, and 403 for other things too.
  if (res.status === 403 || res.status === 429) {
    const wait = Number(res.headers.get("retry-after")) * 1000;
    return wait > 0 && wait <= MAX_WAIT_MS ? wait : undefined;
  }
  return undefined;
}

/**
 * Send one query to GitHub. If that fails in a way that may pass, try again.
 * @param {Ref[]} refs
 * @param {{ token?: string, includePrivate?: boolean }} options
 * @returns {Promise<Record<string, Card | null>>}
 */
async function queryGitHub(refs, { token, includePrivate }) {
  for (let attempt = 0; ; attempt++) {
    /** @type {number | undefined} */
    let delay = RETRY_DELAYS_MS[attempt];
    try {
      const res = await fetch(GRAPHQL_URL, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "User-Agent": USER_AGENT },
        body: JSON.stringify({ query: buildQuery(refs) }),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (!res.ok) {
        delay &&= retryDelay(res, delay);
        throw new Error(`GitHub query failed: ${res.status} ${res.statusText}`);
      }
      const body = await res.json();
      // This limit can take an hour to reset.
      if (body.errors?.some((/** @type {any} */ { type }) => /^RATE_LIMIT/.test(type))) {
        delay = undefined;
      }
      return toCards(refs, body, { includePrivate });
    } catch (err) {
      if (!delay) {
        throw err;
      }
      const { message } = /** @type {Error} */ (err);
      console.warn(`link-hovercard: ${message}. Trying again in ${delay / 1000} seconds.`);
    }
    await new Promise((resolve) => setTimeout(resolve, delay));
  }
}

/**
 * Look up items on GitHub, in batches.
 * @param {Ref[]} refs
 * @param {{ token?: string, includePrivate?: boolean }} options
 * @returns {Promise<Record<string, Card | null>>}
 */
async function lookUpGitHub(refs, { token, includePrivate }) {
  /** @type {Record<string, Card | null>} */
  const cards = {};
  if (refs.length > 0 && !token) {
    throw new Error("a GitHub token is required to look up items on GitHub");
  }
  for (let i = 0; i < refs.length; i += BATCH_SIZE) {
    const batch = refs.slice(i, i + BATCH_SIZE);
    Object.assign(cards, await queryGitHub(batch, { token, includePrivate }));
  }
  return cards;
}

/**
 * Look up items on other services, without signing in, so only public items have
 * cards. An item is left out if its service doesn't answer: one site that's down
 * shouldn't stop the others' cards from being updated.
 * @param {Ref[]} refs
 * @returns {Promise<Record<string, Card | null>>}
 */
async function lookUpOthers(refs) {
  /** @type {Record<string, Card | null>} */
  const cards = {};
  // A service with a rate limit may not answer about every item. In a random order,
  // it isn't always the same ones that miss out, even without an earlier file.
  const queue = refs
    .map((ref) => ({ ref, rank: Math.random() }))
    .sort((a, b) => a.rank - b.rank)
    .map(({ ref }) => ref)
    .values();
  const work = async () => {
    // The workers share the queue, so each item is taken once.
    for (const ref of queue) {
      try {
        const card = await readCard(ref, await ask(ref, HEADERS));
        if (card === null || isCard(card)) {
          cards[ref.key] = card;
        }
      } catch {
        // No answer, or one that isn't JSON.
      }
    }
  };
  await Promise.all(Array.from({ length: CONCURRENCY }, work));
  return cards;
}

/**
 * Get an item's card from an earlier data file, with the time it was looked up. A
 * null there is ignored, because the service may have a card by now, and a page can
 * have another source to ask.
 * @param {any} previous The file's contents, which could be anything.
 * @param {string} key
 * @returns {(Card & { checkedAt: string }) | undefined}
 */
function previousCard(previous, key) {
  if (previous?.version !== 1 || !Object.hasOwn(previous.cards ?? {}, key)) {
    return undefined;
  }
  const card = previous.cards[key];
  // It may have been kept before, so its own time comes first.
  return isCard(card) ? { checkedAt: previous.checkedAt, ...card } : undefined;
}

/**
 * Say why there are no cards, such as "not available or not public: 3".
 * @param {Ref[]} refs
 * @param {Set<string>} unanswered
 */
function whyNone(refs, unanswered) {
  const silent = refs.filter(({ key }) => unanswered.has(key));
  const hosts = new Set(silent.map(({ host }) => host));
  const unavailable = refs.length - silent.length;
  return [
    ...(unavailable ? [`not available or not public: ${unavailable}`] : []),
    ...(silent.length
      ? [`no answer, or refused: ${silent.length}, from ${[...hosts].join(" and ")}`]
      : []),
  ].join("; ");
}

/**
 * Look up the issues and PRs that some files link to.
 * @param {string[]} paths
 * @param {{ token?: string, includePrivate?: boolean, giteaHosts?: string[], previous?: any }} options
 *   The token is for GitHub. It isn't sent anywhere else. If a service doesn't
 *   answer, the item's card comes from previous, an earlier data file's contents,
 *   unless it's too old.
 * @returns {Promise<{ data: Data, refs: Ref[], unanswered: Set<string>, expired: Map<string, string | undefined> }>}
 *   The data to save, every item that was looked up, the keys of those whose
 *   service didn't answer, and the times of their last cards that weren't kept.
 * @throws {Error} If GitHub can't be asked, or there's nothing to show, so that a
 *   caller doesn't replace a good file with a bad one.
 */
export async function collect(paths, { token, includePrivate, giteaHosts, previous }) {
  const refs = collectRefs(paths, { giteaHosts });
  if (refs.length === 0) {
    throw new Error(`no links to issues or PRs in ${paths.join(", ")}`);
  }
  const [fromGitHub, fromOthers] = await Promise.all([
    lookUpGitHub(
      refs.filter(({ service }) => service === "github"),
      { token, includePrivate },
    ),
    lookUpOthers(refs.filter(({ service }) => service !== "github")),
  ]);
  /** @type {Data["cards"]} */
  const found = { ...fromGitHub, ...fromOthers };
  // This is never an item on GitHub, because if that fails, so does all of this.
  const unanswered = new Set(
    refs.map(({ key }) => key).filter((key) => !Object.hasOwn(found, key)),
  );
  /** @type {Map<string, string | undefined>} */
  const expired = new Map();
  for (const key of unanswered) {
    const card = previousCard(previous, key);
    if (card) {
      const age = Date.now() - Date.parse(card.checkedAt);
      // A time far in the future is wrong, and would keep the card until then. This is
      // also false if the time isn't valid.
      if (Math.abs(age) <= MAX_KEPT_DAYS * DAY_MS) {
        found[key] = card;
      } else {
        expired.set(key, card.checkedAt);
      }
    }
  }
  // If a card has expired, its title has to go, even if that leaves no cards.
  if (!Object.values(found).some(Boolean) && expired.size === 0) {
    throw new Error(
      `no cards to write, so any earlier file stays as it was (${whyNone(refs, unanswered)})`,
    );
  }
  // Keep the file in a steady order, because the lookups finish in any order.
  const cards = Object.fromEntries(
    refs.filter(({ key }) => Object.hasOwn(found, key)).map(({ key }) => [key, found[key]]),
  );
  const data = /** @type {Data} */ ({ version: 1, checkedAt: new Date().toISOString(), cards });
  return { data, refs, unanswered, expired };
}
