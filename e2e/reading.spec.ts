import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import { inNewBrowser, signIn, sql } from "./helpers";

/** People and posts from e2e/sample.sql. Other tests may add posts, but none changes these. */
const post = (n: number) => `/posts/b0000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const LONG = post(1);
const ONE_LINE = post(2);
const OLD = post(21);
const PASSWORD = "soup-and-paper";
const asPerson = async (page: Page, name: string) => {
  await signIn(page, `${name}@example.com`, PASSWORD);
  await expect(page).toHaveURL("/");
};

const quoted = (text: string) => `'${text.replaceAll("'", "''")}'`;

/** A published post straight in the database, so a test needs no editor. Gives back its address. */
function addPost({ title = "Test post", content = "<p>x</p>", owner = "oddsocks", tag = "", at = "now()" }) {
  const id = randomUUID();
  sql(`insert into blog.posts (id, owner_id, title, content, status, published_at)
       select '${id}', id, ${quoted(title)}, ${quoted(content)}, 'published', ${at}
       from blog.profiles where username = '${owner}';
       ${tag && `select blog_private.add_post_tags('${id}', array[${quoted(tag)}]);`}`);
  return `/posts/${id}`;
}

/** Everything that goes wrong in the browser: errors, blocked content and requests to other places. */
function watch(page: Page) {
  const problems: string[] = [];
  page.on("pageerror", (error) => problems.push(String(error)));
  page.on("console", (message) => {
    if (["error", "warning"].includes(message.type())) problems.push(message.text());
  });
  page.on("dialog", (dialog) => {
    problems.push(`dialog: ${dialog.message()}`);
    void dialog.dismiss();
  });
  page.on("request", (request) => {
    if (!/^(data:|http:\/\/localhost:54420\/)/.test(request.url())) problems.push(request.url());
  });
  return problems;
}

for (const [device, width] of [
  ["computer", 1440],
  ["phone", 375],
] as const) {
  test(`a visitor reads on a ${device}: post, tag, person, search`, async ({ page }) => {
    const problems = watch(page);
    await page.setViewportSize({ width, height: 800 });
    await page.goto("/");
    await expect(page.getByRole("heading", { name: "Write one line. Or a whole page." })).toBeVisible();

    await page.goto(LONG);
    const main = page.getByRole("main");
    await expect(main.getByRole("heading", { level: 1 })).toHaveText("How the site changes");
    await expect(main.getByRole("heading", { level: 2, name: "Taking things away" })).toBeVisible();
    await expect(main.getByText("5 claps")).toBeVisible();
    await expect(main.getByText("3 comments")).toBeVisible();
    await expect(main.getByText("Good. That was the plan.")).toBeVisible();
    await expect(main.locator(".next .sheet")).toHaveCount(3);

    await main.getByRole("link", { name: "Site news" }).click();
    await expect(page).toHaveURL("/tags/Site%20news");
    await expect(page.getByRole("link", { name: "Site news", exact: true })).toHaveAttribute(
      "aria-current",
      "page",
    );

    await main.getByRole("link", { name: /^How the site changes/ }).click();
    await expect(page).toHaveURL(LONG);
    await main.getByRole("link", { name: "quietkettle", exact: true }).first().click();
    await expect(page).toHaveURL("/profile/quietkettle");
    await expect(page.getByText("I look after this site.")).toBeVisible();

    if (width === 375) {
      await page.getByRole("banner").getByRole("link", { name: "Search" }).click();
      await expect(page.getByRole("heading", { name: "What are you looking for?" })).toBeVisible();
    }
    await page.getByRole("searchbox").fill("squeaky");
    await page.getByRole("searchbox").press("Enter");
    await expect(page).toHaveURL("/search?q=squeaky");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText('Posts with "squeaky"');
    await expect(page.getByRole("searchbox")).toHaveValue("squeaky");
    await main.getByRole("link", { name: /^Small win/ }).click();
    await expect(page).toHaveURL(post(5));
    expect(problems).toEqual([]);
  });
}

