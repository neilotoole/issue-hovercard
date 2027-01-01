// Hover and focus tests in real browsers. Every request is answered here, so the
// tests don't use the network. Run `npm run build` first: they use the built
// scripts, in the same way that a site does.

import fs from "node:fs";
import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

const SITE = "http://site.test";
const ROOT = new URL("../../", import.meta.url);
const CARD = "link-hovercard";
const DROP_IN = '<script type="module" src="/dist/link-hovercard.js"></script>';
const LINKS = `
  <p style="margin: 200px 300px 0">
    See <a id="issue" href="https://github.com/a/b/issues/1">#1</a> and
    <a id="pr" href="https://github.com/a/b/pull/2">the <code>PR</code></a> and
    <a id="other" href="https://github.com/a/b">a repo</a>.
  </p>`;

const issue = {
  title: "Fix `parse` & <b>bold</b>",
  state: "open",
  user: { login: "alice" },
  created_at: "2026-01-02T12:00:00Z",
};
const pr = {
  title: "Add a thing",
  state: "closed",
  user: { login: "bob" },
  created_at: "2026-01-02T12:00:00Z",
  closed_at: "2026-01-03T12:00:00Z",
  merged_at: "2026-01-03T12:00:00Z",
  head: {},
  additions: 1745,
  deletions: 465,
};

const core = (options) =>
  `<script type="module">import { init } from "/dist/core.js"; init(${options});</script>`;

/**
 * Open a page, and record the requests to GitHub and for data files.
 * @param {import("@playwright/test").Page} page
 */
async function openPage(page, body, { headers = {}, github, files = {} } = {}) {
  const requests = [];
  await page.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    if (url.origin === "https://api.github.com") {
      requests.push(url.pathname);
      const reply = github ?? { json: url.pathname.includes("/pulls/") ? pr : issue };
      return route.fulfill({ ...reply, headers: { "access-control-allow-origin": "*" } });
    }
    if (url.origin !== SITE) {
      return route.abort();
    }
    if (url.pathname in files) {
      requests.push(url.pathname);
      return route.fulfill({ json: files[url.pathname] });
    }
    if (/^\/(src|dist)\//.test(url.pathname)) {
      const script = fs.readFileSync(new URL(`.${url.pathname}`, ROOT), "utf8");
      return route.fulfill({ contentType: "text/javascript", body: script });
    }
    return route.fulfill({ contentType: "text/html", headers, body: `<!doctype html>${body}` });
  });
  await page.goto(SITE, { waitUntil: "load" });
  return requests;
}

/** Wait long enough that a card would have opened. */
const settle = (page) => page.waitForTimeout(600);

test("the script tag alone shows a card on hover", async ({ page }) => {
  const requests = await openPage(page, LINKS + DROP_IN);
  await page.hover("#pr");
  const card = page.locator(CARD);
  await expect(card).toBeVisible();
  await expect(card).toContainText("a/b #2");
  await expect(card).toContainText("Merged");
  await expect(card).toContainText("Add a thing");
  await expect(card).toContainText("bob · merged Jan 3, 2026 · +1,745 -465");
  expect(requests).toEqual(["/repos/a/b/pulls/2"]);

  // Moving to the card keeps it open, and leaving closes it.
  await card.hover();
  await page.waitForTimeout(400);
  await expect(card).toBeVisible();
  await page.mouse.move(5, 5);
  await expect(card).toHaveCount(0);

  // The second time, the card is remembered.
  await page.hover("#pr");
  await expect(card).toBeVisible();
  expect(requests).toHaveLength(1);
});

