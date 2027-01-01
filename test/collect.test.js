import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, afterEach, before, mock, test } from "node:test";
import { fileURLToPath } from "node:url";
import { isCard } from "../src/card.js";
import { buildQuery, collect, collectRefs, toCards } from "../src/collect.js";
import { parseRef } from "../src/ref.js";

const root = fileURLToPath(new URL("..", import.meta.url));
let dir;
before(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "link-hovercard-"));
  const write = (name, text) => {
    fs.mkdirSync(path.dirname(path.join(dir, name)), { recursive: true });
    fs.writeFileSync(path.join(dir, name), text);
  };
  write(
    "docs/a.md",
    "See [#2](https://github.com/Neil/sq/pull/2), https://github.com/neil/sq/issues/2,\n" +
      "https://github.com/neil/sq/issues/3.\n" +
      "And <https://github.com/golang/go/issues/1#issuecomment-5>, https://github.com/neil/sq.",
  );
  write("docs/sub/b.html", '<a href="https://github.com/neil/sq/issues/10">');
  write("docs/node_modules/c.md", "https://github.com/neil/sq/issues/11");
  write("docs/d.png", "https://github.com/neil/sq/issues/12");
  write(
    "many.md",
    Array.from({ length: 250 }, (_, i) => `https://github.com/a/b/issues/${i + 1}`).join("\n"),
  );
  write("none.md", "nothing");
  write(
    "mixed.md",
    "https://gitlab.com/g/p/-/issues/1, _https://codeberg.org/o/r/pulls/2_,\n" +
      "https://down.example/g/p/-/issues/3 https://x.org/jira/browse/ABC-4.\n" +
      "https://github.com/a/b/issues/5",
  );
});
after(() => fs.rmSync(dir, { recursive: true, force: true }));
afterEach(() => mock.restoreAll());

const issue = {
  __typename: "Issue",
  title: "t",
  state: "OPEN",
  author: { login: "alice" },
  createdAt: "2026-01-01T00:00:00Z",
  closedAt: "2026-01-02T00:00:00Z",
};
const pr = { ...issue, __typename: "PullRequest", isDraft: false, additions: 1, deletions: 2 };
const refs = [parseRef("https://github.com/a/b/issues/1")];
const one = (item, visibility = "PUBLIC", options = {}) =>
  toCards(refs, { data: { r0: { visibility, item } } }, options)["a/b#1"];

test("collectRefs finds each item once, in order", () => {
  assert.deepEqual(
    collectRefs([path.join(dir, "docs")]).map(({ key }) => key),
    ["golang/go#1", "neil/sq#2", "neil/sq#3", "neil/sq#10"],
  );
  assert.equal(collectRefs([path.join(dir, "docs/sub/b.html")]).length, 1);
});

test("buildQuery asks for every item", () => {
  const query = buildQuery(collectRefs([path.join(dir, "docs")]));
  assert.match(query, /r0: repository\(owner: "golang", name: "go"\)/);
  assert.match(query, /issueOrPullRequest\(number: 10\)/);
});

test("toCards maps each state to a state and a date", () => {
  const got = [
    one(issue),
    one({ ...issue, state: "CLOSED", stateReason: "COMPLETED" }),
    one({ ...issue, state: "CLOSED", stateReason: "NOT_PLANNED" }),
    one({ ...issue, state: "CLOSED", stateReason: "DUPLICATE" }),
    one(pr),
    one({ ...pr, isDraft: true }),
    one({ ...pr, state: "CLOSED" }),
    one({ ...pr, state: "MERGED", mergedAt: "2026-01-03T00:00:00Z" }),
  ];
  assert.deepEqual(
    got.map(({ type, state, date }) => `${type} ${state} ${date.slice(0, 10)}`),
    [
      "issue open 2026-01-01",
      "issue closed 2026-01-02",
      "issue not_planned 2026-01-02",
      "issue duplicate 2026-01-02",
      "pr open 2026-01-01",
      "pr draft 2026-01-01",
      "pr closed 2026-01-02",
      "pr merged 2026-01-03",
    ],
  );
  assert.ok(got.every(isCard));
  assert.equal(one({ ...issue, author: null }).author, "ghost");
});

test("toCards leaves out private items unless asked", () => {
  for (const visibility of ["PRIVATE", "INTERNAL", undefined]) {
    assert.equal(one(issue, visibility ?? null), null);
    assert.equal(one(issue, visibility ?? null, { includePrivate: true }).title, "t");
  }
});