test("older posts: every post once and in order, also when many have the same time", async ({ page }) => {
  const tag = `t${randomUUID().slice(0, 8)}`;
  // 30 posts at only three different moments, with microseconds.
  sql(`with made as (
         insert into blog.posts (owner_id, title, content, status, published_at)
         select (select id from blog.profiles where username = 'oddsocks'), 'Row ' || n, '<p>x</p>', 'published',
                timestamptz '2020-01-01 10:00:00.123456Z' + (n / 14) * interval '1 microsecond'
         from generate_series(1, 30) n returning id),
       tag as (insert into blog.tags (name) values ('${tag}') returning id)
       insert into blog.post_tags select made.id, tag.id from made, tag;`);
  const expected = sql(`select p.id from blog.posts p join blog.post_tags pt on pt.post_id = p.id
    join blog.tags t on t.id = pt.tag_id where t.name = '${tag}' order by p.published_at desc, p.id`).split(
    "\n",
  );

  const seen: string[] = [];
  const cards = page.locator(".desk a.sheet");
  await page.goto(`/tags/${tag}`);
  for (const count of [12, 12, 6]) {
    await expect(cards).toHaveCount(count);
    const links = await cards.evaluateAll((all) => all.map((a) => a.getAttribute("href")!.split("/")[2]));
    seen.push(...links);
    if (count === 12) {
      await page.getByRole("link", { name: "Older posts" }).click();
      await expect(cards.first()).not.toHaveAttribute("href", `/posts/${links[0]}`);
    }
  }
  expect(seen).toEqual(expected);
  await expect(page.getByRole("link", { name: "Older posts" })).toHaveCount(0);
  await page.getByRole("link", { name: "Newest posts" }).click();
  await expect(page).toHaveURL(`/tags/${tag}`);

  await page.goto("/");
  await page.getByRole("link", { name: "Older posts" }).click();
  await expect(page).toHaveURL(/\/\?before=/);
  await expect(page.locator(".hello")).toHaveCount(0);
  // Nonsense in the address shows the first page.
  await page.goto("/?before=2020-01-01),or(id.neq.1");
  await expect(page.locator(".hello")).toBeVisible();
});

const SECRETS = [
  { what: "a hidden post", n: 19, owner: "mossy", words: ["The hidden soup", "admin cough", "cook book"] },
  { what: "a draft", n: 20, owner: "mossy", words: ["The spoon drawer", "has opinions"] },
  { what: "a private person's post", n: 18, owner: "greyheron", words: ["Heron only", "A private line"] },
];

for (const { what, n, owner, words } of SECRETS) {
  test(`${what}: only its author sees it, and no preview tells`, async ({ browser }) => {
    const missing = await (await browser.newContext()).request.get(post(99));
    const visit = async (page: Page, name: string) => {
      const response = await page.request.get(post(n));
      const html = await response.text();
      const picture = await page.request.get(`${post(n)}/picture`);
      expect(picture.status(), `picture for ${name}`).toBe(404);
      expect(await picture.text()).toBe("Not found");
      return { status: response.status(), html };
    };
    const expectNothing = ({ status, html }: { status: number; html: string }) => {
      expect(status).toBe(404);
      for (const word of [...words, owner]) expect(html).not.toContain(word);
      // Word for word what a missing post answers, apart from its id and the nonce.
      const same = (text: string) =>
        text
          .replace(/b0000000-0000-4000-8000-\d{12}/g, "ID")
          .replace(/nonce="[^"]*"|"nonce":"[^"]*"/g, "")
          .match(/<title>[^<]*<\/title>|<meta [^>]*>|<main[^]*<\/main>/g);
      expect(same(html)).toEqual(same(missingHtml));
    };
    const missingHtml = await missing.text();

    await inNewBrowser(browser, async (page) => {
      expectNothing(await visit(page, "a stranger"));
      for (const address of ["/", `/search?q=${encodeURIComponent(words[0])}`, `/profile/${owner}`]) {
        const html = await (await page.request.get(address)).text();
        // The search page repeats what was typed, but must not find it.
        const secret = address.startsWith("/search") ? words.slice(1) : words;
        for (const word of secret) expect(html, address).not.toContain(word);
      }
    });
    await inNewBrowser(browser, async (page) => {
      await asPerson(page, "slowtrain");
      expectNothing(await visit(page, "another person"));
    });
    await inNewBrowser(browser, async (page) => {
      await asPerson(page, owner);
      const { status, html } = await visit(page, "the author");
      expect(status).toBe(200);
      expect(html).toContain(words[1]);
      const head = html.slice(0, html.indexOf("</head>"));
      expect(head).toContain('name="robots" content="noindex, nofollow"');
      for (const word of words.slice(1)) expect(head).not.toContain(word);
      expect(head).not.toMatch(new RegExp(`<meta[^>]*${words[0]}|/picture|rel="canonical"`));
      await page.goto(post(n));
      await expect(page.getByText("Only you can see this.")).toBeVisible();
      await expect(page.getByRole("button", { name: "Share" })).toHaveCount(0);
      if (n === 19) await expect(page.getByText("Reason: It copies a page from a cook book.")).toBeVisible();
    });
  });
}

