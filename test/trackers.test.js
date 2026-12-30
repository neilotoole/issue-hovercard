import assert from "node:assert/strict";
import { test } from "node:test";
import { isCard } from "../src/card.js";
import { parseRef } from "../src/ref.js";
import { fromBitbucket, fromGitHub, fromGitLab, fromJira, TRACKERS } from "../src/trackers.js";

const created = "2026-01-01T00:00:00Z";
const closed = "2026-01-02T00:00:00Z";
const merged = "2026-01-03T00:00:00Z";

/** Sum up each card, and check that it can be shown. */
function sumUp(cards) {
  return cards.map((card) => {
    assert.ok(isCard(card), JSON.stringify(card));
    return [card.type, card.state, card.label, card.date?.slice(0, 10)].filter(Boolean).join(" ");
  });
}

test("each tracker has an API URL", () => {
  for (const [link, api] of [
    ["https://github.com/a/b/issues/1", "https://api.github.com/repos/a/b/issues/1"],
    ["https://github.com/a/b/pull/1", "https://api.github.com/repos/a/b/pulls/1"],
    ["https://codeberg.org/a/b/pulls/1", "https://codeberg.org/api/v1/repos/a/b/issues/1"],
    ["https://x.org/g/s/p/-/issues/1", "https://x.org/api/v4/projects/g%2Fs%2Fp/issues/1"],
    [
      "https://x.org/g/p/-/merge_requests/1",
      "https://x.org/api/v4/projects/g%2Fp/merge_requests/1",
    ],
    [
      "https://bitbucket.org/w/r/pull-requests/1",
      "https://api.bitbucket.org/2.0/repositories/w/r/pullrequests/1",
    ],
    [
      "https://x.org/jira/browse/ABC-1",
      "https://x.org/jira/rest/api/2/issue/ABC-1?fields=summary,status,created,resolutiondate,reporter",
    ],
  ]) {
    const ref = parseRef(link);
    assert.equal(TRACKERS[ref.tracker].url(ref), api);
  }
});

test("fromGitHub maps each state to a state and a date", () => {
  const item = {
    title: "t",
    state: "open",
    user: { login: "a" },
    created_at: created,
    closed_at: closed,
  };
  const got = [
    {},
    { state: "closed", state_reason: "completed" },
    { state: "closed", state_reason: "not_planned" },
    { state: "closed", state_reason: "duplicate" },
    { head: {}, draft: false },
    { head: {}, draft: true },
    { head: {}, state: "closed", merged_at: null },
    { head: {}, state: "closed", merged_at: merged },
    { pull_request: { merged_at: merged }, state: "closed" },
    // Gitea
    { pull_request: { merged_at: null, draft: true } },
  ].map((over) => fromGitHub({ ...item, ...over }));
  assert.deepEqual(sumUp(got), [
    "issue open 2026-01-01",
    "issue closed 2026-01-02",
    "issue not_planned 2026-01-02",
    "issue duplicate 2026-01-02",
    "pr open 2026-01-01",
    "pr draft 2026-01-01",
    "pr closed 2026-01-02",
    "pr merged 2026-01-03",
    "pr merged 2026-01-03",
    "pr draft 2026-01-01",
  ]);
  assert.equal(fromGitHub({ ...item, user: null }).author, "ghost");
});

test("fromGitLab maps each state to a state and a date", () => {
  const item = { title: "t", author: { username: "a" }, created_at: created };
  const mr = { ...item, target_branch: "main", draft: false };
  assert.deepEqual(
    sumUp([
      fromGitLab({ ...item, state: "opened" }),
      fromGitLab({ ...item, state: "closed", closed_at: closed }),
      fromGitLab({ ...mr, state: "opened" }),
      fromGitLab({ ...mr, state: "opened", draft: true }),
      fromGitLab({ ...mr, state: "closed", closed_at: closed }),
      fromGitLab({ ...mr, state: "merged", merged_at: merged }),
      fromGitLab({ ...mr, state: "merged", merged_at: null }),
    ]),
    [
      "issue open 2026-01-01",
      "issue closed 2026-01-02",
      "pr open 2026-01-01",
      "pr draft 2026-01-01",
      "pr closed 2026-01-02",
      "pr merged 2026-01-03",
      "pr merged",
    ],
  );
});

test("fromBitbucket has a date only for an open PR", () => {
  const item = { title: "t", author: { nickname: "a" }, created_on: created };
  assert.deepEqual(
    sumUp([
      fromBitbucket({ ...item, state: "OPEN" }),
      fromBitbucket({ ...item, state: "OPEN", draft: true }),
      fromBitbucket({ ...item, state: "MERGED" }),
      fromBitbucket({ ...item, state: "DECLINED" }),
      fromBitbucket({ ...item, state: "SUPERSEDED" }),
    ]),
    [
      "pr open 2026-01-01",
      "pr draft 2026-01-01",
      "pr merged",
      "pr closed Declined",
      "pr closed Superseded",
    ],
  );
});

test("fromJira uses the site's own status names", () => {
  const fields = (name, key, over) => ({
    fields: {
      summary: "t",
      status: { name, statusCategory: { key } },
      created: "2026-01-01T12:00:00.000+0000",
      resolutiondate: null,
      reporter: null,
      ...over,
    },
  });
  const done = fields("Resolved", "done", { resolutiondate: "2026-01-02T12:00:00.000-0700" });
  assert.deepEqual(
    sumUp([
      fromJira(fields("Open", "new")),
      fromJira(fields("Patch Available", "indeterminate")),
      fromJira(done),
      fromJira(fields("Closed", "done")),
    ]),
    [
      "issue open Open 2026-01-01",
      "issue open Patch Available 2026-01-01",
      "issue done Resolved 2026-01-02",
      "issue done Closed",
    ],
  );
  assert.equal(fromJira(done).date, "2026-01-02T12:00:00.000-07:00");
});
