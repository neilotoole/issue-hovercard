# Use your own data file

A scheduled job can look up every issue and PR that your site links to, and save the cards in a JSON
file. Then there's no limit for readers, cards open faster, and links to Jira have cards too. This page
has the details. For the widget itself, see the [README](../README.md).

- [Use the GitHub Action](#use-the-github-action)
- [Where to put the file](#where-to-put-the-file)
- [Use the command instead](#use-the-command-instead)
- [The file's format](#the-files-format)
- [How many links it can handle](#how-many-links-it-can-handle)

## Use the GitHub Action

Add a workflow such as this to your site's repo:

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

| Input             | Default               | Description                                                                                        |
| ----------------- | --------------------- | -------------------------------------------------------------------------------------------------- |
| `paths`           | Required              | The files and directories to search for links, one per line.                                       |
| `out`             | A temporary directory | The directory to write `cards.json` in, such as `public/link-hovercard`. It must be only for this. |
| `branch`          | None                  | Publish the data as `cards.json` on this branch, which must be only for this file.                 |
| `gitea-hosts`     | None                  | Hosts that run Gitea or Forgejo, one per line.                                                     |
| `include-private` | `false`               | Include items in GitHub repos that aren't public.                                                  |
| `token`           | The workflow's own    | The token to look up items on GitHub with. It isn't sent to other services.                        |

The `dir` output is the full path of the directory that `cards.json` is in.

If GitHub can't be reached after a few tries, the job fails and the published file stays as it was.

Another service might not answer, or refuse because of its rate limit, or have a firewall that blocks the
job. Its items then keep the cards that are already on the `branch`, or in the `out` directory, for up to
8 days after they were last looked up. After that, or if there's no earlier file, such as in a job that
uploads the file somewhere else, those items have no card until the service answers. An open item whose
card is more than a day old says when it was last checked.

> [!WARNING]
> Anyone who can read the file can read the titles in it. That's why items in private and internal
> GitHub repos are left out unless you set `include-private`. Other services are asked without signing
> in, so they only give public items.
>
> If an item is made private later, its title is removed by the next job that looks it up, unless it's on
> GitHub and you set `include-private`. If its whole site is closed off, so that the job gets no clear
> answer, that can take 8 days.
>
> But if a job fails, the file that your site uses stays as it was, with its old titles. A job fails if:
>
> - GitHub can't be reached
> - your site no longer links to any issues or PRs
> - there isn't a single card to write, because each item is gone or private, or its service didn't answer.
>   The exception is when a card that's more than 8 days old has to be removed. The job can only know that
>   if it has the last file, which it doesn't if it uploads the file somewhere else.
>
> To remove a title yourself, delete the whole `branch`, or the file in your `out` directory or wherever
> you upload it, and run the job again. Don't delete only the file from the branch, because the Action won't
> replace a branch that it doesn't recognize. If you set `include-private` and the item is on GitHub, first
> remove your link to it, or the job will write its title again.
>
> With `include-private`, the Action refuses to publish on a branch of a public repo, or if it can't
> tell whether the repo is public.

To include private items, the token has to be able to read them too. For items in the workflow's own repo,
add `issues: read` and `pull-requests: read` to the workflow's `permissions`. For any other private repo,
set `token` to one that can read its issues and PRs, from a
[secret](https://docs.github.com/en/actions/how-tos/write-workflows/choose-what-workflows-do/use-secrets).

## Where to put the file

The file can be anywhere that your readers' browsers can load it from. Wherever you put it, set its URL as
a [source](../README.md#sources), because the widget doesn't look for it otherwise:

```js
init({ sources: ["/link-hovercard/cards.json", "live"] }); // your file, then a live lookup
```

### On a branch

The workflow above does this, and needs nothing but GitHub.

If you can, serve the file from your own site, by having your web host fetch it from GitHub when a reader
asks for it. For example, if your site is hosted on [Netlify](https://www.netlify.com), add this line to
its [`_redirects`](https://docs.netlify.com/manage/routing/redirects/overview/) file:

```text
/link-hovercard/* https://raw.githubusercontent.com/OWNER/REPO/link-hovercard/:splat 200
```

`OWNER/REPO` is your repo, and the `link-hovercard` after it is the branch from the workflow above. The
file is then at `/link-hovercard/cards.json` on your site.

If your host can't do that, use the file's URL on GitHub as the source, which is
`https://raw.githubusercontent.com/OWNER/REPO/link-hovercard/cards.json`. Readers' browsers then contact
GitHub, but the limit of 60 an hour doesn't apply.

Neither works if the repo is private, so use one of the other ways.

### In your site's build

Write the file to a directory in your site's static files, before the step that builds the site. The
cards are then as old as the last build.

```yaml
- uses: neilotoole/link-hovercard@v0.0.10
  with:
    paths: docs
    out: public/link-hovercard
```

If you don't build your site with GitHub Actions, [use the command instead](#use-the-command-instead).

### On S3, or anywhere else

Upload the `dir` output in a later step. For [Amazon S3](https://aws.amazon.com/s3/), after a step that
[signs in to AWS](https://github.com/aws-actions/configure-aws-credentials):

```yaml
- id: cards
  uses: neilotoole/link-hovercard@v0.0.10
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

## Use the command instead

The Action runs a command that's in the npm package. On GitLab CI, or anywhere else with Node 22 or later,
run that yourself. `GITHUB_TOKEN` is needed only if you link to GitHub.

```bash
GITHUB_TOKEN=... npx link-hovercard --out public/link-hovercard docs
```

If a service doesn't answer, its items keep the cards that are already in the `--out` directory, for up to
8 days. If each job starts with an empty one, get the last `cards.json` first, and set `--previous` to the
directory that it's in. To see all the options, run `npx link-hovercard --help`.

## The file's format

`cards` has a [card](#cards) for each item, or `null` for one that isn't available:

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
its own. Without a valid time, a card isn't kept when its service doesn't answer.

New versions of the widget will always be able to read version 1 files. If there's ever another format,
the Action and the command won't write it unless you ask them to.

### Cards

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

## How many links it can handle

The largest site that we know uses this links to about 60 issues and PRs. Hundreds should be fine, but we
haven't tested thousands. What to expect as a site grows:

- **The file gets bigger.** A reader's browser downloads the whole file the first time they point at a
  link. With 1,000 cards, that's about 45 KB compressed, and with 5,000, about 220 KB. Most web hosts
  compress JSON files, but S3 doesn't.
- **Services other than GitHub have lower limits,** because they're asked about one item at a time,
  without signing in. GitLab.com may allow as few as
  [60 an hour](https://docs.gitlab.com/user/gitlab_com/rate_limits/). Items over the limit keep their
  last card for up to 8 days [if the job has it](#use-the-github-action), and otherwise have none. Each job
  asks in a random order, so that it isn't always the same ones that miss out.

If your site has thousands of links, or you run into a problem, please
[open an issue](https://github.com/neilotoole/link-hovercard/issues/new/choose). We could split the cards
into many small files, but we'd like to know that someone needs it first.