test("a private profile shows a name and nothing else", async ({ page, browser }) => {
  await page.goto("/profile/greyheron");
  await expect(page.getByRole("main")).toHaveText("Ggreyheron" + "This profile is private.");
  const html = await (await page.request.get("/profile/greyheron")).text();
  expect(html).not.toMatch(/secret of greyheron|Secret tag|Heron only|og:description" content="This bio/);
  expect((await page.request.get("/tags/Secret%20tag")).status()).toBe(404);

  await inNewBrowser(browser, async (own) => {
    await asPerson(own, "greyheron");
    await own.goto("/me");
    await expect(own.getByText("Your profile is private.")).toBeVisible();
    await expect(own.getByRole("link", { name: /Heron only/ })).toBeVisible();
    await own.goto("/");
    await expect(own.getByRole("main")).toBeVisible();
  });
});

test("your own page lists your posts, also the hidden one, but no drafts", async ({ page }) => {
  await asPerson(page, "mossy");
  await page.goto("/me");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("mossy");
  await expect(page.getByRole("link", { name: /^The hidden soup.*Hidden/ })).toBeVisible();
  await expect(page.getByRole("link", { name: /^Soup day/ })).toBeVisible();
  await expect(page.getByText("The spoon drawer")).toHaveCount(0);
  await page.goto("/profile/mossy");
  await expect(page.getByText("The hidden soup")).toHaveCount(0);
});

test("wrong addresses give the normal page not found", async ({ page }) => {
  for (const address of [
    "/posts/nothing",
    post(99),
    `${LONG}x`,
    "/tags/no-such-tag",
    "/tags/%25",
    "/tags/.*",
    "/tags/*",
    "/tags/W_lks",
    "/profile/nobody_here",
    "/profile/paper%25",
    "/profile/paper_oth",
    "/profile/b0000000-0000-4000-8000-000000000001",
  ]) {
    const response = await page.request.get(address);
    expect(response.status(), address).toBe(404);
    expect(await response.text(), address).toContain("<title>Page not found - miniblogs</title>");
  }
  await page.goto(post(99));
  await expect(page.getByRole("heading", { name: "This page is not here." })).toBeVisible();
});

test("old and differently written addresses still work", async ({ page }) => {
  for (const [old, now] of [
    ["/new", "/write"],
    ["/profile", "/me"],
  ]) {
    const answer = await page.request.get(old, { maxRedirects: 0 });
    expect([answer.status(), answer.headers().location]).toEqual([308, now]);
  }
  await page.goto("/explore");
  await expect(page).toHaveURL("/");
  await page.goto("/profile/a0000000-0000-4000-8000-000000000002");
  await expect(page).toHaveURL("/profile/papermoth");
  await page.goto("/profile/PaperMoth");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("papermoth");
  await expect(page.locator("link[rel=canonical]")).toHaveAttribute("href", /\/profile\/papermoth$/);
  await page.goto("/tags/wALKS");
  await expect(page.getByRole("link", { name: "Walks", exact: true })).toHaveAttribute(
    "aria-current",
    "page",
  );
});