test("toCards allows a missing item, but no other error", () => {
  const missing = { type: "NOT_FOUND", path: ["r0"], message: "gone" };
  assert.deepEqual(toCards(refs, { data: { r0: null }, errors: [missing] }), { "a/b#1": null });
  const limited = { type: "RATE_LIMITED", message: "slow down" };
  assert.throws(() => toCards(refs, { data: { r0: null }, errors: [limited] }), /slow down/);
  assert.throws(() => toCards(refs, { message: "Bad credentials" }), /Bad credentials/);
});

test("collect asks in batches", async () => {
  const fetched = mock.method(globalThis, "fetch", async (_url, { body }) => {
    const count = JSON.parse(body).query.match(/issueOrPullRequest\(/g).length;
    const data = Array.from({ length: count }, (_, i) => [
      `r${i}`,
      { visibility: "PUBLIC", item: issue },
    ]);
    return Response.json({ data: Object.fromEntries(data) });
  });
  const { data } = await collect([path.join(dir, "many.md")], { token: "x" });
  assert.equal(fetched.mock.callCount(), 3);
  assert.equal(Object.values(data.cards).filter(Boolean).length, 250);
});

// Answer each request to GitHub in turn, and record each wait instead of waiting.
function mockGitHub(...answers) {
  const waits = [];
  mock.method(console, "warn", () => {});
  mock.method(globalThis, "setTimeout", (fn, ms) => {
    waits.push(ms);
    queueMicrotask(fn);
  });
  const fetched = mock.method(globalThis, "fetch", async () => {
    const answer = answers[Math.min(fetched.mock.callCount(), answers.length - 1)];
    return answer();
  });
  return { waits, fetched, run: () => collect([path.join(dir, "docs/sub")], { token: "x" }) };
}
const good = () => Response.json({ data: { r0: { visibility: "PUBLIC", item: issue } } });
const status = (code, headers) => () => new Response("", { status: code, headers });

test("collect asks GitHub again after an error that may pass", async () => {
  const failures = [
    status(502),
    () => Promise.reject(new TypeError("fetch failed")),
    () => new Response("<html>"),
    () => Response.json({ errors: [{ message: "Something went wrong" }] }),
  ];
  for (const failure of failures) {
    const { waits, run } = mockGitHub(failure, failure, good);
    assert.equal((await run()).data.cards["neil/sq#10"].title, "t");
    assert.deepEqual(waits, [2000, 10_000]);
    mock.restoreAll();
  }
  const { fetched, run } = mockGitHub(status(502));
  await assert.rejects(run(), /502/);
  assert.equal(fetched.mock.callCount(), 3);
});

test("collect waits as long as GitHub says, if that's short", async () => {
  for (const code of [403, 429]) {
    const { waits, run } = mockGitHub(status(code, { "retry-after": "30" }), good);
    await run();
    assert.deepEqual(waits, [30_000]);
    mock.restoreAll();
  }
});

test("collect doesn't ask GitHub again if that wouldn't help", async () => {
  for (const answer of [
    status(401),
    status(403),
    status(429, { "retry-after": "3600" }),
    () => Response.json({ errors: [{ type: "RATE_LIMITED", message: "slow down" }] }),
  ]) {
    const { fetched, run } = mockGitHub(answer);
    await assert.rejects(run(), /GitHub query failed/);
    assert.equal(fetched.mock.callCount(), 1);
    mock.restoreAll();
  }
});

test("collect keeps the last card if its service doesn't answer", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: Date.parse("2026-01-06T00:00:00Z") });
  const file = path.join(dir, "gitlab-many.md");
  const url = (id) => `https://gitlab.com/g/p/-/issues/${id}`;
  fs.writeFileSync(file, [1, 2, 3, 4, 5, 6].map(url).join("\n"));
  const key = (id) => `gitlab.com/g/p#${id}`;
  // GitLab answers about 1 and 2, then refuses.
  mock.method(globalThis, "fetch", async (asked) => {
    const id = Number(asked.split("/").pop());
    if (id === 1) {
      return Response.json({ title: "new", state: "closed", closed_at: issue.closedAt });
    }
    return new Response("", { status: id === 2 ? 404 : 429 });
  });
  const old = { type: "issue", state: "open", title: "old" };
  const checkedAt = "2026-01-05T00:00:00Z";
  const cards = {
    [key(1)]: old,
    [key(2)]: old,
    [key(3)]: old,
    // This was kept the last time too.
    [key(4)]: { ...old, checkedAt: "2026-01-04T00:00:00Z" },
    // The next source, such as a live lookup, may be able to say more than this.
    [key(5)]: null,
    // The site no longer links to this.
    [key(9)]: old,
  };
  const { data, unanswered } = await collect([file], {
    previous: { version: 1, checkedAt, cards },
  });
  assert.deepEqual(Object.keys(data.cards), [1, 2, 3, 4].map(key));
  assert.equal(data.cards[key(1)].title, "new");
  assert.equal(data.cards[key(1)].checkedAt, undefined);
  assert.equal(data.cards[key(2)], null);
  assert.deepEqual(data.cards[key(3)], { ...old, checkedAt });
  assert.equal(data.cards[key(4)].checkedAt, "2026-01-04T00:00:00Z");
  assert.deepEqual([...unanswered], [3, 4, 5, 6].map(key));

  // An earlier file that this version can't read is no use, but does no harm.
  for (const previous of [
    null,
    "x",
    { version: 1 },
    { version: 2, checkedAt, cards },
    { version: 1, checkedAt, cards: { [key(3)]: { title: 1 } } },
  ]) {
    assert.deepEqual(
      Object.keys((await collect([file], { previous })).data.cards),
      [1, 2].map(key),
    );
  }
  // If nothing answers, there are still the last cards.
  mock.restoreAll();
  mock.method(globalThis, "fetch", async () => new Response("", { status: 429 }));
  const { data: all } = await collect([file], { previous: { version: 1, checkedAt, cards } });
  assert.deepEqual(Object.keys(all.cards), [1, 2, 3, 4].map(key));
  await assert.rejects(collect([file], {}), /no answer, or refused: 6, from gitlab\.com/);
});