test("links to other services have cards", async ({ page }) => {
  const asked = [];
  await openPage(
    page,
    `<p style="margin: 200px">
      <a id="gitlab" href="https://gitlab.example/g/p/-/merge_requests/3">!3</a>
      <a id="gitea" href="https://git.example/o/r/issues/4">#4</a>
      <a id="jira" href="https://jira.example/browse/ABC-5">ABC-5</a>
    </p>${core('{ giteaHosts: ["git.example"], sources: ["/cards.json", "live"] }')}`,
    {
      files: {
        "/cards.json": {
          version: 1,
          cards: {
            "jira.example/abc-5": {
              type: "issue",
              state: "done",
              label: "Fixed",
              title: "Jira one",
            },
          },
        },
      },
    },
  );
  await page.route(/https:\/\/(gitlab|git)\.example\//, (route) => {
    asked.push(route.request().url());
    const created_at = "2026-01-02T12:00:00Z";
    const json = { title: "A thing", state: "opened", target_branch: "main", created_at };
    const headers = { "access-control-allow-origin": "*" };
    return route.fulfill({ json, headers });
  });
  const card = page.locator(CARD);
  await page.hover("#gitlab");
  await expect(card).toContainText("g/p !3");
  await expect(card).toContainText("opened Jan 2, 2026");
  await page.hover("#gitea");
  await expect(card).toContainText("o/r #4");
  await page.hover("#jira");
  await expect(card).toContainText("ABC-5");
  await expect(card.locator(".state")).toHaveText("Fixed");
  await expect(card.locator(".meta")).toHaveCount(0);
  expect(asked).toEqual([
    "https://gitlab.example/api/v4/projects/g%2Fp/merge_requests/3",
    "https://git.example/api/v1/repos/o/r/issues/4",
  ]);
});

test("a title can't add HTML", async ({ page }) => {
  await openPage(page, LINKS + DROP_IN);
  await page.hover("#issue");
  const title = page.locator(CARD).locator(".title");
  await expect(title).toHaveText("Fix parse & <b>bold</b>");
  await expect(title.locator("code")).toHaveText("parse");
  await expect(title.locator("b")).toHaveCount(0);
});

test("a link that the pointer only passes over isn't looked up", async ({ page }) => {
  const requests = await openPage(page, LINKS + DROP_IN);
  await page.hover("#issue");
  await page.mouse.move(5, 5);
  await page.hover("#other");
  await settle(page);
  // A slow machine can take longer than the delay to move the pointer away, but
  // no card opens.
  expect(requests.length).toBeLessThanOrEqual(1);
  await expect(page.locator(CARD)).toHaveCount(0);
});

test("a link that the pointer reached before the script loaded has a card", async ({ page }) => {
  await openPage(page, LINKS);
  await page.hover("#issue");
  await page.addScriptTag({ type: "module", url: "/dist/link-hovercard.js" });
  const { x, y } = await page.locator("#issue").boundingBox();
  await page.mouse.move(x + 3, y + 5);
  await expect(page.locator(CARD)).toBeVisible();
});

test("only one card is open at a time", async ({ page }) => {
  await openPage(page, LINKS + DROP_IN + DROP_IN.replace(".js", ".js?copy"));
  await page.hover("#issue");
  await expect(page.locator(CARD)).toContainText("#1");
  await page.hover("#pr");
  await expect(page.locator(CARD)).toContainText("#2");
  await expect(page.locator(CARD)).toHaveCount(1);
});

test("keyboard focus shows a card, and Escape closes it", async ({ page, browserName }) => {
  await openPage(page, LINKS.replace('id="issue"', 'id="issue" aria-describedby="mine"') + DROP_IN);
  // Safari skips links on Tab unless a setting is on, so use Option-Tab there.
  await page.keyboard.press(browserName === "webkit" ? "Alt+Tab" : "Tab");
  await expect(page.locator("#issue")).toBeFocused();
  await expect(page.locator(CARD)).toBeVisible();
  await expect(page.locator("#issue")).toHaveAttribute("aria-describedby", "mine link-hovercard");
  await expect(page.locator("#issue")).toHaveAccessibleDescription(/Fix parse/);
  await page.keyboard.press("Escape");
  await expect(page.locator(CARD)).toHaveCount(0);
  await expect(page.locator("#issue")).toHaveAttribute("aria-describedby", "mine");
});