test("tags with every kind of sign in them", async ({ page }) => {
  const mark = randomUUID().slice(0, 6);
  for (const name of [
    `C# ${mark}`,
    `a/b ${mark}`,
    `100% ${mark}`,
    `50%41 ${mark}`,
    `* ${mark}`,
    `\u0915\u0935\u093f\u0924\u093e ${mark}`,
    `a+b?c=d&e ${mark}`,
  ]) {
    const address = addPost({ title: "Tagged", tag: name, at: "timestamptz '2019-01-01'" });
    await page.goto(address);
    await page.getByRole("list", { name: "Tags" }).getByRole("link", { name }).click();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(`Posts about ${name}`);
    // React can leave a hidden copy of the last page's late parts behind; only what is visible counts.
    await expect(page.locator(".desk a.sheet").filter({ visible: true })).toHaveAttribute("href", address);
    await page.reload();
    await expect(page).toHaveTitle(`Posts about ${name} - miniblogs`);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(`Posts about ${name}`);
  }
});

test("nothing found: the words stay, and there are tags to try", async ({ page }) => {
  await page.goto(`/search?q=${encodeURIComponent('paper <b>boats</b> "')}`);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText('Nothing for "paper <b>boats</b> "".');
  await expect(page.getByRole("searchbox")).toHaveValue('paper <b>boats</b> "');
  await expect(page.getByRole("navigation", { name: "Tags" }).getByRole("link").first()).toBeVisible();
  await page.getByRole("link", { name: "Clear search" }).click();
  await expect(page).toHaveURL("/search");
  await expect(page.getByRole("searchbox")).toHaveValue("");
  // Signs with a meaning in search, and a page number that cannot be.
  for (const q of ["%00", "%27%3B--", "a%20%26%20|%20!%20()", "%22", "-", "x".repeat(3000)]) {
    expect((await page.request.get(`/search?q=${q}&page=9e9`)).status(), q).toBe(200);
  }
});

test("search has pages", async ({ page }) => {
  const word = `w${randomUUID().slice(0, 8).replace(/\d/g, "k")}`;
  sql(`insert into blog.posts (owner_id, title, content, status, published_at)
       select (select id from blog.profiles where username = 'oddsocks'), 'Find ' || n, '<p>${word}</p>', 'published',
              timestamptz '2018-01-01' + n * interval '1 hour' from generate_series(1, 14) n`);
  await page.goto(`/search?q=${word}`);
  await expect(page.locator(".desk a.sheet")).toHaveCount(12);
  await page.getByRole("link", { name: "More results" }).click();
  await expect(page.locator(".desk a.sheet")).toHaveCount(2);
  await page.getByRole("link", { name: "Back" }).click();
  await expect(page.locator(".desk a.sheet")).toHaveCount(12);
});

