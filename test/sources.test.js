import assert from "node:assert/strict";
import fs from "node:fs";
import { afterEach, mock, test } from "node:test";
import { cached, parseTTL } from "../src/cache.js";
import { parseRef } from "../src/ref.js";
import { chain, fileSource, functionSource, liveSource, remember } from "../src/sources.js";

const ref = (n = 1, kind = "issues") => parseRef(`https://github.com/a/b/${kind}/${n}`);
const card = {
  type: "issue",
  state: "open",
  title: "t",
  author: "alice",
  date: "2026-01-01T00:00:00Z",
};
const rest = {
  title: "t",
  state: "open",
  user: { login: "alice" },
  created_at: "2026-01-01T00:00:00Z",
  closed_at: "2026-01-02T00:00:00Z",
};

afterEach(() => mock.restoreAll());

function mockFetch(...responses) {
  let i = 0;
  return mock.method(globalThis, "fetch", async () => {
    const { status = 200, headers, body = rest } = responses[Math.min(i++, responses.length - 1)];
    return Response.json(body, { status, headers });
  });
}

test("liveSource uses the pulls API for PRs, and sends no credentials", async () => {
  const fetched = mockFetch({});
  const source = liveSource();
  await source(ref(1));
  await source(ref(2, "pull"));
  assert.deepEqual(
    fetched.mock.calls.map(({ arguments: [url] }) => url),
    ["https://api.github.com/repos/a/b/issues/1", "https://api.github.com/repos/a/b/pulls/2"],
  );
  assert.equal(fetched.mock.calls[0].arguments[1].credentials, "omit");
});

test("liveSource says that a missing item isn't available", async () => {
  mockFetch({ status: 404 });
  assert.equal(await liveSource()(ref()), null);
});

test("liveSource stops asking until the limit resets", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: 1_000_000 });
  const limited = { "x-ratelimit-remaining": "0", "x-ratelimit-reset": "1060" };
  const fetched = mockFetch({ headers: limited }, { status: 403, headers: limited }, {});
  const source = liveSource();
  // The last request that's allowed still has a card.
  assert.equal((await source(ref(1))).card.title, "t");
  assert.equal(await source(ref(2)), undefined);
  assert.equal(fetched.mock.callCount(), 1);
  t.mock.timers.setTime(1_060_000);
  assert.equal(await source(ref(2)), undefined);
  assert.equal(fetched.mock.callCount(), 2);
});

test("liveSource waits as long as GitHub asks", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: 0 });
  const fetched = mockFetch({ status: 429, headers: { "retry-after": "90" } }, {});
  const source = liveSource();
  await source(ref());
  t.mock.timers.setTime(89_000);
  await source(ref());
  assert.equal(fetched.mock.callCount(), 1);
  t.mock.timers.setTime(90_000);
  assert.ok(await source(ref()));
});

test("liveSource blocks only the host that has a limit", async () => {
  const fetched = mockFetch({ status: 429 }, {});
  const source = liveSource();
  assert.equal(await source(ref()), undefined);
  assert.ok(await source(parseRef("https://codeberg.org/a/b/issues/1")));
  assert.equal(await source(ref()), undefined);
  assert.equal(fetched.mock.callCount(), 2);
});

test("liveSource takes a refusal by GitLab as an answer, not a limit", async () => {
  mockFetch({ status: 403 }, { body: { ...rest, state: "opened" } });
  const source = liveSource();
  const gitlab = (id) => parseRef(`https://gitlab.com/a/b/-/issues/${id}`);
  assert.equal(await source(gitlab(1)), null);
  assert.equal((await source(gitlab(2))).card.state, "open");
});

test("liveSource can't say if a firewall refuses", async () => {
  mockFetch(
    { status: 403, headers: { "content-type": "text/html" } },
    { status: 403, body: { cloudflare_error: true } },
  );
  const source = liveSource();
  const gitlab = (id) => parseRef(`https://gitlab.com/a/b/-/issues/${id}`);
  assert.equal(await source(gitlab(1)), undefined);
  assert.equal(await source(gitlab(2)), undefined);
});

test("liveSource doesn't ask Jira, which would refuse", async () => {
  const fetched = mockFetch({});
  assert.equal(await liveSource()(parseRef("https://x.org/browse/ABC-1")), undefined);
  assert.equal(fetched.mock.callCount(), 0);
});

test("fileSource loads the file once, and tells missing from unavailable", async () => {
  const body = {
    version: 1,
    checkedAt: "2026-01-05T00:00:00Z",
    cards: { "a/b#1": card, "a/b#2": null },
  };
  const fetched = mockFetch({ body });
  const source = fileSource("/cards.json");
  assert.deepEqual(await source(ref(1)), { card, checkedAt: Date.parse(body.checkedAt) });
  assert.equal(await source(ref(2)), null);
  assert.equal(await source(ref(3)), undefined);
  assert.equal(fetched.mock.callCount(), 1);
});

test("fileSource uses a card's own time if it has one", async () => {
  const checkedAt = "2026-01-04T00:00:00Z";
  const cards = { "a/b#1": { ...card, checkedAt }, "a/b#2": { ...card, checkedAt: "x" } };
  mockFetch({ body: { version: 1, checkedAt: "2026-01-05T00:00:00Z", cards } });
  const source = fileSource("/cards.json");
  assert.equal((await source(ref(1))).checkedAt, Date.parse(checkedAt));
  assert.equal((await source(ref(2))).checkedAt, Date.parse("2026-01-05T00:00:00Z"));
});