test("a closed card stays closed while the pointer moves within its link", async ({ page }) => {
  await openPage(page, LINKS + DROP_IN);
  const { x, y, height } = await page.locator("#pr").boundingBox();
  await page.mouse.move(x + 3, y + height / 2);
  await expect(page.locator(CARD)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator(CARD)).toHaveCount(0);
  // Onto the code inside the link, and back to its text.
  await page.hover("#pr code");
  await settle(page);
  await expect(page.locator(CARD)).toHaveCount(0);
  await page.mouse.move(x + 3, y + height / 2);
  await settle(page);
  await expect(page.locator(CARD)).toHaveCount(0);
  // Leaving the link and coming back opens the card again.
  await page.mouse.move(5, 5);
  await page.hover("#pr code");
  await expect(page.locator(CARD)).toBeVisible();
});

test("a click closes the card", async ({ page }) => {
  await openPage(
    page,
    `${LINKS + DROP_IN}<script>addEventListener("click", (e) => e.preventDefault())</script>`,
  );
  await page.hover("#issue");
  await expect(page.locator(CARD)).toBeVisible();
  await page.click("#issue");
  await expect(page.locator(CARD)).toHaveCount(0);
  await settle(page);
  await expect(page.locator(CARD)).toHaveCount(0);
});

test("a touch doesn't show a card", async ({ browser, browserName }) => {
  test.skip(browserName === "firefox", "Playwright can't send touches to Firefox on the desktop");
  const context = await browser.newContext({ hasTouch: true });
  const page = await context.newPage();
  const requests = await openPage(
    page,
    `${LINKS + DROP_IN}<script>addEventListener("click", (e) => e.preventDefault())</script>`,
  );
  await page.tap("#issue");
  await settle(page);
  await expect(page.locator(CARD)).toHaveCount(0);
  expect(requests).toEqual([]);
  await context.close();
});

test("links added later, and links in a shadow root, have cards", async ({ page }) => {
  await openPage(page, `<div id="app" style="margin: 200px"></div>${DROP_IN}`);
  await page.evaluate(() => {
    const app = document.querySelector("#app");
    app.innerHTML = '<a id="late" href="https://github.com/a/b/issues/1">late</a> <span></span>';
    app.querySelector("span").attachShadow({ mode: "open" }).innerHTML =
      '<a id="inner" href="https://github.com/a/b/pull/2">inner</a>';
  });
  await page.hover("#late");
  await expect(page.locator(CARD)).toContainText("#1");
  await page.hover("#inner");
  await expect(page.locator(CARD)).toContainText("#2");
});

test("the link still works when GitHub refuses", async ({ page }) => {
  const errors = [];
  page.on("pageerror", (err) => errors.push(err));
  const requests = await openPage(page, LINKS + DROP_IN, { github: { status: 403, json: {} } });
  await page.hover("#issue");
  await settle(page);
  await page.hover("#pr");
  await settle(page);
  await expect(page.locator(CARD)).toHaveCount(0);
  // GitHub said to wait, so the second link isn't looked up.
  expect(requests).toHaveLength(1);
  expect(errors).toEqual([]);
});

test("it works with a strict content security policy", async ({ page }) => {
  const policy = "default-src 'none'; script-src 'self'; connect-src https://api.github.com";
  const body = `<br><br><a id="issue" href="https://github.com/a/b/issues/1">#1</a>${DROP_IN}`;
  await openPage(page, body, { headers: { "content-security-policy": policy } });
  await page.hover("#issue");
  await expect(page.locator(CARD)).toBeVisible();
  await expect(page.locator(CARD).locator(".card")).toHaveCSS("border-top-left-radius", "8px");
});

