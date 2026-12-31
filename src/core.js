// Show a card for a link to an issue or PR, on hover or keyboard focus. If
// anything fails, there's no card, and the link works as usual.

import { cached, parseTTL } from "./cache.js";
import { isDarkBehind, place } from "./page.js";
import { parseRef } from "./ref.js";
import { render } from "./render.js";
import { chain, fileSource, functionSource, liveSource, remember } from "./sources.js";

/** @typedef {import("./card.js").Card} Card */
/** @typedef {import("./ref.js").Ref} Ref */

/**
 * @typedef {object} Options
 * @property {("live" | string | ((ref: Ref) => Card | null | undefined | Promise<Card | null | undefined>))[]} [sources]
 *   Where to look up cards, in order: "live" to ask the item's own service,
 *   the URL of a JSON file, or your own function. The default is ["live"].
 * @property {{ ttl: number | string }} [cache] Keep cards in the reader's
 *   browser for this long: milliseconds, or a string such as "10m" or "1h". By
 *   default, a card is kept only until the reader leaves the page.
 * @property {string[]} [giteaHosts] Hosts that run Gitea or Forgejo, such as
 *   "git.example.com". Codeberg and gitea.com are already known.
 * @property {"auto" | "light" | "dark"} [theme] By default, a card is dark if
 *   the page is dark behind its link.
 */

// Don't look up a link that the pointer only passes over.
const LOOKUP_DELAY_MS = 100;
const SHOW_DELAY_MS = 300;
// Long enough to move the pointer from the link to its card.
const HIDE_DELAY_MS = 200;
const SPACE = { gap: 6, edge: 8 };

// The running instance's destroy function is at this key on window, so that a
// page with two copies of the script doesn't show two cards.
const RUNNING = Symbol.for("link-hovercard");

/** @param {Options} options */
function lookupFor({ sources = ["live"], cache }) {
  if (!Array.isArray(sources) || sources.length === 0) {
    throw new TypeError("link-hovercard: sources must be an array with at least one source");
  }
  const all = sources.map((source) => {
    if (typeof source === "function") {
      return functionSource(source);
    }
    if (typeof source !== "string" || !source) {
      throw new TypeError(`link-hovercard: invalid source: ${JSON.stringify(source)}`);
    }
    return source === "live" ? liveSource() : fileSource(source);
  });
  const lookup = chain(all);
  return remember(cache ? cached(lookup, parseTTL(cache.ttl)) : lookup);
}

/**
 * Find the link that an event is about.
 * @param {Event} event
 */
function linkOf(event) {
  // The path includes links in shadow roots.
  for (const target of event.composedPath()) {
    if (target instanceof HTMLAnchorElement) {
      return target;
    }
  }
  return null;
}

/**
 * Start showing cards, for the links on the page now and any added later. If it's
 * already running, the new options replace the old ones.
 * @param {Options} [options]
 * @returns {{ destroy: () => void }}
 */
