import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "release-notes-"));
after(() => fs.rmSync(dir, { recursive: true }));

function notes(tag, changelog) {
  const args = [path.join(root, "scripts/release-notes.js"), tag];
  if (changelog !== undefined) {
    args.push(path.join(dir, "CHANGELOG.md"));
    fs.writeFileSync(args[2], changelog);
  }
  return spawnSync(process.execPath, args, { encoding: "utf8" });
}

// This fails on the pull request that sets a version, instead of on its tag.
test("the changelog has notes for the version in package.json", () => {
  const { version } = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));
  const { status, stderr } = notes(`v${version}`);
  assert.equal(status, 0, stderr);
});

test("the notes are one version's section, with its wrapped lines joined", () => {
  const { stdout, stderr } = notes(
    "v1.2.0",
    `# Changelog

## v1.2.0 - 2027-01-31

A paragraph on
two lines.

### Added

- An item on
  two lines.
  - A nested item on
    two lines.
- An item with code:

  \`\`\`yaml
  ## not a heading
  a:
    b: 1
  \`\`\`

## v1.2.0-rc.1 - 2027-01-30

- Another version.
`,
  );
  assert.equal(stderr, "");
  assert.equal(
    stdout,
    `A paragraph on two lines.

### Added

- An item on two lines.
  - A nested item on two lines.
- An item with code:

  \`\`\`yaml
  ## not a heading
  a:
    b: 1
  \`\`\`
`,
  );
});

test("a version with no notes is an error", () => {
  const changelog = "## v1.1.0 - 2027-01-02\n\n### Fixed\n\n## v1.0.0 - 2027-01-01\n\n- One.\n";
  for (const tag of ["v1.2.0", "v1.1.0", "v1.0"]) {
    const { status, stdout, stderr } = notes(tag, changelog);
    assert.equal(status, 1);
    assert.equal(stdout, "");
    assert.match(stderr, new RegExp(`has no notes for ${tag}\n`));
  }
});