test("collect keeps the last card if a firewall refuses, but not if the service does", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: Date.parse("2026-01-06T00:00:00Z") });
  const file = path.join(dir, "refused.md");
  const key = (id) => `gitlab.com/g/p#${id}`;
  const html = { "content-type": "text/html; charset=UTF-8" };
  const answers = {
    1: () => Response.json({ title: "new", state: "opened", created_at: issue.createdAt }),
    // A bot check, or a firewall that blocks the job.
    2: () => new Response("<title>Just a moment...</title>", { status: 403, headers: html }),
    3: () => new Response(null, { status: 403 }),
    // The item has been made private, so its title mustn't stay in the file.
    4: () => Response.json({ message: "403 Forbidden" }, { status: 403 }),
    5: () => Response.json({ message: "401 Unauthorized" }, { status: 401 }),
    6: () => new Response("", { status: 401, headers: html }),
    // Cloudflare's errors are JSON if that's what the request accepts.
    7: () => Response.json({ status: 403, cloudflare_error: true }, { status: 403 }),
  };
  const ids = Object.keys(answers);
  fs.writeFileSync(file, ids.map((id) => `https://gitlab.com/g/p/-/issues/${id}`).join("\n"));
  mock.method(globalThis, "fetch", async (asked) => answers[asked.split("/").pop()]());
  const old = { type: "issue", state: "open", title: "old" };
  const { data, unanswered } = await collect([file], {
    previous: {
      version: 1,
      checkedAt: "2026-01-05T00:00:00Z",
      cards: Object.fromEntries(ids.map((id) => [key(id), old])),
    },
  });
  assert.deepEqual(
    Object.entries(data.cards).map(([k, card]) => [k, card?.title ?? null]),
    [
      [key(1), "new"],
      [key(2), "old"],
      [key(3), "old"],
      [key(4), null],
      [key(5), null],
      [key(6), null],
      [key(7), "old"],
    ],
  );
  assert.deepEqual([...unanswered], [key(2), key(3), key(7)]);
});

