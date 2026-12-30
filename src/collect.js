// Look up every GitHub issue and PR that some files link to, for a data file that
// the browser script can use as a source. This runs in Node, not in the browser.

import fs from "node:fs";
import path from "node:path";
import { parseRef } from "./ref.js";

/** @typedef {import("./card.js").Card} Card */
/** @typedef {import("./ref.js").Ref} Ref */

const GRAPHQL_URL = "https://api.github.com/graphql";
const TIMEOUT_MS = 30_000;
// GitHub can time out on a query for too many items.
const BATCH_SIZE = 100;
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
 * @returns {Ref[]} Each item once, in order.
 */
export function collectRefs(paths) {
  /** @type {Map<string, Ref>} */
  const refs = new Map();
  for (const file of listFiles(paths)) {
    const text = fs.readFileSync(file, "utf8");
    for (const [url] of text.matchAll(/https?:\/\/(?:www\.)?github\.com\/[\w./-]+/gi)) {
      // Drop the period of a sentence that ends with a URL.
      const ref = parseRef(url.replace(/\.+$/, ""));
      if (ref && !refs.has(ref.key)) {
        refs.set(ref.key, ref);
      }
    }
  }
  // Ignore case, as GitHub does.
  const order = new Intl.Collator("en", { sensitivity: "base" }).compare;
  return [...refs.values()].sort(
    (a, b) => order(a.owner, b.owner) || order(a.repo, b.repo) || a.number - b.number,
  );
}

/**
 * Build one GraphQL query for some items. Item N is at rN.item.
 * @param {Ref[]} refs
 */
export function buildQuery(refs) {
  const items = refs.map(
    ({ owner, repo, number }, i) =>
      `r${i}: repository(owner: ${JSON.stringify(owner)}, name: ${JSON.stringify(repo)}) {` +
      ` visibility item: issueOrPullRequest(number: ${number}) { ...card } }`,
  );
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
 * Look up the issues and PRs that some files link to.
 * @param {string[]} paths
 * @param {{ token: string, includePrivate?: boolean }} options
 * @returns {Promise<{ version: 1, checkedAt: string, cards: Record<string, Card | null> }>}
 * @throws {Error} If anything goes wrong, or there's nothing to show, so that a
 *   caller doesn't replace a good file with a bad one.
 */
export async function collect(paths, { token, includePrivate }) {
  const refs = collectRefs(paths);
  if (refs.length === 0) {
    throw new Error(`no links to GitHub issues or PRs in ${paths.join(", ")}`);
  }
  /** @type {Record<string, Card | null>} */
  const cards = {};
  for (let i = 0; i < refs.length; i += BATCH_SIZE) {
    const batch = refs.slice(i, i + BATCH_SIZE);
    const res = await fetch(GRAPHQL_URL, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "User-Agent": "issue-hovercard" },
      body: JSON.stringify({ query: buildQuery(batch) }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!res.ok) {
      throw new Error(`GitHub query failed: ${res.status} ${res.statusText}`);
    }
    Object.assign(cards, toCards(batch, await res.json(), { includePrivate }));
  }
  if (!Object.values(cards).some(Boolean)) {
    throw new Error("none of the linked issues and PRs are available");
  }
  return { version: 1, checkedAt: new Date().toISOString(), cards };
}
