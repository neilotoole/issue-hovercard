// The card's styles. They're in a shadow root, so the site's styles don't change
// the card, and the card's don't change the site. A site can set the
// --issue-hovercard-* properties. The card uses the font of the page.
//
// Sizes are in px, because a site can set its own rem.
export const CSS = `
:host {
  --bg: var(--issue-hovercard-bg, #fff);
  --border: var(--issue-hovercard-border, #d1d9e0);
  --text: var(--issue-hovercard-text, #1f2328);
  --muted: var(--issue-hovercard-muted, #59636e);
  --open: var(--issue-hovercard-open, #1a7f37);
  --merged: var(--issue-hovercard-merged, #8250df);
  --closed: var(--issue-hovercard-closed, #cf222e);

  /* A site's reset, such as "* { margin: 0 }", applies to this element, but not
     to the ones inside it. In a shadow root, !important beats the site's styles. */
  display: block !important;
  position: absolute !important;
  inset: var(--y) auto auto var(--x) !important;
  box-sizing: border-box !important;
  width: max-content !important;
  max-width: min(416px, calc(100vw - 16px)) !important;
  height: auto !important;
  margin: 0 !important;
  padding: 0 !important;
  overflow: visible !important;
  background: none !important;
  border: 0 !important;
}

.card {
  padding: 12px 14px;
  color: var(--text);
  background: var(--bg);
  border: 1px solid var(--border);
  border-radius: 8px;
  box-shadow: 0 8px 24px rgb(0 0 0 / 0.2);
  font-size: 14px;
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
  --bg: var(--issue-hovercard-bg, #161b22);
  --border: var(--issue-hovercard-border, #3d444d);
  --text: var(--issue-hovercard-text, #f0f6fc);
  --muted: var(--issue-hovercard-muted, #9198a1);
  --open: var(--issue-hovercard-open, #3fb950);
  --merged: var(--issue-hovercard-merged, #ab7df8);
  --closed: var(--issue-hovercard-closed, #f85149);
}

.header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  margin-bottom: 6px;
}

.ref, .meta, .note { color: var(--muted); font-size: 13px; }

.state {
  display: inline-flex;
  flex-shrink: 0;
  align-items: center;
  gap: 4px;
  padding: 1px 8px;
  color: var(--muted);
  border: 1px solid currentcolor;
  border-radius: 2em;
  font-size: 12px;
  font-weight: 700;
}

.state svg { width: 14px; height: 14px; fill: currentcolor; }
.open, .additions { color: var(--open); }
.merged, .done { color: var(--merged); }
.closed, .deletions { color: var(--closed); }
.title { margin-bottom: 6px; font-weight: 700; }
.note { margin-top: 4px; }
code { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 0.92em; }
`;
