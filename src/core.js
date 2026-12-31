// Show a card for a link to an issue or PR, on hover or keyboard focus. If
// anything fails, there's no card, and the link works as usual.

import { cached, parseTTL } from "./cache.js";
import { isDarkBehind, place } from "./page.js";
import { parseRef } from "./ref.js";
import { render, spoken, statusElement } from "./render.js";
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
   * @type {{ link: HTMLAnchorElement, ref: Ref, card?: HTMLElement, undescribe?: () => void, speak?: boolean } | null}
   */
  let active = null;
  /**
   * What screen readers read out when a card opens on keyboard focus. By then, they
   * have already read the link, so its new description isn't enough.
   * @type {HTMLElement | undefined}
   */
  let status;
  /** @type {ReturnType<typeof setTimeout>[]} */
  let openTimers = [];
  /** @type {ReturnType<typeof setTimeout> | undefined} */
  let hideTimer;

  function close() {
    openTimers.forEach(clearTimeout);
    openTimers = [];
    clearTimeout(hideTimer);
    active?.undescribe?.();
    active?.card?.remove();
    status?.replaceChildren();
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
    target.undescribe = describe(link, card);
    if (target.speak) {
      status?.replaceChildren(...spoken(ref, found.card));
    }
  }

  const listeners = new AbortController();
  /**
   * @template {keyof DocumentEventMap} K
   * @param {K} type
   * @param {(event: DocumentEventMap[K]) => void} listener
   * @param {Document | ShadowRoot} [root]
   */
  function on(type, listener, root = document) {
    // Capture, so that a site's stopPropagation() doesn't hide an event.
    root.addEventListener(type, /** @type {EventListener} */ (listener), {
      capture: true,
      passive: true,
      signal: listeners.signal,
    });
  }

  /** @type {WeakSet<Document | ShadowRoot>} */
  const watched = new WeakSet();
  /**
   * Listen for the events that tell where the reader is. When the pointer or focus
   * moves within a shadow root, or something scrolls there, only that root gets the
   * event. An event that crosses into it reaches both, which does no harm.
   * @param {Document | ShadowRoot} root
   */
  function watch(root) {
    if (watched.has(root)) {
      return;
    }
    watched.add(root);
    on("pointerover", onPointer, root);
    // The pointer can also leave the window.
    on("pointerout", closeSoon, root);
    on("focusin", onFocus, root);
    on("focusout", closeSoon, root);
    on("scroll", onScroll, root);
  }

  /**
   * The first event from a shadow root comes from outside it, so it gets here.
   * @param {Event} event
   */
  function watchRootsOf(event) {
    for (const target of event.composedPath()) {
      if (target instanceof ShadowRoot) {
        watch(target);
      }
    }
  }

  /** @param {PointerEvent} event */
  function onPointer(event) {
    watchRootsOf(event);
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

  /** @param {FocusEvent} event */
  function onFocus(event) {
    watchRootsOf(event);
    const link = linkOf(event);
    // Not after a click, which would leave a card open.
    if (!link?.matches(":focus-visible")) {
      return;
    }
    openSoon(link);
    if (active?.link === link && !active.card) {
      active.speak = true;
      // Screen readers notice only what changes in an element that's already there,
      // so add it before the card opens.
      status ??= statusElement();
      if (!status.isConnected) {
        document.body.append(status);
      }
    }
  }

  /**
   * A card scrolls with the page, but not with a scrolling box inside it.
   * @param {Event} event
   */
  function onScroll(event) {
    if (active?.card && event.target instanceof Element && event.target.contains(active.link)) {
      close();
    }
  }

  watch(document);
  // The pointer may have reached a link before this script loaded.
  document.addEventListener("pointermove", onPointer, {
    capture: true,
    once: true,
    passive: true,
    signal: listeners.signal,
  });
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

  function destroy() {
    close();
    status?.remove();
    listeners.abort();
    if (global[RUNNING] === destroy) {
      delete global[RUNNING];
    }
  }
  global[RUNNING] = destroy;
  return { destroy };
}

/**
 * Make a card the description of its link, for screen readers. The site may have
 * a description of its own, which stays.
 * @param {Element} link
 * @param {Element} card
 * @returns {() => void} Undo this.
 */
function describe(link, card) {
  if (link.getRootNode() !== document) {
    return describeInShadow(link, card);
  }
  setDescribedBy(link, [...describedBy(link), card.id]);
  // The site may have changed its own IDs since.
  return () =>
    setDescribedBy(
      link,
      describedBy(link).filter((id) => id !== card.id),
    );
}

/**
 * The same, for a link in a shadow root. An ID there can't refer to the card,
 * which is outside, but a reference to the element can.
 * @param {Element} link
 * @param {Element} card
 * @returns {() => void}
 */
function describeInShadow(link, card) {
  const ids = describedBy(link);
  const elements = link.ariaDescribedByElements;
  if (elements === undefined) {
    // An older browser, so there's no description.
    return () => {};
  }
  // This empties the attribute.
  link.ariaDescribedByElements = [...(elements ?? []), card];
  return () => {
    if (describedBy(link).length > 0) {
      // The site has changed it since.
      return;
    }
    if (ids.length > 0) {
      setDescribedBy(link, ids);
    } else {
      link.ariaDescribedByElements = elements;
    }
  };
}

/** @param {Element} link */
function describedBy(link) {
  return (link.getAttribute("aria-describedby") ?? "").split(/\s+/).filter(Boolean);
}

/**
 * @param {Element} link
 * @param {string[]} ids
 */
function setDescribedBy(link, ids) {
  if (ids.length > 0) {
    link.setAttribute("aria-describedby", ids.join(" "));
  } else {
    link.removeAttribute("aria-describedby");
  }
}