// docs/data-file.md promises that new versions of the widget will read version 1 files. If
// this fails, change the code and not the file.
test("fileSource reads every kind of card in a version 1 file", async () => {
  const body = JSON.parse(fs.readFileSync(new URL("cards-v1.json", import.meta.url), "utf8"));
  mockFetch({ body });
  const source = chain([fileSource("/cards.json")]);
  // Start from links, because their keys have to stay the same too.
  const links = {
    "https://github.com/A/b/pull/1": "a/b#1",
    "https://github.com/a/b/pull/2": "a/b#2",
    "https://github.com/a/b/issues/3": "a/b#3",
    "https://github.com/a/b/issues/4": "a/b#4",
    "https://github.com/a/b/issues/5": "a/b#5",
    "https://gitlab.com/g/p/-/issues/1": "gitlab.com/g/p#1",
    "https://gitlab.com/g/p/-/issues/2": "gitlab.com/g/p#2",
    "https://gitlab.com/g/p/-/merge_requests/2": "gitlab.com/g/p!2",
    "https://codeberg.org/o/r/pulls/3": "codeberg.org/o/r#3",
    "https://bitbucket.org/o/r/pull-requests/4": "bitbucket.org/o/r#4",
    "https://x.org/jira/browse/ABC-4": "x.org/jira/abc-4",
  };
  assert.deepEqual(Object.values(links).sort(), Object.keys(body.cards).sort());
  for (const [link, key] of Object.entries(links)) {
    const want = body.cards[key];
    const checkedAt = Date.parse(want?.checkedAt ?? body.checkedAt);
    assert.deepEqual(await source(parseRef(link)), want && { card: want, checkedAt }, link);
  }
});

test("fileSource reads a file with no version, but not a newer version", async () => {
  mockFetch({ body: { cards: { "a/b#1": card } } });
  assert.ok(await fileSource("/a.json")(ref()));
  mock.restoreAll();
  mockFetch({ body: { version: 2, cards: { "a/b#1": card } } });
  assert.equal(await fileSource("/b.json")(ref()), undefined);
});

test("fileSource can't say if the file doesn't load", async () => {
  const fetched = mockFetch({ status: 404 });
  const source = fileSource("/cards.json");
  await source(ref());
  assert.equal(await source(ref()), undefined);
  assert.equal(fetched.mock.callCount(), 1);
});

test("chain goes on after a source that fails, but not after null", async () => {
  const good = functionSource(() => card);
  const throws = functionSource(() => {
    throw new Error("no");
  });
  const wrong = functionSource(() => ({ title: "only" }));
  const unknown = functionSource(() => undefined);
  assert.equal((await chain([throws, wrong, unknown, good])(ref())).card, card);
  assert.equal(await chain([functionSource(() => null), good])(ref()), null);
  assert.equal(await chain([unknown])(ref()), undefined);
});

test("remember asks again only if the source couldn't say", async () => {
  const answers = [undefined, { card, checkedAt: 0 }];
  const source = mock.fn(async () => answers.shift());
  const lookup = remember(source);
  await Promise.all([lookup(ref()), lookup(ref())]);
  assert.equal(source.mock.callCount(), 1);
  assert.ok(await lookup(ref()));
  assert.ok(await lookup(ref()));
  assert.equal(source.mock.callCount(), 2);
});

test("parseTTL reads durations", () => {
  assert.equal(parseTTL("10m"), 600_000);
  assert.equal(parseTTL(5), 5);
  for (const bad of ["1w", "", "h", 0, -1, Number.NaN, undefined, null]) {
    assert.throws(() => parseTTL(bad), TypeError, String(bad));
  }
});

// Object.keys() of a real Storage lists its entries, so use the prototype for methods.
class FakeStorage {
  getItem(key) {
    return Object.hasOwn(this, key) ? this[key] : null;
  }
  setItem(key, value) {
    this[key] = value;
  }
  removeItem(key) {
    delete this[key];
  }
}

test("cached keeps an answer until it expires", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: 0 });
  const storage = new FakeStorage();
  const source = mock.fn(async () => ({ card, checkedAt: 0 }));
  await cached(source, 1000, () => storage)(ref());
  t.mock.timers.setTime(999);
  assert.deepEqual(await cached(source, 1000, () => storage)(ref()), { card, checkedAt: 0 });
  assert.equal(source.mock.callCount(), 1);
  t.mock.timers.setTime(1000);
  storage.setItem("other", "kept");
  const lookup = cached(source, 1000, () => storage);
  assert.deepEqual(Object.keys(storage), ["other"]);
  await lookup(ref());
  assert.equal(source.mock.callCount(), 2);
});

test("cached doesn't keep a failure, and works without storage", async () => {
  const storage = new FakeStorage();
  await cached(
    async () => undefined,
    1000,
    () => storage,
  )(ref());
  assert.deepEqual(Object.keys(storage), []);
  const source = async () => null;
  const blocked = () => {
    throw new Error("blocked");
  };
  assert.equal(cached(source, 1000, blocked), source);
});