test("the site's styles don't change the card, but its properties do", async ({ page }) => {
  await openPage(
    page,
    `<style>
      * { margin: 40px; padding: 0; border: 0; color: red; max-width: 50px; position: static }
      div, span, code { display: none !important }
      :root { --link-hovercard-bg: rgb(1, 2, 3) }
    </style>${LINKS}${DROP_IN}`,
  );
  await page.hover("#issue");
  const card = page.locator(CARD);
  await expect(card.locator(".title")).toBeVisible();
  await expect(card.locator(".title")).not.toHaveCSS("color", "rgb(255, 0, 0)");
  await expect(card.locator(".card")).toHaveCSS("background-color", "rgb(1, 2, 3)");
  await expect(card.locator(".card")).toHaveCSS("padding-left", "14px");
  const link = await page.locator("#issue").boundingBox();
  const box = await card.boundingBox();
  expect(box.width).toBeGreaterThan(150);
  // A card is above its link, or below if there's no room.
  const gap = box.y < link.y ? link.y - (box.y + box.height) : box.y - (link.y + link.height);
  expect(Math.abs(gap - 6)).toBeLessThan(1);
});

for (const [name, rootSize, scale] of [
  ["grows with a larger browser font size", "24px", 1.5],
  ["isn't tiny on a site that sets a small rem", "62.5%", 1],
]) {
  test(`the card ${name}`, async ({ page }) => {
    const title = "A long title ".repeat(20);
    await openPage(page, `<style>html { font-size: ${rootSize} }</style>${LINKS}${DROP_IN}`, {
      github: { json: { ...issue, title } },
    });
    await page.hover("#issue");
    const card = page.locator(CARD);
    await expect(card.locator(".title")).toHaveCSS("font-size", `${14 * scale}px`);
    await expect(card.locator(".meta")).toHaveCSS("font-size", `${13 * scale}px`);
    await expect(card.locator(".card")).toHaveCSS("padding-left", `${14 * scale}px`);
    expect((await card.boundingBox()).width).toBeCloseTo(416 * scale, 0);
  });
}

test("the status icon is the size it was drawn for, so it's sharp", async ({ page }) => {
  await openPage(page, LINKS + DROP_IN);
  await page.hover("#pr");
  const state = page.locator(CARD).locator(".state");
  await expect(state).toBeVisible();
  const icon = state.locator("svg");
  const drawn = (await icon.getAttribute("viewBox")).split(" ").map(Number);
  await expect(icon).toHaveCSS("width", `${drawn[2]}px`);
  await expect(icon).toHaveCSS("height", `${drawn[3]}px`);
});

for (const rootSize of [16, 18, 20]) {
  test(`the status is a whole number of pixels high at ${rootSize}px`, async ({ page }) => {
    const style = `<style>html { font-size: ${rootSize}px }</style>`;
    await openPage(page, style + LINKS + DROP_IN);
    await page.hover("#pr");
    const state = page.locator(CARD).locator(".state");
    // A fraction of a pixel here would put the icon off center.
    await expect(state).toHaveCSS("line-height", `${rootSize}px`);
    expect((await state.boundingBox()).height).toBeCloseTo(rootSize + 4, 2);
  });
}

for (const width of [1280, 320]) {
  test(`a long status stays in the card on a ${width}px screen`, async ({ page }) => {
    await page.setViewportSize({ width, height: 720 });
    const label = "Waiting for approval from the security and compliance review team";
    const source = `(ref) => ref.type === "pr"
      ? { type: "pr", state: "merged", title: "Add a thing" }
      : { type: "issue", state: "open", title: "Fix a thing", label: "${label}" }`;
    await openPage(
      page,
      `<p style="margin: 200px 20px">
        <a id="long" href="https://github.com/a/b/issues/1">long status</a>
        <a id="short" href="https://github.com/${"long-owner".repeat(3)}/${"long-repo".repeat(6)}/pull/2">short status</a>
      </p>${core(`{ sources: [${source}] }`)}`,
    );
    const card = page.locator(CARD);
    const state = card.locator(".state");

    await page.hover("#long");
    await expect(state).toHaveText(label);
    const box = await card.locator(".card").boundingBox();
    const pill = await state.boundingBox();
    expect(pill.x + pill.width).toBeLessThanOrEqual(box.x + box.width - 14);
    // Neither the icon nor the reference is squeezed.
    expect((await state.locator("svg").boundingBox()).width).toBeCloseTo(16, 2);
    expect((await card.locator(".ref").boundingBox()).height).toBeLessThan(25);

    // A long reference wraps, rather than a short status.
    await page.hover("#short");
    await expect(state).toHaveText("Merged");
    expect((await state.boundingBox()).height).toBeCloseTo(20, 2);
  });
}

