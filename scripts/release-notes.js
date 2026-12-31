#!/usr/bin/env node
// Print a version's section of the changelog, as the text of its GitHub release.
//
// Usage: release-notes.js TAG [CHANGELOG]
//
// GitHub shows every line break in a release, so this joins wrapped lines.

import fs from "node:fs";

const [tag, file = new URL("../CHANGELOG.md", import.meta.url)] = process.argv.slice(2);
// A heading, a list item, a quote, a table row or HTML starts a line of its own.
const STARTS_LINE = /^\s*(#|[-*+] |\d+[.)] |>|\||<)/;

/** @type {string[]} */
const lines = [];
let inSection = false;
let inCode = false;
for (const line of fs.readFileSync(file, "utf8").split(/\r?\n/)) {
  const isFence = /^\s*```/.test(line);
  if (!inCode && line.startsWith("## ")) {
    inSection = line.split(" ")[1] === tag;
  } else if (inSection) {
    const previous = lines.at(-1);
    const canJoin = previous && !/^\s*(#|```)/.test(previous);
    if (!inCode && !isFence && line && canJoin && !STARTS_LINE.test(line)) {
      lines[lines.length - 1] += ` ${line.trim()}`;
    } else {
      lines.push(line);
    }
  }
  if (isFence) {
    inCode = !inCode;
  }
}

if (lines.some((line) => line && !line.startsWith("#"))) {
  console.log(lines.join("\n").trim());
} else {
  console.error(`release-notes: the changelog has no notes for ${tag}`);
  process.exitCode = 1;
}
