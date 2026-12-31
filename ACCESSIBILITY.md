# Accessibility

A card adds to a link, and never replaces it. If there's no card, the link works as usual. This page
covers what works today, and what doesn't yet.

## What works

- **Keyboard:** a card opens when a link gets keyboard focus, and closes when focus leaves.
- **Closing a card:** press Escape. The focus or the pointer can stay where it is.
- **Pointer:** a card stays open while the pointer is on it, so you can move onto it to read it.
- **Text size:** the card grows if you set a larger font size in your browser.
- **Contrast:** with the default colors, all text has a contrast of at least 5:1 with the card, on both
  the light and dark cards. A site can change the colors, and is then responsible for the contrast.
- **Color:** each state has a name and an icon, and line counts have a plus or minus sign, so nothing
  depends on color alone.
- **Screen readers:** the card is a tooltip, and is the link's description while it's open.

## Known limits

- **Screen readers may not read a card by themselves.** It opens at least 0.3 seconds after the link
  gets focus, when a screen reader may already have read the link. This hasn't been tested with screen
  readers yet.
- **A link inside a shadow root has no description** for screen readers, though its card is shown.
- **Cards are always in English,** except for titles and some of Jira's status names. They aren't marked
  as English, so on a page in another language, a screen reader may mispronounce them.
- **There are no cards on touch screens,** because a tap follows the link.
- **High contrast modes,** such as Windows contrast themes, haven't been tested.

If you run a site, don't rely on a card for anything that readers need to know. Say it on the page too.

## Reporting a barrier

[Open an issue](https://github.com/neilotoole/link-hovercard/issues/new/choose). A short description is
enough. If you can, add the page, your browser, and any assistive technology that you use.

## Contributing

If you change the card, check that it still works with only a keyboard, at a larger browser font size,
and in both light and dark. See [CONTRIBUTING.md](CONTRIBUTING.md).
