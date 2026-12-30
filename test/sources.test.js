import assert from "node:assert/strict";
import { afterEach, mock, test } from "node:test";
import { cached, parseTTL } from "../src/cache.js";
import { parseRef } from "../src/ref.js";
import {
  chain,
  fileSource,
  fromRest,
  functionSource,
  githubSource,
  remember,
} from "../src/sources.js";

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
    return new Response(JSON.stringify(body), { status, headers });
  });
}

test("fromRest maps each state to a state and a date", () => {
  const merged_at = "2026-01-03T00:00:00Z";
  const got = [
    {},
    { state: "closed", state_reason: "completed" },
    { state: "closed", state_reason: "not_planned" },
    { state: "closed", state_reason: "duplicate" },
    { head: {}, draft: false },
    { head: {}, draft: true },
    { head: {}, state: "closed", merged_at: null },
    { head: {}, state: "closed", merged_at },
    { pull_request: { merged_at }, state: "closed" },
  ].map((over) => {
    const { type, state, date } = fromRest({ ...rest, ...over });
    return `${type} ${state} ${date.slice(0, 10)}`;
  });
  assert.deepEqual(got, [
    "issue open 2026-01-01",
    "issue closed 2026-01-02",
    "issue not_planned 2026-01-02",
    "issue duplicate 2026-01-02",
    "pr open 2026-01-01",
    "pr draft 2026-01-01",
    "pr closed 2026-01-02",
    "pr merged 2026-01-03",
    "pr merged 2026-01-03",
  ]);
  assert.equal(fromRest({ ...rest, user: null }).author, "ghost");
});

test("githubSource uses the pulls API for PRs, and sends no credentials", async () => {
  const fetched = mockFetch({});
  const source = githubSource();
  await source(ref(1));
  await source(ref(2, "pull"));
  assert.deepEqual(
    fetched.mock.calls.map(({ arguments: [url] }) => url),
    ["https://api.github.com/repos/a/b/issues/1", "https://api.github.com/repos/a/b/pulls/2"],
  );
  assert.equal(fetched.mock.calls[0].arguments[1].credentials, "omit");
});

test("githubSource says that a missing item isn't available", async () => {
  mockFetch({ status: 404 });
  assert.equal(await githubSource()(ref()), null);
});

test("githubSource stops asking until the limit resets", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: 1_000_000 });
  const limited = { "x-ratelimit-remaining": "0", "x-ratelimit-reset": "1060" };
  const fetched = mockFetch({ headers: limited }, { status: 403, headers: limited }, {});
  const source = githubSource();
  // The last request that's allowed still has a card.
  assert.equal((await source(ref(1))).card.title, "t");
  assert.equal(await source(ref(2)), undefined);
  assert.equal(fetched.mock.callCount(), 1);
  t.mock.timers.setTime(1_060_000);
  assert.equal(await source(ref(2)), undefined);
  assert.equal(fetched.mock.callCount(), 2);
});

test("githubSource waits as long as GitHub asks", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: 0 });
  const fetched = mockFetch({ status: 429, headers: { "retry-after": "90" } }, {});
  const source = githubSource();
  await source(ref());
  t.mock.timers.setTime(89_000);
  await source(ref());
  assert.equal(fetched.mock.callCount(), 1);
  t.mock.timers.setTime(90_000);
  assert.ok(await source(ref()));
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
