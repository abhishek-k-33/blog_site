import { randomUUID } from "node:crypto";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Browser, type Page } from "@playwright/test";
import { cleanPost, plainText } from "@/lib/posts/html";
import { keepsEverything } from "@/lib/writing/compare";
import { addPerson, inNewBrowser, SAMPLE_PASSWORD, signIn, sql } from "./helpers";

const HOME = "http://localhost:54420";
type Person = ReturnType<typeof addPerson>;

const quoted = (text: string) => `$q$${text}$q$`;
const boxOf = (page: Page) => page.getByRole("textbox", { name: "Your post" });
const title = (page: Page) => page.getByRole("textbox", { name: "Title" });
const publish = (page: Page) => page.getByRole("button", { name: /^Publish/ });
const idOf = (page: Page) => new URL(page.url()).pathname.split("/")[2];
const unsaved = (page: Page) => page.locator(".studio-status").getByText("Not saved.");
const saved = (page: Page) => expect(page.getByText("Draft saved", { exact: true })).toBeVisible();

async function open(page: Page, person: Person, path = "/write") {
  await signIn(page, person.email, SAMPLE_PASSWORD, `/login?next=${encodeURIComponent(path)}`);
  await expect(page).toHaveURL(path);
  if (/^\/(write|edit\/[^/]+)$/.test(path)) await expect(boxOf(page)).toBeVisible();
}

function addPost(
  owner: Person,
  { content = "<p>x</p>", name = "Test post", status = "published", imported = false },
) {
  const id = randomUUID();
  sql(`insert into blog.posts (id, owner_id, title, content, status, published_at, imported)
       values ('${id}', '${owner.id}', ${quoted(name)}, ${quoted(content)}, '${status}', now(), ${imported})`);
  return id;
}
const contentOf = (id: string) => sql(`select content from blog.posts where id = '${id}'`);
const waitingOf = (id: string) => sql(`select content from blog.post_edits where post_id = '${id}'`);
const postsOf = (person: Person) =>
  Number(sql(`select count(*) from blog.posts where owner_id = '${person.id}'`));

function watch(page: Page, expected = /(?!)/) {
  const problems: string[] = [];
  page.on("pageerror", (error) => problems.push(String(error)));
  page.on("console", (message) => {
    const text = message.text();
    if (["error", "warning"].includes(message.type()) && !expected.test(text)) problems.push(text);
  });
  return problems;
}

/** The editor's own requests to save, to break them on purpose. */
const SAVES = "**/posts/*/save";

