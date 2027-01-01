#!/usr/bin/env node
// The command line for src/collect.js. action.yml runs this too.

import fs from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import { collect, MAX_KEPT_DAYS } from "../src/collect.js";

// The file's name in the --out directory. If the cards are ever split into more
// files, this is still the one that a page loads first.
const FILE_NAME = "cards.json";

const USAGE = `Usage: link-hovercard --out DIR [OPTION]... PATH...

Look up the issues and PRs that the files in each PATH link to, and write their
cards to DIR/${FILE_NAME}, for the link-hovercard script to use as a source. This
finds links to GitHub, GitLab, Gitea, Forgejo, Bitbucket and Jira.

  --out DIR           The directory to write ${FILE_NAME} in. It must be only for this.
  --gitea-host HOST   A host that runs Gitea or Forgejo, such as git.example.com.
                      Codeberg and gitea.com are already known. Can be repeated.
  --previous DIR      A directory that this wrote earlier. If a service other than
                      GitHub doesn't answer, its items keep their cards from there,
                      for up to ${MAX_KEPT_DAYS} days after they were last looked up.
                      By default, this is the --out directory.
  --include-private   Include items in GitHub repos that aren't public. Anyone who
                      can read ${FILE_NAME} can then read their titles.
  --help              Show this help.

If there are links to GitHub, set GITHUB_TOKEN to a GitHub token. Other services
are asked without signing in, so only their public items have cards. On any
error, ${FILE_NAME} isn't changed.
`;

/**
 * Read an earlier data file. Without one, the only loss is the cards of a service
 * that doesn't answer, so a problem with it isn't an error.
 * @param {string} dir
 * @param {boolean} expected Whether the file should exist.
 */
function readPrevious(dir, expected) {
  const file = path.join(dir, FILE_NAME);
  if (!expected && !fs.existsSync(file)) {
    return undefined;
  }
  try {
    return JSON.parse(fs.readFileSync(file, "utf8"));
  } catch (err) {
    const { message } = /** @type {Error} */ (err);
    console.warn(`link-hovercard: can't use the earlier cards in ${file}: ${message}`);
    return undefined;
  }
}

async function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      out: { type: "string" },
      "gitea-host": { type: "string", multiple: true },
      previous: { type: "string" },
      "include-private": { type: "boolean" },
      help: { type: "boolean" },
    },
  });
  if (values.help) {
    process.stdout.write(USAGE);
    return;
  }
  const token = process.env.GITHUB_TOKEN || process.env.GH_TOKEN;
  if (!values.out || positionals.length === 0) {
    throw new Error("--out and at least one path are required; see --help");
  }
  // Before v0.0.8, these were files.
  for (const name of /** @type {const} */ (["out", "previous"])) {
    const dir = values[name];
    const isFile = dir && fs.statSync(dir, { throwIfNoEntry: false })?.isDirectory() === false;
    if (dir && (isFile || /\.json$/i.test(dir))) {
      throw new Error(`--${name} must be a directory for ${FILE_NAME}, not a file: ${dir}`);
    }
  }
  const { data, refs, unanswered, expired } = await collect(positionals, {
    token,
    includePrivate: values["include-private"],
    giteaHosts: values["gitea-host"],
    previous: readPrevious(values.previous ?? values.out, values.previous !== undefined),
  });
  const file = path.join(values.out, FILE_NAME);
  fs.mkdirSync(values.out, { recursive: true });
  fs.writeFileSync(file, `${JSON.stringify(data, null, 1)}\n`);
  for (const { key, host } of refs) {
    const card = data.cards[key];
    const why = unanswered.has(key)
      ? `${host} didn't answer, or refused`
      : "it isn't available, or isn't public";
    if (!card) {
      const old = expired.has(key)
        ? `. Its last card, from ${expired.get(key) ?? "an unknown time"}, wasn't kept, ` +
          `because that's not in the last ${MAX_KEPT_DAYS} days`
        : "";
      console.warn(`link-hovercard: no card for ${key}: ${why}${old}`);
    } else if (unanswered.has(key)) {
      console.warn(`link-hovercard: kept the card from ${card.checkedAt} for ${key}: ${why}`);
    }
  }
  const count = Object.values(data.cards).filter(Boolean).length;
  console.log(`link-hovercard: wrote ${count} cards for ${refs.length} items to ${file}`);
}

main().catch((err) => {
  console.error(`link-hovercard: ${err.message}`);
  process.exitCode = 1;
});
