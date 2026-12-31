# Changelog

The changes in each version that affect users. Until v1.0.0, any version can have breaking changes.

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
