import { randomUUID } from "node:crypto";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Browser, type BrowserContext, type Page, type Route } from "@playwright/test";
import { addPerson, addPost, inNewBrowser, quoted, SAMPLE_PASSWORD, signIn, sql } from "./helpers";

type Person = ReturnType<typeof addPerson>;

async function open(page: Page, person: Person, path: string) {
  await signIn(page, person.email, SAMPLE_PASSWORD, `/login?next=${encodeURIComponent(path)}`);
  await expect(page).toHaveURL(path);
}
/** Somebody else signs in, in another tab of the same browser. */
async function changeAccount(context: BrowserContext, person: Person) {
  await context.clearCookies();
  const tab = await context.newPage();
  await open(tab, person, "/me");
  await tab.close();
}

const clapButton = (page: Page) => page.getByRole("button", { name: /^Clap:/ });
const saveButton = (page: Page) => page.getByRole("button", { name: /^Saved?$/ });
const followButton = (page: Page) => page.getByRole("button", { name: /^Follow(ing)? / });
const field = (page: Page) => page.getByLabel("Add a comment");
const postIt = (page: Page) => page.getByRole("button", { name: "Post comment" });
const said = (page: Page, text: string) => page.locator(".said").filter({ hasText: text });

const clapsOf = (post: string, person: Person) =>
  Number(
    sql(
      `select coalesce(sum(count), 0) from blog.claps where post_id = '${post}' and user_id = '${person.id}'`,
    ),
  );
const savedBy = (person: Person) =>
  Number(sql(`select count(*) from blog.bookmarks where user_id = '${person.id}'`));
const follows = (person: Person) =>
  Number(sql(`select count(*) from blog.follows where follower_id = '${person.id}'`));
const commentsOn = (post: string) =>
  sql(`select body from blog.comments where post_id = '${post}' order by created_at`)
    .split("\n")
    .filter(Boolean);

function addComment(
  post: string,
  author: Person,
  body: string,
  more: { parent?: string; hidden?: boolean } = {},
) {
  const id = randomUUID();
  sql(`insert into blog.comments (id, post_id, author_id, parent_id, body, hidden_at, hidden_by_author)
       values ('${id}', '${post}', '${author.id}', ${more.parent ? `'${more.parent}'` : "null"}, ${quoted(body)},
               ${more.hidden ? "now(), true" : "null, false"})`);
  return id;
}

/** Server Actions are POSTs to the page itself. */
const onActions = (page: Page, post: string, work: (route: Route) => Promise<void>) =>
  page.route(`**/posts/${post}*`, (route) =>
    route.request().headers()["next-action"] ? work(route) : route.fallback(),
  );
/** The server does it, and the answer never arrives. */
const loseAnswer = async (route: Route) => {
  await route.fetch();
  await route.abort();
};

/** Holds the answers back until release() is called. The server has done its part by then. */
function holdAnswers() {
  let release = () => {};
  const free = new Promise<void>((done) => (release = done));
  let asked = 0;
  const hold = async (route: Route) => {
    asked++;
    const response = await route.fetch();
    await free;
    await route.fulfill({ response });
  };
  return { hold, release: () => release(), asked: () => asked };
}

function watch(page: Page) {
  const problems: string[] = [];
  page.on("pageerror", (error) => problems.push(String(error)));
  page.on("console", (message) => {
    if (["error", "warning"].includes(message.type())) problems.push(message.text());
  });
  return problems;
}

for (const [device, width] of [
  ["computer", 1440],
  ["phone", 375],
] as const) {
  test(`on a ${device}: clap, save, follow and comment, and the author sees it`, async ({
    page,
    browser,
  }) => {
    const [ann, bob] = [addPerson("Ann"), addPerson("Bob")];
    const post = addPost(ann, { content: "<p>Soup again.</p>", name: "Soup day" });
    const problems = watch(page);
    await page.setViewportSize({ width, height: 800 });
    await open(page, bob, `/posts/${post}`);

    for (let i = 0; i < 3; i++) await clapButton(page).click();
    await expect(clapButton(page)).toContainText("3 claps3 from you");
    await expect.poll(() => clapsOf(post, bob)).toBe(3);
    await expect(page.getByRole("status").filter({ hasText: "3 claps from you" })).toHaveCount(1);

    await saveButton(page).click();
    await expect(saveButton(page)).toHaveText("Saved");
    await expect.poll(() => savedBy(bob)).toBe(1);
    const fold = () => page.getByRole("article").evaluate((el) => getComputedStyle(el).borderImageSource);
    await expect.poll(fold).toContain("F2C15A");

    await followButton(page).click();
    await expect(followButton(page)).toHaveText("Following Ann");
    await expect.poll(() => follows(bob)).toBe(1);

    await field(page).fill("Which soup?\nAsking for a friend. <b>bold</b>");
    await postIt(page).click();
    const mine = said(page, "Which soup?");
    await expect(mine).toBeFocused();
    await expect(mine).toContainText("<b>bold</b>");
    await expect(field(page)).toHaveValue("");
    await expect(page.getByRole("link", { name: /^1 comment/ })).toBeVisible();
    expect(commentsOn(post)).toHaveLength(2); // one comment on two lines

    await page.reload();
    await expect(clapButton(page)).toContainText("3 from you");
    await expect(saveButton(page)).toHaveText("Saved");
    await expect(followButton(page)).toHaveText("Following Ann");
    await expect(mine).toBeVisible();

    await page.goto("/me/saved");
    await expect(page.getByRole("link", { name: /^Soup day.*Saved/ })).toBeVisible();
    await page.goto("/following");
    await expect(page.getByRole("link", { name: /^Soup day/ })).toBeVisible();
    await expect(page.getByRole("link", { name: "Following", exact: true })).toHaveAttribute(
      "aria-current",
      "page",
    );

    await inNewBrowser(browser, async (own) => {
      await own.setViewportSize({ width, height: 800 });
      await open(own, ann, `/posts/${post}`);
      // Numbers for everybody, but nothing about what bob did.
      await expect(clapButton(own)).toHaveText("Clap: 3 claps");
      await expect(saveButton(own)).toHaveText("Save");
      await expect(followButton(own)).toHaveCount(0);
      await own.getByRole("button", { name: "Reply to Bob" }).click();
      const reply = own.getByLabel("Reply to Bob");
      await expect(reply).toBeFocused();
      await reply.fill("Lentils.");
      await own.getByRole("button", { name: "Post reply" }).click();
      await expect(own.getByRole("list", { name: "Replies to Bob" }).locator(".said")).toBeFocused();
      await expect(own.getByRole("list", { name: "Replies to Bob" })).toContainText("Lentils.");
      await expect(own.getByRole("button", { name: "Reply to Ann" })).toHaveCount(0);
      await own.goto(`/profile/${ann.username}`);
      await expect(own.getByText("1 follower, 0 following")).toBeVisible();
      await expect(followButton(own)).toHaveCount(0);
    });
    expect(problems).toEqual([]);
  });
}