test("collect doesn't keep a card for more than 8 days", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: Date.parse("2026-01-11T00:00:00Z") });
  const file = path.join(dir, "old.md");
  const key = (id) => `gitlab.com/g/p#${id}`;
  const url = (id) => `https://gitlab.com/g/p/-/issues/${id}`;
  fs.writeFileSync(file, [1, 2, 3, 4, 5, 6].map(url).join("\n"));
  mock.method(globalThis, "fetch", async (asked) =>
    asked.endsWith("/1")
      ? Response.json({ title: "new", state: "opened", created_at: issue.createdAt })
      : new Response("", { status: 403 }),
  );
  const old = { type: "issue", state: "open", title: "old" };
  const cards = {
    [key(2)]: { ...old, checkedAt: "2026-01-03T00:00:00Z" },
    [key(3)]: { ...old, checkedAt: "2026-01-02T23:59:59Z" },
    [key(4)]: { ...old, checkedAt: "x" },
    // This is from a wrong clock. It would otherwise be kept until then.
    [key(6)]: { ...old, checkedAt: "2099-01-01T00:00:00Z" },
    // This has the file's own time.
    [key(5)]: old,
  };
  const look = async (checkedAt) => {
    const previous = { version: 1, checkedAt, cards };
    const { data, expired } = await collect([file], { previous });
    return [Object.keys(data.cards), Object.fromEntries(expired)];
  };
  // An item that's left out, rather than null, can still be looked up live.
  // A time that's wrong is no reason to keep a title.
  const third = {
    [key(3)]: "2026-01-02T23:59:59Z",
    [key(4)]: "x",
    [key(6)]: "2099-01-01T00:00:00Z",
  };
  const first = "2026-01-01T00:00:00Z";
  assert.deepEqual(await look("2026-01-09T00:00:00Z"), [[1, 2, 5].map(key), third]);
  assert.deepEqual(await look(first), [[1, 2].map(key), { ...third, [key(5)]: first }]);
  assert.deepEqual(await look(undefined), [[1, 2].map(key), { ...third, [key(5)]: undefined }]);

  // If there's nothing else to write, the old titles still have to go.
  mock.restoreAll();
  mock.method(globalThis, "fetch", async () => new Response("", { status: 403 }));
  delete cards[key(2)];
  assert.deepEqual(await look(first), [[], { ...third, [key(5)]: first }]);
});

test("collect says why there's nothing to show", async () => {
  const file = path.join(dir, "why.md");
  const links = [
    "https://gitlab.com/g/p/-/issues/1",
    "https://gitlab.com/g/p/-/issues/2",
    "https://git.example/g/p/-/issues/3",
    "https://git.example/g/p/-/issues/4",
  ];
  const message = async (count) => {
    fs.writeFileSync(file, links.slice(0, count).join("\n"));
    return collect([file], {}).then(assert.fail, (err) => err.message);
  };
  mock.method(
    globalThis,
    "fetch",
    async (url) => new Response("", { status: new URL(url).host === "gitlab.com" ? 404 : 403 }),
  );
  const none = "no cards to write, so any earlier file stays as it was";
  assert.equal(await message(2), `${none} (not available or not public: 2)`);
  assert.equal(
    await message(4),
    `${none} (not available or not public: 2; no answer, or refused: 2, from git.example)`,
  );
});

test("collect asks in a random order, so that a rate limit doesn't starve any", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: Date.parse("2026-01-10T00:00:00Z") });
  // A fixed sequence, so that the test always does the same.
  let seed = 1;
  t.mock.method(Math, "random", () => {
    seed = (seed * 48271) % 2147483647;
    return seed / 2147483647;
  });
  const file = path.join(dir, "limited.md");
  const ids = Array.from({ length: 30 }, (_, i) => 101 + i);
  fs.writeFileSync(file, ids.map((id) => `https://gitlab.com/g/p/-/issues/${id}`).join("\n"));
  // The first 12 links are dead, which is more than the limit.
  const live = ids.slice(12).map((id) => `gitlab.com/g/p#${id}`);
  let left;
  const answered = new Set();
  mock.method(globalThis, "fetch", async (url) => {
    if (left-- <= 0) {
      return new Response("", { status: 429 });
    }
    const id = Number(url.split("/").pop());
    answered.add(id);
    return id <= 112
      ? new Response("", { status: 404 })
      : Response.json({ title: "t", state: "opened", created_at: issue.createdAt });
  });
  for (const keep of [true, false]) {
    answered.clear();
    let previous;
    for (let run = 1; run <= 24; run++) {
      left = 10;
      const { data } = await collect([file], { previous });
      // Without an earlier file, such as in a fresh checkout, they get a turn too.
      previous = keep ? data : undefined;
      t.mock.timers.tick(60 * 60 * 1000);
    }
    assert.equal(answered.size, ids.length);
    if (keep) {
      // The file's order is always the same.
      const keys = Object.keys(previous.cards).filter((key) => previous.cards[key]);
      assert.deepEqual(keys, live);
    }
  }
});

test("collect keeps the last cards if only dead links are answered", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: Date.parse("2026-01-10T00:00:00Z") });
  const file = path.join(dir, "dead.md");
  const key = (id) => `gitlab.com/g/p#${id}`;
  fs.writeFileSync(file, [1, 2].map((id) => `https://gitlab.com/g/p/-/issues/${id}`).join("\n"));
  mock.method(
    globalThis,
    "fetch",
    async (url) => new Response("", { status: url.endsWith("/1") ? 404 : 429 }),
  );
  const old = { type: "issue", state: "open", title: "old" };
  const look = async (checkedAt) => {
    const previous = { version: 1, checkedAt, cards: { [key(2)]: old } };
    return (await collect([file], { previous })).data.cards;
  };
  const checkedAt = "2026-01-09T00:00:00Z";
  assert.deepEqual(await look(checkedAt), { [key(1)]: null, [key(2)]: { ...old, checkedAt } });
  assert.deepEqual(await look("2026-01-01T00:00:00Z"), { [key(1)]: null });
});

