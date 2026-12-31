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

test("the Action writes the file where its inputs say", () => {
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
        INPUT_GITEA_HOSTS: "",
        INPUT_INCLUDE_PRIVATE: "true",
        ...inputs,
      },
    });
    return { status, stderr, output: fs.readFileSync(output, "utf8") };
  };
  for (const [out, file] of [
    ["", path.join(repo, "temp/link-hovercard-data.json")],
    ["new dir/sub/cards.json", path.join(repo, "new dir/sub/cards.json")],
    [path.join(repo, "full.json"), path.join(repo, "full.json")],
    ["c:cards.json", path.join(repo, "c:cards.json")],
  ]) {
    const { status, stderr, output } = run({ INPUT_OUT: out });
    assert.equal(status, 0, stderr);
    assert.equal(output, `file=${file}\n`);
    const { cards } = JSON.parse(fs.readFileSync(file, "utf8"));
    assert.equal(cards["o/private#1"].title, "Secret");
  }
  assert.equal(run({ INPUT_INCLUDE_PRIVATE: "True" }).status, 0);
  assert.match(run({ INPUT_INCLUDE_PRIVATE: "false" }).stderr, /available/);
  const { status, stderr, output } = run({ INPUT_OUT: "cards.json\n" });
  assert.equal(status, 1);
  assert.match(stderr, /line break/);
  assert.equal(output, "");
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

  const publish = (branch, text, file = path.join(dir, "data.json")) => {
    fs.writeFileSync(file, text);
    const script = path.join(root, "action/publish.sh");
    return spawnSync("bash", [script, file, branch], {
      cwd: work,
      encoding: "utf8",
    });
  };
  for (const text of ["one", "two"]) {
    const { status, stderr } = publish("link-hovercard", text);
    assert.equal(status, 0, stderr);
    git("fetch", "-q", "--force", "origin", "link-hovercard:got");
    assert.equal(git("show", "got:link-hovercard-data.json"), text);
    assert.equal(git("rev-list", "--count", "got"), "1");
  }
  // The repo's own filters, such as Git LFS, don't change what's published.
  git("config", "filter.upper.clean", "tr a-z A-Z");
  fs.writeFileSync(path.join(work, ".git/info/attributes"), "*.json filter=upper");
  const inRepo = path.join(work, "cards.json");
  assert.equal(publish("link-hovercard", "lower", inRepo).status, 0);
  git("fetch", "-q", "--force", "origin", "link-hovercard:got");
  assert.equal(git("show", "got:link-hovercard-data.json"), "lower");
  fs.rmSync(inRepo);

  assert.match(publish("main", "three").stderr, /wasn't replaced/);
  assert.equal(git("ls-remote", "origin", "refs/heads/main").split("\t")[0], main);
  assert.equal(git("status", "--porcelain"), "");
});