test("the status has a tint of its color, which a site can change", async ({ page }) => {
  const style = "<style>:root { --link-hovercard-merged: rgb(0, 0, 255) }</style>";
  await openPage(page, style + LINKS + DROP_IN);
  await page.hover("#pr");
  const state = page.locator(CARD).locator(".state");
  await expect(state).toHaveCSS("background-color", "color(srgb 0 0 1 / 0.15)");
});

for (const [name, style, colorScheme, theme] of [
  ["a light page on a dark system", "", "dark", "light"],
  ["a dark page on a light system", "body { background: #0d1117 }", "light", "dark"],
  [
    "a dark box on a light page",
    "body { background: #fff } p { background: #111 }",
    "light",
    "dark",
  ],
  ["a page that follows the system", ":root { color-scheme: light dark }", "dark", "dark"],
]) {
  test(`the card matches ${name}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme });
    await openPage(page, `<style>${style}</style>${LINKS}${DROP_IN}`);
    await page.hover("#issue");
    await expect(page.locator(CARD)).toHaveAttribute("data-theme", theme);
  });
}

test("the card stays by its link, in the window", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 500 });
  await openPage(
    page,
    `<div style="height: 900px"></div>
     <a id="issue" style="float: right" href="https://github.com/a/b/issues/1">#1</a>
     <div style="height: 900px; clear: both"></div>${DROP_IN}`,
  );
  await page.evaluate(() => scrollTo(0, 700));
  await page.hover("#issue");
  const card = page.locator(CARD);
  await expect(card).toBeVisible();
  const box = await card.boundingBox();
  const link = await page.locator("#issue").boundingBox();
  expect(box.x).toBeGreaterThanOrEqual(8);
  expect(box.x + box.width).toBeLessThanOrEqual(360 - 7);
  expect(Math.abs(link.y - 6 - (box.y + box.height))).toBeLessThan(1);
});

test("a data file is used before GitHub, and GitHub only if it's listed", async ({ page }) => {
  const card = { type: "issue", state: "closed", title: "From the file", author: "carol" };
  const files = {
    "/cards.json": {
      version: 1,
      checkedAt: "2026-01-05T00:00:00Z",
      cards: { "a/b#1": { ...card, date: "2026-01-04T12:00:00Z" } },
    },
  };
  const requests = await openPage(page, LINKS + core('{ sources: ["/cards.json", "live"] }'), {
    files,
  });
  await page.hover("#issue");
  await expect(page.locator(CARD)).toContainText("From the file");
  await page.hover("#pr");
  await expect(page.locator(CARD)).toContainText("Add a thing");
  expect(requests).toEqual(["/cards.json", "/repos/a/b/pulls/2"]);

  await page.unrouteAll();
  const only = await openPage(page, LINKS + core('{ sources: ["/cards.json"] }'), { files });
  await page.hover("#pr");
  await settle(page);
  await expect(page.locator(CARD)).toHaveCount(0);
  expect(only).toEqual(["/cards.json"]);
});

test("the cache keeps cards between pages", async ({ page }) => {
  const body = LINKS + core('{ cache: { ttl: "1h" } }');
  const requests = await openPage(page, body);
  for (const _visit of [1, 2]) {
    await page.hover("#issue");
    await expect(page.locator(CARD)).toBeVisible();
    await page.reload();
    await page.mouse.move(5, 5);
  }
  expect(requests).toEqual(["/repos/a/b/issues/1"]);
});

test("by default, nothing is kept between pages", async ({ page }) => {
  const requests = await openPage(page, LINKS + DROP_IN);
  await page.hover("#issue");
  await expect(page.locator(CARD)).toBeVisible();
  expect(await page.evaluate(() => localStorage.length + sessionStorage.length)).toBe(0);
  await page.reload();
  await page.mouse.move(5, 5);
  await page.hover("#issue");
  await expect(page.locator(CARD)).toBeVisible();
  expect(requests).toHaveLength(2);
});

test("destroy stops the cards", async ({ page }) => {
  await openPage(
    page,
    `${LINKS}<script type="module">
      import { init } from "/dist/core.js"; window.cards = init();
    </script>`,
  );
  await page.hover("#issue");
  await expect(page.locator(CARD)).toBeVisible();
  await page.focus("#issue");
  await page.evaluate(() => window.cards.destroy());
  await expect(page.locator(CARD)).toHaveCount(0);
  await expect(page.locator("link-hovercard-status")).toHaveCount(0);
  await page.hover("#pr");
  await settle(page);
  await expect(page.locator(CARD)).toHaveCount(0);
});

/** Look for problems with the card that's open. */
async function expectAccessible(page) {
  const { violations, passes } = await new AxeBuilder({ page })
    .include(CARD)
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze();
  expect(violations).toEqual([]);
  // Otherwise, a card that axe can't see into would pass.
  expect(passes.map(({ id }) => id)).toContain("color-contrast");
  return passes;
}

for (const [theme, text] of [["light"], ["dark"], ["light", "#59636e"], ["dark", "#9198a1"]]) {
  const name = `${theme} card${text ? " with a softer text color" : ""}`;
  test(`axe finds no problems with any state's ${name}`, async ({ page }) => {
    const style = text ? `<style>:root { --link-hovercard-text: ${text} }</style>` : "";
    const states = ["open", "draft", "merged", "closed", "not_planned", "duplicate", "done"];
    const links = states.map(
      (state, i) => `<a id="${state}" href="https://github.com/a/b/pull/${i}">${state}</a>`,
    );
    const source = `(ref) => ({
      type: "pr", state: ${JSON.stringify(states)}[ref.id], title: "Add \`a thing\`",
      author: "alice", date: "2026-01-02T12:00:00Z", additions: 10, deletions: 2,
    })`;
    await openPage(
      page,
      `${style}<p style="margin: 200px 100px">${links.join(" ")}</p>
      ${core(`{ theme: "${theme}", sources: [${source}] }`)}`,
    );
    for (const state of states) {
      await page.hover(`#${state}`);
      await expect(page.locator(CARD).locator(`.state.${state}`)).toBeVisible();
      const passes = await expectAccessible(page);
      // ACCESSIBILITY.md promises more than axe asks for.
      const { nodes } = passes.find(({ id }) => id === "color-contrast");
      expect(nodes.some(({ html }) => html.includes(`class="state ${state}"`))).toBe(true);
      for (const { html, any } of nodes) {
        expect(any[0].data.contrastRatio, html).toBeGreaterThanOrEqual(5);
      }
    }
  });
}

