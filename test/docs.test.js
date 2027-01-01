import assert from "node:assert/strict";
import fs from "node:fs";
import { test } from "node:test";
import { CSS } from "../src/style.js";

test("the README and the data file guide have the same workflow", () => {
  const [readme, guide] = ["README.md", "docs/data-file.md"].map((file) => {
    const text = fs.readFileSync(new URL(`../${file}`, import.meta.url), "utf8");
    return /```yaml\nname: .*?\n```/s.exec(text)?.[0];
  });
  assert.ok(readme);
  assert.equal(guide, readme);
});

test("the README has the default colors of light and dark cards", () => {
  const readme = fs.readFileSync(new URL("../README.md", import.meta.url), "utf8");
  // A site can copy both, so the second has to replace every color in the first.
  const documented = [...readme.matchAll(/```css\n(.*?)```/gs)].map(([, css]) =>
    [...css.matchAll(/(--link-hovercard-\w+): (#\w+);/g)].map(([, name, color]) => [name, color]),
  );
  const defaults = [/:host \{.*?\n\}/s, /:host\(\[data-theme="dark"\]\) \{.*?\n\}/s].map((block) =>
    [...block.exec(CSS)[0].matchAll(/var\((--link-hovercard-\w+), (#\w+)\)/g)].map(
      ([, name, color]) => [name, color],
    ),
  );
  assert.equal(defaults[0].length, 7);
  assert.deepEqual(documented, defaults);
});
