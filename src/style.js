// The card's styles. They're in a shadow root, so the site's styles don't change
// the card, and the card's don't change the site. A site can set the
// --link-hovercard-* properties. The card uses the font of the page.
//
// Sizes are multiples of --u, which is 1px at the usual browser font size, and
// more if the reader or the site sets a larger one. It's never less, because some
// sites set a small rem.
export const CSS = `
:host {
  --u: max(1px, 0.0625rem);
  --bg: var(--link-hovercard-bg, #fff);
  --border: var(--link-hovercard-border, #d1d9e0);
  --text: var(--link-hovercard-text, #1f2328);
  --muted: var(--link-hovercard-muted, #59636e);
  --open: var(--link-hovercard-open, #1a7f37);
  --merged: var(--link-hovercard-merged, #8250df);
  --closed: var(--link-hovercard-closed, #cf222e);
  /* Mixed into a status label, for contrast. A site can't change it. */
  --ink: #1f2328;

  /* A site's reset, such as "* { margin: 0 }", applies to this element, but not
     to the ones inside it. In a shadow root, !important beats the site's styles. */
  display: block !important;
  position: absolute !important;
  inset: var(--y) auto auto var(--x) !important;
  box-sizing: border-box !important;
  width: max-content !important;
  max-width: min(calc(416 * var(--u)), calc(100vw - 16px)) !important;
  height: auto !important;
  margin: 0 !important;
  padding: 0 !important;
  overflow: visible !important;
  background: none !important;
  border: 0 !important;
}

.card {
  padding: calc(12 * var(--u)) calc(14 * var(--u));
  color: var(--text);
  background: var(--bg);
  border: 1px solid var(--border);
  border-radius: 8px;
  box-shadow: 0 8px 24px rgb(0 0 0 / 0.2);
  font-size: calc(14 * var(--u));
  font-style: normal;
  font-weight: 400;
  line-height: 1.45;
  letter-spacing: normal;
  overflow-wrap: anywhere;
  text-align: start;
  text-indent: 0;
  text-transform: none;
  white-space: normal;
}

:host([data-theme="dark"]) {
  --bg: var(--link-hovercard-bg, #161b22);
  --border: var(--link-hovercard-border, #3d444d);
  --text: var(--link-hovercard-text, #f0f6fc);
  --muted: var(--link-hovercard-muted, #9198a1);
  --open: var(--link-hovercard-open, #3fb950);
  --merged: var(--link-hovercard-merged, #ab7df8);
  --closed: var(--link-hovercard-closed, #f85149);
  --ink: #f0f6fc;
}

.header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: calc(16 * var(--u));
  margin-bottom: calc(6 * var(--u));
}

.ref, .meta, .note { color: var(--muted); font-size: calc(13 * var(--u)); }

.state {
  --state: var(--muted);
  display: inline-flex;
  flex-shrink: 0;
  align-items: center;
  box-sizing: border-box;
  /* A longer status wraps, and leaves room for the reference beside it. */
  max-width: min(calc(240 * var(--u)), 60vw);
  gap: calc(4 * var(--u));
  padding: 1px calc(8 * var(--u));
  /* The ink keeps the label readable on the tint, in light and dark. */
  color: color-mix(in srgb, var(--state) 80%, var(--ink));
  background: color-mix(in srgb, var(--state) 15%, transparent);
  /* A high contrast mode removes the tint, and makes this border visible. */
  border: 1px solid transparent;
  border-radius: 2em;
  font-size: calc(12 * var(--u));
  font-weight: 700;
  /* This is the root font size, or 16px if that's larger. So if the root font size
     is a whole number of pixels, the pill's height is too, with the icon in the
     middle. */
  line-height: calc(16 * var(--u));
}

/* The size that the icons were drawn for. At another, their lines are blurred. */
.state svg { flex-shrink: 0; width: calc(16 * var(--u)); height: calc(16 * var(--u)); fill: currentcolor; }
.state.open { --state: var(--open); }
.state.merged, .state.done { --state: var(--merged); }
.state.closed { --state: var(--closed); }
.additions { color: var(--open); }
.deletions { color: var(--closed); }
.title { margin-bottom: calc(6 * var(--u)); font-weight: 700; }
.note { margin-top: calc(4 * var(--u)); }
code { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 0.92em; }
`;