test("a link in a shadow root is described by its card", async ({ page, browserName }) => {
  await openPage(page, `<div id="app" style="margin: 200px"></div>${DROP_IN}`);
  await page.evaluate(() => {
    document.querySelector("#app").attachShadow({ mode: "open" }).innerHTML = `
      <a id="plain" href="https://github.com/a/b/issues/1">plain</a>
      <a id="own" href="https://github.com/a/b/pull/2" aria-describedby="mine">own</a>
      <span id="mine">Mine</span>`;
  });
  const describedBy = (id) =>
    page
      .locator(id)
      .evaluate((link) => link.ariaDescribedByElements?.map((el) => el.id || el.localName));
  const card = page.locator(CARD);

  await page.hover("#plain");
  await expect(card).toContainText("#1");
  expect(await describedBy("#plain")).toEqual([CARD]);
  if (browserName === "chromium") {
    // What the browser tells a screen reader.
    const client = await page.context().newCDPSession(page);
    const { nodes } = await client.send("Accessibility.getFullAXTree");
    const link = nodes.find(({ role, name }) => role?.value === "link" && name?.value === "plain");
    expect(link.description.value).toContain("Fix parse");
  }
  await page.hover("#own");
  await expect(card).toContainText("#2");
  expect(await describedBy("#own")).toEqual(["mine", CARD]);
  await expect(page.locator("#plain")).not.toHaveAttribute("aria-describedby");

  await page.mouse.move(5, 5);
  await expect(card).toHaveCount(0);
  await expect(page.locator("#own")).toHaveAttribute("aria-describedby", "mine");
  expect(await describedBy("#own")).toEqual(["mine"]);
});

