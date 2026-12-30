// How a card fits the page around it: where it goes, and whether it's dark.

/** @typedef {{ left: number, top: number, right: number, bottom: number }} Box */

/**
 * Place a card above its link, or below if there's more room there.
 * @param {Box} link
 * @param {{ width: number, height: number }} card
 * @param {{ width: number, height: number }} viewport
 * @param {{ gap: number, edge: number }} space Around the link, and at the edges
 *   of the viewport.
 * @returns {{ left: number, top: number }} Relative to the viewport.
 */
export function place(link, card, viewport, { gap, edge }) {
  const roomAbove = link.top - gap - edge;
  const roomBelow = viewport.height - link.bottom - gap - edge;
  const above = card.height <= roomAbove || roomAbove >= roomBelow;
  const center = (link.left + link.right) / 2;
  const maxLeft = viewport.width - edge - card.width;
  return {
    left: Math.max(edge, Math.min(center - card.width / 2, maxLeft)),
    top: above ? link.top - gap - card.height : link.bottom + gap,
  };
}

/**
 * The lightness of a computed CSS color, from 0 to 1, or null if it's mostly
 * transparent or in a format that this doesn't know.
 * @param {string} color
 * @returns {number | null}
 */
export function lightness(color) {
  const match = /^(\w+)\((.*)\)$/.exec(color.trim());
  if (!match) {
    return null;
  }
  const [, format, args] = match;
  // Drop the color space of a value such as "color(srgb 1 1 1 / 0.5)".
  const [a, b, c, alpha = 1] = (args.match(/(?<![\w-])-?[\d.]+(?:e-?\d+)?/g) ?? []).map(Number);
  if (a === undefined || alpha < 0.5) {
    return null;
  }
  switch (format) {
    case "rgb":
    case "rgba":
      return (0.299 * a + 0.587 * b + 0.114 * c) / 255;
    case "color":
      return 0.299 * a + 0.587 * b + 0.114 * c;
    case "oklab":
    case "oklch":
      return a;
    case "lab":
    case "lch":
      return a / 100;
    default:
      return null;
  }
}

/**
 * Whether the page is dark behind an element. This looks at the page's colors
 * instead of the reader's system setting, because many sites have only a light
 * theme, or have their own switch.
 * @param {Element} element
 */
export function isDarkBehind(element) {
  for (let el = /** @type {Element | null} */ (element); el; el = parentOf(el)) {
    const value = lightness(getComputedStyle(el).backgroundColor);
    if (value !== null) {
      return value < 0.5;
    }
  }
  // Nothing sets a background, so the browser's own shows. It's dark only if the
  // page says that it supports that.
  const scheme = getComputedStyle(document.documentElement).colorScheme;
  return (
    /\bdark\b/.test(scheme) &&
    (!/\blight\b/.test(scheme) || matchMedia("(prefers-color-scheme: dark)").matches)
  );
}

/** @param {Element} el */
function parentOf(el) {
  const root = el.getRootNode();
  return el.parentElement ?? (root instanceof ShadowRoot ? root.host : null);
}