// ---- claps -------------------------------------------------------------------

test("claps: quick presses in one request, never above 50", async ({ page }) => {
  const [ann, bob] = [addPerson(), addPerson()];
  const post = addPost(ann, {});
  sql(`insert into blog.claps (post_id, user_id, count) values ('${post}', '${bob.id}', 38)`);
  let requests = 0;
  page.on("request", (request) => void (request.url().endsWith("/clap") && requests++));
  await open(page, bob, `/posts/${post}`);
  for (let i = 0; i < 15; i++) await clapButton(page).click({ delay: 0 });
  await expect(clapButton(page)).toContainText("50 claps50 from you");
  await expect(page.getByText("That is 50, the most you can give.")).toBeVisible();
  await expect.poll(() => clapsOf(post, bob)).toBe(50);
  expect(requests).toBeLessThanOrEqual(3);
  await expect(clapButton(page)).toBeFocused();
});

test("claps: an answer that gets lost is not counted twice, and a lost request is not lost", async ({
  page,
}) => {
  const [ann, bob] = [addPerson(), addPerson()];
  const post = addPost(ann, {});
  await open(page, bob, `/posts/${post}`);
  let tries = 0;
  await page.route("**/clap", (route) => {
    tries++;
    if (tries === 1) return loseAnswer(route);
    return tries === 2 ? route.abort() : route.continue();
  });
  for (let i = 0; i < 3; i++) await clapButton(page).click();
  await expect.poll(() => tries, { timeout: 15_000 }).toBe(3);
  await expect(page.getByRole("status").filter({ hasText: "3 claps from you" })).toHaveCount(1);
  expect(clapsOf(post, bob)).toBe(3);
});

for (const how of ["closing the tab", "a link", "a new address"] as const) {
  test(`claps: none is lost when the page is left by ${how}`, async ({ page, context }) => {
    const [ann, bob] = [addPerson(), addPerson("Bob")];
    const post = addPost(ann, {});
    await context.newPage(); // keeps the browser open
    await open(page, bob, `/posts/${post}`);
    await expect(clapButton(page)).toBeVisible();
    // All in the same moment, so the pause before sending cannot be over.
    await clapButton(page).evaluate((button: HTMLElement) => {
      for (let i = 0; i < 4; i++) button.click();
    });
    if (how === "closing the tab") await page.close({ runBeforeUnload: true });
    else if (how === "a link") await page.getByRole("link", { name: "miniblogs" }).click();
    else await page.goto("/search");
    await expect.poll(() => clapsOf(post, bob)).toBe(4);
    if (how === "a link") {
      await expect(page).toHaveURL("/");
      // Back shows the new number, not the page from memory.
      await page.waitForTimeout(1000);
      await page.goBack();
      await expect(clapButton(page)).toContainText("4 from you");
    }
  });
}

test("claps: two tabs add up, and each shows what the server has", async ({ page, context }) => {
  const [ann, bob] = [addPerson(), addPerson()];
  const post = addPost(ann, {});
  await open(page, bob, `/posts/${post}`);
  const second = await context.newPage();
  await second.goto(`/posts/${post}`);
  await Promise.all([clapButton(page).click({ clickCount: 2 }), clapButton(second).click({ clickCount: 3 })]);
  await expect.poll(() => clapsOf(post, bob)).toBe(5);
  await clapButton(page).click();
  await expect(clapButton(page)).toContainText("6 claps6 from you");
});

test("claps: the address refuses other websites, other accounts and wrong numbers", async ({ page }) => {
  const [ann, bob] = [addPerson(), addPerson()];
  const post = addPost(ann, {});
  await open(page, bob, "/me");
  const send = (data: object, origin = "http://localhost:54420") =>
    page.request.post(`/posts/${post}/clap`, { data, headers: { origin } });
  const good = { writer: bob.id, amount: 1, batch: randomUUID() };
  expect((await send(good, "https://evil.example")).status()).toBe(403);
  expect(await (await send({ ...good, writer: ann.id })).json()).toEqual({ status: "other-person" });
  for (const amount of [0, 51, -1, 1.5, "1", null]) {
    // Without a right input there is no right account either.
    expect(await (await send({ ...good, amount })).json(), String(amount)).toEqual({
      status: "other-person",
    });
  }
  expect(await (await send({ ...good, batch: "1" })).json()).toEqual({ status: "other-person" });
  expect(clapsOf(post, bob)).toBe(0);
  for (let i = 0; i < 2; i++) {
    expect(await (await send(good)).json()).toEqual({ status: "done", mine: 1, total: 1 });
  }
});

for (const [what, trouble] of [
  ["answer", loseAnswer],
  ["request", (route: Route) => route.abort()],
] as const) {
  test(`claps: a lost ${what}, and claps from a second tab before the next try`, async ({
    page,
    context,
  }) => {
    const [ann, bob] = [addPerson(), addPerson()];
    const post = addPost(ann, {});
    await open(page, bob, `/posts/${post}`);
    const second = await context.newPage();
    await second.goto(`/posts/${post}`);
    let tries = 0;
    await page.route("**/clap", (route) => (tries++ === 0 ? trouble(route) : route.continue()));
    await clapButton(page).click({ clickCount: 3 });
    await expect.poll(() => tries).toBe(1);
    await clapButton(second).click({ clickCount: 4 });
    await expect(second.getByRole("status").filter({ hasText: "claps from you" })).toHaveCount(1);
    expect(tries).toBe(1);
    await expect.poll(() => tries).toBe(2);
    await expect(page.getByRole("status").filter({ hasText: "7 claps from you" })).toHaveCount(1);
    expect(clapsOf(post, bob)).toBe(7);
  });
}

// ---- save and follow -----------------------------------------------------------

test("save and follow: double presses, a refusal, and news from another tab", async ({ page, context }) => {
  const [ann, bob] = [addPerson("Ann"), addPerson()];
  const post = addPost(ann, {});
  await open(page, bob, `/posts/${post}`);
  await saveButton(page).dblclick();
  await expect(page.getByRole("status").filter({ hasText: "Not saved any more" })).toHaveCount(1);
  await expect(saveButton(page)).toHaveText("Save");
  expect(savedBy(bob)).toBe(0);

  // Saved in another tab already: the same press here is no error.
  const second = await context.newPage();
  await second.goto(`/posts/${post}`);
  await saveButton(second).click();
  await expect.poll(() => savedBy(bob)).toBe(1);
  await saveButton(page).click();
  await expect(page.getByRole("status").filter({ hasText: /^Saved$/ })).toHaveCount(1);
  await expect(saveButton(page)).toHaveText("Saved");

  // Ann becomes private: the button goes back and says why.
  sql(`update blog.profiles set is_private = true where id = '${ann.id}'`);
  await followButton(page).click();
  await expect(page.getByText("You cannot follow this person now.")).toBeVisible();
  await expect(followButton(page)).toHaveText("Follow Ann");
  await expect(followButton(page)).toBeFocused();
  expect(follows(bob)).toBe(0);
});