test("the command says why an item has no card", () => {
  const cwd = fs.mkdtempSync(path.join(dir, "why-"));
  const url = (id) => `https://gitlab.com/g/p/-/issues/${id}`;
  fs.writeFileSync(path.join(cwd, "a.md"), [1, 2, 3, 4].map(url).join("\n"));
  fs.writeFileSync(
    path.join(cwd, "mock.mjs"),
    `globalThis.fetch = async (url) => url.endsWith("/1")
      ? Response.json({ title: "t", state: "opened", created_at: "2026-01-02" })
      : new Response("", { status: url.endsWith("/2") ? 404 : 403 });`,
  );
  const old = { type: "issue", state: "open", title: "old", checkedAt: "2026-01-02T00:00:00Z" };
  fs.mkdirSync(path.join(cwd, "out"));
  fs.writeFileSync(
    path.join(cwd, "out/cards.json"),
    JSON.stringify({ version: 1, checkedAt: old.checkedAt, cards: { "gitlab.com/g/p#3": old } }),
  );
  const { status, stderr } = spawnSync(
    process.execPath,
    ["--import", "./mock.mjs", path.join(root, "bin/link-hovercard.js"), "--out", "out", "a.md"],
    { cwd, encoding: "utf8" },
  );
  assert.equal(status, 0, stderr);
  assert.deepEqual(stderr.trim().split("\n"), [
    "link-hovercard: no card for gitlab.com/g/p#2: it isn't available, or isn't public",
    "link-hovercard: no card for gitlab.com/g/p#3: gitlab.com didn't answer, or refused. " +
      "Its last card, from 2026-01-02T00:00:00Z, wasn't kept, because that's not in the last 8 days",
    "link-hovercard: no card for gitlab.com/g/p#4: gitlab.com didn't answer, or refused",
  ]);
});

test("collect asks other services, but doesn't send them the token", async () => {
  const fields = {
    summary: "t",
    status: { name: "Open" },
    created: "2026-01-01T00:00:00.000+0000",
  };
  const fetched = mock.method(globalThis, "fetch", async (url) => {
    const { host } = new URL(url);
    if (host === "down.example") {
      throw new Error("no answer");
    }
    return {
      "api.github.com": () =>
        Response.json({ data: { r0: { visibility: "PUBLIC", item: issue } } }),
      "gitlab.com": () =>
        Response.json({ title: "t", state: "opened", created_at: issue.createdAt }),
      "codeberg.org": () => new Response("", { status: 404 }),
      "x.org": () => Response.json({ fields }),
    }[host]();
  });
  const { data, refs } = await collect([path.join(dir, "mixed.md")], { token: "secret" });
  assert.deepEqual(
    Object.entries(data.cards).map(([key, card]) => [key, card?.title ?? null]),
    [
      ["codeberg.org/o/r#2", null],
      ["a/b#5", "t"],
      ["gitlab.com/g/p#1", "t"],
      ["x.org/jira/abc-4", "t"],
    ],
  );
  const jira = fetched.mock.calls.find(({ arguments: [url] }) => url.includes("x.org"));
  assert.equal(jira.arguments[1].headers["Accept-Language"], "en");
  // The host that's down is only missing.
  assert.equal(refs.length, 5);
  const sent = fetched.mock.calls.filter(({ arguments: [, init] }) =>
    JSON.stringify(init).includes("secret"),
  );
  assert.deepEqual(
    sent.map(({ arguments: [url] }) => url),
    ["https://api.github.com/graphql"],
  );
});

test("collect needs a token only for GitHub", async () => {
  mock.method(globalThis, "fetch", async () =>
    Response.json({ title: "t", state: "opened", created_at: issue.createdAt }),
  );
  await assert.rejects(collect([path.join(dir, "mixed.md")], {}), /token/);
  const file = path.join(dir, "gitlab.md");
  fs.writeFileSync(file, "https://gitlab.com/g/p/-/issues/1");
  assert.equal(Object.keys((await collect([file], {})).data.cards).length, 1);
});

test("collect fails when there's nothing to show", async () => {
  mock.method(globalThis, "fetch", async () => Response.json({ data: { r0: null } }));
  await assert.rejects(collect([path.join(dir, "none.md")], { token: "x" }), /no links/);
  await assert.rejects(collect([path.join(dir, "docs/sub")], { token: "x" }), /available/);
});

