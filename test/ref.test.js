import assert from "node:assert/strict";
import { test } from "node:test";
import { parseRef } from "../src/ref.js";

test("parseRef reads GitHub links", () => {
  assert.deepEqual(parseRef("https://github.com/Golang/go/issues/1#issuecomment-5"), {
    service: "github",
    host: "github.com",
    project: "Golang/go",
    id: "1",
    type: "issue",
    label: "Golang/go #1",
    key: "golang/go#1",
  });
  assert.equal(parseRef("http://www.github.com/a/b.c/pull/22/files?w=1")?.type, "pr");
  assert.equal(parseRef("https://GITHUB.com/a/b/Pull/3")?.key, "a/b#3");
});

test("parseRef reads other services' links", () => {
  const giteaHosts = ["Git.example.com"];
  for (const [url, service, type, label, key] of [
    [
      "https://gitlab.com/G/sub/p/-/issues/1",
      "gitlab",
      "issue",
      "G/sub/p #1",
      "gitlab.com/g/sub/p#1",
    ],
    [
      "https://gitlab.com/g/p/-/merge_requests/2/diffs",
      "gitlab",
      "pr",
      "g/p !2",
      "gitlab.com/g/p!2",
    ],
    ["https://gitlab.com/g/p/-/work_items/3", "gitlab", "issue", "g/p #3", "gitlab.com/g/p#3"],
    ["https://gitlab.com/g/p/issues/4", "gitlab", "issue", "g/p #4", "gitlab.com/g/p#4"],
    ["https://www.x.org:8443/g/p/-/issues/5", "gitlab", "issue", "g/p #5", "www.x.org:8443/g/p#5"],
    ["https://codeberg.org/o/r/issues/6", "gitea", "issue", "o/r #6", "codeberg.org/o/r#6"],
    ["https://codeberg.org/o/r/pulls/7/files", "gitea", "pr", "o/r #7", "codeberg.org/o/r#7"],
    ["https://git.example.com/o/r/pulls/8", "gitea", "pr", "o/r #8", "git.example.com/o/r#8"],
    [
      "https://bitbucket.org/w/r/pull-requests/9/x",
      "bitbucket",
      "pr",
      "w/r #9",
      "bitbucket.org/w/r#9",
    ],
    ["https://a.atlassian.net/browse/HHH-1", "jira", "issue", "HHH-1", "a.atlassian.net/hhh-1"],
    ["https://x.org/jira/browse/K_2-1?a=b", "jira", "issue", "K_2-1", "x.org/jira/k_2-1"],
  ]) {
    const ref = parseRef(url, { giteaHosts });
    assert.deepEqual(
      [ref?.service, ref?.type, ref?.label, ref?.key],
      [service, type, label, key],
      url,
    );
  }
  assert.equal(parseRef("https://x.org/jira/browse/KAFKA-1")?.project, "/jira");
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
    "https://gitlab.com/g/p",
    "https://gitlab.com/groups/g/-/work_items/1",
    "https://gitlab.com/p/-/issues/1",
    "https://example.com/g/p/issues/1",
    "https://git.example.com/o/r/pulls/1",
    "https://bitbucket.org/w/r/issues/1",
    "https://example.com/browse/shoes-1",
    "https://example.com/browse/ABC-1x",
  ]) {
    assert.equal(parseRef(url), null, url);
  }
});