test("the card's own words are marked as English, but not a title or a custom label", async ({
  page,
}) => {
  const old = "2020-01-02T12:00:00Z";
  const card = { type: "issue", state: "open", title: "Un titre", author: "alice", date: old };
  await openPage(page, LINKS + core('{ sources: ["/cards.json"] }'), {
    files: {
      "/cards.json": {
        version: 1,
        checkedAt: old,
        cards: { "a/b#1": card, "a/b#2": { ...card, label: "En cours" } },
      },
    },
  });
  const english = page.locator(CARD).locator('[lang="en"]');
  await page.hover("#issue");
  await expect(english).toHaveText(["Open", "opened Jan 2, 2020", "Status as of Jan 2, 2020"]);
  await page.hover("#pr");
  await expect(page.locator(CARD)).toContainText("En cours");
  await expect(english).toHaveText(["opened Jan 2, 2020", "Status as of Jan 2, 2020"]);
});

test("the card is readable in a high contrast mode", async ({ page, browserName }) => {
  test.skip(browserName === "webkit", "Safari has no forced colors");
  await page.emulateMedia({ forcedColors: "active" });
  await openPage(page, LINKS + DROP_IN);
  await page.hover("#pr");
  const card = page.locator(CARD);
  await expect(card).toBeVisible();
  const colors = await card.evaluate((host) => {
    const style = (selector) => getComputedStyle(host.shadowRoot.querySelector(selector));
    const system = (color) => {
      const el = document.body.appendChild(document.createElement("i"));
      el.style.color = color;
      const value = getComputedStyle(el).color;
      el.remove();
      return value;
    };
    return {
      active: matchMedia("(forced-colors: active)").matches,
      text: system("CanvasText"),
      background: system("Canvas"),
      actual: {
        background: style(".card").backgroundColor,
        border: style(".card").borderTopColor,
        title: style(".title").color,
        state: style(".state").color,
        stateBorder: style(".state").borderTopColor,
        icon: style(".state svg").fill,
      },
    };
  });
  expect(colors.active).toBe(true);
  expect(colors.text).not.toBe(colors.background);
  const { text, background } = colors;
  expect(colors.actual).toEqual({
    background,
    border: text,
    title: text,
    state: text,
    stateBorder: text,
    icon: text,
  });
});

