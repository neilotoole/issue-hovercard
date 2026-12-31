// Build the element for a card.

import { cardText, titleParts } from "./card.js";
import { ICONS } from "./icons.js";
import { CSS } from "./style.js";

const SVG = "http://www.w3.org/2000/svg";

/** @type {CSSStyleSheet | undefined} */
let sheet;

/**
 * @param {string} tag
 * @param {string} className
 * @param {...(string | Node)} children
 */
function element(tag, className, ...children) {
  const el = document.createElement(tag);
  el.className = className;
  // append() adds a string as text, so a title can't add HTML.
  el.append(...children);
  return el;
}

/**
 * Mark text that this script wrote as English, because the page can be in another
 * language, and a screen reader would then mispronounce it.
 * @param {HTMLElement} el
 */
function english(el) {
  el.lang = "en";
  return el;
}

/** @param {string} name */
function icon(name) {
  const svg = document.createElementNS(SVG, "svg");
  svg.setAttribute("viewBox", "0 0 16 16");
  svg.setAttribute("aria-hidden", "true");
  const path = document.createElementNS(SVG, "path");
  path.setAttribute("d", ICONS[/** @type {keyof typeof ICONS} */ (name)]);
  svg.append(path);
  return svg;
}

/**
 * @param {import("./ref.js").Ref} ref
 * @param {import("./sources.js").Found} found
 * @param {boolean} dark
 * @returns {HTMLElement} A popover that isn't in the page yet.
 */
export function render(ref, { card, checkedAt }, dark) {
  const info = cardText(card, checkedAt);

  const state = element("span", `state ${card.state}`, icon(info.icon), info.label);
  if (card.label === undefined) {
    english(state);
  }

  const meta = element("div", "meta", ...(card.author ? [card.author] : []));
  if (info.date) {
    meta.append(...(card.author ? [" · "] : []), english(element("span", "date", info.date)));
  }
  if (info.additions && info.deletions) {
    meta.append(
      " · ",
      element("span", "additions", info.additions),
      " ",
      element("span", "deletions", info.deletions),
    );
  }

  // An element name that no site's styles are likely to match.
  const host = document.createElement("link-hovercard");
  host.popover = "manual";
  host.role = "tooltip";
  host.dataset.theme = dark ? "dark" : "light";
  const root = host.attachShadow({ mode: "open" });
  if (!sheet) {
    // Unlike a <style> element, this works on a site whose security policy
    // refuses inline styles.
    sheet = new CSSStyleSheet();
    sheet.replaceSync(CSS);
  }
  root.adoptedStyleSheets = [sheet];
  const body = element(
    "div",
    "card",
    element("div", "header", element("span", "ref", ref.label), state),
    element(
      "div",
      "title",
      ...titleParts(card.title).map(({ text, code }) => (code ? element("code", "", text) : text)),
    ),
    ...(meta.hasChildNodes() ? [meta] : []),
  );
  if (info.note) {
    body.append(english(element("div", "note", info.note)));
  }
  root.append(body);
  return host;
}

/**
 * What a screen reader says when a card opens, such as "Add a thing, Pull request
 * status: Merged". It's short, because a reader who tabs through a page hears it
 * for every link. The whole card is the link's description, for a reader who wants
 * the rest.
 * @param {import("./ref.js").Ref} ref
 * @param {import("./card.js").Card} card
 * @returns {(string | Node)[]}
 */
export function spoken({ service }, card) {
  const title = titleParts(card.title).map(({ text }) => text);
  const request = service === "gitlab" ? "Merge request" : "Pull request";
  const status = `${card.type === "pr" ? request : "Issue"} status: `;
  // The comma makes a screen reader pause. On its own, it could be read as a word.
  return [
    `${title.join("")}, `,
    ...(card.label === undefined
      ? [english(element("span", "", status + cardText(card, Date.now()).label))]
      : [english(element("span", "", status)), card.label]),
  ];
}

/**
 * Build the element that screen readers read out when its text changes. It can't be
 * seen, but it isn't hidden from them.
 */
export function statusElement() {
  const el = document.createElement("link-hovercard-status");
  el.setAttribute("role", "status");
  el.setAttribute("aria-live", "polite");
  const style = {
    display: "block",
    position: "fixed",
    inset: "0 auto auto 0",
    width: "1px",
    height: "1px",
    margin: "0",
    padding: "0",
    border: "0",
    overflow: "hidden",
    "clip-path": "inset(50%)",
    "white-space": "nowrap",
  };
  for (const [name, value] of Object.entries(style)) {
    // The site's styles apply to this element.
    el.style.setProperty(name, value, "important");
  }
  return el;
}
