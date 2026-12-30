// Parse links to GitHub issues and pull requests. The browser script and the
// data collector (src/collect.js) share this file.

/**
 * An issue or pull request that a link points to.
 * @typedef {object} Ref
 * @property {string} owner
 * @property {string} repo
 * @property {number} number
 * @property {"issue" | "pr"} type What the URL says it is. GitHub redirects an
 *   issue URL to the PR with that number, so an "issue" can turn out to be a PR.
 * @property {string} key Such as "owner/repo#123", in lowercase.
 */

// At most nine digits, because GitHub rejects a number too big for a 32-bit integer.
const REF =
  /^https?:\/\/(?:www\.)?github\.com\/([\w.-]+)\/([\w.-]+)\/(issues|pull)\/(\d{1,9})(?=[/?#]|$)/i;

/**
 * Parse the URL of a GitHub issue or PR. Returns null for any other URL.
 * @param {string} url
 * @returns {Ref | null}
 */
export function parseRef(url) {
  const match = REF.exec(url);
  if (!match) {
    return null;
  }
  const [, owner, repo, kind, digits] = match;
  const number = Number(digits);
  return {
    owner,
    repo,
    number,
    type: kind.toLowerCase() === "pull" ? "pr" : "issue",
    // GitHub numbers a repo's issues and PRs together, and ignores case in names.
    key: `${owner}/${repo}#${number}`.toLowerCase(),
  };
}