for (const [device, width] of [
  ["computer", 1440],
  ["phone", 375],
] as const) {
  test(`the whole way on a ${device}: draft, published, edited, deleted`, async ({ page, browser }) => {
    const ann = addPerson("Ann");
    const problems = watch(page);
    await page.setViewportSize({ width, height: 800 });
    await open(page, ann, "/");
    await page.getByRole("link", { name: "Write" }).click();
    await title(page).fill("Soup day");
    await page.keyboard.press("Enter");
    await page.keyboard.type("Soup again.");
    await expect(page).toHaveURL(/\/edit\//);
    await saved(page);
    // The address changed under the open editor: the cursor is still where it was.
    await page.keyboard.type(" Nobody is complaining.");
    await expect(boxOf(page)).toHaveText("Soup again. Nobody is complaining.");
    await page.getByLabel("Tags", { exact: true }).fill("Kitchen, Soup");
    await page.keyboard.press("Enter");
    const id = idOf(page);
    await expect.poll(() => contentOf(id)).toBe("<p>Soup again. Nobody is complaining.</p>");
    await saved(page);

    await page.reload();
    await expect(title(page)).toHaveValue("Soup day");
    await expect(boxOf(page)).toHaveText("Soup again. Nobody is complaining.");
    await expect(page.getByRole("button", { name: "Remove tag Kitchen" })).toBeVisible();
    await expect(page.getByText("We found text")).toHaveCount(0);

    const seenByOthers = (look: (page: Page) => Promise<void>) => inNewBrowser(browser, look);
    await seenByOthers(async (other) => {
      expect((await other.goto(`/posts/${id}`))?.status()).toBe(404);
      expect((await other.goto(`/posts/${id}/published`))?.status()).toBe(404);
    });

    await publish(page).click();
    await expect(page.locator(".bird-sky")).toBeVisible();
    await page.keyboard.press("x");
    await expect(page).toHaveURL(`/posts/${id}/published`);
    await expect(page.getByRole("heading", { name: "It's out." })).toBeFocused();
    await page.getByRole("link", { name: "See your post" }).click();
    await expect(page).toHaveURL(`/posts/${id}`);

    // A change: saved, but not public.
    await page.getByRole("main").getByRole("link", { name: "Edit" }).click();
    await boxOf(page).click();
    await page.keyboard.press("End");
    await page.keyboard.type(" SecretWord.");
    await expect.poll(() => waitingOf(id)).toContain("SecretWord");
    await expect(
      page.getByText(/^(Changes saved, not public yet|Saved, not public)$/).filter({ visible: true }),
    ).toBeVisible();
    await seenByOthers(async (other) => {
      for (const address of [
        `/posts/${id}`,
        "/",
        `/profile/${ann.username}`,
        "/search?q=SecretWord",
        "/tags/Kitchen",
      ]) {
        await other.goto(address);
        await expect(other.getByRole("main")).toBeVisible();
        expect(await other.content(), address).not.toContain("Nobody is complaining. SecretWord");
      }
    });
    await page.getByRole("button", { name: "Preview" }).click();
    await expect(page.getByRole("heading", { name: "This is a preview" })).toBeVisible();
    await expect(page.getByRole("article")).toContainText("SecretWord");
    await page.goto(`/posts/${id}`);
    await expect(page.getByText("You have changes that are not public yet.")).toBeVisible();
    await expect(page.getByRole("article")).not.toContainText("SecretWord");

    await page.goto(`/edit/${id}`);
    await page.getByRole("button", { name: "Publish changes" }).click();
    await expect(page.getByText("Your changes are public now.")).toBeVisible();
    await expect(page.locator(".bird-sky")).toHaveCount(0);
    await seenByOthers(async (other) => {
      await other.goto(`/posts/${id}`);
      await expect(other.getByRole("article")).toContainText("SecretWord");
      await expect(other.getByRole("link", { name: "Edit" })).toHaveCount(0);
      await expect(other.getByRole("button", { name: "Delete" })).toHaveCount(0);
    });

    const remove = page.getByRole("button", { name: "Delete" });
    await remove.click();
    const box = page.getByRole("alertdialog", { name: 'Delete "Soup day"?' });
    await expect(box.getByRole("button", { name: "Keep it" })).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(box).toHaveCount(0);
    await expect(remove).toBeFocused();
    await remove.click();
    await box.getByRole("button", { name: "Delete for good" }).click();
    await expect(page).toHaveURL("/me?news=deleted");
    await expect(page.getByText("The post is deleted.")).toBeVisible();
    expect(postsOf(ann)).toBe(0);
    await seenByOthers(async (other) => {
      expect((await other.goto(`/posts/${id}`))?.status()).toBe(404);
    });
    expect(problems).toEqual([]);
  });
}

test("words typed after Enter reach the text, also when the editor comes late", async ({ page }) => {
  const ann = addPerson();
  await open(page, ann, "/");
  let release = () => {};
  const wait = new Promise<void>((done) => (release = done));
  let held = 0;
  await page.route(/\.js(\?|$)/, async (route) => {
    const response = await route.fetch();
    // Only the editor itself, not the page around it.
    if ((await response.text()).includes("ProseMirror-separator")) {
      held++;
      await wait;
    }
    await route.fulfill({ response });
  });
  await page.getByRole("link", { name: "Write", exact: true }).click();
  await title(page).fill("Soup day");
  await expect.poll(() => held).toBeGreaterThan(0);
  await page.keyboard.press("Enter");
  await page.keyboard.type("Soup again.");
  release();
  await expect(boxOf(page)).toHaveText("Soup again.");
  await expect(title(page)).toHaveValue("Soup day");
  await page.keyboard.type(" Nobody is complaining.");
  await expect(boxOf(page)).toHaveText("Soup again. Nobody is complaining.");
  await saved(page);
  await expect.poll(() => contentOf(idOf(page))).toBe("<p>Soup again. Nobody is complaining.</p>");
});

test("a new page that nobody writes on leaves no draft", async ({ page }) => {
  const ann = addPerson();
  await open(page, ann);
  await boxOf(page).click();
  await page.keyboard.type("x");
  await page.keyboard.press("Backspace");
  await page.waitForTimeout(2500);
  await expect(page).toHaveURL("/write");
  await page.goto("/me/drafts");
  await expect(page.getByRole("heading", { name: "No drafts." })).toBeVisible();
  expect(postsOf(ann)).toBe(0);
});

test("two tabs: nothing is overwritten until the person chooses", async ({ page, context }) => {
  const ann = addPerson();
  const id = addPost(ann, { status: "draft", content: "<p>start</p>" });
  await open(page, ann, `/edit/${id}`);
  const second = await context.newPage();
  await second.goto(`/edit/${id}`);
  await boxOf(second).fill("from the second tab");
  await saved(second);
  await expect.poll(() => contentOf(id)).toContain("second tab");

  await boxOf(page).fill("from the first tab");
  const notice = page.getByRole("alert", { name: "This post was changed somewhere else" });
  await expect(notice).toBeVisible();
  await boxOf(page).pressSequentially(" and more");
  await page.waitForTimeout(2500);
  expect(contentOf(id)).toBe("<p>from the second tab</p>");

  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await notice.getByRole("button", { name: "Copy the newer text" }).click();
  await expect(page.getByText("Copied.")).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe("Test post\n\nfrom the second tab");
  await notice.getByRole("button", { name: "Keep mine" }).click();
  await expect(notice).toHaveCount(0);
  await expect.poll(() => contentOf(id)).toBe("<p>from the first tab and more</p>");

  await boxOf(second).fill("second again");
  await second.getByRole("button", { name: "Load the newer one" }).click();
  await expect(boxOf(second)).toHaveText("from the first tab and more");
  await boxOf(second).fill("and on it goes");
  await expect.poll(() => contentOf(id)).toBe("<p>and on it goes</p>");
});

test("a lost answer makes no second post and no false alarm", async ({ page }) => {
  const ann = addPerson();
  await open(page, ann);
  let lost = 0;
  await page.route(SAVES, async (route) => {
    if (lost++ > 0) return route.continue();
    await route.fetch(); // the server saves it
    await route.abort();
  });
  await boxOf(page).pressSequentially("One line");
  await expect(unsaved(page)).toBeVisible();
  await boxOf(page).pressSequentially(" and more");
  await saved(page);
  await expect.poll(() => contentOf(idOf(page))).toBe("<p>One line and more</p>");
  await expect(page.getByRole("main").getByRole("alert")).toHaveCount(0);
  expect(postsOf(ann)).toBe(1);
});

test("the server fails, the page is closed, and the text comes back", async ({ page, context }) => {
  const ann = addPerson();
  const id = addPost(ann, { status: "draft", content: "<p>start</p>" });
  await open(page, ann, `/edit/${id}`);
  await page.route(SAVES, (route) => route.fulfill({ status: 500, body: "broken" }));
  await boxOf(page).fill("start and an important thought");
  await expect(unsaved(page)).toBeVisible();
  let asked = "";
  page.on("dialog", (dialog) => {
    asked = dialog.type();
    void dialog.accept();
  });
  const back = await context.newPage();
  // The last try while the page closes goes past page.route() and would get through.
  sql(`insert into blog.account_pauses (user_id, reason) values ('${ann.id}', 'test')`);
  await page.close({ runBeforeUnload: true });
  await expect.poll(() => asked).toBe("beforeunload");
  await back.waitForTimeout(1500);
  sql(`delete from blog.account_pauses where user_id = '${ann.id}'`);

  await back.goto(`/edit/${id}`);
  await expect(boxOf(back)).toHaveText("start");
  const found = back.getByRole("region", { name: "We found text that was not saved" });
  await expect(found).toContainText("an important thought");
  await found.getByRole("button", { name: "Use it" }).click();
  await expect(boxOf(back)).toHaveText("start and an important thought");
  await expect.poll(() => contentOf(id)).toContain("important thought");
  await back.reload();
  await expect(boxOf(back)).toBeEditable();
  await expect(found).toHaveCount(0);
});

test("a new post that never reached the server is offered on the next visit, to its writer only", async ({
  page,
  context,
}) => {
  const [ann, bob] = [addPerson(), addPerson()];
  await open(page, ann);
  await context.setOffline(true);
  await title(page).fill("Written on a train");
  await expect(unsaved(page)).toBeVisible();
  await page.close();
  await context.setOffline(false);

  // Another account in the same browser sees nothing of it.
  const cookies = await context.cookies();
  await context.clearCookies();
  const other = await context.newPage();
  await open(other, bob);
  await expect(title(other)).toBeFocused();
  await expect(other.getByText("We found text")).toHaveCount(0);

  await context.clearCookies();
  await context.addCookies(cookies);
  await other.goto("/write");
  await other.getByRole("button", { name: "Use it" }).click();
  await expect(title(other)).toHaveValue("Written on a train");
  await saved(other);
  expect(postsOf(ann)).toBe(1);
  expect(postsOf(bob)).toBe(0);
});

const copiesIn = (page: Page, person: Person) =>
  page.evaluate(
    (id) => Object.keys(localStorage).filter((key) => key.startsWith(`miniblogs:text:${id}:`)).length,
    person.id,
  );

test("signing out asks first when text is not saved, and then removes this account's copies", async ({
  page,
}) => {
  const ann = addPerson();
  await open(page, ann);
  await page.route(SAVES, (route) => route.abort());
  await title(page).fill("Not for others");
  await expect(unsaved(page)).toBeVisible();
  await page.evaluate(() => {
    const other = Object.keys(localStorage).find((key) => key.startsWith("miniblogs:text:"))!;
    localStorage.setItem("miniblogs:text:somebody-else:post:page", localStorage.getItem(other)!);
  });
  page.on("dialog", (dialog) => void dialog.accept());
  await page.goto("/me");
  const button = page.getByRole("button", { name: "Sign out" });
  await button.click();
  const box = page.getByRole("alertdialog", { name: "Sign out without saving?" });
  await expect(box).toContainText('"Not for others" is only in this browser');
  await expect(box.getByRole("button", { name: "Stay signed in" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(button).toBeFocused();
  expect(await copiesIn(page, ann)).toBe(1);

  // Signing out does not work: nothing is thrown away.
  await page.route("/me", (route) =>
    route.request().method() === "POST" ? route.abort() : route.continue(),
  );
  await button.click();
  await box.getByRole("button", { name: "Sign out anyway" }).click();
  await expect(box.getByRole("alert")).toHaveText("We could not sign you out. Try again in a minute.");
  expect(await copiesIn(page, ann)).toBe(1);

  await page.unroute("/me");
  await box.getByRole("button", { name: "Sign out anyway" }).click();
  await expect(page).toHaveURL("/");
  await expect.poll(() => copiesIn(page, ann)).toBe(0);
  expect(
    await page.evaluate(() => localStorage.getItem("miniblogs:text:somebody-else:post:page")),
  ).not.toBeNull();
});

test("an editor in another tab keeps its text after a sign-out, but writes no copy of it", async ({
  page,
  context,
}) => {
  const ann = addPerson();
  await open(page, ann);
  const second = await context.newPage();
  await second.goto("/me");
  await second.getByRole("button", { name: "Sign out" }).click();
  await expect(second).toHaveURL("/");
  await boxOf(page).pressSequentially("Still typing");
  await expect(page.getByRole("alert", { name: "You are signed out" })).toBeVisible();
  await expect(boxOf(page)).toHaveText("Still typing");
  expect(await copiesIn(page, ann)).toBe(0);

  await open(second, ann, "/me");
  await page.getByRole("button", { name: "Try again" }).click();
  await saved(page);
  // The account is back, and so are its copies.
  await page.route(SAVES, (route) => route.abort());
  await boxOf(page).pressSequentially(" more");
  await expect(unsaved(page)).toBeVisible();
  expect(await copiesIn(page, ann)).toBe(1);
});

test("signed out while writing: the text waits, and never lands in another account", async ({
  page,
  context,
}) => {
  const [ann, bob] = [addPerson(), addPerson()];
  await open(page, ann);
  await context.clearCookies();
  await boxOf(page).pressSequentially("Still here");
  await expect(page.getByRole("alert", { name: "You are signed out" })).toBeVisible();

  const second = await context.newPage();
  await open(second, bob, "/me");
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByRole("alert", { name: "Somebody else signed in" })).toBeVisible();
  expect(postsOf(bob)).toBe(0);

  await context.clearCookies();
  await open(second, ann, "/me");
  // Coming back to the tab is enough.
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await saved(page);
  await expect(boxOf(page)).toHaveText("Still here");
  expect(postsOf(ann)).toBe(1);
});

test("paused, deleted elsewhere, too long: each says what to do", async ({ page }) => {
  const ann = addPerson();
  const id = addPost(ann, { status: "draft" });
  await open(page, ann, `/edit/${id}`);
  await title(page).fill("x".repeat(203));
  await expect(page.getByText("The title is 3 characters too long.")).toBeVisible();
  await title(page).fill("Fine");
  await saved(page);

  sql(`insert into blog.account_pauses (user_id, reason) values ('${ann.id}', 'Too much soup')`);
  await boxOf(page).fill("more");
  await expect(page.getByRole("alert", { name: "Your account is paused" })).toContainText("Too much soup");
  await expect(boxOf(page)).toHaveText("more");
  sql(
    `delete from blog.account_pauses where user_id = '${ann.id}'; delete from blog.posts where id = '${id}'`,
  );
  await page.reload();
  await expect(page.getByRole("heading", { name: "This page is not here." })).toBeVisible();

  const second = addPost(ann, { status: "draft" });
  await page.goto(`/edit/${second}`);
  await expect(boxOf(page)).toBeEditable();
  sql(`delete from blog.posts where id = '${second}'`);
  await boxOf(page).fill("kept");
  await page.getByRole("button", { name: "Save it as a new draft" }).click();
  await saved(page);
  expect(idOf(page)).not.toBe(second);
  expect(contentOf(idOf(page))).toBe("<p>kept</p>");
});

test("other people get nothing: pages, saving, publishing, pictures, deleting", async ({ page, request }) => {
  const [ann, bob] = [addPerson(), addPerson()];
  const draft = addPost(ann, { status: "draft", content: "<p>private words</p>", name: "Private title" });
  const post = addPost(ann, { content: "<p>public words</p>" });
  sql(`insert into blog.post_edits (post_id, title, content, cover_alt, tags)
       values ('${post}', 'Waiting title', '<p>waiting words</p>', '', '{}')`);

  await open(page, bob, "/me");
  for (const id of [draft, post]) {
    for (const address of [`/edit/${id}`, `/edit/${id}/preview`, `/posts/${id}/published`]) {
      expect((await page.goto(address))?.status(), address).toBe(404);
      expect(await page.content()).not.toMatch(/private words|Private title|waiting words|Waiting title/);
    }
  }
  const text = { title: "Mine now", content: "<p>x</p>", coverUrl: null, coverAlt: "", tags: [] };
  const post2 = (path: string, body: unknown, origin = HOME) =>
    page.request.post(path, { data: body, headers: { origin } }).then((r) => r.json().catch(() => null));
  for (const id of [draft, post]) {
    for (const version of [0, 1]) {
      expect(await post2(`/posts/${id}/save`, { writer: bob.id, version, ...text })).toEqual({
        status: "gone",
      });
    }
    expect(await post2(`/posts/${id}/publish`, { writer: bob.id, version: 1 })).toEqual({ status: "gone" });
    expect(await post2(`/posts/${id}/discard`, { writer: bob.id, version: 1 })).toEqual({ status: "gone" });
    // Saying to be Ann does not help.
    expect(await post2(`/posts/${id}/save`, { writer: ann.id, version: 0, ...text })).toEqual({
      status: "other-person",
    });
    const picture = await page.request.post(`/posts/${id}/pictures`, {
      data: Buffer.from("GIF89a"),
      headers: { origin: HOME, "x-writer": bob.id },
    });
    expect(await picture.json()).toEqual({ status: "gone" });
  }
  // From another website, or without an account.
  const evil = await page.request.post(`/posts/${randomUUID()}/save`, {
    data: { writer: bob.id, version: 0, ...text },
    headers: { origin: "https://evil.example" },
  });
  expect(evil.status()).toBe(403);
  const stranger = await request.post(`/posts/${draft}/save`, {
    data: { writer: ann.id, version: 1, ...text },
    headers: { origin: HOME },
  });
  expect(await stranger.json()).toEqual({ status: "signed-out" });
  expect((await request.get(`/edit/${draft}`, { maxRedirects: 0 })).status()).toBe(307);
  expect(contentOf(draft)).toBe("<p>private words</p>");
  expect(postsOf(bob)).toBe(0);
});

test("hostile HTML sent straight to the server is cleaned before it is stored", async ({ page }) => {
  const ann = addPerson();
  await open(page, ann, "/me");
  const id = randomUUID();
  const content =
    '<p onclick="x()">Hi <script>alert(1)</script><a href="javascript:alert(1)">a</a>' +
    '<img src="blob:http://localhost:54420/1"><img src=x onerror=alert(1)><iframe src="/"></iframe><svg onload=alert(1)></svg></p>\0';
  const send = (version: number, more: object) =>
    page.request.post(`/posts/${id}/save`, {
      data: { writer: ann.id, version, title: "T", content, coverUrl: null, coverAlt: "", tags: [], ...more },
      headers: { origin: HOME },
    });
  expect(await (await send(0, { coverUrl: "javascript:alert(1)" })).json()).toEqual({
    status: "saved",
    version: 1,
  });
  expect(contentOf(id)).toBe("<p>Hi a</p>");
  expect(sql(`select cover_url is null from blog.posts where id = '${id}'`)).toBe("t");
  expect((await (await send(1, { tags: Array(11).fill("x") })).json()).status).toBe("refused");
  expect((await (await send(1, { content: "x".repeat(200_001) })).json()).status).toBe("refused");
  expect((await (await send(1, { content: "x".repeat(1_100_000) })).json()).status).not.toBe("saved");
  expect((await (await send(1, { title: 5 })).json()).status).toBe("refused");
  expect(contentOf(id)).toBe("<p>Hi a</p>");
});

test.describe("pictures", () => {
  /** A drawn picture with a hidden note in it, as a camera would write. */
  const jpegWithPlace = (page: Page) =>
    page.evaluate(async () => {
      const canvas = Object.assign(document.createElement("canvas"), { width: 2400, height: 1200 });
      const paint = canvas.getContext("2d")!;
      paint.fillStyle = "#f2c15a";
      paint.fillRect(0, 0, 2400, 1200);
      const blob = await new Promise<Blob>((done) => canvas.toBlob((b) => done(b!), "image/jpeg"));
      const bytes = [...new Uint8Array(await blob.arrayBuffer())];
      const note = [..."Exif\0\0GPS 12.34 56.78"].map((sign) => sign.charCodeAt(0));
      return [...bytes.slice(0, 2), 0xff, 0xe1, 0, note.length + 2, ...note, ...bytes.slice(2)];
    });

  test("chosen, described, shown from our own address, and gone with the post", async ({ page, browser }) => {
    const ann = addPerson();
    const problems = watch(page);
    await open(page, ann);
    const file = {
      name: "IMG_1.jpg",
      mimeType: "image/jpeg",
      buffer: Buffer.from(await jpegWithPlace(page)),
    };
    // The first thing on an empty page: the post is made for it.
    await page.getByLabel("Pictures for the text").setInputFiles(file);
    const picture = boxOf(page).locator("img[src]");
    await expect(picture).toBeVisible();
    await page.getByLabel("What is in the picture?").fill("A yellow wall");
    await page.keyboard.press("Enter");
    await page.keyboard.press("End");
    await page.getByLabel("Cover image file").setInputFiles(file);
    await page.getByLabel("Short description").fill("Yellow");
    await title(page).fill("Walls");
    const id = idOf(page);
    await expect
      .poll(() => contentOf(id))
      .toMatch(/^<p><img src="\/pictures\/[0-9a-f-]{36}\/[0-9a-f-]{36}\.webp" alt="A yellow wall"><\/p>$/);
    await expect.poll(() => sql(`select cover_alt from blog.posts where id = '${id}'`)).toBe("Yellow");

    const src = (await picture.getAttribute("src"))!;
    await inNewBrowser(browser, async (other) => {
      const response = (await other.goto(src))!;
      const headers = response.headers();
      expect(response.status()).toBe(200);
      expect(headers["content-type"]).toBe("image/webp");
      expect(headers["cache-control"]).toBe("public, max-age=86400");
      expect(headers["x-content-type-options"]).toBe("nosniff");
      expect(headers["content-security-policy"]).toBe("default-src 'none'; sandbox");
      expect(headers["set-cookie"]).toBeUndefined();
      expect((await response.body()).includes("GPS")).toBe(false);
      for (const wrong of [
        src.replace(".webp", ".svg"),
        src.replace(".webp", ".png"),
        src.replace(/[^/]+$/, `${randomUUID()}.webp`),
        `/pictures/${id}/..%2f..%2fx.webp`,
        `/pictures/x/${randomUUID()}.webp`,
      ]) {
        const missing = await other.request.get(wrong);
        expect(missing.status(), wrong).toBe(404);
        expect(missing.headers()["cache-control"]).toBe("no-store");
      }
    });
    const size = await picture.evaluate((img: HTMLImageElement) => [img.naturalWidth, img.naturalHeight]);
    expect(size).toEqual([1600, 800]);

    const files = () => Number(sql(`select count(*) from storage.objects where name like '${id}/%'`));
    expect(files()).toBe(2);
    await page.getByRole("button", { name: "Delete draft" }).click();
    await page.getByRole("button", { name: "Delete for good" }).click();
    await expect(page).toHaveURL("/me/drafts?news=deleted");
    expect(files()).toBe(0);
    expect((await page.request.get(src)).status()).toBe(404);
    expect(problems).toEqual([]);
  });

  test("the server looks at the bytes, the size and the number", async ({ page }) => {
    const ann = addPerson();
    const id = addPost(ann, { status: "draft" });
    await open(page, ann, `/edit/${id}`);
    const send = (data: Buffer, type = "image/png", origin = HOME) =>
      page.request.post(`/posts/${id}/pictures`, {
        data,
        headers: { origin, "x-writer": ann.id, "content-type": type },
      });
    const refused = { status: "refused", message: expect.stringContaining("not a picture") };
    for (const fake of [
      "<svg xmlns='http://www.w3.org/2000/svg' onload='alert(1)'/>",
      "<html>",
      "GIF89a<script>",
      "",
    ]) {
      expect(await (await send(Buffer.from(fake))).json(), fake).toEqual(refused);
    }
    const png = Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
      "base64",
    );
    // What the sender says about the type does not count.
    const added = await (await send(png, "text/html")).json();
    expect(added.path).toMatch(/\.png$/);
    expect((await page.request.get(added.path)).headers()["content-type"]).toBe("image/png");
    expect((await send(png, "image/png", "https://evil.example")).status()).toBe(403);
    const big = Buffer.concat([png, Buffer.alloc(4_000_000)]);
    expect((await (await send(big)).json()).message).toContain("too big");

    sql(`insert into storage.objects (bucket_id, name, owner_id)
         select 'post-pictures', '${id}/' || gen_random_uuid() || '.png', '${ann.id}' from generate_series(1, 49)`);
    expect((await (await send(png)).json()).message).toContain("already has 50 pictures");

    const svg = { name: "a.svg", mimeType: "image/svg+xml", buffer: Buffer.from("<svg/>") };
    await page.getByLabel("Pictures for the text").setInputFiles(svg);
    await expect(page.getByText("We could not open this picture.")).toBeVisible();
    expect(sql(`select count(*) from storage.objects where name like '${id}/%'`)).toBe("50");
  });

  test("a full disk or a lost connection leaves no trace in the text", async ({ page }) => {
    const ann = addPerson();
    await open(page, ann);
    await page.route("**/posts/*/pictures", (route) => route.abort());
    const png = Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
      "base64",
    );
    await boxOf(page).pressSequentially("Words");
    await page
      .getByLabel("Pictures for the text")
      .setInputFiles({ name: "a.png", mimeType: "image/png", buffer: png });
    await expect(page.getByText("The picture was not added.")).toBeVisible();
    await saved(page);
    expect(contentOf(idOf(page))).toBe("<p>Words</p>");
  });
});

const RICH = `<h1>Old heading</h1><h3>Smaller</h3><div>Text in a <b>bold <i>and italic</i></b> <del>old</del> <ins>new</ins> box<br>second line</div><p><mark>marked</mark> <small>small</small> <u>under</u> <code>code <b>bold</b></code> <a href="https://example.com/a?b=1&amp;c=2">link</a></p><ol><li>one<ul><li>inner</li></ul></li><li><h4>two</h4></li></ol><blockquote><p>q1</p><p>q2</p></blockquote><pre><code>a  = 1
<b>b</b> = 2</code></pre><table><thead><tr><th>H</th><th>I</th></tr></thead><tbody><tr><td>1</td><td></td></tr><tr><td colspan="2">2</td></tr></tbody></table><hr><figure><img src="https://example.com/p.jpg" alt="P"><figcaption>Caption</figcaption></figure><p><a href="/x"><img src="/pictures/x.png" alt=""></a></p>`;

test("an old post with everything in it loses nothing", async ({ page }) => {
  const ann = addPerson();
  const id = addPost(ann, { content: RICH, imported: true });
  await open(page, ann, `/edit/${id}`);
  await expect(boxOf(page)).toBeEditable();
  await expect(page.getByText("cannot be edited")).toHaveCount(0);
  // Opening alone changes nothing.
  await page.waitForTimeout(2000);
  expect(waitingOf(id)).toBe("");
  await expect(page.getByRole("button", { name: "Discard changes" })).toHaveCount(0);

  await title(page).fill("Only the title");
  await expect.poll(() => waitingOf(id)).not.toBe("");
  expect(keepsEverything(cleanPost(RICH), cleanPost(waitingOf(id)))).toBe(true);
  expect(contentOf(id)).toBe(RICH);
});

test("a post the editor cannot keep whole asks before anything changes", async ({ page }) => {
  const ann = addPerson();
  const cannotKeep = "<pre>before<ul><li>a list in code</li></ul></pre>";
  for (const content of [cannotKeep, '<p>film</p><iframe src="https://video.example/1"></iframe>']) {
    const id = addPost(ann, { content });
    if (page.url() === "about:blank") await open(page, ann, `/edit/${id}`);
    else await page.goto(`/edit/${id}`);
    const notice = page.getByRole("region", { name: "Some parts of this post cannot be edited" });
    await expect(notice).toBeVisible();
    await expect(boxOf(page)).toHaveAttribute("contenteditable", "false");
    await expect(publish(page)).toBeDisabled();
    await page.waitForTimeout(500);
    expect(waitingOf(id)).toBe("");
    await notice.getByRole("button", { name: "Edit anyway" }).click();
    await boxOf(page).click();
    await page.keyboard.type("x");
    await expect.poll(() => waitingOf(id)).toContain("x");
  }
});

test("a post that is too big for the editor says so", async ({ page }) => {
  const ann = addPerson();
  const id = addPost(ann, {
    imported: true,
    content: `<p>big</p><img src="data:image/png;base64,${"A".repeat(1_100_000)}">`,
  });
  await open(page, ann, "/me");
  await page.goto(`/edit/${id}`);
  await expect(page.getByRole("heading", { name: "This post is too big for the editor" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Delete" })).toBeVisible();
});

test("changes to a public post can be thrown away", async ({ page }) => {
  const ann = addPerson();
  const id = addPost(ann, { content: "<p>public</p>" });
  await open(page, ann, `/edit/${id}`);
  await publish(page).click();
  await expect(page.getByText("already public")).toBeVisible();
  await boxOf(page).fill("changed");
  await expect.poll(() => waitingOf(id)).toBe("<p>changed</p>");
  await page.goto("/me");
  await expect(page.getByRole("link", { name: /Changes not public yet/ })).toBeVisible();
  await page.goto(`/edit/${id}`);
  await page.getByRole("button", { name: "Discard changes" }).click();
  await page.getByRole("button", { name: "Discard them" }).click();
  await expect(boxOf(page)).toHaveText("public");
  expect(waitingOf(id)).toBe("");
  // The editor was locked for a moment. Afterwards the text still has the look of a post.
  await expect(boxOf(page)).toHaveClass(/\bprose\b/);
  await boxOf(page).fill("changed again");
  await expect.poll(() => waitingOf(id)).toBe("<p>changed again</p>");
});

test("publishing fails: no bird, the text stays, and a second try works", async ({ page }) => {
  const ann = addPerson();
  await open(page, ann);
  await publish(page).click();
  await expect(page.getByText("Give your post a title first.")).toBeVisible();
  await expect(title(page)).toBeFocused();
  await title(page).fill("Now it has one");
  let answers = 0;
  await page.route("**/posts/*/publish", async (route) => {
    if (answers++ > 0) await route.fetch(); // it is published, but the answer gets lost
    await route.abort();
  });
  await publish(page).click();
  await expect(page.getByText("We could not publish it. Your text is safe.")).toBeVisible();
  await expect(page.locator(".bird-sky")).toHaveCount(0);
  await expect(title(page)).toHaveValue("Now it has one");
  await publish(page).click();
  await expect(page).toHaveURL(/\/posts\/[^/]+(\/published|\?news=published)$/);
  expect(postsOf(ann)).toBe(1);
});

test("with the keyboard alone", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  const ann = addPerson();
  await open(page, ann);
  await expect(title(page)).toBeFocused();
  await page.keyboard.type("Keys");
  await page.keyboard.press("Enter");
  await page.keyboard.type("bold");
  await page.keyboard.press("Control+a");
  await page.keyboard.press("Shift+Tab");
  await page.keyboard.press("Shift+Tab");
  const bold = page.getByRole("button", { name: "Bold" });
  await expect(bold).toBeFocused();
  await page.keyboard.press("ArrowRight");
  await expect(page.getByRole("button", { name: "Italic" })).toBeFocused();
  await page.keyboard.press("End");
  await expect(page.getByRole("button", { name: "Picture", exact: true })).toBeFocused();
  await page.keyboard.press("Home");
  await page.keyboard.press("Enter");
  await expect(bold).toHaveAttribute("aria-pressed", "true");
  await expect(boxOf(page)).toBeFocused();

  await page.keyboard.press("Control+k");
  const link = page.getByLabel("Link address");
  await expect(link).toBeFocused();
  await page.keyboard.type("javascript:alert(1)");
  await page.keyboard.press("Enter");
  await expect(page.getByText("Write a web address, like example.com.")).toBeVisible();
  await link.fill("example.com");
  await page.keyboard.press("Enter");
  await expect(boxOf(page)).toBeFocused();
  await page.keyboard.press("Control+z");
  await expect(boxOf(page).getByRole("link")).toHaveCount(0);
  await page.keyboard.press("Control+Shift+z");
  await expect
    .poll(() => (page.url().includes("/edit/") ? contentOf(idOf(page)) : ""))
    .toBe('<p><a href="https://example.com/"><strong>bold</strong></a></p>');

  await publish(page).focus();
  await page.keyboard.press("Enter");
  // No bird for people who asked for less motion.
  await expect(page.getByRole("heading", { name: "It's out." })).toBeFocused();
});

test("the size of the words follows the length, as on the page of the post", async ({ page }) => {
  const ann = addPerson();
  await open(page, ann);
  const sheet = page.locator(".draft");
  for (const [length, size] of [
    [60, "t7"],
    [61, "t5"],
    [141, "t3"],
    [20, "t7"],
  ] as const) {
    await boxOf(page).fill("a".repeat(length));
    await expect(sheet).toHaveAttribute("data-size", size);
  }
  await page.getByRole("button", { name: "Quote" }).click();
  await expect(sheet).toHaveAttribute("data-size", "t3");
});

/** Pastes like a real program does. */
const paste = (page: Page, html: string, text = "x") =>
  boxOf(page).evaluate(
    (box, [html, text]) => {
      const data = new DataTransfer();
      data.setData("text/html", html);
      data.setData("text/plain", text);
      box.dispatchEvent(
        new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true }),
      );
    },
    [html, text],
  );

test("pasted text is cleaned, and pictures of other sites are not linked silently", async ({ page }) => {
  const ann = addPerson();
  const problems = watch(page);
  await open(page, ann);
  const pasted = async (html: string) => {
    await boxOf(page).fill("");
    await boxOf(page).focus();
    await paste(page, html);
    return boxOf(page).evaluate((box) =>
      box.innerHTML.replace(/<p><br class="ProseMirror-trailingBreak"><\/p>$/, ""),
    );
  };
  expect(
    await pasted(
      '<meta charset="utf-8"><b style="font-weight:normal;" id="docs-internal-guid-1"><p style="color:red"><span style="font-weight:700">Bold</span><span style="font-style:italic"> slanted</span><span style="font-weight:400"> plain</span></p></b>',
    ),
  ).toBe("<p><strong>Bold</strong><em> slanted</em> plain</p>");
  expect(
    await pasted(
      `<style>p{color:red}</style><p class=MsoListParagraph style='mso-list:l0 level1 lfo1'><span style='mso-list:Ignore'>·<span>   </span></span>one<o:p></o:p></p><p class=MsoListParagraph style='mso-list:l0 level1 lfo1'><span style='mso-list:Ignore'>· </span>two</p><p class=MsoNormal>after</p>`,
    ),
  ).toBe("<ul><li><p>one</p></li><li><p>two</p></li></ul><p>after</p>");
  expect(
    await pasted(
      '<h1 onclick="x()">Head</h1><p><a href="javascript:x()">bad</a> <a href="https://a.example/" target="_blank" class="x">good</a></p><script>x()</script>',
    ),
  ).toBe('<h2>Head</h2><p>bad <a href="https://a.example/">good</a></p>');
  expect(await pasted('<p>a<img src="https://other.example/a.jpg"></p>')).toBe("<p>a</p>");
  await expect(page.getByText("One picture was left out")).toBeVisible();

  await pasted(
    '<p>b<img src="data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=="></p>',
  );
  await expect(boxOf(page).locator("img[src]")).toHaveAttribute("src", /^\/pictures\//);
  expect(problems).toEqual([]);
});

test("tags: at most ten, each short, and an unfinished one counts", async ({ page }) => {
  const ann = addPerson();
  await open(page, ann);
  const field = page.getByLabel("Tags", { exact: true });
  await field.fill("a,b,c,d,e,f,g,h");
  await field.fill("x".repeat(41));
  await field.press("Enter");
  await expect(page.getByText("A tag can have at most 40 characters.")).toBeVisible();
  await field.fill("last");
  await title(page).fill("Tags");
  await expect(page.getByRole("button", { name: /^Remove tag/ })).toHaveCount(9);
  await field.fill("one too many, two");
  await field.press("Enter");
  await expect(page.getByRole("button", { name: /^Remove tag/ })).toHaveCount(10);
  await expect(page.getByText("A post can have at most 10 tags.")).toBeVisible();
  await field.fill("");
  await page.getByRole("button", { name: "Remove tag b" }).click();
  await expect(field).toBeFocused();
  await saved(page);
});

test("only the editor pages load the editor", async ({ page }) => {
  const withEditor: string[] = [];
  page.on("response", async (response) => {
    if (!/\.js(\?|$)/.test(response.url())) return;
    const code = await response.text().catch(() => "");
    if (code.includes("ProseMirror")) withEditor.push(response.url());
  });
  const ann = addPerson();
  const id = addPost(ann, {});
  await open(page, ann, "/");
  await page.getByRole("link", { name: "Write", exact: true }).hover();
  for (const address of ["/me", "/me/drafts", `/posts/${id}`])
    await page.goto(address, { waitUntil: "networkidle" });
  expect(withEditor).toEqual([]);
  await page.goto("/write", { waitUntil: "networkidle" });
  await expect(boxOf(page)).toBeEditable();
  expect(withEditor.length).toBeGreaterThan(0);
});

test("the preview counts letters like the database", () => {
  for (const html of [RICH, "<p>a <b>b</b>c</p><p>1 &lt; 2 &amp;amp; x</p>", "<ul><li>x</li></ul>\u00a0 y"]) {
    const clean = cleanPost(html);
    expect(plainText(clean)).toBe(sql(`select blog_private.html_to_text(${quoted(clean)})`));
  }
});

const versionOf = (id: string) => sql(`select edit_version from blog.posts where id = '${id}'`);
const FILM = '<p>film</p><iframe src="https://video.example/1"></iframe>';
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
  "base64",
);
const pngFile = { name: "a.png", mimeType: "image/png", buffer: PNG };
const choosePicture = (page: Page) => page.getByLabel("Pictures for the text").setInputFiles(pngFile);

/** Holds back what the browser sends to an address until it is let go. */
async function hold(page: Page, address: string) {
  let release = () => {};
  const free = new Promise<void>((resolve) => (release = resolve));
  const asked = new Promise<void>((resolve) => {
    void page.route(address, async (route) => {
      resolve();
      await free;
      await route.continue().catch(() => {});
    });
  });
  return { release, asked };
}

test("a click on a link in the text only moves the cursor", async ({ page }) => {
  const ann = addPerson();
  const content = '<p>one <a href="/search?q=away">two</a> three</p>';
  const id = addPost(ann, { status: "draft", content });
  await open(page, ann, `/edit/${id}`);
  await boxOf(page).getByRole("link").click();
  await page.keyboard.type("x");
  await expect(boxOf(page).getByRole("link")).toHaveText(/^\w*x\w*$/);
  await expect(page).toHaveURL(`/edit/${id}`);

  // Also while the text is locked, where the browser itself would follow the link.
  const film = addPost(ann, { content: `${content}${FILM}` });
  await page.goto(`/edit/${film}`);
  await expect(page.getByRole("button", { name: "Edit anyway" })).toBeVisible();
  await boxOf(page).getByRole("link").click();
  await page.waitForTimeout(1000);
  await expect(page).toHaveURL(`/edit/${film}`);
});

test("a preview writes nothing when nothing changed, or when parts would get lost", async ({ page }) => {
  const ann = addPerson();
  await open(page, ann, "/me");
  for (const content of ["<div>plain <b>old</b> post</div>", FILM]) {
    for (const status of ["published", "draft"]) {
      const id = addPost(ann, { content, status });
      await page.goto(`/edit/${id}`);
      await expect(page.getByRole("toolbar")).toBeVisible();
      await page.getByRole("button", { name: "Preview" }).click();
      await expect(page.getByRole("heading", { name: "This is a preview" })).toBeVisible();
      await expect(page.getByRole("article")).toContainText(/plain old post|film/);
      expect([contentOf(id), waitingOf(id), versionOf(id)]).toEqual([content, "", "0"]);
    }
  }
});

test("discarding shows the warning again when the public post holds a film", async ({ page }) => {
  const ann = addPerson();
  const id = addPost(ann, { content: FILM });
  sql(`insert into blog.post_edits (post_id, title, content, cover_alt, tags)
       values ('${id}', 'New', '<p>only words</p>', '', '{}');
       update blog.posts set edit_version = 1 where id = '${id}'`);
  await open(page, ann, `/edit/${id}`);
  await expect(boxOf(page)).toBeEditable();
  await page.getByRole("button", { name: "Discard changes" }).click();
  await page.getByRole("button", { name: "Discard them" }).click();
  await expect(boxOf(page)).toHaveText("film");
  await expect(page.getByRole("region", { name: "Some parts of this post cannot be edited" })).toBeVisible();
  await expect(boxOf(page)).toHaveAttribute("contenteditable", "false");
  await expect(title(page)).toBeFocused();
  await page.keyboard.type("x");
  await page.waitForTimeout(2500);
  expect(waitingOf(id)).toBe("");
});

test("loading a newer text shows the warning too", async ({ page }) => {
  const ann = addPerson();
  const id = addPost(ann, { status: "draft", content: "<p>start</p>" });
  await open(page, ann, `/edit/${id}`);
  sql(`update blog.posts set content = ${quoted(FILM)}, edit_version = 5 where id = '${id}'`);
  await boxOf(page).fill("mine");
  await page.getByRole("button", { name: "Load the newer one" }).click();
  await expect(boxOf(page)).toHaveText("film");
  await expect(page.getByRole("button", { name: "Edit anyway" })).toBeVisible();
  await expect(boxOf(page)).toHaveAttribute("contenteditable", "false");
});

test("an old post with eleven tags says what to do, and loses none", async ({ page }) => {
  const ann = addPerson();
  const id = addPost(ann, { imported: true });
  const names = Array.from({ length: 11 }, (_, i) => `${ann.username.slice(-6)} ${i}`);
  sql(`insert into blog.tags (name) values ${names.map((name) => `('${name}')`).join(",")};
       insert into blog.post_tags (post_id, tag_id)
       select '${id}', t.id from blog.tags t where name = any (array[${names.map((n) => `'${n}'`).join(",")}])`);
  await open(page, ann, `/edit/${id}`);
  const tags = page.getByRole("button", { name: /^Remove tag/ });
  await expect(tags).toHaveCount(11);
  await title(page).fill("A new title");
  await expect(page.getByRole("alert", { name: "Not saved" })).toContainText(
    "This post has 11 tags, and a post can have at most 10. Remove 1 of them",
  );
  await expect(tags).toHaveCount(11);
  await tags.first().click();
  await expect
    .poll(() => sql(`select title from blog.post_edits where post_id = '${id}'`))
    .toBe("A new title");
  await expect(page.getByRole("alert", { name: "Not saved" })).toHaveCount(0);
  expect(sql(`select count(*) from blog.post_tags where post_id = '${id}'`)).toBe("11");
});

test("typing while a picture is on its way: letters and picture both stay", async ({ page }) => {
  const ann = addPerson();
  await open(page, ann);
  const picture = await hold(page, "**/posts/*/pictures");
  await boxOf(page).pressSequentially("one ");
  await choosePicture(page);
  await picture.asked;
  await boxOf(page).pressSequentially("two");
  picture.release();
  await expect(boxOf(page).locator("img[src]")).toBeVisible();
  await page.keyboard.type(" three");
  await expect(boxOf(page).locator("img[src]")).toBeVisible();
  await expect.poll(() => contentOf(idOf(page))).toMatch(/^<p>one <img src="[^"]+" alt="">two three<\/p>$/);
});

test("a picture pasted from another own post gets its own copy", async ({ page }) => {
  const ann = addPerson();
  const first = addPost(ann, { name: "First" });
  const second = addPost(ann, { status: "draft", content: "<p></p>" });
  await open(page, ann, "/me");
  const upload = await page.request.post(`/posts/${first}/pictures`, {
    data: PNG,
    headers: { origin: HOME, "x-writer": ann.id },
  });
  const { path } = await upload.json();
  await page.goto(`/edit/${second}`);
  await expect(boxOf(page)).toBeEditable();

  const sent: string[] = [];
  page.on("request", (request) => {
    if (request.url().endsWith("/save")) sent.push(request.postData() ?? "");
  });
  // It fails first: a message, and no address of the other post is ever saved.
  await page.route("**/posts/*/pictures", (route) => route.abort());
  await boxOf(page).focus();
  await paste(page, `<p>before<img src="${path}" alt="A dot">after</p>`);
  await expect(page.getByText("The picture was not added.")).toBeVisible();
  await expect(boxOf(page).locator("img[src]")).toHaveCount(0);
  await expect.poll(() => contentOf(second)).toBe("<p>beforeafter</p>");
  await page.unroute("**/posts/*/pictures");

  const slow = await hold(page, "**/posts/*/pictures");
  await boxOf(page).fill("");
  await boxOf(page).focus();
  await paste(page, `<p>one<img src="${HOME}${path}" alt="A dot">two</p>`);
  await slow.asked;
  // The words are saved while the picture is still on its way.
  await expect.poll(() => contentOf(second)).toBe("<p>onetwo</p>");
  slow.release();
  const own = new RegExp(`^<p>one<img src="(/pictures/${second}/[^"]+)" alt="A dot">two</p>$`);
  await expect.poll(() => contentOf(second)).toMatch(own);
  await saved(page);
  expect(sent.filter((body) => body.includes(path))).toEqual([]);

  // Inside the same post the address stays, and nothing is uploaded again.
  const copy = own.exec(contentOf(second))![1];
  let uploads = 0;
  page.on("request", (request) => void (/\/pictures$/.test(request.url()) && uploads++));
  await paste(page, `<img src="${HOME}${copy}" alt="">`);
  await expect.poll(() => contentOf(second).split(copy).length).toBe(3);
  expect(uploads).toBe(0);
  await saved(page);

  await page.goto(`/posts/${first}`);
  await page.getByRole("button", { name: "Delete" }).click();
  await page.getByRole("button", { name: "Delete for good" }).click();
  await expect(page).toHaveURL("/me?news=deleted");
  expect((await page.request.get(path)).status()).toBe(404);
  expect((await page.request.get(copy)).status()).toBe(200);
});

test("Back and Forward show the newest text, not the one from memory", async ({ page }) => {
  const ann = addPerson();
  const id = addPost(ann, { status: "draft", content: "<p>first</p>" });
  await open(page, ann, "/me/drafts");
  await page
    .getByRole("link", { name: /Test post/ })
    .first()
    .click();
  await expect(boxOf(page)).toHaveText("first");
  await boxOf(page).fill("second");
  // Back at once: what was typed is still saved.
  await page.goBack();
  await expect(page).toHaveURL("/me/drafts");
  await expect.poll(() => contentOf(id)).toBe("<p>second</p>");
  sql(
    `update blog.posts set content = '<p>third, from a phone</p>', edit_version = edit_version + 1 where id = '${id}'`,
  );
  await page.goForward();
  await expect(boxOf(page)).toBeEditable();
  await expect(boxOf(page)).toHaveText("third, from a phone");
  await expect(page.getByText("We found text")).toHaveCount(0);
  await boxOf(page).fill("fourth");
  await expect.poll(() => contentOf(id)).toBe("<p>fourth</p>");
  await expect(page.getByRole("main").getByRole("alert")).toHaveCount(0);
});

test("leaving while a picture is on its way: asks, waits, or finishes it", async ({ page }) => {
  const ann = addPerson();
  const id = addPost(ann, { status: "draft", content: "<p>words</p>" });
  await open(page, ann, "/me/drafts");
  await page
    .getByRole("link", { name: /Test post/ })
    .first()
    .click();
  await expect(boxOf(page)).toBeEditable();
  const picture = await hold(page, "**/posts/*/pictures");
  await choosePicture(page);
  await picture.asked;
  await page.getByRole("button", { name: "Preview" }).click();
  await expect(
    page.getByText("A picture is still on its way. Wait a moment, then look at the preview."),
  ).toBeVisible();
  await expect(page).toHaveURL(`/edit/${id}`);

  let asked = 0;
  page.once("dialog", (dialog) => {
    asked++;
    void dialog.dismiss();
  });
  await page.getByRole("link", { name: "miniblogs, home" }).click();
  await expect.poll(() => asked).toBe(1);
  await expect(page).toHaveURL(`/edit/${id}`);

  // The browser's Back button cannot be asked about, so the work goes on behind the next page.
  await page.goBack();
  await expect(page).toHaveURL("/me/drafts");
  picture.release();
  await expect.poll(() => contentOf(id)).toMatch(/<img src="\/pictures\//);
});

test("text of an old post is never offered as a new one", async ({ page }) => {
  const ann = addPerson();
  const id = addPost(ann, { status: "draft", imported: true });
  await open(page, ann, `/edit/${id}`);
  await page.route(SAVES, (route) => route.abort());
  await title(page).fill("Changed offline");
  await expect(unsaved(page)).toBeVisible();
  page.on("dialog", (dialog) => void dialog.accept());
  // The last try while the page closes goes past page.route().
  sql(`insert into blog.account_pauses (user_id, reason) values ('${ann.id}', 'test')`);
  await page.goto("/me");
  await page.waitForTimeout(1000);
  sql(`delete from blog.account_pauses where user_id = '${ann.id}'`);
  expect(await copiesIn(page, ann)).toBe(1);
  await page.goto("/write");
  await expect(boxOf(page)).toBeEditable();
  await expect(page.getByText("We found text")).toHaveCount(0);
  await page.goto(`/edit/${id}`);
  await expect(page.getByRole("region", { name: "We found text that was not saved" })).toContainText(
    "Changed offline",
  );
});

test("Delete does nothing after another account signed in, and says so", async ({ page, context }) => {
  const [ann, bob] = [addPerson(), addPerson()];
  const id = addPost(ann, {});
  await open(page, ann, `/posts/${id}`);
  await context.clearCookies();
  const second = await context.newPage();
  await open(second, bob, "/me");
  await page.evaluate((key) => localStorage.setItem(key, "{}"), `miniblogs:text:${ann.id}:${id}:page`);
  await page.getByRole("button", { name: "Delete" }).click();
  await page.getByRole("button", { name: "Delete for good" }).click();
  await expect(page.getByRole("alertdialog").getByRole("alert")).toContainText(
    "Another account is signed in now",
  );
  expect(postsOf(ann)).toBe(1);
  expect(await copiesIn(page, ann)).toBe(1);

  // Gone already, for the right account, is what was wanted.
  await context.clearCookies();
  await open(second, ann, "/me");
  sql(`delete from blog.posts where id = '${id}'`);
  await page.getByRole("button", { name: "Delete for good" }).click();
  await expect(page).toHaveURL("/me?news=deleted");
  expect(await copiesIn(page, ann)).toBe(0);
});

async function axeIn(browser: Browser, person: Person, path: string, work: (page: Page) => Promise<void>) {
  for (const colorScheme of ["light", "dark"] as const) {
    const context = await browser.newContext({ colorScheme, viewport: { width: 375, height: 800 } });
    const page = await context.newPage();
    await open(page, person, path);
    await work(page);
    // Text on drawn paper: axe sees the wrong background there (see pages.spec.ts).
    const { violations } = await new AxeBuilder({ page }).disableRules("color-contrast").analyze();
    expect(violations.map(({ id, nodes }) => `${id}: ${nodes[0].html}`)).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(
      0,
    );
    await context.close();
  }
}

test("notices, fields and boxes pass axe on a phone", async ({ browser }) => {
  const ann = addPerson();
  const id = addPost(ann, { content: "<p>words</p>" });
  await axeIn(browser, ann, `/edit/${id}`, async (page) => {
    await page.route(SAVES, (route) =>
      route.fulfill({
        json: {
          status: "newer",
          version: 9,
          draft: { title: "x", content: "", coverUrl: null, coverAlt: "", tags: [] },
        },
      }),
    );
    await boxOf(page).fill("mine");
    await expect(page.getByRole("alert")).toBeVisible();
    await page.getByRole("button", { name: "Link" }).click();
    await expect(page.getByLabel("Link address")).toBeVisible();
  });
  await axeIn(browser, ann, `/edit/${id}`, async (page) => {
    await page.getByRole("button", { name: "Delete post" }).click();
    await expect(page.getByRole("alertdialog")).toBeVisible();
  });
});
