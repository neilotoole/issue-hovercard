# Accessibility

A card adds to a link, and never replaces it. If there's no card, the link works as usual. This page
covers what works today, and what doesn't yet.

## What works

- **Keyboard:** a card opens when a link gets keyboard focus, and closes when focus leaves. In Safari,
  Tab skips links unless you turn that on in its Advanced settings, so press Option+Tab instead.
- **Closing a card:** press Escape. The focus or the pointer can stay where it is.
- **Pointer:** a card stays open while the pointer is on it, so you can move onto it to read it.
- **Text size:** the card grows if you set a larger font size in your browser.
- **Contrast:** with the default colors, all text has a contrast of at least 5:1 with the card, on both
  the light and dark cards. A site can change the colors, and is then responsible for the contrast.
- **Color:** each state has a name and an icon, and line counts have a plus or minus sign, so nothing
  depends on color alone.
- **High contrast:** in a high contrast mode, such as a Windows contrast theme, the card uses that
  mode's colors.
- **Screen readers:** the card is a tooltip, and is the link's description while it's open. For a link
  inside a shadow root, that needs a browser with
  [`ariaDescribedByElements`](https://developer.mozilla.org/en-US/docs/Web/API/Element/ariaDescribedByElements),
  which current versions of the major browsers have.
- **Language:** the card's own words are always in English, and are marked as English, so that a screen
  reader can pronounce them on a page in another language.

The tests check most of this in Chromium, Firefox and WebKit, and run
[axe](https://github.com/dequelabs/axe-core) on every kind of card.

## Known limits

- **Screen readers may not read a card by themselves.** It opens at least 0.3 seconds after the link
  gets focus, when a screen reader may already have read the link. This hasn't been tested with screen
  readers yet.
- **Titles have no language of their own,** because the script doesn't know it. A screen reader takes
  them to be in the page's language. The same goes for a site's own status names, such as Jira's.
- **There are no cards on touch screens,** because a tap follows the link.

If you run a site, don't rely on a card for anything that readers need to know. Say it on the page too.

## Reporting a barrier

[Open an issue](https://github.com/neilotoole/link-hovercard/issues/new/choose). A short description is
enough. If you can, add the page, your browser, and any assistive technology that you use.

## Contributing

If you change the card, check that it still works with only a keyboard, at a larger browser font size,
and in both light and dark. See [CONTRIBUTING.md](CONTRIBUTING.md).
