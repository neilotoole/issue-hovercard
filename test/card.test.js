import assert from "node:assert/strict";
import { test } from "node:test";
import { cardText, isCard, titleParts } from "../src/card.js";

const DAY = 24 * 60 * 60 * 1000;
const now = Date.parse("2026-06-10T12:00:00Z");
const card = {
  type: "pr",
  state: "merged",
  title: "t",
  author: "alice",
  date: "2026-06-02T12:00:00Z",
  additions: 1745,
  deletions: 0,
};

test("cardText describes a PR", () => {
  assert.deepEqual(cardText(card, now, now), {
    label: "Merged",
    icon: "git-merge",
    date: "merged Jun 2, 2026",
    additions: "+1,745",
    deletions: "-0",
    note: null,
  });
});

test("cardText says so when an open item's status is old", () => {
  const open = { ...card, state: "open" };
  assert.equal(cardText(open, now - DAY / 2, now).note, null);
  assert.equal(cardText(open, now - 2 * DAY, now).note, "Status as of Jun 8, 2026");
  assert.equal(cardText(card, now - 2 * DAY, now).note, null);
});

test("cardText uses a service's own label, and leaves out a missing date", () => {
  const jira = { type: "issue", state: "done", label: "Resolved", title: "t" };
  assert.ok(isCard(jira));
  const { label, icon, date } = cardText(jira, now, now);
  assert.deepEqual([label, icon, date], ["Resolved", "issue-closed", null]);
});

test("isCard rejects what a card can't show", () => {
  assert.ok(isCard(card));
  for (const bad of [
    null,
    undefined,
    "card",
    {},
    { ...card, title: 1 },
    { ...card, author: null },
    { ...card, date: "yesterday" },
    { ...card, date: null },
    { ...card, label: {} },
    { ...card, state: "locked" },
    { ...card, state: "toString" },
  ]) {
    assert.ok(!isCard(bad), JSON.stringify(bad));
  }
});

test("titleParts finds code", () => {
  assert.deepEqual(titleParts("Fix `a` and `b"), [
    { text: "Fix ", code: false },
    { text: "a", code: true },
    { text: " and `b", code: false },
  ]);
});
