# link-hovercard

A small JavaScript widget for web pages. When a reader points at a link to an issue or pull request, a
card shows its title, status and author, so they don't have to leave the page.

![A web page in a browser, in light and dark. The pointer is on a link to a pull request, and a card shows that it was merged.](https://raw.githubusercontent.com/neilotoole/link-hovercard/master/demo/card.png)

To use it on your site, just add one script tag. There are no dependencies, and there's nothing to
build. It works with GitHub, GitLab, Gitea, Forgejo, Bitbucket and Jira.
**[Try the demo](https://neilotoole.github.io/link-hovercard/demo/)**

This widget was originally created for [sq.io](https://sq.io), the website of the
[`sq`](https://github.com/neilotoole/sq) command-line data tool.

## Get started

Add this to your page:

```html
<script type="module"
  src="https://cdn.jsdelivr.net/npm/link-hovercard@0.0.10"></script>
```

That's all. Links to public issues and PRs now have cards, including links that are added to the page
later. A card also opens on keyboard focus. There are no cards on touch screens. If a card can't be
shown for any reason, the link works as usual.

Links to Jira also need a [data file](#use-your-own-data-file), because Jira doesn't answer requests
from other websites' pages. See [Supported services](#supported-services) for the details of each one.

## Supported services

Links to public issues, and to pull or merge requests, have cards on these services:

- **[GitHub](https://github.com):** github.com, but not GitHub Enterprise Server.
- **[GitLab](https://about.gitlab.com):** gitlab.com and self-hosted sites, unless GitLab is in a
  subdirectory of its host.
- **[Gitea](https://about.gitea.com) and [Forgejo](https://forgejo.org):**
  [Codeberg](https://codeberg.org) and [gitea.com](https://gitea.com). For any other site, set
  [`giteaHosts`](#options).
- **[Bitbucket](https://bitbucket.org):** PRs on bitbucket.org, but not Bitbucket Data Center.
  Bitbucket doesn't say when a PR was merged or declined, so those cards have no date.
- **[Jira](https://www.atlassian.com/software/jira):** any site, with a
  [data file](#use-your-own-data-file).

Some self-hosted sites don't answer requests from other websites' pages, in some or all browsers. Links
to them need a data file too.

Private items have cards only if you use your own function as a [source](#sources), or a data file that
[includes private GitHub repos](docs/data-file.md#use-the-github-action).

## What to know about live lookups

By default, the reader's browser asks GitHub, or whichever service the link goes to, when the reader
first points at a link. It remembers the answer until they leave the page.

- **There are limits.** GitHub allows 60 of these lookups an hour for each IP address. People in the
  same office may share an address, and other sites that ask GitHub count too. At the limit, there are
  no new cards until it resets. Other services have limits of their own.
- **GitHub, or the other service, sees the reader's IP address** and your site's domain, but no cookies
  and not which page the reader is on.

If any of that is a problem, use the options below.

## Options

The script tag in [Get started](#get-started) starts the widget with its default options. To set your
own, use this instead, which calls `init` with the options that you want:

```html
<script type="module">
  import { init } from "https://cdn.jsdelivr.net/npm/link-hovercard@0.0.10/dist/core.js";

  init({ cache: { ttl: "1h" } });
</script>
```

If your site uses a bundler, run `npm install link-hovercard`, and call `init` from your own code:

```js
import { init } from "link-hovercard/core";

init({ cache: { ttl: "1h" } });
```

These are the options:

| Option       | Default    | Description                                                                                                                                |
| ------------ | ---------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| `cache`      | None       | `{ ttl }` keeps cards in the reader's browser (`localStorage`) between pages. `ttl` is in milliseconds, or a string such as `10m` or `1h`. |
| `giteaHosts` | None       | Hosts that run Gitea or Forgejo, such as `["git.example.com"]`.                                                                            |
| `sources`    | `["live"]` | Where to look up cards, in order. See [Sources](#sources).                                                                                 |
| `theme`      | `"auto"`   | `"light"`, `"dark"`, or `"auto"` to match the page behind the link.                                                                        |

`init` returns an object with a `destroy()` method, which removes the cards.

### Sources

Each source is one of these:

- `"live"`: the service that the link goes to, as described above.
- The URL of a JSON file. See [Use your own data file](#use-your-own-data-file).
- A function that gets a reference to an item, and returns a card or a promise of one. A reference is
  such as `{ service: "gitlab", host: "gitlab.com", project: "a/b", id: "1", type: "issue" }`. For
  Jira, `id` is such as `ABC-1`. This is the way to show private items, from your own backend,
  which has to [check who's asking](SECURITY.md#know-who-can-see-private-titles).

If a source fails or returns `undefined`, the next one is tried. If it returns `null`, there's no card.

```js
init({ sources: ["/link-hovercard/cards.json", "live"] }); // your file, then a live lookup
init({ sources: ["/link-hovercard/cards.json"] }); // only your file
init({ sources: [(ref) => lookUp(ref)] }); // your own function
```

The function returns [a card](docs/data-file.md#cards), such as
`{ type: "pr", state: "merged", title: "Add a thing" }`.

### Styling

The card uses your page's font, and grows if the reader has set a larger font size in their browser. To
change its colors, set any of these CSS properties. These are the defaults for light pages:

```css
:root {
  --link-hovercard-bg: #fff;
  --link-hovercard-border: #d1d9e0;
  --link-hovercard-text: #1f2328;
  --link-hovercard-muted: #59636e;
  --link-hovercard-open: #1a7f37;
  --link-hovercard-merged: #8250df;
  --link-hovercard-closed: #cf222e;
}
```

The background of a status is a tint of its color. Set only the properties that you want to change. Each
one that you set applies to dark cards too, so if your site has a dark theme, set the same ones again for
that. These are the defaults for dark pages:

```css
@media (prefers-color-scheme: dark) {
  :root {
    --link-hovercard-bg: #161b22;
    --link-hovercard-border: #3d444d;
    --link-hovercard-text: #f0f6fc;
    --link-hovercard-muted: #9198a1;
    --link-hovercard-open: #3fb950;
    --link-hovercard-merged: #ab7df8;
    --link-hovercard-closed: #f85149;
  }
}
```

If your site has its own light and dark switch, use its selector instead, such as `html.dark`.

If you make the cards dark on a light page, or light on a dark page, also set the
[`theme` option](#options) to match the cards, so that their statuses are easy to read.

## Use your own data file

A scheduled job can look up every issue and PR that your site links to, and save the cards in a JSON
file. Then there's no limit for readers, cards open faster, and links to Jira have cards too.

This project includes a [GitHub Action](https://github.com/marketplace/actions/link-hovercard) that does
that. To use it, add a workflow such as this to your site's repo:

```yaml
name: Link hovercard data
on:
  schedule:
    - cron: "17 * * * *"
  workflow_dispatch:

permissions:
  contents: write # to push the link-hovercard branch

jobs:
  update:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v7
      - uses: neilotoole/link-hovercard@v0.0.10
        with:
          paths: docs
          branch: link-hovercard
```

Every hour, this saves the cards on a branch of your repo. Next,
[serve the file from your site](docs/data-file.md#on-a-branch), and set it as a [source](#sources). If your
repo is private, [put the file somewhere else](docs/data-file.md#where-to-put-the-file) instead.

**[The data file guide](docs/data-file.md)** has the Action's settings, other places to put the file, such
as your site's build or S3, and how to do this without GitHub Actions. If your site has thousands of links,
see [what to expect](docs/data-file.md#how-many-links-it-can-handle).

## Security

- **Don't put an access token in your site's code,** such as in your own source function. Every reader
  gets a copy of that code, so any of them could use your token.
  [Here's what to do instead](SECURITY.md#keep-access-tokens-out-of-your-sites-code).
- **Anyone who can load a data file can read every title in it.** Items in private GitHub repos are left
  out unless you choose to include them. See
  [Know who can see private titles](SECURITY.md#know-who-can-see-private-titles).

To report a vulnerability, see [SECURITY.md](SECURITY.md).

## Browser support

The card needs the [popover API](https://developer.mozilla.org/en-US/docs/Web/API/Popover_API), which
current versions of all the major browsers have. In an older browser, links have no cards.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md) for how to report a bug, work on the code or release a version.
For what works with a keyboard and a screen reader, and what doesn't yet, see
[ACCESSIBILITY.md](ACCESSIBILITY.md). The changes in each version are in [CHANGELOG.md](CHANGELOG.md).

## License

[MIT](LICENSE). The icons are [Octicons](https://github.com/primer/octicons), also under the MIT
license.
