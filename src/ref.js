// Parse links to issues and pull requests. The browser script and the data
// collector (src/collect.js) share this file.

/** @typedef {"github" | "gitlab" | "gitea" | "bitbucket" | "jira"} Service */

/**
 * An issue or pull request that a link points to.
 * @typedef {object} Ref
 * @property {Service} service Forgejo is the same as Gitea here.
 * @property {string} host Such as "gitlab.com", in lowercase.
 * @property {string} project Such as "owner/repo", or for Jira, the path of the
 *   site on its host, which is usually empty.
 * @property {string} id Such as "123", or "KAFKA-1" for Jira.
 * @property {"issue" | "pr"} type What the URL says it is. A GitLab merge request
 *   is a "pr". GitHub and Gitea redirect an issue URL to the PR with that number,
 *   so an "issue" there can turn out to be a PR.
 * @property {string} label What to call it, such as "owner/repo #123".
 * @property {string} key Its key in a data file, in lowercase. On GitHub it's such
 *   as "owner/repo#123". Elsewhere it starts with the host.
 */

/**
 * @typedef {object} ParseOptions
 * @property {string[]} [giteaHosts] More hosts that run Gitea or Forgejo. Their
 *   links don't look different enough from other sites' to recognize.
 */

const URL_PARTS = /^https?:\/\/([\w.-]+(?::\d+)?)(\/[^?#]*)/i;
// At most nine digits, because GitHub rejects a number too big for a 32-bit integer.
const GITHUB = /^\/([\w.-]+\/[\w.-]+)\/(issues|pull)\/(\d{1,9})(?:\/|$)/i;
const GITEA = /^\/([\w.-]+\/[\w.-]+)\/(issues|pulls)\/(\d{1,9})(?:\/|$)/i;
const BITBUCKET = /^\/([\w.-]+\/[\w.-]+)\/(pull-requests)\/(\d{1,9})(?:\/|$)/i;
// GitLab puts "/-/" after a project's path, which can have any number of groups.
const GITLAB =
  /^\/((?!groups\/)[\w.-]+(?:\/[\w.-]+)+?)\/-\/(issues|work_items|merge_requests)\/(\d{1,9})(?:\/|$)/i;
// Its older URLs didn't have that.
const GITLAB_OLD =
  /^\/(?!.*\/-\/)([\w.-]+(?:\/[\w.-]+)+?)\/(issues|merge_requests)\/(\d{1,9})(?:\/|$)/i;
const JIRA = /^(\/[\w./-]+)?\/browse\/([A-Z][A-Z0-9_]*-\d+)(?:\/|$)/;

const GITEA_HOSTS = ["codeberg.org", "gitea.com"];

/**
 * Parse the URL of an issue or PR. Returns null for any other URL.
 * @param {string} url
 * @param {ParseOptions} [options]
 * @returns {Ref | null}
 */
export function parseRef(url, { giteaHosts = [] } = {}) {
  const parts = URL_PARTS.exec(url);
  if (!parts) {
    return null;
  }
  // GitHub's and Bitbucket's "www" names redirect to the usual ones.
  const host = parts[1].toLowerCase().replace(/^www\.(?=(github\.com|bitbucket\.org)$)/, "");
  const path = parts[2];
  if (host === "github.com") {
    return numbered("github", host, GITHUB.exec(path));
  }
  if (host === "bitbucket.org") {
    return numbered("bitbucket", host, BITBUCKET.exec(path));
  }
  if (GITEA_HOSTS.includes(host) || giteaHosts.some((name) => name.toLowerCase() === host)) {
    return numbered("gitea", host, GITEA.exec(path));
  }
  const jira = JIRA.exec(path);
  if (jira) {
    const [, project = "", id] = jira;
    const key = `${host}${project}/${id}`.toLowerCase();
    return { service: "jira", host, project, id, type: "issue", label: id, key };
  }
  const gitlab = GITLAB.exec(path) ?? (host === "gitlab.com" ? GITLAB_OLD.exec(path) : null);
  return numbered("gitlab", host, gitlab);
}

/**
 * @param {Service} service
 * @param {string} host
 * @param {RegExpExecArray | null} match The project, kind and number.
 * @returns {Ref | null}
 */
function numbered(service, host, match) {
  if (!match) {
    return null;
  }
  const [, project, kind, digits] = match;
  const id = String(Number(digits));
  const isPR = /^(pull|merge)/i.test(kind);
  // GitLab numbers issues and merge requests apart, and writes "!1" for the latter.
  const name = (service === "gitlab" && isPR ? "!" : "#") + id;
  const prefix = service === "github" ? "" : `${host}/`;
  return {
    service,
    host,
    project,
    id,
    type: isPR ? "pr" : "issue",
    label: `${project} ${name}`,
    // Names aren't case-sensitive on any of these.
    key: `${prefix}${project}${name}`.toLowerCase(),
  };
}
