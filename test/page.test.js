import assert from "node:assert/strict";
import { test } from "node:test";
import { lightness, place } from "../src/page.js";

const space = { gap: 6, edge: 8 };
const viewport = { width: 1000, height: 600 };
const card = { width: 400, height: 100 };
const link = (left, top) => ({ left, top, right: left + 40, bottom: top + 20 });

test("place centers the card above the link", () => {
  assert.deepEqual(place(link(480, 300), card, viewport, space), { left: 300, top: 194 });
});

test("place goes below when there's no room above", () => {
  assert.equal(place(link(480, 50), card, viewport, space).top, 76);
});

test("place uses the side with more room when neither fits", () => {
  const tall = { width: 400, height: 500 };
  assert.equal(place(link(480, 200), tall, viewport, space).top, 226);
  assert.equal(place(link(480, 400), tall, viewport, space).top, -106);
});

test("place stays inside the sides of the window", () => {
  assert.equal(place(link(0, 300), card, viewport, space).left, 8);
  assert.equal(place(link(960, 300), card, viewport, space).left, 592);
});

test("lightness reads computed colors", () => {
  for (const [color, dark] of [
    ["rgb(255, 255, 255)", false],
    ["rgb(13, 17, 23)", true],
    ["rgba(0, 0, 0, 0.9)", true],
    ["oklch(0.2 0.02 260)", true],
    ["oklch(0.98 0 none)", false],
    ["lab(95 -1.2 3)", false],
    ["color(srgb 0.05 0.06 0.1)", true],
    ["color(display-p3 1 1 1 / 0.9)", false],
  ]) {
    const value = lightness(color);
    assert.ok(value !== null && value < 0.5 === dark, `${color}: ${value}`);
  }
  for (const color of ["rgba(0, 0, 0, 0)", "color(srgb 0 0 0 / 0.2)", "transparent", ""]) {
    assert.equal(lightness(color), null, color);
  }
});
