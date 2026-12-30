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

  const facts = [card.author, info.date].filter((fact) => fact != null);
  const meta = element("div", "meta", ...(facts.length > 0 ? [facts.join(" · ")] : []));
  if (info.additions && info.deletions) {
    meta.append(
      " · ",
      element("span", "additions", info.additions),
      " ",
      element("span", "deletions", info.deletions),
    );
  }

  // An element name that no site's styles are likely to match.
  const host = document.createElement("issue-hovercard");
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
    element(
      "div",
      "header",
      element("span", "ref", ref.label),
      element("span", `state ${card.state}`, icon(info.icon), info.label),
    ),
    element(
      "div",
      "title",
      ...titleParts(card.title).map(({ text, code }) => (code ? element("code", "", text) : text)),
    ),
    ...(meta.hasChildNodes() ? [meta] : []),
  );
  if (info.note) {
    body.append(element("div", "note", info.note));
  }
  root.append(body);
  return host;
}
