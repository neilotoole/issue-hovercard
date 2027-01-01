import assert from "node:assert/strict";
import fs from "node:fs";
import { test } from "node:test";

test("the README and the data file guide have the same workflow", () => {
  const [readme, guide] = ["README.md", "docs/data-file.md"].map((file) => {
    const text = fs.readFileSync(new URL(`../${file}`, import.meta.url), "utf8");
    return /```yaml\nname: .*?\n```/s.exec(text)?.[0];
  });
  assert.ok(readme);
  assert.equal(guide, readme);
});
