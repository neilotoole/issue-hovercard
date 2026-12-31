#!/usr/bin/env node
// The command line for src/collect.js. action.yml runs this too.

import fs from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import { collect } from "../src/collect.js";

const USAGE = `Usage: link-hovercard --out FILE [OPTION]... PATH...

Look up the issues and PRs that the files in each PATH link to, and write their
cards to FILE, for the link-hovercard script to use as a source. This finds
links to GitHub, GitLab, Gitea, Forgejo, Bitbucket and Jira.

  --out FILE          The JSON file to write.
  --gitea-host HOST   A host that runs Gitea or Forgejo, such as git.example.com.
                      Codeberg and gitea.com are already known. Can be repeated.
  --include-private   Include items in GitHub repos that aren't public. Anyone who
                      can read FILE can then read their titles.
  --help              Show this help.

If there are links to GitHub, set GITHUB_TOKEN to a GitHub token. Other services
are asked without signing in, so only their public items have cards. On any
error, FILE isn't changed.
`;

async function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      out: { type: "string" },
      "gitea-host": { type: "string", multiple: true },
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
  const { data, refs } = await collect(positionals, {
    token,
    includePrivate: values["include-private"],
    giteaHosts: values["gitea-host"],
  });
  fs.mkdirSync(path.dirname(values.out), { recursive: true });
  fs.writeFileSync(values.out, `${JSON.stringify(data, null, 1)}\n`);
  for (const { key, host } of refs.filter((ref) => !data.cards[ref.key])) {
    const why =
      data.cards[key] === null ? "it isn't available, or isn't public" : `no answer from ${host}`;
    console.warn(`link-hovercard: no card for ${key}: ${why}`);
  }
  const count = Object.values(data.cards).filter(Boolean).length;
  console.log(`link-hovercard: wrote ${count} cards for ${refs.length} items to ${values.out}`);
}

main().catch((err) => {
  console.error(`link-hovercard: ${err.message}`);
  process.exitCode = 1;
});
