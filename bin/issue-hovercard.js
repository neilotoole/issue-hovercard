#!/usr/bin/env node
// The command line for src/collect.js. action.yml runs this too.

import fs from "node:fs";
import { parseArgs } from "node:util";
import { collect } from "../src/collect.js";

const USAGE = `Usage: issue-hovercard --out FILE [--include-private] PATH...

Look up the GitHub issues and PRs that the files in each PATH link to, and write
their cards to FILE, for the issue-hovercard script to use as a source.

  --out FILE          The JSON file to write.
  --include-private   Include items in repos that aren't public. Anyone who can
                      read FILE can then read their titles.
  --help              Show this help.

Set GITHUB_TOKEN to a GitHub token. On any error, FILE isn't changed.
`;

async function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      out: { type: "string" },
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
  if (!token) {
    throw new Error("GITHUB_TOKEN isn't set");
  }
  const data = await collect(positionals, { token, includePrivate: values["include-private"] });
  fs.writeFileSync(values.out, `${JSON.stringify(data, null, 1)}\n`);
  const cards = Object.entries(data.cards);
  for (const [key] of cards.filter(([, card]) => !card)) {
    console.warn(`issue-hovercard: no card for ${key}: it isn't available, or isn't public`);
  }
  const count = cards.filter(([, card]) => card).length;
  console.log(`issue-hovercard: wrote ${count} cards for ${cards.length} items to ${values.out}`);
}

main().catch((err) => {
  console.error(`issue-hovercard: ${err.message}`);
  process.exitCode = 1;
});