test("save: a lost answer says so, and the next press is right again", async ({ page }) => {
  const [ann, bob] = [addPerson(), addPerson()];
  const post = addPost(ann, {});
  await open(page, bob, `/posts/${post}`);
  await onActions(page, post, loseAnswer);
  await saveButton(page).click();
  await expect(page.getByText("Did not work. Try again in a minute.")).toBeVisible();
  await expect(saveButton(page)).toHaveText("Save");
  await page.unroute(`**/posts/${post}*`);
  await saveButton(page).click();
  await expect(page.getByRole("status").filter({ hasText: /^Saved$/ })).toHaveCount(1);
  expect(savedBy(bob)).toBe(1);
});

test("saving shows on the card of the page before, after Back", async ({ page }) => {
  const [ann, bob] = [addPerson(), addPerson()];
  const post = addPost(ann, { name: "Back to me" });
  await open(page, bob, `/profile/${ann.username}`);
  const card = page.getByRole("link", { name: /^Back to me/ });
  await expect(card).not.toContainText("Saved");
  await card.click();
  await expect(page).toHaveURL(`/posts/${post}`);
  await saveButton(page).click();
  await expect(page.getByRole("status").filter({ hasText: /^Saved$/ })).toHaveCount(1);
  await page.goBack();
  await expect(card).toContainText("Saved");
});

test("saved posts: the last saved first, with pages, without the ones that went away", async ({ page }) => {
  const [ann, bob, cat] = [addPerson(), addPerson(), addPerson()];
  await open(page, bob, "/me/saved");
  await expect(page.getByRole("heading", { name: "Nothing saved." })).toBeVisible();

  // Two at the same moment, so the page border falls between equal times.
  const names = Array.from({ length: 30 }, (_, i) => `Saved ${String(i).padStart(2, "0")}`);
  const ids = names.map((name) => addPost(ann, { name }));
  const secret = addPost(cat, { name: "Private one" });
  const hidden = addPost(ann, { name: "Hidden one" });
  const rows = [...ids, secret, hidden].map(
    (id, i) => `('${bob.id}', '${id}', now() - ${Math.floor((i % 30) / 2)} * interval '1 minute')`,
  );
  sql(`insert into blog.bookmarks (user_id, post_id, created_at) values ${rows.join(",")};
       update blog.profiles set is_private = true where id = '${cat.id}';
       update blog.posts set hidden_at = now(), hidden_reason = 'x' where id = '${hidden}'`);

  await page.reload();
  const seen: string[] = [];
  const sizes: number[] = [];
  for (;;) {
    const titles = await page.locator(".desk h3").allTextContents();
    seen.push(...titles);
    sizes.push(titles.length);
    const older = page.getByRole("link", { name: "Older posts" });
    if ((await older.count()) === 0) break;
    await older.click();
    await expect(page.locator(".desk h3").first()).not.toHaveText(titles[0]);
  }
  expect(sizes).toEqual([12, 12, 6]);
  expect([...seen].sort()).toEqual(names);
  const minutes = seen.map((name) => Math.floor(Number(name.slice(6)) / 2));
  expect(minutes).toEqual([...minutes].sort((a, b) => a - b));
});

test("following: only public posts of people you follow, with pages", async ({ page }) => {
  const [ann, bob, cat, dan] = [addPerson("Ann"), addPerson(), addPerson("Cat"), addPerson("Dan")];
  await open(page, bob, "/following");
  await expect(page.getByRole("heading", { name: "Nobody here yet." })).toBeVisible();
  for (let i = 0; i < 14; i++) addPost(ann, { name: `Ann ${i}` });
  const hidden = addPost(ann, { name: "Ann hidden" });
  addPost(ann, { name: "Ann draft", status: "draft" });
  addPost(cat, { name: "Cat private" });
  addPost(dan, { name: "Dan is a stranger" });
  sql(`insert into blog.follows (follower_id, following_id) values
         ('${bob.id}', '${ann.id}'), ('${bob.id}', '${cat.id}'), ('${ann.id}', '${dan.id}'), ('${dan.id}', '${ann.id}');
       update blog.posts set hidden_at = now(), hidden_reason = 'x' where id = '${hidden}';
       update blog.profiles set is_private = true where id = '${cat.id}'`);
  await page.reload();
  const first = await page.locator(".desk h3").allTextContents();
  await page.getByRole("link", { name: "Older posts" }).click();
  await expect(page.getByRole("link", { name: "Newest posts" })).toBeVisible();
  const all = [...first, ...(await page.locator(".desk h3").allTextContents())];
  expect(all).toHaveLength(14);
  expect(new Set(all).size).toBe(14);
  expect(all.every((title) => /^Ann \d+$/.test(title))).toBe(true);
});

test("somebody you follow becomes private: you can stop, but not start again", async ({ page, browser }) => {
  const [ann, bob, cat] = [addPerson("Ann"), addPerson("Bob"), addPerson("Cat")];
  sql(`insert into blog.follows (follower_id, following_id) values ('${bob.id}', '${ann.id}');
       update blog.profiles set is_private = true where id = '${ann.id}'`);
  await open(page, bob, `/profile/${ann.username}`);
  await expect(page.getByText("This profile is private.")).toBeVisible();
  await expect(followButton(page)).toHaveText("Following Ann");
  await followButton(page).click();
  const gone = page.getByText("You do not follow Ann any more.");
  await expect(gone).toBeFocused();
  await expect(followButton(page)).toHaveCount(0);
  expect(follows(bob)).toBe(0);
  await page.reload();
  await expect(page.getByText("This profile is private.")).toBeVisible();
  await expect(followButton(page)).toHaveCount(0);

  await inNewBrowser(browser, async (other) => {
    await open(other, cat, `/profile/${ann.username}`);
    await expect(other.getByText("This profile is private.")).toBeVisible();
    await expect(followButton(other)).toHaveCount(0);
    expect(await other.content()).not.toContain(ann.id);
  });
});

// ---- comments ------------------------------------------------------------------

