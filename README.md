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
  src="https://cdn.jsdelivr.net/npm/link-hovercard@0.0.8"></script>
```

That's all. Links to public issues and PRs now have cards, including links that are added to the page
later. A card also opens on keyboard focus. There are no cards on touch screens. If a card can't be
shown for any reason, the link works as usual.

Links to Jira also need a [data file](#use-your-own-data-file), because Jira doesn't answer requests
from other websites' pages. See [Supported services](#supported-services) for the details of each one.

## What to know about live lookups

By default, the reader's browser asks GitHub, or whichever service the link goes to, when the reader
first points at a link. It remembers the answer until they leave the page.

- **There are limits.** GitHub allows 60 of these lookups an hour for each IP address. People in the
  same office may share an address, and other sites that ask GitHub count too. At the limit, there are
  no new cards until it resets. Other services have limits of their own.
- **GitHub, or the other service, sees the reader's IP address** and your site's domain, but no cookies
  and not which page the reader is on.
- **Don't get around the limits by putting an access token in your site's code.** Every reader could
  see it. [Here's why that matters](#keep-access-tokens-out-of-your-sites-code).

If any of that is a problem, use the options below.

## Options

The script tag in [Get started](#get-started) starts the widget with its default options. To set your
own, use this instead, which calls `init` with the options that you want:

```html
<script type="module">
  import { init } from "https://cdn.jsdelivr.net/npm/link-hovercard@0.0.8/dist/core.js";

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
  which has to [check who's asking](#know-who-can-see-private-titles).

If a source fails or returns `undefined`, the next one is tried. If it returns `null`, there's no card.

```js
init({ sources: ["/link-hovercard/cards.json", "live"] }); // your file, then a live lookup
init({ sources: ["/link-hovercard/cards.json"] }); // only your file
init({ sources: [(ref) => lookUp(ref)] }); // your own function
```

A card looks like this:

```json
{
  "type": "pr",
  "state": "merged",
  "title": "Add a thing",
  "author": "alice",
  "date": "2026-01-03T12:00:00Z",
  "additions": 10,
  "deletions": 2
}
```

- `type` is `issue` or `pr`.
- `state` is `open`, `draft`, `merged`, `closed`, `not_planned`, `duplicate` or `done`.
- `label` is what to call the state, such as `In Review`, if not its usual name.
- `date` is when it was merged or closed, or when it was opened if it's still open.

Only `type`, `state` and `title` are required.

### Colors

The card uses your page's font, and grows if the reader has set a larger font size in their browser.
To change its colors, set any of these CSS properties:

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
      - uses: neilotoole/link-hovercard@v0.0.8
        with:
          paths: docs
          branch: link-hovercard
```

| Input             | Default               | Description                                                                                        |
| ----------------- | --------------------- | -------------------------------------------------------------------------------------------------- |
| `paths`           | Required              | The files and directories to search for links, one per line.                                       |
| `out`             | A temporary directory | The directory to write `cards.json` in, such as `public/link-hovercard`. It must be only for this. |
| `branch`          | None                  | Publish the data as `cards.json` on this branch, which must be only for this file.                 |
| `gitea-hosts`     | None                  | Hosts that run Gitea or Forgejo, one per line.                                                     |
| `include-private` | `false`               | Include items in GitHub repos that aren't public.                                                  |
| `token`           | The workflow's own    | The token to look up items on GitHub with. It isn't sent to other services.                        |

The `dir` output is the full path of the directory that `cards.json` is in.

If GitHub can't be reached after a few tries, the job fails and the published file stays as it was. If
another service doesn't answer, or refuses because of its rate limit, its items keep the cards that are
already on the `branch`, or in the `out` directory. An open item whose card is more than a day old says
when it was last checked.

> [!WARNING]
> Anyone who can read the file can read the titles in it. That's why items in private and internal
> GitHub repos are left out unless you set `include-private`. Other services are asked without signing
> in, so their private items are always left out.
>
> With `include-private`, the Action refuses to publish on a branch of a public repo, or if it can't
> tell whether the repo is public.

### Where to put the file

The file can be anywhere that your readers' browsers can load it from.

#### On a branch

The workflow above does this, and needs nothing but GitHub.

If you can, serve the file from your own site, by having your web host fetch it from GitHub when a reader
asks for it. For example, if your site is hosted on [Netlify](https://www.netlify.com), add this line to
its [`_redirects`](https://docs.netlify.com/manage/routing/redirects/overview/) file:

```text
/link-hovercard/* https://raw.githubusercontent.com/OWNER/REPO/link-hovercard/:splat 200
```

`OWNER/REPO` is your repo, and the `link-hovercard` after it is the branch from the workflow above. The
file is then at `/link-hovercard/cards.json` on your site, which is what to use as the
[source](#sources).

If your host can't do that, use the file's URL on GitHub as the source, which is
`https://raw.githubusercontent.com/OWNER/REPO/link-hovercard/cards.json`. Readers' browsers then contact
GitHub, but the limit of 60 an hour doesn't apply.

Neither works if the repo is private, so use one of the other ways.

#### In your site's build

Write the file to a directory in your site's static files, before the step that builds the site. The
cards are then as old as the last build.

```yaml
- uses: neilotoole/link-hovercard@v0.0.8
  with:
    paths: docs
    out: public/link-hovercard
```

On GitLab CI, or anywhere else with Node 22 or later, run the command instead. `GITHUB_TOKEN` is needed
only if you link to GitHub.

```bash
GITHUB_TOKEN=... npx link-hovercard --out public/link-hovercard docs
```

#### On S3, or anywhere else

Upload the `dir` output in a later step. For [Amazon S3](https://aws.amazon.com/s3/), after a step that
[signs in to AWS](https://github.com/aws-actions/configure-aws-credentials):

```yaml
- id: cards
  uses: neilotoole/link-hovercard@v0.0.8
  with:
    paths: docs
- run: aws s3 cp "$DIR" s3://my-bucket/link-hovercard --recursive --cache-control max-age=300
  env:
    DIR: ${{ steps.cards.outputs.dir }}
```

Everyone must be able to read the file. If your site is at `https://example.com` and the file is
anywhere else, even at `https://assets.example.com`, the bucket also needs a CORS rule that allows
your site:

```json
[{ "AllowedOrigins": ["https://example.com"], "AllowedMethods": ["GET"] }]
```

For [Cloudflare R2](https://developers.cloudflare.com/r2/) and other services that work like S3, add
`--endpoint-url`. A file attached to a GitHub release doesn't work, because GitHub doesn't let other
websites' pages read it.

### The file's format

`cards` has a [card](#sources) for each item, or `null` for one that isn't available:

```json
{
  "version": 1,
  "checkedAt": "2026-12-31T12:00:00.000Z",
  "cards": {
    "octocat/hello-world#1": { "type": "issue", "state": "open", "title": "Say hello" },
    "gitlab.com/group/project#2": null
  }
}
```

If you write the file yourself, the keys have to be in lowercase:

| Link to              | Key                          |
| -------------------- | ---------------------------- |
| GitHub               | `owner/repo#1`               |
| GitLab issue         | `gitlab.com/group/project#1` |
| GitLab merge request | `gitlab.com/group/project!1` |
| Gitea, Forgejo       | `codeberg.org/owner/repo#1`  |
| Bitbucket            | `bitbucket.org/owner/repo#1` |
| Jira                 | `issues.example.com/abc-1`   |

`checkedAt` is when the cards were looked up. A card that's older than the rest can have a `checkedAt` of
its own.

New versions of the widget will always be able to read version 1 files. If there's ever another format,
the Action and the command won't write it unless you ask them to.

### How many links it can handle

The largest site that we know uses this links to about 60 issues and PRs. Hundreds should be fine, but we
haven't tested thousands. What to expect as a site grows:

- **The file gets bigger.** A reader's browser downloads the whole file the first time they point at a
  link. With 1,000 cards, that's about 45 KB compressed, and with 5,000, about 220 KB. Most web hosts
  compress JSON files, but S3 doesn't.
- **Services other than GitHub have lower limits,** because they're asked about one item at a time,
  without signing in. GitLab.com may allow as few as
  [60 an hour](https://docs.gitlab.com/user/gitlab_com/rate_limits/). Items over the limit keep their
  last card, or have none if they've never been looked up.

If your site has thousands of links, or you run into a problem, please
[open an issue](https://github.com/neilotoole/link-hovercard/issues/new/choose). We could split the cards
into many small files, but we'd like to know that someone needs it first.

## Security

### Keep access tokens out of your site's code

An access token, such as a GitHub personal access token, works like a password. This script never asks
for one. But you might think of using one in your own [source](#sources) function, to get past GitHub's
limit or to show private items:

```js
// Don't do this. Anyone who visits your site can copy the token.
const headers = { Authorization: "Bearer ghp_yourSecretToken" };
init({ sources: [(ref) => lookUp(ref, headers)] });
```

That code runs in your readers' browsers, so it's sent to every one of them, token included. Anyone can
find the token there and use it as you: to read your private repos or, depending on the token, to change
them.

Use a [data file](#use-your-own-data-file) instead. The job that writes it uses a token, but the token
stays in the job, and isn't in the file.

### Know who can see private titles

- **Anyone who can load a data file can read every title in it,** including private ones if you set
  `include-private`. If readers have to sign in to see your page, make sure that they have to for the
  file too.
- **If your source function gets private items from your own backend,** the backend has to check that the
  reader is allowed to see each one. The script can't do that.

### Report a vulnerability

See [SECURITY.md](SECURITY.md).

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
[includes private GitHub repos](#use-your-own-data-file).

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
