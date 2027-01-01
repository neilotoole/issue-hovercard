# Changelog

The changes in each version that affect users. Until v1.0.0, any version can have breaking changes.

## v0.0.10 - 2027-01-01

### Changed

- If a service other than GitHub doesn't answer, the data file keeps its items' last cards for 8 days at
  most. Before, there was no limit, so the title of an item that was no longer public could stay in the
  file. The guide says
  [when an old title can still stay](https://github.com/neilotoole/link-hovercard/blob/v0.0.10/docs/data-file.md#use-the-github-action),
  and how to remove it.
  ([#22](https://github.com/neilotoole/link-hovercard/pull/22))
  ([#23](https://github.com/neilotoole/link-hovercard/pull/23))
- If a service has a rate limit, its items are looked up in a random order, so that it isn't always the
  same ones that miss out.
  ([#22](https://github.com/neilotoole/link-hovercard/pull/22))
- A job no longer fails when no service answers, as long as the last file has cards that are no more than
  8 days old. If it does fail because there are no cards, it says why.
  ([#22](https://github.com/neilotoole/link-hovercard/pull/22))
  ([#23](https://github.com/neilotoole/link-hovercard/pull/23))

### Fixed

- The data file keeps the last card for an item if a firewall or bot check in front of its service blocks
  the lookup. Before, the card was removed until a later lookup worked.
  ([#22](https://github.com/neilotoole/link-hovercard/pull/22))
- If a service doesn't answer about an item that had no card, the item is left out of the file, so that
  `"live"` can look it up.
  ([#22](https://github.com/neilotoole/link-hovercard/pull/22))
- The README's example for dark pages sets every color. If you copied both of its examples before, copy the
  second one again, because your dark cards have dark text.
  ([#22](https://github.com/neilotoole/link-hovercard/pull/22))

## v0.0.9 - 2027-01-01

### Changed

- The status on a card has a tinted background instead of an outline, and a slightly larger, sharper icon.
  ([#20](https://github.com/neilotoole/link-hovercard/pull/20))
  - If your site sets its own colors, check that the statuses are still easy to read.
  - If your cards are dark on a light page, or light on a dark page, set the `theme` option to match the
    cards. Otherwise, their statuses have less contrast than before.

### Fixed

- A long status, such as a custom one from Jira, no longer sticks out of the side of the card. It wraps.
  ([#20](https://github.com/neilotoole/link-hovercard/pull/20))

## v0.0.8 - 2026-12-31

### Added

- A promise about the data file: new versions of the widget will always read version 1 files, which is
  today's format. The Action and the command won't write another format unless you ask them to.
  ([#18](https://github.com/neilotoole/link-hovercard/pull/18))

### Changed

- **Breaking:** the data file is now `cards.json`, in a directory of its own. If there are ever more files,
  they can go next to it, without a change to your site's redirects.
  ([#18](https://github.com/neilotoole/link-hovercard/pull/18))
  - With `branch`, the Action writes `cards.json` instead of `link-hovercard-data.json`. Set `branch`
    to a new name, because the Action doesn't replace a branch that has the old file. Run the workflow,
    then change your site's redirect and `sources`. Delete the old branch after that's live, because
    your site uses it until then.
  - `out`, and the command's `--out` and `--previous`, are directories instead of files.
  - The Action's `file` output is replaced by `dir`.

## v0.0.7 - 2026-12-31

### Added

- `--previous`, for the command to keep cards from an earlier data file if a service doesn't answer. By
  default, it uses the file that it's about to replace. The Action uses the file on its `branch`.
  ([#16](https://github.com/neilotoole/link-hovercard/pull/16))

### Fixed

- Cards for GitLab, Gitea, Forgejo, Bitbucket and Jira no longer disappear from the data file when the
  service doesn't answer, or refuses because of its rate limit. They stay as they were, with the time
  that they were looked up.
  ([#16](https://github.com/neilotoole/link-hovercard/pull/16))
- One failed query to GitHub no longer stops the data file from being updated. The query is tried again,
  up to twice.
  ([#16](https://github.com/neilotoole/link-hovercard/pull/16))

## v0.0.6 - 2026-12-31

### Added

- `dist/core.js`, for setting options without a bundler. It's one file, and `src/core.js` loads several.
  Use it instead, because the files in `src` can change in any version.
  ([#13](https://github.com/neilotoole/link-hovercard/pull/13))

### Changed

- **Breaking:** with `branch`, the Action writes `link-hovercard-data.json` instead of
  `link-cards.json`. Change the URL in your `sources`, and delete the old branch or use a new one, because
  the Action doesn't replace a branch that has any other file.
  ([#13](https://github.com/neilotoole/link-hovercard/pull/13))

## v0.0.5 - 2026-12-31

### Changed

- **Breaking:** the command needs Node 22 or later, because Node 20 no longer gets security fixes. The
  script for web pages isn't affected.
  ([#11](https://github.com/neilotoole/link-hovercard/pull/11))

### Fixed

- Screen readers read out the title and status of a card that opens on keyboard focus.
  ([#10](https://github.com/neilotoole/link-hovercard/pull/10))
- Links in the same shadow root each have a card, and a description for screen readers.
  ([#10](https://github.com/neilotoole/link-hovercard/pull/10))
- The card's own words are marked as English, for screen readers on pages in other languages.
  ([#10](https://github.com/neilotoole/link-hovercard/pull/10))

## v0.0.4 - 2026-12-31

### Fixed

- The card now grows if the reader has set a larger font size in their browser.
  ([#6](https://github.com/neilotoole/link-hovercard/pull/6))
- A card that was closed with Escape or a click stays closed until the pointer leaves the link.
  ([#6](https://github.com/neilotoole/link-hovercard/pull/6))

## v0.0.3 - 2026-12-31

### Added

- The Action has a new input, `out`, for where to write the data file.
  ([#4](https://github.com/neilotoole/link-hovercard/pull/4))

### Changed

- **Breaking:** with `include-private`, the Action refuses to publish on a branch of a public repo, or
  if it can't tell whether the repo is public.
  ([#4](https://github.com/neilotoole/link-hovercard/pull/4))

### Fixed

- The repo's own Git filters, such as Git LFS, no longer change the published file.
  ([#4](https://github.com/neilotoole/link-hovercard/pull/4))

## v0.0.2 - 2026-12-31

### Changed

- **Breaking:** the project is now `link-hovercard` instead of `issue-hovercard`. The CSS properties
  start with `--link-hovercard-`, the data file is `link-cards.json`, and the reference that a source
  function gets has a `service` instead of a `tracker`. The old names don't work in this version.
  ([#3](https://github.com/neilotoole/link-hovercard/pull/3))

## v0.0.1 - 2026-12-30

The first version, released as `issue-hovercard`.

- Cards for links to GitHub issues and PRs, with one script tag.
  ([#1](https://github.com/neilotoole/link-hovercard/pull/1))
- Cards for GitLab, Gitea, Forgejo, Bitbucket and Jira.
  ([#2](https://github.com/neilotoole/link-hovercard/pull/2))
- A command and a GitHub Action that write a data file.
  ([#1](https://github.com/neilotoole/link-hovercard/pull/1))