test("links in the same shadow root each have a card", async ({ page, browserName }) => {
  await openPage(page, `<div id="app" style="margin: 200px"></div>${DROP_IN}`);
  await page.evaluate(() => {
    document.querySelector("#app").attachShadow({ mode: "open" }).innerHTML = `
      <a id="one" href="https://github.com/a/b/issues/1">one</a> <span id="nested"></span>
      <p id="text">Some text</p>
      <div id="box" style="height: 60px; overflow: auto">
        <a id="boxed" href="https://github.com/a/b/issues/3">boxed</a>
        <div style="height: 500px"></div>
      </div>`;
    const nested = document.querySelector("#app").shadowRoot.querySelector("#nested");
    nested.attachShadow({ mode: "open" }).innerHTML =
      '<a id="two" href="https://github.com/a/b/pull/2">two</a>';
  });
  const card = page.locator(CARD);
  // The page outside isn't told when the pointer moves within a shadow root.
  await page.hover("#one");
  await expect(card).toContainText("#1");
  await page.hover("#two");
  await expect(card).toContainText("#2");
  await page.hover("#text");
  await expect(card).toHaveCount(0);
  await page.hover("#boxed");
  await expect(card).toContainText("#3");
  await page.locator("#box").evaluate((box) => box.scrollBy(0, 10));
  await expect(card).toHaveCount(0);

  // Nor when focus does.
  await page.mouse.move(5, 5);
  const tab = browserName === "webkit" ? "Alt+Tab" : "Tab";
  await page.keyboard.press(tab);
  await expect(page.locator("#one")).toBeFocused();
  await expect(card).toContainText("#1");
  await page.keyboard.press(tab);
  await expect(page.locator("#two")).toBeFocused();
  await expect(card).toContainText("#2");
});

test("a card that opens on keyboard focus is read out, but not on hover", async ({
  page,
  browserName,
}) => {
  await openPage(page, LINKS + DROP_IN);
  const card = page.locator(CARD);
  const status = page.locator("link-hovercard-status");
  await page.hover("#issue");
  await expect(card).toContainText("#1");
  await expect(status).toHaveCount(0);
  await page.mouse.move(5, 5);
  await expect(card).toHaveCount(0);

  // Note each change, because a screen reader reads only what changes after the
  // element is there.
  await page.evaluate(() => {
    window.changes = [];
    new MutationObserver((records) => {
      for (const { target, addedNodes } of records) {
        if ([...addedNodes].some((node) => node.localName === "link-hovercard-status")) {
          window.changes.push("added");
        } else if (target.localName === "link-hovercard-status") {
          window.changes.push(target.textContent);
        }
      }
    }).observe(document.body, { childList: true, subtree: true });
  });
  const tab = browserName === "webkit" ? "Alt+Tab" : "Tab";
  await page.keyboard.press(tab);
  await expect(card).toContainText("#1");
  await expect(status).toHaveRole("status");
  await expect(status).toHaveAttribute("aria-live", "polite");
  const first = "Fix parse & <b>bold</b>, Issue status: Open";
  await expect(status).toHaveText(first);
  await expect(status.locator('[lang="en"]')).toHaveText(["Issue status: Open"]);
  // It's only for screen readers.
  const { width, height } = await status.boundingBox();
  expect(width * height).toBeLessThanOrEqual(1);

  await page.keyboard.press(tab);
  const second = "Add a thing, Pull request status: Merged";
  await expect(status).toHaveText(second);
  await page.keyboard.press("Escape");
  await expect(status).toBeEmpty();
  expect(await page.evaluate(() => window.changes.filter(Boolean))).toEqual([
    "added",
    first,
    second,
  ]);
});

test("what's read out uses the service's own words", async ({ page }) => {
  const card = { type: "pr", state: "open", title: "Un titre" };
  await openPage(
    page,
    `<a id="gitlab" href="https://gitlab.com/g/p/-/merge_requests/3">!3</a>
    <a id="jira" href="https://jira.example/browse/ABC-5">ABC-5</a>
    ${core('{ sources: ["/cards.json"] }')}`,
    {
      files: {
        "/cards.json": {
          version: 1,
          cards: {
            "gitlab.com/g/p!3": card,
            "jira.example/abc-5": { ...card, type: "issue", label: "En cours" },
          },
        },
      },
    },
  );
  const status = page.locator("link-hovercard-status");
  // After a key press, focus from a script counts as keyboard focus.
  await page.keyboard.press("Shift");
  await page.focus("#gitlab");
  await expect(status).toHaveText("Un titre, Merge request status: Open");
  await page.focus("#jira");
  await expect(status).toHaveText("Un titre, Issue status: En cours");
  await expect(status.locator('[lang="en"]')).toHaveText("Issue status:");
});