test("a hostile post does nothing", async ({ page }) => {
  const problems = watch(page);
  const run = "window.hacked=1;alert(1)";
  const evil = `</script><script>${run}</script><img src=x onerror="${run}"><b>bold</b>`;
  const address = addPost({
    title: evil,
    tag: `"><img src=x onerror=${randomUUID().slice(0, 5)}>`,
    content: `<h1>Title</h1><p style="position:fixed;inset:0" onclick="${run}">Safe words</p>${evil}
      <svg onload="${run}"><animate onbegin="${run}"/></svg><iframe srcdoc="<script>${run}</script>"></iframe>
      <a href="javascript:${run}">first</a> <a href="java&#10;script:${run}">second</a>
      <math><mtext><table><mglyph><style><!--</style><img title="--&gt;&lt;img src=1 onerror=${run}&gt;">
      <form action="https://evil.example"><button>send</button></form><meta http-equiv="refresh" content="0;url=/login">
      <base href="https://evil.example/"><link rel="stylesheet" href="https://evil.example/x.css">`,
  });
  const id = address.split("/")[2];
  sql(`insert into blog.comments (post_id, legacy_author_name, legacy_quote, body)
       values ('${id}', ${quoted(evil)}, ${quoted(evil)}, ${quoted(evil)})`);

  await page.goto(address);
  await expect(page.getByText("Safe words")).toBeVisible();
  await expect(page.locator(".said")).toContainText("<b>bold</b>");
  await expect(page.locator("h1")).toHaveCount(1);
  const inPost = page.locator(".prose");
  await expect(
    inPost.locator("script, svg, iframe, form, button, meta, base, link, [style], [onclick], a"),
  ).toHaveCount(0);
  for (const place of ["/", "/search?q=bold", "/profile/oddsocks"]) await page.goto(place);
  expect(await page.evaluate(() => "hacked" in window)).toBe(false);
  expect(problems).toEqual([]);
  expect((await page.request.get(`${address}/picture`)).status()).toBe(200);
  sql(`delete from blog.posts where id = '${id}'`);
});

test("a badly nested post stays on its own sheet", async ({ page }) => {
  const problems = watch(page);
  const nested =
    "<table><table><tr><td>x</td></tr></table></table>" + "<li><div><li>x</li></div></li>".repeat(4);
  const address = addPost({ title: "Boxes", content: `<h2>Start</h2>${nested}<p>The very end</p>` });
  await page.goto(address);
  await expect(page.locator(".prose").getByText("The very end")).toBeVisible();
  await expect(page.locator(".reading > .acts")).toBeVisible();
  await expect(page.locator(".reading > .talk")).toBeVisible();
  expect(problems).toEqual([]);
  sql(`delete from blog.posts where id = '${address.split("/")[2]}'`);
});

test("big type is only for posts that are just words", async ({ page }) => {
  await page.goto(ONE_LINE);
  await expect(page.locator(".one-big")).toHaveText("New notebook. Same me, better pens.");
  for (const content of [
    "<p>a</p><ul><li>b</li></ul>",
    "<p><code>x</code></p>",
    '<p>a</p><img src="/icon.svg" alt="A cat">',
  ]) {
    await page.goto(addPost({ content, at: "timestamptz '2017-01-01'" }));
    await expect(page.locator(".prose")).toBeVisible();
    await expect(page.locator(".one")).toHaveCount(0);
  }
});

test("a post from the old site keeps its author, claps, cover and comments", async ({ page }) => {
  await page.goto(OLD);
  const main = page.getByRole("main");
  await expect(main.getByText("Old Owl").first()).toBeVisible();
  await expect(main.getByText("17 claps")).toBeVisible();
  await expect(
    main.getByRole("img", { name: "A drawing of a small house with a yellow door" }),
  ).toBeVisible();
  await expect(main.locator(".said-quote")).toHaveText("when the site had one button");
  await expect(main.getByRole("list", { name: "Replies to Tin Fox" })).toContainText(
    "It was the best button.",
  );
});

test("link previews", async ({ page }) => {
  const meta = (name: string) =>
    page.locator(`head meta[property="${name}"], head meta[name="${name}"]`).getAttribute("content");
  await page.goto(OLD);
  await expect(page).toHaveTitle("Hello from the first site - miniblogs");
  expect(await meta("og:title")).toBe("Hello from the first site");
  expect(await meta("description")).toBe("A post from the old site, with its old author and its old claps.");
  expect(await meta("og:type")).toBe("article");
  expect(await meta("twitter:card")).toBe("summary_large_image");
  await expect(page.locator("link[rel=canonical]")).toHaveAttribute("href", `http://localhost:54420${OLD}`);

  for (const address of [OLD, "/", "/tags/Walks", "/profile/papermoth"]) {
    await page.goto(address);
    const image = (await meta("og:image"))!;
    expect(image.includes("/picture"), address).toBe(address === OLD);
    const response = await page.request.get(image);
    expect(response.headers()["content-type"], address).toBe("image/png");
    const file = await response.body();
    expect([file.readUInt32BE(16), file.readUInt32BE(20)]).toEqual([1200, 630]);
  }
  expect((await page.request.get(`${OLD}/picture`)).headers()["cache-control"]).toBe("private, no-store");
});

