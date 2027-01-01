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

These are expected:

- With [live lookups](README.md#what-to-know-about-live-lookups), GitHub or the other service sees the
  reader's IP address and your site's domain.
- Anyone who can read a data file [can read the titles in it](#know-who-can-see-private-titles).

## Use the widget safely

### Keep access tokens out of your site's code

An access token, such as a GitHub personal access token, works like a password. This script never asks
for one. But you might think of using one in your own [source](README.md#sources) function, to get past
GitHub's limit or to show private items:

```js
// Don't do this. Anyone who visits your site can copy the token.
const headers = { Authorization: "Bearer ghp_yourSecretToken" };
init({ sources: [(ref) => lookUp(ref, headers)] });
```

That code runs in your readers' browsers, so it's sent to every one of them, token included. Anyone can
find the token there and use it as you: to read your private repos or, depending on the token, to change
them.

Use a [data file](docs/data-file.md) instead. The job that writes it uses a token, but the token
stays in the job, and isn't in the file.

### Know who can see private titles

- **Anyone who can load a data file can read every title in it,** including private ones if you set
  `include-private`. If readers have to sign in to see your page, make sure that they have to for the
  file too.
- **If your source function gets private items from your own backend,** the backend has to check that the
  reader is allowed to see each one. The script can't do that.
