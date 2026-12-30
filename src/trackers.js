// How to ask each tracker about an item, without signing in. The browser script
// and the data collector (src/collect.js) share this file.

/** @typedef {import("./card.js").Card} Card */
/** @typedef {import("./ref.js").Ref} Ref */

const TIMEOUT_MS = 8000;

/**
 * @typedef {object} TrackerInfo
 * @property {(ref: Ref) => string} url Its API's URL for an item.
 * @property {(item: any) => Card} toCard
 * @property {string} [accept]
 * @property {boolean} [serverOnly] Its API refuses requests from other sites'
 *   pages, so only the collector can use it.
 */

/** @type {Record<import("./ref.js").Tracker, TrackerInfo>} */
export const TRACKERS = {
  github: {
    // Only the pulls API has a PR's line counts.
    url: ({ project, id, type }) =>
      `https://api.github.com/repos/${project}/${type === "pr" ? "pulls" : "issues"}/${id}`,
    toCard: fromGitHub,
    accept: "application/vnd.github+json",
  },
  gitea: {
    // This has PRs too.
    url: ({ host, project, id }) => `https://${host}/api/v1/repos/${project}/issues/${id}`,
    toCard: fromGitHub,
  },
  gitlab: {
    url: ({ host, project, id, type }) =>
      `https://${host}/api/v4/projects/${encodeURIComponent(project)}/` +
      `${type === "pr" ? "merge_requests" : "issues"}/${id}`,
    toCard: fromGitLab,
  },
  bitbucket: {
    url: ({ project, id }) =>
      `https://api.bitbucket.org/2.0/repositories/${project}/pullrequests/${id}`,
    toCard: fromBitbucket,
  },
  jira: {
    url: ({ host, project, id }) =>
      `https://${host}${project}/rest/api/2/issue/${id}` +
      "?fields=summary,status,created,resolutiondate,reporter",
    toCard: fromJira,
    serverOnly: true,
  },
};

/**
 * Ask a tracker about an item.
 * @param {Ref} ref
 * @param {Record<string, string>} [headers]
 */
export function ask(ref, headers) {
  const { url, accept = "application/json" } = TRACKERS[ref.tracker];
  return fetch(url(ref), {
    headers: { Accept: accept, ...headers },
    credentials: "omit",
    // The tracker doesn't need to know which page the reader is on.
    referrerPolicy: "no-referrer",
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
}

/**
 * Read a tracker's answer.
 * @param {Ref} ref
 * @param {Response} res
 * @returns {Promise<Card | null | undefined>} Null if the item isn't available to
 *   everyone, or undefined if the tracker didn't say.
 */
export async function readCard({ tracker }, res) {
  if (res.ok) {
    return TRACKERS[tracker].toCard(await res.json());
  }
  // GitHub also uses 403 for its rate limit.
  const refused = (res.status === 401 || res.status === 403) && tracker !== "github";
  return refused || res.status === 404 || res.status === 410 ? null : undefined;
}

/**
 * Turn an issue or PR from GitHub's REST API, or Gitea's copy of it, into a card.
 * @param {any} item
 * @returns {Card}
 */
export function fromGitHub(item) {
  // The issues API puts a PR's own fields in pull_request, and the pulls API doesn't.
  const mergedAt = item.merged_at ?? item.pull_request?.merged_at;
  const draft = item.draft ?? item.pull_request?.draft;
  const isPR = Boolean(item.pull_request || item.head);
  /** @type {Card["state"]} */
  let state = "closed";
  let date = item.closed_at;
  if (mergedAt) {
    state = "merged";
    date = mergedAt;
  } else if (item.state === "open") {
    state = draft ? "draft" : "open";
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
 * @param {any} item
 * @returns {Card}
 */
export function fromGitLab(item) {
  /** @type {Card["state"]} */
  let state = item.draft ? "draft" : "open";
  let date = item.created_at;
  if (item.state === "merged") {
    state = "merged";
    // An old merge request may not have this.
    date = item.merged_at;
  } else if (item.state === "closed") {
    state = "closed";
    date = item.closed_at;
  }
  return {
    // Only a merge request has a target branch.
    type: item.target_branch ? "pr" : "issue",
    state,
    title: item.title,
    author: item.author?.username,
    date: date ?? undefined,
  };
}

/**
 * @param {any} item
 * @returns {Card}
 */
export function fromBitbucket(item) {
  const card = {
    type: /** @type {const} */ ("pr"),
    title: item.title,
    author: item.author?.nickname,
  };
  if (item.state === "OPEN") {
    return { ...card, state: item.draft ? "draft" : "open", date: item.created_on };
  }
  // Bitbucket doesn't say when a PR was merged or declined.
  if (item.state === "MERGED") {
    return { ...card, state: "merged" };
  }
  return { ...card, state: "closed", label: item.state === "DECLINED" ? "Declined" : "Superseded" };
}

/**
 * @param {any} item
 * @returns {Card}
 */
export function fromJira({ fields }) {
  // A Jira site can name its own statuses. Each is in one of three categories.
  const done = fields.status.statusCategory?.key === "done";
  const date = done ? fields.resolutiondate : fields.created;
  return {
    type: "issue",
    state: done ? "done" : "open",
    label: fields.status.name,
    title: fields.summary,
    author: fields.reporter?.displayName,
    // Not every browser can read the "+0000" that Jira writes.
    date: date?.replace(/([+-]\d\d)(\d\d)$/, "$1:$2"),
  };
}