test("a comment whose answer gets lost is posted once, also when its text was changed", async ({ page }) => {
  const [ann, bob] = [addPerson(), addPerson()];
  const post = addPost(ann, {});
  await open(page, bob, `/posts/${post}`);
  let lose = true;
  await onActions(page, post, (route) => (lose ? loseAnswer(route) : route.fallback()));
  await field(page).fill("Only once");
  await postIt(page).click();
  await expect(page.getByRole("alert").filter({ hasText: "Did not work" })).toContainText(
    "Your text is still here.",
  );
  await expect(field(page)).toHaveValue("Only once");
  // It survives a reload with the same id.
  await page.reload();
  await expect(field(page)).toHaveValue("Only once");
  lose = false;
  await postIt(page).click();
  await expect(said(page, "Only once")).toBeFocused();
  expect(commentsOn(post)).toEqual(["Only once"]);

  lose = true;
  await field(page).fill("Second");
  await postIt(page).click();
  await expect(page.getByText("Did not work")).toBeVisible();
  lose = false;
  await field(page).fill("Second, and more");
  await postIt(page).click();
  await expect(page.getByText("This comment was posted before, with other words.")).toBeVisible();
  await expect(field(page)).toHaveValue("Second, and more");
  expect(commentsOn(post)).toEqual(["Only once", "Second"]);
  await postIt(page).click();
  await expect(said(page, "Second, and more")).toBeFocused();
  expect(commentsOn(post)).toEqual(["Only once", "Second", "Second, and more"]);
});

test("an id of somebody else's comment is no success", async ({ page }) => {
  const [ann, bob] = [addPerson(), addPerson()];
  const post = addPost(ann, {});
  const taken = addComment(post, ann, "I was here first");
  await open(page, bob, "/me");
  await page.evaluate(
    ([user, post, id]) =>
      localStorage.setItem(
        `miniblogs:text:${user}:${post}:comment:new:${id}`,
        JSON.stringify({ text: "I was here first", at: Date.now() }),
      ),
    [bob.id, post, taken],
  );
  await page.goto(`/posts/${post}`);
  await expect(field(page)).toHaveValue("I was here first");
  await postIt(page).click();
  await expect(page.getByRole("alert").filter({ hasText: "Did not work" })).toBeVisible();
  expect(commentsOn(post)).toHaveLength(1);
});

test("a double press posts one comment", async ({ page }) => {
  const [ann, bob] = [addPerson(), addPerson()];
  const post = addPost(ann, {});
  await open(page, bob, `/posts/${post}`);
  await field(page).fill("One, please");
  await postIt(page).evaluate((button: HTMLElement) => {
    button.click();
    button.click();
  });
  await expect(said(page, "One, please")).toBeFocused();
  await page.waitForTimeout(500);
  expect(commentsOn(post)).toEqual(["One, please"]);
});

const notesIn = (page: Page, person: Person) =>
  page.evaluate(
    (id) => Object.keys(localStorage).filter((key) => key.startsWith(`miniblogs:text:${id}:`)).length,
    person.id,
  );

