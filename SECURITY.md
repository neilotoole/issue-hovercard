# Security Policy

## Supported versions

Only the latest release gets security fixes. A fix is a new version, so a site that loads the script
with a version in its URL, as the README shows, has to change that version to get it.

## Reporting a vulnerability

Report it privately, with GitHub's
[Report a vulnerability](https://github.com/neilotoole/link-hovercard/security/advisories/new) form.
Please don't open a public issue or pull request for it.

You'll get a reply within 14 days. Once a fix is released, the advisory is published.

## What counts

These are some of the things that would be a vulnerability:

- A title, or anything else in a card, that adds HTML or runs a script on the page.
- The Action or the command writing the title of a private GitHub item without `include-private`, or
  the Action publishing one on a branch of a public repo.
- The GitHub token being sent to any other service, or printed in a log.

These are expected, and the [README](README.md#what-to-know-about-live-lookups) explains them:

- With live lookups, GitHub or the other service sees the reader's IP address and your site's domain.
- Anyone who can read a data file can read the titles in it.