export function init(options = {}) {
  const { theme = "auto", giteaHosts } = options;
  if (!["auto", "light", "dark"].includes(theme)) {
    throw new TypeError(`link-hovercard: invalid theme: ${JSON.stringify(theme)}`);
  }
  const lookup = lookupFor(options);
  const global = /** @type {any} */ (window);
  global[RUNNING]?.();
  if (!("popover" in HTMLElement.prototype)) {
    return { destroy() {} };
  }

  /**
   * The link whose card is open or about to open. Only one card is open at a time.
   * @type {{ link: HTMLAnchorElement, ref: Ref, card?: HTMLElement } | null}
   */
  let active = null;
  /** @type {ReturnType<typeof setTimeout>[]} */
  let openTimers = [];
  /** @type {ReturnType<typeof setTimeout> | undefined} */
  let hideTimer;

  function close() {
    openTimers.forEach(clearTimeout);
    openTimers = [];
    clearTimeout(hideTimer);
    if (active?.card) {
      describedBy(active.link, active.card.id, false);
      active.card.remove();
    }
    active = null;
  }

  // Whether the reader is still on the link or its card.
  function inUse() {
    return active?.link.matches(":hover, :focus-visible") || active?.card?.matches(":hover");
  }

  function closeSoon() {
    if (!active || inUse()) {
      return;
    }
    clearTimeout(hideTimer);
    hideTimer = setTimeout(() => {
      if (!inUse()) {
        close();
      }
    }, HIDE_DELAY_MS);
  }

  /**
   * @param {HTMLAnchorElement} link
   * @param {number} [x] Where the pointer is.
   * @param {number} [y]
   */
  function openSoon(link, x, y) {
    if (active?.link === link) {
      return;
    }
    const ref = parseRef(link.href, { giteaHosts });
    if (!ref) {
      return;
    }
    close();
    const mine = { link, ref };
    active = mine;
    /** @type {ReturnType<typeof lookup>} */
    let found;
    openTimers = [
      setTimeout(() => {
        found = lookup(ref);
      }, LOOKUP_DELAY_MS),
      setTimeout(async () => {
        const result = await found;
        // While that loaded, the reader may have moved to another link.
        if (active !== mine || !result) {
          return;
        }
        if (inUse()) {
          open(mine, result, x, y);
        } else {
          close();
        }
      }, SHOW_DELAY_MS),
    ];
  }

  /**
   * @param {NonNullable<typeof active>} target
   * @param {import("./sources.js").Found} found
   * @param {number} [x]
   * @param {number} [y]
   */
  function open(target, found, x = 0, y = 0) {
    const { link, ref } = target;
    const card = render(ref, found, theme === "auto" ? isDarkBehind(link) : theme === "dark");
    card.id = "link-hovercard";
    target.card = card;
    document.body.append(card);
    card.showPopover();

    // A link that wraps has a box for each line. Use the one under the pointer.
    const boxes = [...link.getClientRects()];
    const box =
      boxes.find((b) => x >= b.left && x <= b.right && y >= b.top && y <= b.bottom) ??
      boxes[0] ??
      link.getBoundingClientRect();
    const { clientWidth: width, clientHeight: height } = document.documentElement;
    const { left, top } = place(box, card.getBoundingClientRect(), { width, height }, SPACE);
    // The card is placed on the page, so it scrolls with the link.
    card.style.setProperty("--x", `${left + scrollX}px`);
    card.style.setProperty("--y", `${top + scrollY}px`);
    describedBy(link, card.id, true);
  }

  const listeners = new AbortController();
  /**
   * @template {keyof DocumentEventMap} K
   * @param {K} type
   * @param {(event: DocumentEventMap[K]) => void} listener
   */
  function on(type, listener) {
    // Capture, so that a site's stopPropagation() doesn't hide an event.
    document.addEventListener(type, listener, {
      capture: true,
      passive: true,
      signal: listeners.signal,
    });
  }

  /** @param {PointerEvent} event */
  function onPointer(event) {
    const link = linkOf(event);
    // Moving within a link, such as onto code in its text, mustn't bring back a
    // card that the reader closed.
    const within = event.relatedTarget instanceof Node && link?.contains(event.relatedTarget);
    // A tap follows the link.
    if (link && !within && event.pointerType !== "touch") {
      openSoon(link, event.clientX, event.clientY);
    }
    closeSoon();
  }
  on("pointerover", onPointer);
  // The pointer may have reached a link before this script loaded.
  document.addEventListener("pointermove", onPointer, {
    capture: true,
    once: true,
    passive: true,
    signal: listeners.signal,
  });
  // The pointer can also leave the window.
  on("pointerout", closeSoon);
  on("focusin", (event) => {
    const link = linkOf(event);
    // Not after a click, which would leave a card open.
    if (link?.matches(":focus-visible")) {
      openSoon(link);
    }
  });
  on("focusout", closeSoon);
  on("click", (event) => {
    if (active && linkOf(event) === active.link) {
      close();
    }
  });
  // When a drag starts, Chrome says that the pointer left while the link still
  // matches :hover, so closeSoon() would leave the card open.
  on("dragstart", close);
  on("keydown", (event) => {
    if (event.key === "Escape") {
      close();
    }
  });
  // A card scrolls with the page, but not with a scrolling box inside it.
  on("scroll", (event) => {
    if (active?.card && event.target instanceof Element && event.target.contains(active.link)) {
      close();
    }
  });

  function destroy() {
    close();
    listeners.abort();
    if (global[RUNNING] === destroy) {
      delete global[RUNNING];
    }
  }
  global[RUNNING] = destroy;
  return { destroy };
}

/**
 * Add an ID to a link's aria-describedby, or remove it. The site may have its
 * own IDs there.
 * @param {Element} link
 * @param {string} id
 * @param {boolean} add
 */
function describedBy(link, id, add) {
  const ids = (link.getAttribute("aria-describedby") ?? "").split(/\s+/).filter(Boolean);
  const others = ids.filter((other) => other !== id);
  const next = add ? [...others, id] : others;
  if (next.length > 0) {
    link.setAttribute("aria-describedby", next.join(" "));
  } else {
    link.removeAttribute("aria-describedby");
  }
}