test("an expired sign-in keeps the text, for its writer only, and signing out removes it", async ({
  page,
  context,
}) => {
  const [ann, bob] = [addPerson(), addPerson()];
  const post = addPost(ann, {});
  await open(page, bob, `/posts/${post}`);
  await field(page).fill("Too good to lose");
  await context.clearCookies();
  await postIt(page).click();
  const alert = page.getByRole("alert").filter({ hasText: "You are signed out." });
  await expect(alert).toContainText("Your text is still here.");

  // Another account sees nothing of it.
  const other = await context.newPage();
  await open(other, ann, `/posts/${post}`);
  await expect(field(other)).toHaveValue("");
  await postIt(page).click();
  await expect(page.getByText("Another account is signed in now")).toBeVisible();
  expect(commentsOn(post)).toEqual([]);
  await context.clearCookies();
  await other.close();

  await postIt(page).click();
  await alert.getByRole("link", { name: "Sign in" }).click();
  await page.getByLabel("Email").fill(bob.email);
  await page.getByLabel("Password").fill(SAMPLE_PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(`/posts/${post}#comments`);
  await expect(field(page)).toHaveValue("Too good to lose");
  expect(commentsOn(post)).toEqual([]);

  await page.goto("/me");
  await page.getByRole("button", { name: "Sign out" }).click();
  const box = page.getByRole("alertdialog", { name: "Sign out without saving?" });
  await expect(box).toContainText("You wrote a comment that is not posted yet.");
  await box.getByRole("button", { name: "Sign out anyway" }).click();
  await expect(page).toHaveURL("/");
  await expect.poll(() => notesIn(page, bob)).toBe(0);
});

test("another account signs in elsewhere and the page is made again: nobody gets the other's words", async ({
  page,
  context,
}) => {
  const [ann, bob, cat] = [addPerson("Ann"), addPerson("Bob"), addPerson("Cat")];
  const post = addPost(ann, {});
  addComment(post, ann, "First");
  await open(page, bob, `/posts/${post}`);
  await field(page).fill("Words of Bob");
  await page.getByRole("button", { name: "Reply to Ann" }).click();
  await page.getByLabel("Reply to Ann").fill("Reply of Bob");
  await page.getByRole("button", { name: "Report this post" }).click();
  await expect(page.getByRole("dialog")).toBeVisible();

  // Bob's claps are counted, but the answer comes when Cat is signed in. Then the page
  // asks the server for new numbers, and gets them for Cat.
  const { hold, release, asked } = holdAnswers();
  await page.route("**/clap", hold);
  await clapButton(page).evaluate((button: HTMLElement) => {
    for (let i = 0; i < 3; i++) button.click();
  });
  await expect.poll(asked).toBe(1);
  await expect.poll(() => clapsOf(post, bob)).toBe(3);
  await changeAccount(context, cat);
  release();

  await expect(field(page)).toHaveValue("");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(clapButton(page)).toHaveText("Clap: 3 claps");
  await expect(page.getByLabel("Reply to Ann")).toHaveCount(0);
  await field(page).fill("Words of Cat");
  await postIt(page).click();
  await expect(said(page, "Words of Cat")).toBeFocused();
  await expect(said(page, "Words of Cat")).toContainText("Cat");
  expect(commentsOn(post)).toEqual(["First", "Words of Cat"]);

  await changeAccount(context, bob);
  await page.reload();
  await expect(field(page)).toHaveValue("Words of Bob");
  await expect(page.getByLabel("Reply to Ann")).toHaveValue("Reply of Bob");
});

test("after signing out in another tab, an open page keeps no text", async ({ page, context }) => {
  const [ann, bob] = [addPerson("Ann"), addPerson("Bob")];
  const post = addPost(ann, {});
  addComment(post, ann, "First");
  await open(page, bob, `/posts/${post}`);
  await field(page).fill("Before");
  await expect.poll(() => notesIn(page, bob)).toBe(1);

  const other = await context.newPage();
  await other.goto("/me");
  await other.getByRole("button", { name: "Sign out" }).click();
  await other.getByRole("button", { name: "Sign out anyway" }).click();
  await expect(other).toHaveURL("/");
  await expect.poll(() => notesIn(page, bob)).toBe(0);

  await page.getByRole("button", { name: "Reply to Ann" }).click();
  await page.getByLabel("Reply to Ann").pressSequentially("For nobody else");
  await field(page).pressSequentially(" and after");
  await expect(field(page)).toHaveValue("Before and after");
  expect(await notesIn(page, bob)).toBe(0);
});

test("a form stays open while it is sending", async ({ page }) => {
  const [ann, bob] = [addPerson("Ann"), addPerson("Bob")];
  const post = addPost(ann, {});
  addComment(post, ann, "First");
  const problems = watch(page);
  await open(page, bob, `/posts/${post}`);
  const reply = page.getByRole("button", { name: "Reply to Ann" });
  const first = holdAnswers();
  await onActions(page, post, first.hold);
  await reply.click();
  await page.getByLabel("Reply to Ann").fill("Slow reply");
  await page.getByRole("button", { name: "Post reply" }).click();
  await expect.poll(first.asked).toBe(1);
  await reply.dispatchEvent("click");
  await page.waitForTimeout(200);
  await expect(page.getByLabel("Reply to Ann")).toBeVisible();
  first.release();
  await expect(said(page, "Slow reply")).toBeFocused();
  await expect(page.getByLabel("Reply to Ann")).toHaveCount(0);
  expect(problems).toEqual([]);
});

test("leaving the page while a comment is sending loses nothing and breaks nothing", async ({ page }) => {
  const [ann, bob] = [addPerson("Ann"), addPerson("Bob")];
  const post = addPost(ann, {});
  const problems = watch(page);
  await open(page, bob, `/posts/${post}`);
  const second = holdAnswers();
  await onActions(page, post, second.hold);
  await field(page).fill("Slow comment");
  await postIt(page).click();
  await expect.poll(second.asked).toBe(1);
  await expect.poll(() => commentsOn(post)).toHaveLength(1);
  await page.getByRole("link", { name: "miniblogs, home" }).click();
  await page.waitForTimeout(500);
  second.release();
  await expect(page).toHaveURL("/");
  // The answer still counts: the text is not offered again.
  await expect.poll(() => notesIn(page, bob)).toBe(0);
  await page.goBack();
  await expect(said(page, "Slow comment")).toBeVisible();
  await expect(said(page, "Slow comment")).not.toBeFocused();
  await expect(field(page)).toHaveValue("");
  expect(commentsOn(post)).toEqual(["Slow comment"]);
  expect(problems).toEqual([]);
});

test("a form that came back stays open when its text is cleared and the page is made again", async ({
  page,
}) => {
  const [ann, bob] = [addPerson("Ann"), addPerson("Bob")];
  const post = addPost(ann, {});
  addComment(post, ann, "First");
  await open(page, bob, `/posts/${post}`);
  await page.getByRole("button", { name: "Reply to Ann" }).click();
  const reply = page.getByLabel("Reply to Ann");
  await reply.fill("Not like this");
  await page.reload();
  await expect(reply).toHaveValue("Not like this");
  await reply.fill("");
  await saveButton(page).click();
  await expect(page.getByRole("status").filter({ hasText: /^Saved$/ })).toHaveCount(1);
  await page.waitForTimeout(300);
  await expect(reply).toBeVisible();
  await reply.fill("Like this");
  await page.getByRole("button", { name: "Post reply" }).click();
  await expect(said(page, "Like this").last()).toBeFocused();
});

test("Escape, however often, does not close a box that is sending", async ({ page }) => {
  const [ann, bob] = [addPerson("Ann"), addPerson("Bob")];
  const post = addPost(ann, {});
  addComment(post, bob, "Delete me");
  await open(page, bob, `/posts/${post}`);
  const pressEscape = async () => {
    for (let i = 0; i < 4; i++) {
      await page.keyboard.press("Escape");
      await page.waitForTimeout(100);
    }
  };
  const inFront = () =>
    page.evaluate(() => {
      const box = document.querySelector("dialog");
      return Boolean(box?.matches(":modal") && box.contains(document.activeElement));
    });

  const first = holdAnswers();
  await onActions(page, post, first.hold);
  await page.getByRole("button", { name: "Report this post" }).click();
  await page.getByRole("button", { name: "Send report" }).click();
  await expect.poll(first.asked).toBe(1);
  await pressEscape();
  expect(await inFront()).toBe(true);
  first.release();
  await expect(page.getByRole("dialog")).toContainText("Thank you. We will look at it.");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Report this post" })).toBeFocused();

  await page.unroute(`**/posts/${post}*`);
  const second = holdAnswers();
  await onActions(page, post, second.hold);
  await page.getByRole("button", { name: "Delete your comment" }).click();
  await page.getByRole("button", { name: "Delete for good" }).click();
  await expect.poll(second.asked).toBe(1);
  await pressEscape();
  expect(await inFront()).toBe(true);
  second.release();
  await expect(page.getByRole("alertdialog")).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Comments" })).toBeFocused();
});

test("a reply and a change come back after a reload, and Cancel throws them away", async ({ page }) => {
  const [ann, bob] = [addPerson("Ann"), addPerson("Bob")];
  const post = addPost(ann, {});
  addComment(post, ann, "First");
  addComment(post, bob, "Mine");
  await open(page, bob, `/posts/${post}`);
  await page.getByRole("button", { name: "Reply to Ann" }).click();
  await page.getByLabel("Reply to Ann").fill("half a reply");
  await page.getByRole("button", { name: "Edit your comment" }).click();
  const change = page.getByLabel("Change your comment");
  await expect(change).toHaveValue("Mine");
  await change.fill("Mine, but better");
  await page.reload();
  await expect(page.getByLabel("Reply to Ann")).toHaveValue("half a reply");
  await expect(change).toHaveValue("Mine, but better");
  await page.getByRole("button", { name: "Cancel" }).first().click();
  await expect(page.getByRole("button", { name: "Reply to Ann" })).toBeFocused();
  await page.getByRole("button", { name: "Save change" }).click();
  await expect(said(page, "Mine, but better")).toBeFocused();
  await expect(said(page, "Mine, but better")).toContainText("edited");
  await expect(change).toHaveCount(0);
  await expect.poll(() => notesIn(page, bob)).toBe(0);
  expect(commentsOn(post)).toEqual(["First", "Mine, but better"]);
});

test("deleting asks first, keeps replies by others, and the focus has a place", async ({ page }) => {
  const [ann, bob] = [addPerson("Ann"), addPerson("Bob")];
  const post = addPost(ann, {});
  const mine = addComment(post, bob, "Delete me");
  addComment(post, ann, "But keep me", { parent: mine });
  await open(page, bob, `/posts/${post}`);
  const button = page.getByRole("button", { name: "Delete your comment" });
  await button.click();
  await expect(page.getByRole("button", { name: "Keep it" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(button).toBeFocused();
  await button.click();
  await page.getByRole("button", { name: "Delete for good" }).click();
  await expect(page.getByRole("alertdialog")).toHaveCount(0);
  await expect(said(page, "Delete me")).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Comments", exact: true })).toBeFocused();
  await expect(said(page, "But keep me")).toBeVisible();
  expect(commentsOn(post)).toEqual(["But keep me"]);
});

test("the author hides a comment: only the two of them still get it", async ({ page, browser }) => {
  const [ann, bob, cat] = [addPerson("Ann"), addPerson("Bob"), addPerson("Cat")];
  const post = addPost(ann, {});
  const rude = addComment(post, bob, "RudeWords");
  addComment(post, cat, "A polite answer", { parent: rude });
  const byAdmin = addComment(post, cat, "AdminHidThis", { hidden: true });
  sql(`update blog.comments set hidden_by_admin = true where id = '${byAdmin}'`);
  await open(page, ann, `/posts/${post}`);
  await page.getByRole("button", { name: "Hide the comment by Bob" }).click();
  const show = page.getByRole("button", { name: "Show the comment by Bob" });
  await expect(show).toBeFocused();
  await expect(said(page, "RudeWords").locator(".said-hidden")).toHaveText("Hidden");
  await expect(said(page, "AdminHidThis")).toContainText("Hidden");
  await expect(said(page, "AdminHidThis").getByRole("button")).toHaveCount(0);

  await inNewBrowser(browser, async (other) => {
    const html = async () => (await (await other.request.get(`/posts/${post}`)).text()).replace(/\s+/g, " ");
    expect(await html()).toContain("A polite answer");
    expect(await html()).not.toMatch(/RudeWords|AdminHidThis/);
    await open(other, bob, `/posts/${post}`);
    await expect(said(other, "RudeWords")).toContainText("Hidden");
    expect(await html()).not.toContain("AdminHidThis");
    await expect(other.getByRole("button", { name: /^(Hide|Show) the/ })).toHaveCount(0);
  });
  await inNewBrowser(browser, async (other) => {
    await open(other, cat, `/posts/${post}`);
    expect(await other.content()).not.toContain("RudeWords");
  });

  await show.click();
  await expect(page.getByRole("button", { name: "Hide the comment by Bob" })).toBeFocused();
  expect(sql(`select hidden_at is null from blog.comments where id = '${rude}'`)).toBe("t");
});

test("a very long list: everything can be reached, and your own new comment is always there", async ({
  page,
}) => {
  test.setTimeout(60_000);
  const [ann, bob] = [addPerson("Ann"), addPerson("Bob")];
  const post = addPost(ann, {});
  sql(`insert into blog.comments (post_id, author_id, body, created_at)
       select '${post}', '${ann.id}', 'Number ' || n || '.', now() - interval '1 day' + n * interval '1 second'
       from generate_series(1, 320) n`);
  await open(page, bob, `/posts/${post}`);
  await expect(page.locator(".said")).toHaveCount(100);
  await field(page).fill("Mine is the newest");
  await postIt(page).click();
  const mine = said(page, "Mine is the newest");
  await expect(mine).toBeFocused();
  await page.reload();
  await expect(mine).toBeVisible();
  await expect(said(page, "Number 320.")).toHaveCount(0);

  const more = page.getByRole("link", { name: "Show more comments" });
  await more.focus();
  await page.keyboard.press("Enter");
  await expect(said(page, "Number 200.")).toBeVisible();
  await expect(said(page, "Number 100.")).toBeFocused();
  await more.click();
  await expect(said(page, "Number 300.")).toBeVisible();
  await more.click();
  await expect(said(page, "Number 320.")).toBeVisible();
  await expect(more).toHaveCount(0);
  await expect(said(page, "Number 300.")).toBeFocused();
  await expect(mine).toHaveCount(1);
  await expect(page.locator(".said")).toHaveCount(321);
});

test("limits: empty, too long, too many, and a parent that went away", async ({ page }) => {
  const [ann, bob] = [addPerson("Ann"), addPerson("Bob")];
  const post = addPost(ann, {});
  const parent = addComment(post, ann, "Going soon");
  await open(page, bob, `/posts/${post}`);
  await postIt(page).click();
  await expect(page.getByText("Write something first.")).toBeVisible();
  await expect(field(page)).toBeFocused();
  await expect(field(page)).toHaveAttribute("aria-invalid", "true");
  await field(page).fill("x".repeat(1700));
  await expect(field(page)).not.toHaveAttribute("aria-invalid");
  await expect(page.getByText(/characters left/)).toHaveCount(0);
  await field(page).fill("x".repeat(1990));
  await expect(page.getByText("10 characters left")).toBeVisible();
  await field(page).fill("x".repeat(2001));
  await expect(page.getByText("This is 1 character too long. Make it shorter.")).toBeVisible();
  await postIt(page).click();
  expect(commentsOn(post)).toEqual(["Going soon"]);

  await page.getByRole("button", { name: "Reply to Ann" }).click();
  await page.getByLabel("Reply to Ann").fill("Too late");
  sql(`delete from blog.comments where id = '${parent}'`);
  await page.getByRole("button", { name: "Post reply" }).click();
  await expect(page.getByText("You cannot reply to this comment any more.")).toBeVisible();
  await expect(page.getByLabel("Reply to Ann")).toHaveValue("Too late");

  sql(
    `insert into blog.comments (post_id, author_id, body) select '${post}', '${bob.id}', 'n' from generate_series(1, 20)`,
  );
  await field(page).fill("Number 21");
  await postIt(page).click();
  await expect(page.getByText("Wait ten minutes, then try again.")).toBeVisible();
  await expect(field(page)).toHaveValue("Number 21");
});

test("closed comments: for one post and for the whole site", async ({ page }) => {
  const [ann, bob] = [addPerson("Ann"), addPerson("Bob")];
  const post = addPost(ann, {});
  addComment(post, bob, "Before it closed");
  await open(page, bob, `/posts/${post}`);
  await field(page).fill("Just too late");
  sql(`update blog.posts set comments_closed = true where id = '${post}'`);
  await postIt(page).click();
  await expect(page.getByText("Comments are closed now, so this was not posted.")).toBeVisible();
  await expect(field(page)).toHaveValue("Just too late");

  await page.reload();
  await expect(page.getByText("Comments are closed for this post.")).toBeVisible();
  await expect(field(page)).toHaveCount(0);
  await expect(page.getByRole("button", { name: /^(Edit|Reply)/ })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Delete your comment" })).toBeVisible();

  sql(`update blog.posts set comments_closed = false where id = '${post}'`);
  try {
    sql("update blog.site_settings set comments_open = false");
    await page.reload();
    await expect(page.getByText("Comments are closed on the whole site right now.")).toBeVisible();
    await expect(field(page)).toHaveCount(0);
  } finally {
    sql("update blog.site_settings set comments_open = true");
  }
  await page.reload();
  await expect(field(page)).toHaveValue("Just too late");
});

// ---- reports -------------------------------------------------------------------

test("reports: a reason, words when needed, thanks, and a friendly second time", async ({ page }) => {
  const [ann, bob] = [addPerson("Ann"), addPerson("Bob")];
  const post = addPost(ann, {});
  const comment = addComment(post, ann, "Buy watches");
  addComment(post, bob, "My own");
  await open(page, bob, `/posts/${post}`);
  await expect(page.getByRole("button", { name: /^Report/ })).toHaveCount(2);
  const button = page.getByRole("button", { name: "Report this post" });
  await button.click();
  const box = page.getByRole("dialog", { name: "Report this post" });
  await expect(box.getByLabel("Spam")).toBeFocused();
  await box.getByLabel("Something else").check();
  await box.getByRole("button", { name: "Send report" }).click();
  await expect(box.getByRole("alert")).toHaveText("Tell us in a few words what is wrong.");
  await box.getByLabel("In a few words").fill("It copies my soup");
  await box.getByRole("button", { name: "Send report" }).click();
  await expect(box.getByText("Thank you. We will look at it.")).toBeVisible();
  await expect(box.getByRole("button", { name: "Close" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(button).toBeFocused();
  expect(sql(`select reason from blog.reports where post_id = '${post}'`)).toBe(
    "Something else: It copies my soup",
  );

  await button.click();
  await box.getByRole("button", { name: "Send report" }).click();
  await expect(box.getByText("You reported this before.")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(box).toHaveCount(0);

  await page.getByRole("button", { name: "Report the comment by Ann" }).click();
  await page.getByLabel("Rude or hurtful").check();
  await page.getByRole("button", { name: "Send report" }).click();
  await expect(page.getByText("Thank you. We will look at it.")).toBeVisible();
  expect(sql(`select reason, reporter_id from blog.reports where comment_id = '${comment}'`)).toBe(
    `Rude or hurtful|${bob.id}`,
  );
  await page.getByRole("button", { name: "Close" }).click();

  sql(`delete from blog.reports where reporter_id = '${bob.id}';
       insert into blog.reports (reporter_id, post_id, reason, status, resolved_at)
       select '${bob.id}', '${post}', 'old', 'dismissed', now() from generate_series(1, 20)`);
  await button.click();
  await box.getByRole("button", { name: "Send report" }).click();
  await expect(box.getByText("You sent many reports today. Try again tomorrow.")).toBeVisible();
});

// ---- who may do what -------------------------------------------------------------

test("signed out: the same buttons lead to sign-in and back, and nothing happens by itself", async ({
  page,
}) => {
  const [ann, bob] = [addPerson("Ann"), addPerson("Bob")];
  const post = addPost(ann, {});
  const comment = addComment(post, ann, "Hello");
  const names = [
    /clap/,
    "Save",
    "Follow Ann",
    "Report this post",
    "Reply to Ann",
    "Report the comment by Ann",
  ];
  for (const name of names) {
    await page.goto(`/posts/${post}`);
    const link = page.getByRole("main").getByRole("link", { name });
    const back = new URL((await link.getAttribute("href"))!, page.url()).searchParams.get("next");
    expect([`/posts/${post}`, `/posts/${post}#comment-${comment}`]).toContain(back);
    await link.click();
    await expect(page).toHaveURL(/\/login\?next=/);
  }
  await page.goto(`/posts/${post}`);
  await expect(field(page)).toHaveCount(0);
  await expect(page.getByText("Sign in to add a comment.")).toBeVisible();
  await page.getByRole("main").getByRole("link", { name: "Save" }).click();
  await page.getByLabel("Email").fill(bob.email);
  await page.getByLabel("Password").fill(SAMPLE_PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(`/posts/${post}`);
  await expect(saveButton(page)).toHaveText("Save");
  expect([savedBy(bob), follows(bob), clapsOf(post, bob)]).toEqual([0, 0, 0]);
});

test("signed out: your lists ask you to sign in first", async ({ page }) => {
  for (const path of ["/following", "/me/saved"]) {
    await page.goto(path);
    await expect(page).toHaveURL(`/login?next=${path}`);
  }
  await page.goto("/");
  await expect(page.getByRole("link", { name: "Following", exact: true })).toHaveCount(0);
});

test("paused: numbers and reasons, but no buttons, and an open page is refused", async ({ page }) => {
  const [ann, bob] = [addPerson("Ann"), addPerson("Bob")];
  const post = addPost(ann, {});
  addComment(post, ann, "Hello");
  addComment(post, bob, "From before");
  sql(`insert into blog.bookmarks (user_id, post_id) values ('${bob.id}', '${post}')`);
  await open(page, bob, `/posts/${post}`);
  sql(`insert into blog.account_pauses (user_id, reason) values ('${bob.id}', 'Too much soup')`);
  await saveButton(page).click();
  await expect(page.getByText("Your account is paused, so you cannot do this now.")).toBeVisible();
  await expect(saveButton(page)).toHaveText("Saved");
  await clapButton(page).click();
  await expect(clapButton(page)).toHaveText("Clap: 0 claps");
  await field(page).fill("Not now");
  await postIt(page).click();
  await expect(page.getByRole("alert").filter({ hasText: "paused" })).toBeVisible();
  expect([savedBy(bob), clapsOf(post, bob), commentsOn(post).length]).toEqual([1, 0, 2]);

  await page.reload();
  await expect(page.getByText("Reason: Too much soup")).toBeVisible();
  await expect(page.getByText("Your account is paused, so you cannot comment.")).toBeVisible();
  // Share is only for the visitor's own computer.
  await expect(page.getByRole("main").getByRole("button")).toHaveText(["Share"]);
  await expect(page.getByRole("main").getByText("0 claps")).toBeVisible();
  await page.goto(`/profile/${ann.username}`);
  await expect(page.getByRole("main").getByRole("button")).toHaveCount(0);
});

test("another account signed in elsewhere: nothing happens in its name", async ({ page, context }) => {
  const [ann, bob, cat] = [addPerson("Ann"), addPerson("Bob"), addPerson("Cat")];
  const post = addPost(ann, {});
  const mine = addComment(post, bob, "By Bob");
  addComment(post, ann, "By Ann");
  await open(page, bob, `/posts/${post}`);
  await changeAccount(context, cat);
  const refused = page.getByText("Another account is signed in now");
  await saveButton(page).click();
  await expect(refused).toHaveCount(1);
  await followButton(page).click();
  await expect(refused).toHaveCount(2);
  await clapButton(page).click();
  await expect(refused).toHaveCount(3);
  await field(page).fill("Whose words?");
  await postIt(page).click();
  await expect(refused).toHaveCount(4);
  await page.getByRole("button", { name: "Report this post" }).click();
  await page.getByRole("button", { name: "Send report" }).click();
  await expect(refused).toHaveCount(5);
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Delete your comment" }).click();
  await page.getByRole("button", { name: "Delete for good" }).click();
  await expect(page.getByRole("alertdialog").getByRole("alert")).toContainText("Another account");
  expect([savedBy(cat), follows(cat), clapsOf(post, cat)]).toEqual([0, 0, 0]);
  expect(sql(`select count(*) from blog.reports where reporter_id = '${cat.id}'`)).toBe("0");
  expect(sql(`select body from blog.comments where id = '${mine}'`)).toBe("By Bob");
  expect(commentsOn(post)).toHaveLength(2);
});

test("a post that only its author sees has no buttons that would fail", async ({ page }) => {
  const ann = addPerson("Ann");
  const hidden = addPost(ann, {});
  const draft = addPost(ann, { status: "draft" });
  sql(`update blog.posts set hidden_at = now(), hidden_reason = 'x' where id = '${hidden}'`);
  await open(page, ann, `/posts/${hidden}`);
  const none = async () => {
    await expect(page.getByRole("main").getByText("0 claps")).toBeVisible();
    await expect(clapButton(page)).toHaveCount(0);
    await expect(saveButton(page)).toHaveCount(0);
    await expect(page.getByRole("button", { name: /^(Report|Follow)/ })).toHaveCount(0);
    await expect(field(page)).toHaveCount(0);
  };
  await none();
  await expect(page.getByText("Nobody can comment while this post is not public.")).toBeVisible();
  await page.goto(`/posts/${draft}`);
  await none();
  const open2 = addPost(ann, {});
  sql(`update blog.profiles set is_private = true where id = '${ann.id}'`);
  await page.goto(`/posts/${open2}`);
  await none();
});

test("no Follow for private people and for authors without an account", async ({ page }) => {
  const bob = addPerson("Bob");
  await open(page, bob, "/profile/greyheron");
  await expect(followButton(page)).toHaveCount(0);
  await expect(page.getByText(/follower/)).toHaveCount(0);
  await page.goto("/posts/b0000000-0000-4000-8000-000000000021");
  await expect(clapButton(page)).toBeVisible();
  await expect(followButton(page)).toHaveCount(0);
});

test("follow on a profile changes the number, and unfollow takes it back", async ({ page }) => {
  const [ann, bob] = [addPerson("Ann"), addPerson("Bob")];
  await open(page, bob, `/profile/${ann.username}`);
  await expect(page.getByText("0 followers, 0 following")).toBeVisible();
  await followButton(page).click();
  await expect(page.getByText("1 follower, 0 following")).toBeVisible();
  await expect(followButton(page)).toHaveText("Following Ann");
  await expect(followButton(page)).toBeFocused();
  await followButton(page).click();
  await expect(page.getByText("0 followers, 0 following")).toBeVisible();
  expect(follows(bob)).toBe(0);
});

test("a saved post is marked on every list, for its reader only", async ({ page, browser }) => {
  const [ann, bob] = [addPerson("Ann"), addPerson("Bob")];
  const post = addPost(ann, { name: "Marmalade weather", content: "<p>Zestful.</p>" });
  sql(`select blog_private.add_post_tags('${post}', '{Oranges}');
       insert into blog.bookmarks (user_id, post_id) values ('${bob.id}', '${post}')`);
  const paths = ["/", "/tags/Oranges", "/search?q=marmalade", `/profile/${ann.username}`];
  const card = (page: Page) => page.getByRole("link", { name: /^Marmalade weather/ });
  await open(page, bob, "/me");
  for (const path of paths) {
    await page.goto(path);
    await expect(card(page)).toContainText("Saved");
    await expect(card(page)).toHaveClass(/saved/);
  }
  // "More to read" starts with the posts before this one.
  await page.goto(`/posts/${addPost(ann, { name: "A newer one" })}`);
  await expect(card(page)).toContainText("Saved");
  await inNewBrowser(browser, async (other) => {
    for (const path of paths) {
      await other.goto(path);
      await expect(card(other)).toBeVisible();
      await expect(card(other)).not.toContainText("Saved");
    }
  });
});

test("no motion for people who ask for none", async ({ browser }) => {
  const [ann, bob] = [addPerson(), addPerson()];
  const post = addPost(ann, {});
  for (const [reducedMotion, moves] of [
    ["reduce", false],
    ["no-preference", true],
  ] as const) {
    const context = await browser.newContext({ reducedMotion });
    const page = await context.newPage();
    await open(page, bob, `/posts/${post}`);
    await page.evaluate(() => {
      const seen: string[] = [];
      (window as unknown as { seen: string[] }).seen = seen;
      document.addEventListener("animationstart", (event) => seen.push(event.animationName), true);
    });
    await clapButton(page).click();
    if ((await saveButton(page).textContent()) === "Saved") await saveButton(page).click();
    await saveButton(page).click();
    await page.waitForTimeout(500);
    const seen = await page.evaluate(() => (window as unknown as { seen: string[] }).seen);
    expect(seen.includes("paw-left") && seen.includes("fold")).toBe(moves);
    if (!moves) expect(seen).toEqual([]);
    await context.close();
  }
});

/** Text on drawn paper: axe sees the wrong background there (see pages.spec.ts). */
async function axeAt(browser: Browser, person: Person, path: string, work: (page: Page) => Promise<void>) {
  for (const colorScheme of ["light", "dark"] as const) {
    for (const width of [320, 1440]) {
      const context = await browser.newContext({ colorScheme, viewport: { width, height: 800 } });
      const page = await context.newPage();
      await open(page, person, path);
      await work(page);
      const { violations } = await new AxeBuilder({ page })
        .exclude(".sheet")
        .exclude(".btn")
        .exclude(".avatar")
        .analyze();
      const inSheets = await new AxeBuilder({ page }).disableRules("color-contrast").analyze();
      expect(
        [...violations, ...inSheets.violations].map(({ id, nodes }) => `${id}: ${nodes[0].html}`),
      ).toEqual([]);
      const sideways = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      expect(sideways).toBeLessThanOrEqual(0);
      await context.close();
    }
  }
}

test("open forms, messages and boxes pass axe", async ({ browser }) => {
  test.setTimeout(120_000);
  const [ann, bob] = [addPerson("Ann"), addPerson("Bob")];
  const post = addPost(ann, {});
  addComment(post, ann, "By Ann");
  addComment(post, bob, "By Bob");
  sql(`insert into blog.claps (post_id, user_id, count) values ('${post}', '${bob.id}', 49)`);
  await axeAt(browser, bob, `/posts/${post}`, async (page) => {
    await clapButton(page).click();
    await page.getByRole("button", { name: "Reply to Ann" }).click();
    await page.getByRole("button", { name: "Edit your comment" }).click();
    await field(page).fill("x".repeat(2001));
    await postIt(page).click();
    await expect(page.getByRole("alert").filter({ hasText: "too long" })).toBeVisible();
  });
  await axeAt(browser, bob, `/posts/${post}`, async (page) => {
    await page.getByRole("button", { name: "Report this post" }).click();
    await page.getByLabel("Something else").check();
    await page.getByRole("button", { name: "Send report" }).click();
    await expect(page.getByRole("dialog").getByRole("alert")).toBeVisible();
  });
});
