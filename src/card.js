// What a card says. Nothing here needs a browser.

/**
 * The facts that a card shows.
 * @typedef {object} Card
 * @property {"issue" | "pr"} type
 * @property {"open" | "draft" | "merged" | "closed" | "not_planned" | "duplicate" | "done"} state
 * @property {string} [label] What to call the state, such as "In Review", if not
 *   its usual name.
 * @property {string} title
 * @property {string} [author]
 * @property {string} [date] When the item reached its state, or was opened if it's
 *   still open. An ISO 8601 string.
 * @property {number} [additions] PRs only.
 * @property {number} [deletions] PRs only.
 */

const DAY_MS = 24 * 60 * 60 * 1000;

// Each state's label, the verb for its date, and its icon on a PR and an issue.
const STATES = {
  open: ["Open", "opened", "git-pull-request", "issue-opened"],
  draft: ["Draft", "opened", "git-pull-request-draft", "issue-opened"],
  merged: ["Merged", "merged", "git-merge", "issue-closed"],
  closed: ["Closed", "closed", "git-pull-request-closed", "issue-closed"],
  not_planned: ["Closed as not planned", "closed", "git-pull-request-closed", "skip"],
  duplicate: ["Closed as duplicate", "closed", "git-pull-request-closed", "skip"],
  done: ["Done", "resolved", "git-merge", "issue-closed"],
};

/**
 * Whether a value is a card that this version can show. A data file or a custom
 * source can return anything.
 * @param {any} card
 * @returns {card is Card}
 */
export function isCard(card) {
  return (
    typeof card?.title === "string" &&
    ["string", "undefined"].includes(typeof card.author) &&
    ["string", "undefined"].includes(typeof card.label) &&
    (card.date === undefined ||
      (typeof card.date === "string" && !Number.isNaN(Date.parse(card.date)))) &&
    Object.hasOwn(STATES, card.state)
  );
}

/**
 * Split a title into plain text and the code between backticks.
 * @param {string} title
 */
export function titleParts(title) {
  return title
    .split(/(`[^`]+`)/)
    .filter(Boolean)
    .map((text) =>
      /^`[^`]+`$/.test(text) ? { text: text.slice(1, -1), code: true } : { text, code: false },
    );
}

/** @param {string | number} date */
function formatDate(date) {
  return new Date(date).toLocaleDateString("en-US", { dateStyle: "medium" });
}

/**
 * @param {string} sign
 * @param {number | undefined} count
 */
function formatCount(sign, count) {
  return Number.isInteger(count) ? sign + Number(count).toLocaleString("en-US") : null;
}

/**
 * Turn a card's facts into its text.
 * @param {Card} card
 * @param {number} checkedAt When the facts were looked up, in epoch milliseconds.
 * @param {number} [now]
 */
export function cardText(card, checkedAt, now = Date.now()) {
  const [label, verb, prIcon, issueIcon] = STATES[card.state];
  const canChange = card.state === "open" || card.state === "draft";
  return {
    label: card.label ?? label,
    icon: card.type === "pr" ? prIcon : issueIcon,
    date: card.date ? `${verb} ${formatDate(card.date)}` : null,
    additions: formatCount("+", card.additions),
    deletions: formatCount("-", card.deletions),
    note: canChange && now - checkedAt > DAY_MS ? `Status as of ${formatDate(checkedAt)}` : null,
  };
}