test("share copies the link and says so, or opens the phone's own menu", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.addInitScript(() =>
    Object.defineProperty(navigator, "share", { value: undefined, writable: true }),
  );
  await page.goto(`${LONG}?from=somewhere`);
  await page.getByRole("button", { name: "Share" }).click();
  await expect(page.getByRole("button", { name: "Link copied" })).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(`http://localhost:54420${LONG}`);

  await page.evaluate(() => {
    navigator.share = async (data) => void Object.assign(window, { shared: data });
  });
  await page.getByRole("button", { name: /Link copied|Share/ }).click();
  expect(await page.evaluate(() => (window as unknown as { shared: ShareData }).shared)).toEqual({
    title: "How the site changes",
    url: `http://localhost:54420${LONG}`,
  });
});

test("when the database fails, the page says so, and Try again works", async ({ page }) => {
  const expectFailure = async () => {
    await expect(page.getByRole("heading", { name: "Did not load" })).toBeVisible();
    await expect(page.getByText(/Nothing here yet|not here|No posts yet|Nothing for/)).toHaveCount(0);
  };
  try {
    sql("revoke select on blog.posts from anon");
    for (const address of ["/", LONG, "/profile/papermoth", "/tags/Walks"]) {
      expect((await page.goto(address))?.status(), address).toBe(500);
      await expectFailure();
    }
  } finally {
    sql("grant select on blog.posts to anon");
  }
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByRole("link", { name: /^Rain, finally/ })).toBeVisible();

  // Comments may fail on their own: the post stays readable.
  try {
    sql("revoke select on blog.comments from anon");
    expect((await page.goto(LONG))?.status()).toBe(200);
    await expectFailure();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("How the site changes");
  } finally {
    sql("grant select on blog.comments to anon");
  }
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByText("Drafts, yes please.")).toBeVisible();
});

test("a picture or link in a post cannot sign anybody in or out", async ({ request }) => {
  const address = "/auth/callback?token_hash=x&type=signup";
  const asked = async (dest: string, site: string) => {
    const headers = { "sec-fetch-dest": dest, "sec-fetch-site": site };
    return (await request.get(address, { headers, maxRedirects: 0 })).status();
  };
  expect(await asked("image", "same-origin")).toBe(403);
  expect(await asked("image", "cross-site")).toBe(403);
  expect(await asked("document", "same-origin")).toBe(403);
  expect(await asked("document", "cross-site")).toBe(307);
  expect(await asked("document", "none")).toBe(307);
});

test("a line at the top shows that the next page is on its way", async ({ page }) => {
  const line = page.locator(".loading-line");
  let letGo = () => {};
  const held = new Promise<void>((resolve) => (letGo = resolve));
  await page.goto("/about");
  await expect(page.getByRole("heading", { name: "About miniblogs" })).toBeVisible();
  await expect(line).toHaveCount(0);

  await page.route("**/privacy*", async (route) => {
    await held;
    await route.continue();
  });
  const link = page
    .getByRole("navigation", { name: "About this site" })
    .getByRole("link", { name: "Privacy" });
  await link.click();
  await expect(line).toBeVisible();
  letGo();
  await expect(page).toHaveURL("/privacy");
  await expect(line).toHaveCount(0);

  // A link to the page you are on: no page comes, so no line may stay behind.
  await link.click();
  await page.waitForTimeout(400);
  await expect(line).toHaveCount(0);

  await page.goBack();
  await expect(page).toHaveURL("/about");
  await expect(line).toHaveCount(0);
});
