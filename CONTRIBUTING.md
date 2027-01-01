# Contributing

Bug reports, ideas and pull requests are welcome. Everyone taking part is expected to follow the
[Code of Conduct](CODE_OF_CONDUCT.md).

## Opening an issue

Look through the [existing issues](https://github.com/neilotoole/link-hovercard/issues) first. If
yours isn't there, [open one](https://github.com/neilotoole/link-hovercard/issues/new/choose).

- For a vulnerability, follow [SECURITY.md](SECURITY.md) instead.
- For a barrier to people with disabilities, see [ACCESSIBILITY.md](ACCESSIBILITY.md).

## Working on the code

```bash
npm install
npm run check                 # lint, formatting and types
npm test                      # unit tests
npx playwright install        # once, for the next line
npm run build && npm run test:browser
```

`npm run fmt` fixes the formatting. If you change a script in `action/`, also run
`shellcheck action/*.sh`.

To try the [demo](demo/index.html), run `npx http-server` and open `/demo/`.

Some things to keep to:

- The script that runs on a page has no dependencies.
- If anything fails, there's no card, and the link works as usual.
- The browser tests answer every request themselves, so they don't use the network.

## Opening a pull request

- For anything large, open an issue first, so that we can agree on it before you do the work.
- Add a test that fails without your change.
- If the change affects users, suggest a line for [CHANGELOG.md](CHANGELOG.md) in the pull request's
  description. It's added when the version is released.

CI has to pass before a pull request can be merged.

## Changing the data file

The [data file guide](docs/data-file.md#the-files-format) promises that new versions of the widget will
always read version 1 data files, and that the Action and the command won't write another format unless
they're asked to. A test reads `test/cards-v1.json` to check the first part, so don't change that file to
make the test pass.

## Releasing a version

1. Set the version in `package.json`, with `npm version --no-git-tag-version 1.2.3`, and in the
   examples in `README.md` and `docs/data-file.md`.
2. Add a section for it to `CHANGELOG.md`, with a heading such as `## v1.2.3 - 2027-01-31`. This is the
   text of the GitHub release. To see it, run `node scripts/release-notes.js v1.2.3`.
3. Merge that, then push a tag such as `v1.2.3`. GitHub Actions publishes the version to npm, and then
   publishes the GitHub release. A version tag can't be moved or deleted.

npm can take a few minutes to make a new version available. The Action's page on GitHub Marketplace shows
the new version by itself.