test("the command checks its arguments", () => {
  const run = (args, env = {}) =>
    spawnSync(process.execPath, [path.join(root, "bin/link-hovercard.js"), ...args], {
      encoding: "utf8",
      env: { PATH: process.env.PATH, ...env },
    });
  assert.match(run(["--help"]).stdout, /^Usage/);
  assert.match(run(["docs"]).stderr, /--out/);
  const noToken = run(["--out", path.join(dir, "x"), dir]);
  assert.match(noToken.stderr, /GitHub token/);
  assert.equal(noToken.status, 1);
  const missing = run(["--previous", "none", "--out", "x", dir]);
  assert.match(missing.stderr, /can't use the earlier cards in none[\\/]cards\.json/);
  // These were files before v0.0.8. There's no token, so this is before any lookup.
  for (const [args, name] of [
    [["--out", "public/data.json"], "out"],
    [["--out", path.join(dir, "none.md")], "out"],
    [["--out", "x", "--previous", "old.json"], "previous"],
    [["--out", "x", "--previous", path.join(dir, "none.md")], "previous"],
  ]) {
    const { status, stderr } = run([...args, dir]);
    assert.match(stderr, new RegExp(`--${name} must be a directory`));
    assert.equal(status, 1);
  }
});

test("the Action writes cards.json where its inputs say", () => {
  const repo = fs.realpathSync(fs.mkdtempSync(path.join(dir, "action-")));
  fs.writeFileSync(path.join(repo, "a.md"), "https://github.com/o/private/issues/1");
  // Run the real command, with an answer from GitHub about a private repo.
  const mocked = path.join(repo, "mock.mjs");
  const item = { __typename: "Issue", title: "Secret", state: "OPEN", createdAt: "2026-01-02" };
  const answer = JSON.stringify({ data: { r0: { visibility: "PRIVATE", item } } });
  fs.writeFileSync(
    mocked,
    `globalThis.fetch = async () => new Response(${JSON.stringify(answer)});`,
  );
  const run = (inputs) => {
    const output = path.join(repo, "output");
    fs.writeFileSync(output, "");
    const { status, stderr } = spawnSync("bash", [path.join(root, "action/collect.sh")], {
      cwd: repo,
      encoding: "utf8",
      env: {
        PATH: process.env.PATH,
        NODE_OPTIONS: `--import ${mocked}`,
        GITHUB_ACTION_PATH: root,
        GITHUB_OUTPUT: output,
        GITHUB_TOKEN: "x",
        RUNNER_TEMP: path.join(repo, "temp"),
        INPUT_PATHS: "a.md\n",
        INPUT_OUT: "",
        INPUT_BRANCH: "",
        INPUT_GITEA_HOSTS: "",
        INPUT_INCLUDE_PRIVATE: "true",
        ...inputs,
      },
    });
    return { status, stderr, output: fs.readFileSync(output, "utf8") };
  };
  for (const [out, written] of [
    ["", path.join(repo, "temp/link-hovercard")],
    ["new dir/sub", path.join(repo, "new dir/sub")],
    [path.join(repo, "full"), path.join(repo, "full")],
    ["c:cards", path.join(repo, "c:cards")],
  ]) {
    const { status, stderr, output } = run({ INPUT_OUT: out });
    assert.equal(status, 0, stderr);
    assert.equal(output, `dir=${written}\n`);
    const { cards } = JSON.parse(fs.readFileSync(path.join(written, "cards.json"), "utf8"));
    assert.equal(cards["o/private#1"].title, "Secret");
  }
  assert.equal(run({ INPUT_INCLUDE_PRIVATE: "True" }).status, 0);
  assert.match(run({ INPUT_INCLUDE_PRIVATE: "false" }).stderr, /available/);
  const { status, stderr, output } = run({ INPUT_OUT: "cards\n" });
  assert.equal(status, 1);
  assert.match(stderr, /line break/);
  assert.equal(output, "");
});

test("the Action keeps published cards if a service doesn't answer", () => {
  const repo = fs.realpathSync(fs.mkdtempSync(path.join(dir, "keep-")));
  const remote = path.join(repo, "remote.git");
  const work = path.join(repo, "work");
  const temp = path.join(repo, "temp");
  fs.mkdirSync(work);
  fs.mkdirSync(temp);
  execFileSync("git", ["init", "-q", "--bare", remote]);
  execFileSync("git", ["init", "-q"], { cwd: work });
  execFileSync("git", ["remote", "add", "origin", remote], { cwd: work });
  const links = "https://gitlab.com/g/p/-/issues/1 https://down.example/g/p/-/issues/2";
  fs.writeFileSync(path.join(work, "a.md"), links);
  const mocked = path.join(repo, "mock.mjs");
  fs.writeFileSync(
    mocked,
    `globalThis.fetch = async (url) => {
      if (url.includes(process.env.DOWN)) throw new Error("down");
      return Response.json({ title: "t", state: "opened", created_at: "2026-01-02" });
    };`,
  );
  const bash = (script, down, ...args) => {
    const env = {
      PATH: process.env.PATH,
      NODE_OPTIONS: `--import ${mocked}`,
      DOWN: down,
      GITHUB_ACTION_PATH: root,
      GITHUB_OUTPUT: path.join(repo, "output"),
      RUNNER_TEMP: temp,
      INPUT_PATHS: "a.md",
      INPUT_OUT: "",
      INPUT_BRANCH: "cards",
      INPUT_GITEA_HOSTS: "",
      INPUT_INCLUDE_PRIVATE: "false",
    };
    return spawnSync("bash", [path.join(root, "action", script), ...args], {
      cwd: work,
      encoding: "utf8",
      env,
    });
  };
  // Each run of a workflow starts with an empty directory.
  const clean = () => {
    fs.rmSync(temp, { recursive: true });
    fs.mkdirSync(temp);
  };
  const run = (down) => {
    clean();
    const out = path.join(temp, "link-hovercard");
    const { status, stderr } = bash("collect.sh", down);
    assert.equal(status, 0, stderr);
    const published = bash("publish.sh", down, out, "cards");
    assert.equal(published.status, 0, published.stderr);
    const data = JSON.parse(fs.readFileSync(path.join(out, "cards.json"), "utf8"));
    return { stderr, data };
  };
  const key = "down.example/g/p#2";
  // There's no branch yet.
  const first = run("nothing");
  assert.equal(first.stderr, "");
  assert.equal(first.data.cards[key].checkedAt, undefined);
  for (const attempt of [1, 2]) {
    const { stderr, data } = run("down.example");
    assert.equal(data.cards[key].title, "t", `attempt ${attempt}`);
    assert.equal(data.cards[key].checkedAt, first.data.checkedAt);
    assert.match(stderr, /kept the card from .*: down\.example didn't answer, or refused/);
  }
  assert.equal(run("nothing").data.cards[key].checkedAt, undefined);

  // A branch from before v0.0.8 has the file's old name.
  const git = (input, ...args) =>
    execFileSync("git", args, { cwd: work, encoding: "utf8", input }).trim();
  const blob = git("{}", "hash-object", "-w", "--stdin");
  const tree = git(`100644 blob ${blob}\tlink-hovercard-data.json\n`, "mktree");
  const commit = git(
    "",
    "-c",
    "user.name=t",
    "-c",
    "user.email=t@example.com",
    "commit-tree",
    tree,
  );
  git("", "push", "-q", "--force", "origin", `${commit}:refs/heads/cards`);
  clean();
  const old = bash("collect.sh", "nothing");
  assert.equal(old.status, 1);
  assert.match(old.stderr, /Set "branch" to a new name/);
  assert.ok(!fs.existsSync(path.join(temp, "link-hovercard")), "nothing was looked up");
});

test("check.sh refuses private titles on a public branch", () => {
  const repo = fs.mkdtempSync(path.join(dir, "check-"));
  const git = (...args) => execFileSync("git", args, { cwd: repo });
  const bin = path.join(repo, "bin");
  fs.mkdirSync(bin);
  // Stand in for curl: record the URL, then answer. CI runs the real one.
  const curl = [
    "#!/bin/sh",
    "for url; do :; done",
    'echo "$url" >>urls',
    'printf "HTTP/2 %s \\r\\nwww-authenticate: Basic realm=\\"%s\\"\\r\\n\\r\\n%s" "$STATUS" "$REALM" "$STATUS"',
    'exit "$EXIT"',
  ];
  fs.writeFileSync(path.join(bin, "curl"), curl.join("\n"), { mode: 0o755 });
  git("init", "-q");
  git("remote", "add", "origin", "x");
  const urls = path.join(repo, "urls");
  const check = (origin, status, { realm = "GitHub", exit = 0 } = {}) => {
    fs.rmSync(urls, { force: true });
    git("remote", "set-url", "origin", origin);
    return spawnSync("bash", [path.join(root, "action/check.sh")], {
      cwd: repo,
      encoding: "utf8",
      env: {
        ...process.env,
        PATH: `${bin}:${process.env.PATH}`,
        STATUS: String(status),
        REALM: realm,
        EXIT: String(exit),
      },
    });
  };
  for (const [origin, asked] of [
    ["https://github.com/a/b", "a/b"],
    ["https://github.com/a/b.git", "a/b.git"],
    ["https://GitHub.com/A/b/", "A/b"],
    ["https://x-access-token:secret@github.com/a/b", "a/b"],
    ["git@github.com:a/b.git", "a/b.git"],
    ["ssh://git@github.com/a/b.git", "a/b.git"],
  ]) {
    const { status, stderr } = check(origin, 401);
    assert.equal(status, 0, stderr);
    const url = `https://github.com/${asked}/info/refs?service=git-upload-pack`;
    assert.equal(fs.readFileSync(urls, "utf8").trim(), url);
    const refused = check(origin, 200);
    assert.equal(refused.status, 1, origin);
    assert.match(refused.stderr, /private titles on a public branch/);
  }

  // If it can't tell, it refuses, and says why.
  const refuses = ({ status, stderr }, why) => {
    assert.equal(status, 1);
    assert.match(stderr, why);
    assert.doesNotMatch(stderr, /secret/);
  };
  for (const status of [301, 403, 404, 407, 429, 500]) {
    refuses(check("https://github.com/a/b", status), new RegExp(`status ${status}`));
  }
  refuses(check("https://github.com/a/b", 401, { realm: "Proxy" }), /status 401/);
  refuses(check("https://github.com/a/b", 401, { exit: 18 }), /request to GitHub failed/);
  for (const origin of [
    "https://x:secret@notgithub.com/a/b",
    "https://gitlab.com/mirrors/github.com/a/b",
    "https://github.com.example.com/a/b",
    "https://example.com/@github.com/a/b",
    "git@example.com:github.com/a/b",
    "/srv/git/github.com/a/b",
    "/srv/https://github.com/a/b",
    "/srv/ssh://github.com/a/b",
    "git@notgithub.com:a/b.git",
  ]) {
    refuses(check(origin, 401), /isn't a github.com repo/);
    assert.ok(!fs.existsSync(urls), origin);
  }
  git("remote", "set-url", "--add", "--push", "origin", "https://github.com/a/private");
  git("remote", "set-url", "--add", "--push", "origin", "https://github.com/a/public");
  refuses(check("https://github.com/a/b", 401), /more than one push URL/);
});

test("publish.sh replaces only a branch that it made", () => {
  const git = (...args) => execFileSync("git", args, { cwd: work, encoding: "utf8" }).trim();
  const remote = path.join(dir, "remote.git");
  const work = path.join(dir, "work");
  fs.mkdirSync(work);
  execFileSync("git", ["init", "-q", "--bare", remote]);
  git("init", "-q", "-b", "main");
  git("remote", "add", "origin", remote);
  fs.writeFileSync(path.join(work, "README.md"), "hi");
  git("add", ".");
  git("-c", "user.name=t", "-c", "user.email=t@example.com", "commit", "-qm", "first");
  git("push", "-q", "origin", "main");
  const main = git("rev-parse", "HEAD");

  const publish = (branch, text, out = path.join(dir, "published")) => {
    fs.mkdirSync(out, { recursive: true });
    fs.writeFileSync(path.join(out, "cards.json"), text);
    const script = path.join(root, "action/publish.sh");
    return spawnSync("bash", [script, out, branch], {
      cwd: work,
      encoding: "utf8",
    });
  };
  for (const text of ["one", "two"]) {
    const { status, stderr } = publish("link-hovercard", text);
    assert.equal(status, 0, stderr);
    git("fetch", "-q", "--force", "origin", "link-hovercard:got");
    assert.equal(git("show", "got:cards.json"), text);
    assert.equal(git("rev-list", "--count", "got"), "1");
  }
  // The repo's own filters, such as Git LFS, don't change what's published.
  git("config", "filter.upper.clean", "tr a-z A-Z");
  fs.writeFileSync(path.join(work, ".git/info/attributes"), "*.json filter=upper");
  const inRepo = path.join(work, "public");
  assert.equal(publish("link-hovercard", "lower", inRepo).status, 0);
  git("fetch", "-q", "--force", "origin", "link-hovercard:got");
  assert.equal(git("show", "got:cards.json"), "lower");
  fs.rmSync(inRepo, { recursive: true });

  assert.match(publish("main", "three").stderr, /wasn't replaced/);
  assert.equal(git("ls-remote", "origin", "refs/heads/main").split("\t")[0], main);
  assert.equal(git("status", "--porcelain"), "");
});
