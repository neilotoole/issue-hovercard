import assert from "node:assert/strict";
import { test } from "node:test";
import { parseRef } from "../src/ref.js";

test("parseRef reads issue and PR links", () => {
  assert.deepEqual(parseRef("https://github.com/Golang/go/issues/1#issuecomment-5"), {
    owner: "Golang",
    repo: "go",
    number: 1,
    type: "issue",
    key: "golang/go#1",
  });
  assert.equal(parseRef("http://www.github.com/a/b.c/pull/22/files?w=1")?.type, "pr");
  assert.equal(parseRef("https://GITHUB.com/a/b/Pull/3")?.key, "a/b#3");
});

test("parseRef ignores other links", () => {
  for (const url of [
    "https://github.com/a/b",
    "https://github.com/a/b/issues",
    "https://github.com/a/b/issues/new",
    "https://github.com/a/b/issues/12x",
    "https://github.com/a/b/issues/1234567890",
    "https://github.com/a/b/discussions/1",
    "https://github.com.example.com/a/b/issues/1",
    "https://example.com/?u=https://github.com/a/b/issues/1",
  ]) {
    assert.equal(parseRef(url), null, url);
  }
});
