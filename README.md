# issue-hovercard

Hover over a link to an issue or pull request, and see what it's about:

```text
neilotoole/sq #2536                             [Merged]
Show preview cards for GitHub links on sq.io
neilotoole · merged Dec 30, 2026 · +1,148 -60
```

It works on any website, with one script tag and no dependencies.

## Get started

Add this to your page:

```html
<script type="module" src="https://cdn.jsdelivr.net/npm/issue-hovercard@0.0.1"></script>
```

That's all. Links to public issues and PRs now have cards, including links that are added to the page
later. A card also opens on keyboard focus. There are no cards on touch screens. If a card can't be
shown for any reason, the link works as usual.

## Trackers

| Tracker         | With the script alone | With a [data file](#use-your-own-data-file) |
| --------------- | --------------------- | ------------------------------------------- |
| GitHub          | Yes                   | Yes                                         |
| GitLab          | Yes                   | Yes                                         |
| Gitea, Forgejo  | Yes                   | Yes                                         |
| Bitbucket (PRs) | Yes                   | Yes                                         |
| Jira            | No                    | Yes                                         |

- **GitLab:** self-hosted sites work too, unless GitLab is in a subdirectory of its host.
- **Gitea and Forgejo:** Codeberg and gitea.com work. For any other site, set
  [`giteaHosts`](#options).
- **Jira** refuses requests that come from other websites' pages, so it needs a data file. Some
  self-hosted sites of the other trackers do that too, in some or all browsers.
- **Bitbucket** doesn't say when a PR was merged or declined, so those cards have no date.
- **Only public items have cards.** The exception is a data file that
  [includes private GitHub repos](#use-your-own-data-file).

GitHub Enterprise Server and Bitbucket Data Center aren't supported.

## What to know about live lookups

By default, the reader's browser asks the tracker about a link when the reader first points at it, and
remembers the answer until they leave the page.

- **There are limits.** GitHub allows 60 of these lookups an hour for each IP address. People in the
  same office may share an address, and other sites that ask GitHub count too. At the limit, there are
  no new cards until it resets. Other trackers have limits of their own.
- **The tracker sees the reader's IP address** and your site's domain, but no cookies and not which
  page the reader is on.
- **Never add an access token to your page.** Anyone could read it.

If any of that is a problem, use the options below.

## Options

To set options, use `issue-hovercard/core`, which doesn't start by itself:

```html
<script type="module">
  import { init } from "https://cdn.jsdelivr.net/npm/issue-hovercard@0.0.1/src/core.js";

  init({ cache: { ttl: "1h" } });
</script>
```

With a bundler, run `npm install issue-hovercard`, then `import { init } from "issue-hovercard/core"`.

| Option       | Default    | Description                                                                                                                                |
| ------------ | ---------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| `cache`      | None       | `{ ttl }` keeps cards in the reader's browser (`localStorage`) between pages. `ttl` is in milliseconds, or a string such as `10m` or `1h`. |
| `giteaHosts` | None       | Hosts that run Gitea or Forgejo, such as `["git.example.com"]`.                                                                            |
| `sources`    | `["live"]` | Where to look up cards, in order. See [Sources](#sources).                                                                                 |
| `theme`      | `"auto"`   | `"light"`, `"dark"`, or `"auto"` to match the page behind the link.                                                                        |

`init` returns an object with a `destroy()` method, which removes the cards.

### Sources

Each source is one of these:

- `"live"`: the item's own tracker, as described above.
- The URL of a JSON file. See [Use your own data file](#use-your-own-data-file).
- A function that gets a reference to an item, and returns a card or a promise of one. A reference is
  such as `{ tracker: "gitlab", host: "gitlab.com", project: "a/b", id: "1", type: "issue" }`. For
  Jira, `id` is such as `ABC-1`. This is the way to show private items, from your own backend.

If a source fails or returns `undefined`, the next one is tried. If it returns `null`, there's no card.

```js
init({ sources: ["/issue-cards.json", "live"] }); // your file, then the tracker
init({ sources: ["/issue-cards.json"] }); // never the tracker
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

The card uses your page's font. To change its colors, set any of these CSS properties:

```css
:root {
  --issue-hovercard-bg: #fff;
  --issue-hovercard-border: #d1d9e0;
  --issue-hovercard-text: #1f2328;
  --issue-hovercard-muted: #59636e;
  --issue-hovercard-open: #1a7f37;
  --issue-hovercard-merged: #8250df;
  --issue-hovercard-closed: #cf222e;
}
```

## Use your own data file

A scheduled job can look up every issue and PR that your site links to, and save the cards in a JSON
file. Then there's no limit for readers, cards open faster, and links to Jira have cards too. This
GitHub Action does that:

```yaml
name: Issue cards
on:
  schedule:
    - cron: "17 * * * *"
  workflow_dispatch:

permissions:
  contents: write # to push the issue-cards branch

jobs:
  update:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v7
      - uses: neilotoole/issue-hovercard@v0.0.1
        with:
          paths: docs
          branch: issue-cards
```

| Input             | Default            | Description                                                                              |
| ----------------- | ------------------ | ---------------------------------------------------------------------------------------- |
| `paths`           | Required           | The files and directories to search for links, one per line.                             |
| `branch`          | None               | Publish the data as `issue-cards.json` on this branch, which must be only for this file. |
| `gitea-hosts`     | None               | Hosts that run Gitea or Forgejo, one per line.                                           |
| `include-private` | `false`            | Include items in GitHub repos that aren't public.                                        |
| `token`           | The workflow's own | The token to look up items on GitHub with. It isn't sent to other trackers.              |

The `file` output is the path of the JSON file, if you'd rather publish it another way.

> [!WARNING]
> Anyone who can read the file can read the titles in it. That's why items in private and internal
> GitHub repos are left out unless you set `include-private`. Other trackers are asked without signing
> in, so their private items are always left out.

Then serve the file from your own site. For example, on Netlify, add this to `_redirects`:

```text
/issue-cards.json https://raw.githubusercontent.com/OWNER/REPO/issue-cards/issue-cards.json 200
```

If your host can't do that, use the `raw.githubusercontent.com` URL as the source. Readers' browsers
then contact GitHub, but the limit of 60 an hour doesn't apply.

You can also write the file when you build your site, on GitLab CI or anywhere else with Node:

```bash
GITHUB_TOKEN=... npx issue-hovercard --out public/issue-cards.json docs
```

`GITHUB_TOKEN` is needed only if you link to GitHub.

## Browser support

The card needs the [popover API](https://developer.mozilla.org/en-US/docs/Web/API/Popover_API), which
current versions of all the major browsers have. In an older browser, links have no cards.

## Development

```bash
npm install
npm run check                 # lint, formatting and types
npm test                      # unit tests
npx playwright install        # once, for the next line
npm run build && npm run test:browser
```

To try the [demo](demo/index.html), run `npx http-server` and open `/demo/`.

## License

[MIT](LICENSE). The icons are [Octicons](https://github.com/primer/octicons), also under the MIT
license.
