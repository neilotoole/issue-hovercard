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
  const noToken = run(["--out", path.join(dir, "x.json"), dir]);
  assert.match(noToken.stderr, /GitHub token/);
  assert.equal(noToken.status, 1);
});

test("the Action writes the file to its out input", () => {
  const repo = fs.mkdtempSync(path.join(dir, "out-"));
  // Stand in for Node, and write the arguments instead of cards.
  const bin = path.join(repo, "bin");
  fs.mkdirSync(bin);
  fs.writeFileSync(path.join(bin, "node"), '#!/bin/sh\necho "$*" >args\n', { mode: 0o755 });
  const collectTo = (out) => {
    const output = path.join(repo, "output");
    fs.writeFileSync(output, "");
    const { status, stderr } = spawnSync("bash", [path.join(root, "action/collect.sh")], {
      cwd: repo,
      encoding: "utf8",
      env: {
        PATH: `${bin}:${process.env.PATH}`,
        GITHUB_ACTION_PATH: root,
        GITHUB_OUTPUT: output,
        RUNNER_TEMP: "/runner/temp",
        INPUT_PATHS: "docs",
        INPUT_OUT: out,
        INPUT_GITEA_HOSTS: "",
        INPUT_INCLUDE_PRIVATE: "false",
      },
    });
    assert.equal(status, 0, stderr);
    const file = fs
      .readFileSync(output, "utf8")
      .trim()
      .replace(/^file=/, "");
    assert.ok(fs.readFileSync(path.join(repo, "args"), "utf8").includes(`--out ${file} `));
    return file;
  };
  assert.equal(collectTo(""), "/runner/temp/link-cards.json");
  assert.equal(collectTo("/a/b.json"), "/a/b.json");
  assert.equal(collectTo("public/b.json"), path.join(fs.realpathSync(repo), "public/b.json"));
});

test("check.sh refuses private titles on a public branch", () => {
  const repo = fs.mkdtempSync(path.join(dir, "check-"));
  const bin = path.join(repo, "bin");
  fs.mkdirSync(bin);
  // Stand in for curl: record the URL, and answer with $STATUS.
  const curl = '#!/bin/sh\nfor url; do :; done\necho "$url" >>urls\nprintf %s "$STATUS"\n';
  fs.writeFileSync(path.join(bin, "curl"), curl, { mode: 0o755 });
  execFileSync("git", ["init", "-q"], { cwd: repo });
  execFileSync("git", ["remote", "add", "origin", "x"], { cwd: repo });
  const urls = path.join(repo, "urls");
  const check = (origin, answer) => {
    fs.rmSync(urls, { force: true });
    execFileSync("git", ["remote", "set-url", "origin", origin], { cwd: repo });
    return spawnSync("bash", [path.join(root, "action/check.sh")], {
      cwd: repo,
      encoding: "utf8",
      env: { ...process.env, PATH: `${bin}:${process.env.PATH}`, STATUS: answer },
    });
  };
  for (const [origin, asked] of [
    ["https://github.com/a/b", "a/b"],
    ["https://github.com/a/b.git", "a/b.git"],
    ["https://x-access-token:secret@github.com/a/b", "a/b"],
    ["git@github.com:a/b.git", "a/b.git"],
  ]) {
    assert.equal(check(origin, "401").status, 0, origin);
    const url = `https://github.com/${asked}/info/refs?service=git-upload-pack`;
    assert.equal(fs.readFileSync(urls, "utf8").trim(), url);
    const { status, stderr } = check(origin, "200");
    assert.equal(status, 1, origin);
    assert.match(stderr, /private titles on a public branch/);
  }
  // If it can't tell, it refuses.
  for (const answer of ["000", "500", ""]) {
    const { status, stderr } = check("https://github.com/a/b", answer);
    assert.equal(status, 1);
    assert.match(stderr, /couldn't tell/);
  }
  assert.equal(check("https://notgithub.com/a/b", "401").status, 1);
  assert.ok(!fs.existsSync(urls));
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

  const publish = (branch, text) => {
    fs.writeFileSync(path.join(dir, "data.json"), text);
    const script = path.join(root, "action/publish.sh");
    return spawnSync("bash", [script, path.join(dir, "data.json"), branch], {
      cwd: work,
      encoding: "utf8",
    });
  };
  for (const text of ["one", "two"]) {
    const { status, stderr } = publish("link-cards", text);
    assert.equal(status, 0, stderr);
    git("fetch", "-q", "--force", "origin", "link-cards:got");
    assert.equal(git("show", "got:link-cards.json"), text);
    assert.equal(git("rev-list", "--count", "got"), "1");
  }
  assert.match(publish("main", "three").stderr, /wasn't replaced/);
  assert.equal(git("ls-remote", "origin", "refs/heads/main").split("\t")[0], main);
  assert.equal(git("status", "--porcelain"), "");
});
