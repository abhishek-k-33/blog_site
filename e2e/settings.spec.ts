import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import {
  addPerson,
  addPost,
  axeProblems,
  expectSignedIn,
  expectSignedOut,
  inNewBrowser,
  linkFor,
  mailsTo,
  newEmail,
  newUsername,
  SAMPLE_PASSWORD,
  signIn,
  sql,
  stack,
  stopAtGoogle,
} from "./helpers";

type Person = ReturnType<typeof addPerson>;
const HOME = "http://localhost:54420";
const NEW_PASSWORD = "another-long-password";

const DEVICES = [
  ["computer", 1440],
  ["phone", 375],
] as const;

async function open(page: Page, person: Person, path = "/settings", password = SAMPLE_PASSWORD) {
  await signIn(page, person.email, password, `/login?next=${encodeURIComponent(path)}`);
  await expect(page).toHaveURL(path);
}

const part = (page: Page, name: string) => page.getByRole("region", { name, exact: true });
const status = (page: Page, text: string | RegExp) =>
  expect(page.getByRole("status").filter({ hasText: text })).toBeVisible();
const problem = (page: Page, text: string | RegExp) =>
  expect(page.getByRole("alert").filter({ hasText: text })).toBeVisible();

/** Everything the browser knows about its login. */
const session = async (context: BrowserContext) =>
  (await context.cookies())
    .filter(({ name }) => /^session(\.\d)?$/.test(name))
    .sort((a, b) => a.name.localeCompare(b.name))
    .map(({ value }) => value)
    .join("");
async function tokenOf(page: Page): Promise<string> {
  const value = (await session(page.context())).replace("base64-", "");
  return JSON.parse(Buffer.from(value, "base64url").toString()).access_token;
}

const exists = (person: Person) => sql(`select count(*) from auth.users where id = '${person.id}'`) === "1";
const sessionsOf = (person: Person) =>
  Number(sql(`select count(*) from auth.sessions where user_id = '${person.id}'`));

/** Makes the login server, the data API or the storage fail, until mended. */
const breakIt = (what: { method: string; path: string; skip?: number; status?: number }) =>
  fetch(`${stack.gateway}/trouble`, { method: "POST", body: JSON.stringify(what) });
const mend = () => fetch(`${stack.gateway}/trouble`, { method: "POST" });
test.afterEach(async () => void (await mend()));

const DOT = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
  "base64",
);
/** Adds a picture with the rights of the person, like the editor does. Gives its name. */
async function addPicture(page: Page, post: string) {
  const name = `${post}/${randomUUID()}.png`;
  const answer = await fetch(`${stack.gateway}/storage/v1/object/post-pictures/${name}`, {
    method: "POST",
    headers: {
      authorization: `Bearer ${await tokenOf(page)}`,
      apikey: stack.keys.anon,
      "content-type": "image/png",
    },
    body: DOT,
  });
  expect(answer.status, await answer.text()).toBe(200);
  return name;
}
/** Asks the storage itself, so no copy on the way can answer. */
const pictureStatus = async (name: string) =>
  (await fetch(`${stack.gateway}/storage/v1/object/public/post-pictures/${name}`)).status;

const addComment = (post: string, author: Person, body: string, parent?: string) => {
  const id = randomUUID();
  sql(`insert into blog.comments (id, post_id, parent_id, author_id, body)
       values ('${id}', '${post}', ${parent ? `'${parent}'` : "null"}, '${author.id}', '${body}')`);
  return id;
};
/** A post from the first version of the site, linked to an account. */
const makeOld = (post: string) =>
  sql(`update blog.posts set legacy_author_name = 'Old Name', imported = true where id = '${post}'`);

const box = (page: Page) => page.getByRole("alertdialog", { name: "Delete your account?" });
const openBox = async (page: Page) => {
  await page.getByRole("button", { name: "Delete my account" }).click();
  await expect(box(page)).toBeVisible();
};
const deleteForGood = (page: Page) => box(page).getByRole("button", { name: "Delete for good" });

// ---- the page, profile and privacy ----------------------------------------------

test("signed out: sign in first, then settings", async ({ page }) => {
  const ann = addPerson();
  await page.goto("/settings");
  await expect(page).toHaveURL("/login?next=%2Fsettings");
  await page.getByLabel("Email").fill(ann.email);
  await page.getByLabel("Password").fill(SAMPLE_PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL("/settings");
});

for (const [device, width] of DEVICES) {
  test.describe(`on a ${device}`, () => {
    test.use({ viewport: { width, height: width === 375 ? 667 : 900 } });

    test("profile: found from your page, changed, and seen by others", async ({ page, browser }) => {
      const [ann, bob] = [addPerson("Ann"), addPerson("Bob")];
      await open(page, ann, "/me");
      await page.getByRole("link", { name: "Edit profile" }).click();
      await expect(page).toHaveURL("/settings");
      await expect(part(page, "Profile")).toContainText(
        `/profile/${ann.username}. A new username changes it`,
      );

      const save = page.getByRole("button", { name: "Save profile" });
      const username = page.getByLabel("Username");
      const about = page.getByLabel("About you");
      await username.fill(bob.username.toUpperCase());
      await about.fill("Line one\nLine <b>two</b>");
      await save.click();
      await expect(page.getByText(`Someone already has "${bob.username.toUpperCase()}"`)).toBeVisible();
      await expect(username).toBeFocused();
      await expect(about).toHaveValue("Line one\nLine <b>two</b>");
      await username.fill("admin");
      await save.click();
      await expect(page.getByText("That username is kept for the site.")).toBeVisible();
      await username.fill(ann.username);
      await about.fill("x".repeat(501));
      await save.click();
      await expect(page.getByText("Use at most 500 characters.")).toBeVisible();
      expect(sql(`select bio from blog.profile_details where id = '${ann.id}'`)).toBe("");

      const fresh = newUsername();
      await username.fill(fresh);
      await page.getByLabel("Name", { exact: true }).fill("Ann of the Moths");
      await about.fill("Line one\nLine <b>two</b>");
      await save.click();
      await status(page, `Saved. Your page is now at /profile/${fresh}.`);
      await inNewBrowser(browser, async (other) => {
        await other.goto(`/profile/${fresh}`);
        await expect(other.getByRole("heading", { name: "Ann of the Moths" })).toBeVisible();
        await expect(other.getByText("Line <b>two</b>")).toBeVisible();
        expect((await other.goto(`/profile/${ann.username}`))?.status()).toBe(404);
      });
    });

    test("the list jumps to each part", async ({ page }) => {
      await open(page, addPerson());
      for (const name of ["Your data", "Privacy", "Password and sign-in", "Profile"]) {
        await page.getByRole("navigation", { name: "Settings" }).getByRole("link", { name }).click();
        await expect(part(page, name).getByRole("heading", { name, exact: true })).toBeInViewport();
      }
    });

    test("a private profile, seen by a stranger", async ({ page, browser }) => {
      const [ann, bob] = [addPerson("Ann"), addPerson("Bob")];
      const post = addPost(ann, { name: "Moth news", content: "<p>Only for friends</p>" });
      const elsewhere = addPost(bob, { name: "Bobs post" });
      addComment(elsewhere, ann, "A comment by Ann");
      sql(`update blog.profile_details set bio = 'Likes lamps' where id = '${ann.id}'`);
      await open(page, ann);
      const tick = page.getByRole("checkbox", { name: "Make my profile private" });
      await expect(part(page, "Privacy")).toContainText("Your email is never shown to anyone on the site.");

      const look = (hidden: boolean) =>
        inNewBrowser(browser, async (other) => {
          await other.goto(`/profile/${ann.username}`);
          await expect(other.getByRole("heading", { name: "Ann", exact: true })).toBeVisible();
          await expect(other.getByText("Likes lamps")).toHaveCount(hidden ? 0 : 1);
          await expect(other.getByText("Moth news")).toHaveCount(hidden ? 0 : 1);
          expect((await other.goto(`/posts/${post}`))?.status()).toBe(hidden ? 404 : 200);
          await other.goto(`/posts/${elsewhere}`);
          await expect(other.getByText("A comment by Ann")).toBeVisible();
        });
      await look(false);
      await tick.check();
      await status(page, "Your profile is private now.");
      await look(true);
      await page.reload();
      await expect(tick).toBeChecked();

      // A failure: the tick goes back to what is true.
      await breakIt({ method: "PATCH", path: "/rest/v1/profiles" });
      await tick.click();
      await problem(page, "Did not work. Try again in a minute. Nothing was changed.");
      await expect(tick).toBeChecked();
      await mend();
      await tick.uncheck();
      await status(page, "Everyone can see your profile now.");
      await page.reload();
      await expect(tick).not.toBeChecked();
      await look(false);
    });

    // ---- email and password -------------------------------------------------------

    test("a new email address needs both links, and each step says what is true", async ({ page }) => {
      const ann = addPerson();
      const fresh = newEmail();
      await open(page, ann);
      await page.getByRole("button", { name: "Change email" }).click();
      await page.getByLabel("New email").fill(fresh);
      await page.getByLabel("Your password now").fill(SAMPLE_PASSWORD);
      await page.getByRole("button", { name: "Send the links" }).click();
      await status(page, `your address stays ${ann.email}`);
      const row = part(page, "Password and sign-in").getByRole("listitem").first();

      await page.goto(await linkFor(fresh));
      await expect(page).toHaveURL("/settings?news=email-half#top");
      await status(page, "There is one more");
      await expect(row).toContainText(ann.email);
      await page.goto(await linkFor(ann.email));
      await expect(page).toHaveURL("/settings?news=email#top");
      await status(page, `Your email address is ${fresh} now.`);
      await expect(row).toContainText(fresh);

      await page.context().clearCookies();
      await signIn(page, ann.email, SAMPLE_PASSWORD);
      await expect(page.getByRole("main").getByRole("alert")).toBeVisible();
      await signIn(page, fresh, SAMPLE_PASSWORD);
      await expectSignedIn(page);
    });

    test("a new password signs out every other browser, and not this one", async ({ page, browser }) => {
      const ann = addPerson();
      await inNewBrowser(browser, async (other) => {
        await open(other, ann);
        await open(page, ann);
        await page.getByRole("button", { name: "Change password" }).click();
        await page.getByLabel("Your password now").fill(SAMPLE_PASSWORD);
        await page.getByLabel("New password").fill(NEW_PASSWORD);
        await page.getByRole("button", { name: "Save password" }).click();
        await status(page, "Your new password is saved. You are signed out everywhere else.");
        expect(sessionsOf(ann)).toBe(1);
        await page.reload();
        await expect(page).toHaveURL("/settings");
        // Its token lives a little longer, but the login server does not know it any more.
        await other.goto("/settings");
        await expect(other).toHaveURL("/login?next=%2Fsettings");
        await signIn(other, ann.email, SAMPLE_PASSWORD);
        await expect(other).toHaveURL(/login/);
        await other.context().clearCookies();
        await signIn(other, ann.email, NEW_PASSWORD);
        await expect(other).toHaveURL("/");
      });
    });

    // ---- your data ------------------------------------------------------------------

    test("the file has everything of yours, and nothing private of others", async ({ page }) => {
      const [ann, bob] = [addPerson("Ann"), addPerson("Bob")];
      const post = addPost(ann, { name: "Public one", content: "<p>public text</p>" });
      addPost(ann, { name: "A draft", content: "<p>draft text</p>", status: "draft" });
      const bobs = addPost(bob, { name: "Bobs own", content: "<p>text by bob</p>" });
      addPost(bob, { name: "Bobs draft", status: "draft" });
      sql(`insert into blog.post_edits (post_id, title, content, cover_alt, tags)
             values ('${post}', 'Waiting title', '<p>waiting</p>', '', '{Moths}');
           select blog_private.add_post_tags('${post}', '{Lamps}');
           insert into blog.claps (post_id, user_id, count) values ('${bobs}', '${ann.id}', 7), ('${post}', '${bob.id}', 3);
           insert into blog.bookmarks (post_id, user_id) values ('${bobs}', '${ann.id}');
           insert into blog.follows (follower_id, following_id) values ('${ann.id}', '${bob.id}');
           update blog.profile_details set bio = 'About Ann' where id = '${ann.id}';
           -- More than the server gives in one answer.
           insert into blog.comments (post_id, author_id, body)
             select '${post}', '${ann.id}', 'Comment ' || n from generate_series(1, 1203) n;`);
      addComment(post, bob, "bob was here");
      await open(page, ann);
      const picture = await addPicture(page, post);

      const [answer, download] = await Promise.all([
        page.waitForResponse("**/settings/data"),
        page.waitForEvent("download"),
        page.getByRole("button", { name: "Download my data" }).click(),
      ]);
      await status(page, "The file is in your downloads.");
      expect(answer.headers()["cache-control"]).toContain("no-store");
      expect(answer.headers()["content-disposition"]).toMatch(/^attachment; filename="miniblogs-/);
      expect(download.suggestedFilename()).toMatch(
        new RegExp(`^miniblogs-${ann.username}-[0-9-]{10}\\.json$`),
      );
      const text = readFileSync(await download.path(), "utf8");
      const data = JSON.parse(text);
      expect(data.account).toMatchObject({ id: ann.id, email: ann.email, sign_in_with: ["password"] });
      expect(data.profile).toMatchObject({ username: ann.username, display_name: "Ann", bio: "About Ann" });
      expect(data.posts.map((p: { title: string }) => p.title).sort()).toEqual(["A draft", "Public one"]);
      const own = data.posts.find((p: { id: string }) => p.id === post);
      expect(own).toMatchObject({ content: "<p>public text</p>", status: "published", tags: ["Lamps"] });
      expect(own.unpublished_changes).toMatchObject({ title: "Waiting title", tags: ["Moths"] });
      expect(new Set(data.comments.map((c: { id: string }) => c.id)).size).toBe(1203);
      expect(data.claps).toEqual([expect.objectContaining({ post_id: bobs, count: 7 })]);
      expect(data.saved_posts).toEqual([expect.objectContaining({ post_id: bobs })]);
      expect(data.following).toEqual([expect.objectContaining({ username: bob.username })]);
      expect(data.pictures).toEqual([`${HOME}/pictures/${picture}`]);
      expect(data.about.not_in_this_file.length).toBeGreaterThan(0);
      for (const word of [bob.email, "text by bob", "Bobs draft", "bob was here", "eyJ", "encrypted"]) {
        expect(text.includes(word), word).toBe(false);
      }
      sql(`delete from blog.comments where author_id = '${ann.id}'`);
    });

    // ---- deleting ---------------------------------------------------------------------

    test("deleting: a true warning, the right password, and then everything is gone but old posts", async ({
      page,
      browser,
    }) => {
      const [ann, bob] = [addPerson("Ann"), addPerson("Bob")];
      const post = addPost(ann, { name: "Mine" });
      addPost(ann, { name: "Draft", status: "draft" });
      const old = addPost(ann, { name: "From the first site" });
      const deleted = addPost(ann, { name: "Deleted before" });
      const bobs = addPost(bob, { name: "Bobs own" });
      const parent = addComment(bobs, ann, "A question by Ann");
      const reply = addComment(bobs, bob, "An answer by Bob", parent);
      addComment(post, bob, "Bob under a post of Ann");
      await open(page, ann);
      const token = await tokenOf(page);
      const gone = [await addPicture(page, post), await addPicture(page, deleted)];
      const inOldFolder = await addPicture(page, old);
      const shownByOld = await addPicture(page, post);
      sql(`delete from blog.posts where id = '${deleted}';
           update blog.posts set content = '<p><img src="/pictures/${shownByOld}" alt=""></p>' where id = '${old}';`);
      makeOld(old);

      const button = page.getByRole("button", { name: "Delete my account" });
      await openBox(page);
      const safe = box(page).getByRole("button", { name: "Keep my account" });
      await expect(safe).toBeFocused();
      await expect(box(page).getByRole("heading")).toBeInViewport();
      expect(await box(page).getByRole("listitem").allTextContents()).toEqual([
        "1 post and 1 draft, with 1 comment by other people",
        "1 comment you wrote",
        "2 pictures",
      ]);
      await expect(box(page)).toContainText(
        "1 old post stays, with its pictures. It came from the first version of this site",
      );
      await expect(box(page)).toContainText("1 reply that somebody else wrote to a comment of yours stays");
      await page.keyboard.press("Escape");
      await expect(box(page)).toHaveCount(0);
      await expect(button).toBeFocused();

      await openBox(page);
      const password = box(page).getByLabel("Your password");
      const before = [await session(page.context()), sessionsOf(ann)];
      await deleteForGood(page).click();
      await expect(box(page).getByRole("alert")).toHaveText("Write your password.");
      await password.fill("not-the-password");
      await deleteForGood(page).click();
      await expect(box(page).getByRole("alert")).toHaveText("This is not your password.");
      await expect(password).toBeFocused();
      expect(exists(ann)).toBe(true);
      expect([await session(page.context()), sessionsOf(ann)]).toEqual(before);
      for (const name of gone) expect(await pictureStatus(name)).toBe(200);

      await password.fill(SAMPLE_PASSWORD);
      await deleteForGood(page).click();
      await expect(page).toHaveURL("/?news=account-deleted");
      await status(page, /deleted/);
      await expectSignedOut(page);
      expect(await session(page.context())).toBe("");

      const left = (table: string, column: string) =>
        sql(`select count(*) from ${table} where ${column}::text = '${ann.id}'`);
      for (const [table, column] of [
        ["auth.users", "id"],
        ["auth.identities", "user_id"],
        ["auth.sessions", "user_id"],
        ["blog.profiles", "id"],
        ["blog.profile_details", "id"],
        ["blog.posts", "owner_id"],
        ["blog.comments", "author_id"],
      ]) {
        expect(left(table, column), table).toBe("0");
      }
      for (const name of gone) expect(await pictureStatus(name), name).not.toBe(200);
      for (const name of [inOldFolder, shownByOld]) expect(await pictureStatus(name), name).toBe(200);
      expect(sql(`select owner_id is null, legacy_author_name from blog.posts where id = '${old}'`)).toBe(
        "t|Old Name",
      );
      expect(sql(`select body, parent_id is null from blog.comments where id = '${reply}'`)).toBe(
        "An answer by Bob|t",
      );
      await inNewBrowser(browser, async (other) => {
        await other.goto(`/posts/${old}`);
        await expect(other.getByText("Old Name").first()).toBeVisible();
        expect((await other.goto(`/posts/${post}`))?.status()).toBe(404);
        expect((await other.goto(`/profile/${ann.username}`))?.status()).toBe(404);
        await signIn(other, ann.email, SAMPLE_PASSWORD);
        await expect(other.getByRole("main").getByRole("alert")).toBeVisible();
      });

      // The token itself is still in date. It must not be able to write anything.
      const ask = (path: string, body: object, type = "application/json") =>
        fetch(`${stack.gateway}${path}`, {
          method: "POST",
          headers: {
            authorization: `Bearer ${token}`,
            apikey: stack.keys.anon,
            "content-type": type,
            "content-profile": "blog",
          },
          body: type === "image/png" ? new Uint8Array(DOT) : JSON.stringify(body),
        });
      const writes = [
        await ask("/rest/v1/posts", { title: "Ghost", content: "<p>x</p>" }),
        await ask("/rest/v1/comments", { post_id: bobs, body: "Ghost" }),
        await ask("/rest/v1/bookmarks", { post_id: bobs }),
        await ask("/rest/v1/follows", { following_id: bob.id }),
        await ask("/rest/v1/reports", { post_id: bobs, reason: "spam" }),
        await ask("/rest/v1/rpc/ensure_my_profile", {}),
        await ask("/rest/v1/rpc/save_profile", { p_username: "ghost99", p_display_name: "G", p_bio: "" }),
        await ask(`/storage/v1/object/post-pictures/${old}/${randomUUID()}.png`, {}, "image/png"),
        await ask(`/storage/v1/object/post-pictures/${post}/${randomUUID()}.png`, {}, "image/png"),
      ];
      expect(writes.map(({ ok }) => ok)).toEqual(writes.map(() => false));
      expect(sql(`select count(*) from blog.profiles where id = '${ann.id}'`)).toBe("0");
      expect(sql(`select count(*) from storage.objects where owner_id = '${ann.id}'`)).toBe("2");
    });

    test("open forms and the delete box pass axe", async ({ browser }) => {
      const ann = addPerson();
      const old = addPost(ann, {});
      makeOld(old);
      for (const colorScheme of ["light", "dark"] as const) {
        const context = await browser.newContext({ colorScheme, viewport: { width, height: 667 } });
        const page = await context.newPage();
        const check = async (what: string) =>
          expect(await axeProblems(page), `${what}, ${colorScheme}`).toEqual([]);
        await open(page, ann);
        await page.getByRole("button", { name: "Change email" }).click();
        await page.getByRole("button", { name: "Send the links" }).click();
        await expect(page.getByText("Write an email address")).toBeVisible();
        await page.getByRole("button", { name: "Change password" }).click();
        await check("forms");
        await openBox(page);
        await deleteForGood(page).click();
        await expect(box(page).getByRole("alert")).toBeVisible();
        await check("box");
        await context.close();
      }
    });
  });
}

test("the keyboard reaches everything in order, with a visible focus ring", async ({ page }) => {
  await open(page, addPerson());
  await page.getByRole("navigation", { name: "Settings" }).getByRole("link", { name: "Your data" }).focus();
  for (const name of [
    "Name",
    "Username",
    "About you",
    "Save profile",
    /^Make my profile private/,
    "Change email",
    "Change password",
    "Download my data",
    "Delete my account",
  ]) {
    await page.keyboard.press("Tab");
    const focused = page.locator(":focus");
    await expect(focused).toHaveAccessibleName(name);
    expect(await focused.evaluate((el) => getComputedStyle(el).outlineWidth), String(name)).toBe("3px");
  }
  await page.keyboard.press("Enter");
  await expect(box(page).getByRole("button", { name: "Keep my account" })).toBeFocused();
  for (const name of ["Delete for good", "Forgot it?", "Your password", "Keep my account"]) {
    await page.keyboard.press("Tab");
    // The browser's own bar can come in between, at the end of the box.
    if ((await page.locator(":focus").count()) === 0) await page.keyboard.press("Tab");
    await expect(page.locator(":focus")).toHaveAccessibleName(name);
  }
  await page.keyboard.press("Enter");
  await expect(box(page)).toHaveCount(0);
});

/** The next answers to form presses get lost. The first `arrive` presses still reach the server. */
async function loseAnswers(page: Page, arrive: number, count = Infinity) {
  let seen = 0;
  await page.route("**/settings", async (route) => {
    if (route.request().method() !== "POST" || ++seen > count) return route.fallback();
    if (seen <= arrive) await route.fetch();
    await route.abort();
  });
}

test("the privacy switch never promises more than what is saved", async ({ page }) => {
  const ann = addPerson();
  const isPrivate = () => sql(`select is_private from blog.profiles where id = '${ann.id}'`);
  const tick = page.getByRole("checkbox", { name: "Make my profile private" });
  await open(page, ann);

  // It never arrived: still public, and the page says so.
  await loseAnswers(page, 0, 1);
  await tick.click();
  await problem(page, "We got no answer, so we looked again: your profile is public.");
  await expect(tick).not.toBeChecked();
  expect(isPrivate()).toBe("f");

  // It arrived, and only the answer was lost.
  await page.unrouteAll();
  await loseAnswers(page, 1, 1);
  await tick.click();
  await problem(page, "We got no answer, so we looked again: your profile is private.");
  await expect(tick).toBeChecked();
  expect(isPrivate()).toBe("t");

  // No way to find out: no promise.
  await page.unrouteAll();
  await loseAnswers(page, 0);
  await tick.click();
  await problem(page, "we do not know if this was saved");
  await expect(tick).not.toBeChecked();
  await page.unrouteAll();
  await page.reload();
  await expect(tick).toBeChecked();
});

test("a form whose answer gets lost says so, and keeps the text", async ({ page }) => {
  const ann = addPerson();
  await open(page, ann);
  await page.getByLabel("About you").fill("A long story");
  await loseAnswers(page, 1, 1);
  await page.getByRole("button", { name: "Save profile" }).click();
  await problem(page, "We got no answer, so we do not know if this was saved.");
  await expect(page.getByLabel("About you")).toHaveValue("A long story");
  await page.getByRole("button", { name: "Save profile" }).click();
  await status(page, "Saved.");

  await page.unrouteAll();
  await loseAnswers(page, 1, 1);
  await page.getByRole("button", { name: "Change password" }).click();
  const change = async () => {
    await page.getByLabel("Your password now").fill(SAMPLE_PASSWORD);
    await page.getByLabel("New password").fill(NEW_PASSWORD);
    await page.getByRole("button", { name: "Save password" }).click();
  };
  await change();
  await problem(page, "we do not know if your new password is saved");
  await change();
  await expect(page.getByText("This is not your current password.")).toBeVisible();
});

// ---- email and password: what can go wrong -----------------------------------------

test("a wrong password changes nothing: no email, no new session, the same cookies", async ({ page }) => {
  const ann = addPerson();
  const fresh = newEmail();
  await open(page, ann);
  const before = [await session(page.context()), sessionsOf(ann)];
  await page.getByRole("button", { name: "Change email" }).click();
  await page.getByLabel("New email").fill(fresh);
  await page.getByLabel("Your password now").fill("not-the-password");
  await page.getByRole("button", { name: "Send the links" }).click();
  await expect(page.getByText("This is not your current password.")).toBeVisible();
  await expect(page.getByLabel("New email")).toHaveValue(fresh);
  await expect(page.getByLabel("Your password now")).toBeFocused();
  await page.getByRole("button", { name: "Cancel" }).click();
  await expect(page.getByRole("button", { name: "Change email" })).toBeFocused();

  await page.getByRole("button", { name: "Change password" }).click();
  const change = async (now: string, next: string) => {
    await page.getByLabel("Your password now").fill(now);
    await page.getByLabel("New password").fill(next);
    await page.getByRole("button", { name: "Save password" }).click();
  };
  await change("not-the-password", NEW_PASSWORD);
  await expect(page.getByText("This is not your current password.")).toBeVisible();
  expect([await session(page.context()), sessionsOf(ann)]).toEqual(before);

  // Going around the site with the login alone does not work either (supabase/README.md, step 9).
  const direct = await fetch(`${stack.gateway}/auth/v1/user`, {
    method: "PUT",
    headers: {
      authorization: `Bearer ${await tokenOf(page)}`,
      apikey: stack.keys.anon,
      "content-type": "application/json",
    },
    body: JSON.stringify({ password: NEW_PASSWORD }),
  });
  expect([direct.status, (await direct.json()).error_code]).toEqual([400, "current_password_required"]);

  // The right password, but no change: the session made for the check is gone again too.
  await change(SAMPLE_PASSWORD, SAMPLE_PASSWORD);
  await expect(page.getByText("That is your old password.")).toBeVisible();
  expect([await session(page.context()), sessionsOf(ann)]).toEqual(before);

  await breakIt({ method: "POST", path: "/auth/v1/token", status: 429 });
  await change(SAMPLE_PASSWORD, NEW_PASSWORD);
  await problem(page, "Too many tries. Wait a few minutes, then try again.");
  await breakIt({ method: "POST", path: "/auth/v1/token" });
  await change(SAMPLE_PASSWORD, NEW_PASSWORD);
  await problem(page, "We could not reach the sign-in service.");
  await mend();
  await page.context().clearCookies();
  expect((await mailsTo(fresh)).length + (await mailsTo(ann.email)).length).toBe(0);
  await signIn(page, ann.email, SAMPLE_PASSWORD, "/login");
  await expectSignedIn(page);
});

async function askForEmail(page: Page, address: string) {
  await page.getByRole("button", { name: "Change email" }).click();
  await page.getByLabel("New email").fill(address);
  await page.getByLabel("Your password now").fill(SAMPLE_PASSWORD);
  await page.getByRole("button", { name: "Send the links" }).click();
}

test("an address that has an account gets the same answer as a free one", async ({ browser }) => {
  const [ann, eve, bob] = [addPerson(), addPerson(), addPerson()];
  const free = newEmail();
  const seen: unknown[] = [];
  for (const [person, address] of [
    [ann, free],
    [eve, bob.email],
  ] as const) {
    await inNewBrowser(browser, async (page, context) => {
      const words = async () =>
        (await page.getByRole("main").innerText())
          .replaceAll(address, "NEW")
          .replaceAll(person.email, "OLD")
          .replaceAll(person.username, "NAME");
      await open(page, person);
      const answer = page.waitForResponse((response) => response.request().method() === "POST");
      await askForEmail(page, address);
      await status(page, "links are on their way");
      // Names, lengths and settings. The values are random, or hold the time.
      const headers = await (await answer).headersArray();
      const sent = headers
        .filter(({ name }) => name.toLowerCase() === "set-cookie")
        .flatMap(({ value }) => value.split("\n"))
        .map((line) => {
          const [, name, value, rest] = /^([^=]+)=([^;]*)(.*)$/.exec(line)!;
          const settings = rest.replace(/expires=[^;]+/i, "expires");
          return `${name.replace(/[0-9a-f]{32}/, "ID")} ${value.length}${settings}`;
        });
      expect(sent.filter((line) => /^session(\.\d)? /.test(line))).toEqual([]);
      expect(sent.length).toBeGreaterThan(1);
      const cookies = (await context.cookies())
        .map(({ name, value }) => `${name.replace(/[0-9a-f]{32}/, "ID")} ${value.length}`)
        .sort();
      const now = await words();
      // Nor on a later visit, also not when the address bar claims a step was done.
      await page.goto("/settings?news=email-half");
      seen.push({
        sent,
        cookies: cookies.filter((line) => !line.startsWith("session") || line.includes("verifier")),
        now,
        later: await words(),
      });
    });
  }
  expect(seen[1]).toEqual(seen[0]);
  expect(await mailsTo(bob.email)).toEqual([]);
  expect(await mailsTo(free)).toHaveLength(1);
});

test("the last link in another browser, or late, or twice: the address is changed, and we say so", async ({
  page,
  browser,
}) => {
  const [ann, bob] = [addPerson(), addPerson()];
  const [annNew, bobNew] = [newEmail(), newEmail()];
  await open(page, ann);
  await askForEmail(page, annNew);
  await status(page, "links are on their way");
  await askAgain(page);
  await inNewBrowser(browser, async (other) => {
    await other.goto(await linkFor(ann.email));
    await expect(other).toHaveURL("/login?news=email-half#top");
    await status(other, "There is one more");
    await other.goto(await linkFor(annNew));
    await expect(other).toHaveURL("/login?problem=other-browser#top");
    await expect(other.getByRole("main").getByRole("alert")).toContainText("that worked: sign in now");
    await signIn(other, annNew, SAMPLE_PASSWORD);
    await expectSignedIn(other);
  });

  await page.context().clearCookies();
  await open(page, bob);
  await askForEmail(page, bobNew);
  await status(page, "links are on their way");
  await page.goto(await linkFor(bob.email));
  await expect(page).toHaveURL(/email-half/);
  sql(`update auth.flow_state set created_at = now() - interval '10 minutes' where user_id = '${bob.id}'`);
  const last = await linkFor(bobNew);
  await page.goto(last);
  await expect(page).toHaveURL("/settings?news=email#top");
  await status(page, `Your email address is ${bobNew} now.`);
  await page.goto(last);
  await expect(page).toHaveURL(/\/settings\?problem=expired/);
});

/** A second try right after the first one waits. */
async function askAgain(page: Page) {
  await page.getByLabel("Your password now").fill(SAMPLE_PASSWORD);
  await page.getByLabel("New email").fill(newEmail());
  await page.getByRole("button", { name: "Send the links" }).click();
  await problem(page, "You asked less than a minute ago.");
}

// ---- the file: what can go wrong ------------------------------------------------------

test("a file that cannot be complete is not made, and the address is for this page only", async ({
  page,
}) => {
  const ann = addPerson();
  const post = addPost(ann, {});
  addComment(post, ann, "One");
  await open(page, ann);
  let downloads = 0;
  page.on("download", () => downloads++);
  const button = page.getByRole("button", { name: "Download my data" });
  // Each kind of thing, and also a second page of a list.
  for (const path of ["profiles", "posts", "comments", "claps", "bookmarks", "follows"]) {
    await breakIt({ method: "GET", path: `/rest/v1/${path}\\?.*order=`, skip: path === "comments" ? 1 : 0 });
    if (path === "profiles") await breakIt({ method: "GET", path: "/rest/v1/profiles\\?.*is_private" });
    await button.click();
    await problem(page, "We could not read all of your data, so there is no file.");
    await mend();
  }
  await breakIt({ method: "POST", path: "/rest/v1/rpc/my_pictures" });
  await button.click();
  await problem(page, "We could not read all of your data, so there is no file.");
  await mend();
  expect(downloads).toBe(0);

  const ask = (user: string, headers: Record<string, string>) =>
    page.request.post("/settings/data", { headers, multipart: { user } });
  expect((await ask(ann.id, { origin: "https://evil.example" })).status()).toBe(403);
  expect((await ask(randomUUID(), { origin: HOME })).status()).toBe(409);
  expect((await ask(ann.id, { origin: HOME })).status()).toBe(200);
  expect((await page.request.get("/settings/data")).status()).toBe(405);
  await page.context().clearCookies();
  await button.click();
  await problem(page, "You are signed out.");
  expect(downloads).toBe(0);
});

test("posts that are too big to read ten at a time are read one by one", async ({ page }) => {
  const ann = addPerson();
  const posts = Array.from({ length: 13 }, (_, i) => addPost(ann, { name: `Big ${i}` }));
  await open(page, ann);
  await breakIt({ method: "GET", path: "/rest/v1/posts\\?.*limit=10(&|$)" });
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download my data" }).click();
  const data = JSON.parse(readFileSync(await (await download).path(), "utf8"));
  expect(data.posts.map(({ id }: { id: string }) => id)).toEqual(posts.sort());
});

test.describe("without JavaScript", () => {
  test.use({ javaScriptEnabled: false });
  test("saving the profile and getting the file still work", async ({ page }) => {
    const ann = addPerson();
    await open(page, ann);
    await page.getByLabel("About you").fill("No scripts here");
    await page.getByRole("button", { name: "Save profile" }).click();
    await status(page, "Saved.");
    const download = page.waitForEvent("download");
    await page.getByRole("button", { name: "Download my data" }).click();
    expect(JSON.parse(readFileSync(await (await download).path(), "utf8")).profile.bio).toBe(
      "No scripts here",
    );
  });
});

// ---- deleting: what can go wrong -------------------------------------------------------

test("the storage fails, then the login server: it says how far it came, and a new try finishes", async ({
  page,
}) => {
  const ann = addPerson();
  const post = addPost(ann, {});
  await open(page, ann);
  const picture = await addPicture(page, post);
  await openBox(page);
  await box(page).getByLabel("Your password").fill(SAMPLE_PASSWORD);

  await breakIt({ method: "DELETE", path: "/storage/v1/" });
  await deleteForGood(page).click();
  await expect(box(page).getByRole("alert")).toContainText("We could not finish.");
  expect(exists(ann)).toBe(true);
  expect(await pictureStatus(picture)).toBe(200);

  await breakIt({ method: "DELETE", path: "/auth/v1/admin/users" });
  await deleteForGood(page).click();
  await expect(box(page).getByRole("alert")).toContainText("some of your pictures may be gone");
  expect(await pictureStatus(picture)).not.toBe(200);
  expect(exists(ann)).toBe(true);
  expect(sql(`select count(*) from blog.posts where owner_id = '${ann.id}'`)).toBe("1");

  await breakIt({ method: "DELETE", path: "/auth/v1/admin/users" });
  await deleteForGood(page).click();
  await expect(box(page).getByRole("alert")).toHaveText(
    "That did not work. Nothing was deleted. Try again in a minute.",
  );
  await mend();
  await deleteForGood(page).click();
  await expect(page).toHaveURL("/?news=account-deleted");
  expect(exists(ann)).toBe(false);
});

test("when the numbers cannot be read, the box does not open", async ({ page }) => {
  const ann = addPerson();
  await open(page, ann);
  await breakIt({ method: "POST", path: "account_summary" });
  await page.getByRole("button", { name: "Delete my account" }).click();
  await problem(page, "We could not look up what would be deleted, so nothing was deleted.");
  await expect(box(page)).toHaveCount(0);
});

test("pressed in two tabs at once: one account gone, no error", async ({ page, context }) => {
  const ann = addPerson();
  addPost(ann, {});
  await open(page, ann);
  const second = await context.newPage();
  await second.goto("/settings");
  for (const tab of [page, second]) {
    await openBox(tab);
    await box(tab).getByLabel("Your password").fill(SAMPLE_PASSWORD);
  }
  await Promise.all([deleteForGood(page).click(), deleteForGood(second).click()]);
  // Whoever comes last is told either that it is done, or that nobody is signed in any more.
  for (const tab of [page, second]) {
    await expect(
      tab
        .getByRole("status")
        .filter({ hasText: /deleted/ })
        .or(tab.getByRole("alert").filter({ hasText: "You are signed out." })),
    ).toBeVisible();
  }
  expect(exists(ann)).toBe(false);
});

test("a browser that was signed out from elsewhere cannot delete, whatever its token says", async ({
  page,
}) => {
  for (const password of ["not-the-password", SAMPLE_PASSWORD]) {
    const ann = addPerson();
    await page.context().clearCookies();
    await open(page, ann);
    await openBox(page);
    await box(page).getByLabel("Your password").fill(password);
    sql(`delete from auth.sessions where user_id = '${ann.id}'`);
    await deleteForGood(page).click();
    // The dead login is taken out of the browser, so the page asks to sign in.
    await expect(page).toHaveURL("/login?next=%2Fsettings");
    expect(exists(ann)).toBe(true);
  }
});

test("paused: the file and deleting work, changing the profile does not", async ({ page }) => {
  const ann = addPerson();
  const post = addPost(ann, {});
  await open(page, ann);
  const picture = await addPicture(page, post);
  sql(`insert into blog.account_pauses (user_id, reason) values ('${ann.id}', 'Too loud')`);
  await page.getByRole("button", { name: "Save profile" }).click();
  await problem(page, "Your account is paused");
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download my data" }).click();
  expect(JSON.parse(readFileSync(await (await download).path(), "utf8")).profile.pause.reason).toBe(
    "Too loud",
  );
  await openBox(page);
  await box(page).getByLabel("Your password").fill(SAMPLE_PASSWORD);
  await deleteForGood(page).click();
  await expect(page).toHaveURL("/?news=account-deleted");
  expect(exists(ann)).toBe(false);
  expect(await pictureStatus(picture)).not.toBe(200);
});

test("the admin account cannot be deleted here, also when the box was open already", async ({ page }) => {
  const ann = addPerson();
  await open(page, ann);
  await openBox(page);
  await box(page).getByLabel("Your password").fill(SAMPLE_PASSWORD);
  const before = sql("select user_id from blog.admins");
  sql(`delete from blog.admins; insert into blog.admins (user_id) values ('${ann.id}')`);
  try {
    await deleteForGood(page).click();
    await expect(box(page).getByRole("alert")).toContainText("This is the account of the site's admin");
    await page.reload();
    await page.getByRole("button", { name: "Delete my account" }).click();
    await problem(page, "This is the account of the site's admin");
    await expect(box(page)).toHaveCount(0);
    expect(exists(ann)).toBe(true);
  } finally {
    sql(`delete from blog.admins; ${before ? `insert into blog.admins (user_id) values ('${before}')` : ""}`);
  }
});

// ---- people who sign in with Google -------------------------------------------------------

/** An account that has only Google, and no password. */
function addGooglePerson(name = "Goose") {
  const person = addPerson(name);
  sql(`update auth.users set encrypted_password = null,
         raw_app_meta_data = '{"provider":"google","providers":["google"]}' where id = '${person.id}';
       update auth.identities set provider = 'google', provider_id = 'google-${person.id}',
         identity_data = '{"sub":"google-${person.id}","email":"${person.email}","email_verified":true,
           "full_name":"Goose at Google","picture":"https://pictures.example/goose"}'
       where user_id = '${person.id}'`);
  return person;
}

type Trip = Awaited<ReturnType<typeof stopAtGoogle>>;
/**
 * The way back. Only Google's own part is left out: the login server gets the person from
 * this SQL instead of from Google. The code, the exchange and the new session are real.
 */
async function comeBackAs(page: Page, trip: Trip, person: Person) {
  const state = (await trip.arrived()).google.searchParams.get("state");
  const code = sql(`update auth.flow_state set user_id = '${person.id}', auth_code_issued_at = now()
                    where id = '${state}' returning auth_code`);
  expect(code).not.toBe("");
  await page.goto(`/auth/callback?code=${code}`);
}
async function signInWithGoogle(page: Page, person: Person) {
  const trip = await stopAtGoogle(page);
  await page.goto("/login?next=%2Fsettings");
  await page.getByRole("button", { name: "Continue with Google" }).click();
  await comeBackAs(page, trip, person);
  await expect(page).toHaveURL("/settings");
  return trip;
}
/** As if the person signed in an hour ago: the login server makes a new token that says so. */
async function anHourLater(page: Page, person: Person) {
  sql(`update auth.mfa_amr_claims set created_at = now() - interval '1 hour', updated_at = now() - interval '1 hour'
       where session_id in (select id from auth.sessions where user_id = '${person.id}')`);
  const context = page.context();
  const old = JSON.parse(
    Buffer.from((await session(context)).replace("base64-", ""), "base64url").toString(),
  );
  await context.clearCookies({ name: /^session/ });
  const text = `base64-${Buffer.from(JSON.stringify({ ...old, expires_at: 1000 })).toString("base64url")}`;
  const parts = text.match(/.{1,3000}/g)!;
  await context.addCookies(
    parts.map((value, i) => ({ name: parts.length === 1 ? "session" : `session.${i}`, value, url: HOME })),
  );
  await page.goto("/settings");
  await expect(page).toHaveURL("/settings");
}
const toGoogle = (page: Page) => box(page).getByRole("button", { name: "Continue with Google" });

test("only Google: no password to change, and deleting asks Google again first", async ({ page }) => {
  const goose = addGooglePerson();
  const post = addPost(goose, {});
  const trip = await signInWithGoogle(page, goose);
  await anHourLater(page, goose);
  const signInPart = part(page, "Password and sign-in");
  await expect(signInPart).toContainText(`Connected as ${goose.email}`);
  await expect(signInPart).toContainText("You sign in with Google, so there is no password here");
  await expect(signInPart.getByRole("button")).toHaveCount(0);

  await openBox(page);
  await expect(box(page).getByLabel("Your password")).toHaveCount(0);
  await expect(deleteForGood(page)).toHaveCount(0);
  await expect(box(page)).toContainText("That does not delete anything yet.");
  await toGoogle(page).click();
  const { google } = await trip.arrived();
  expect(google.searchParams.get("prompt")).toBe("select_account");
  expect(google.searchParams.get("login_hint")).toBe(goose.email);
  await comeBackAs(page, trip, goose);

  // Back again: the box is open, and nothing is deleted until the button is pressed.
  await expect(page).toHaveURL("/settings?confirm=delete#your-data");
  await expect(box(page).getByRole("button", { name: "Keep my account" })).toBeFocused();
  expect(exists(goose)).toBe(true);
  expect(sql(`select count(*) from blog.posts where id = '${post}'`)).toBe("1");
  await deleteForGood(page).click();
  await expect(page).toHaveURL("/?news=account-deleted");
  expect(exists(goose)).toBe(false);
});

test("the way back from Google with nobody, or with somebody else, deletes nothing", async ({ page }) => {
  const [goose, duck] = [addGooglePerson("Goose"), addGooglePerson("Duck")];
  addPost(duck, {});
  const trip = await signInWithGoogle(page, goose);
  await anHourLater(page, goose);

  await openBox(page);
  await toGoogle(page).click();
  await trip.arrived();
  await page.goto("/auth/callback?error=access_denied");
  await expect(page).toHaveURL("/settings?problem=google-delete#top");
  await problem(page, "Google sign-in did not finish, so nothing was deleted.");

  await openBox(page);
  await toGoogle(page).click();
  await trip.arrived();
  const before = await session(page.context());
  await comeBackAs(page, trip, duck);
  await expect(page).toHaveURL("/settings?problem=other-google#top");
  await problem(page, "That was a different Google account, so nothing was deleted");
  await problem(page, "an empty account may have been made for it");
  expect(await session(page.context())).toBe(before);
  await expect(part(page, "Password and sign-in")).toContainText(goose.email);
  expect([exists(goose), exists(duck), sessionsOf(duck)]).toEqual([true, true, 0]);

  // Asking for the last step by hand is no proof: Google is still needed.
  await page.goto("/settings?confirm=delete");
  await expect(toGoogle(page)).toBeVisible();
  await expect(deleteForGood(page)).toHaveCount(0);
});

test("proof from Google gets old, also while the box is open", async ({ page }) => {
  const goose = addGooglePerson();
  await signInWithGoogle(page, goose);
  await openBox(page);
  await expect(deleteForGood(page)).toBeVisible();
  const second = await page.context().newPage();
  await anHourLater(second, goose);
  await deleteForGood(page).click();
  await expect(box(page).getByRole("alert")).toContainText("Sign in with Google again first.");
  await expect(toGoogle(page)).toBeVisible();
  expect(exists(goose)).toBe(true);
});

test("a deletion that was given up does not get in the way of other links, and a new password counts", async ({
  page,
}) => {
  const goose = addGooglePerson();
  const trip = await signInWithGoogle(page, goose);
  await anHourLater(page, goose);
  await openBox(page);
  await toGoogle(page).click();
  await trip.arrived();
  // They change their mind here, and ask for a new password. The note about the deletion is
  // still there (put back by hand, because the site replaces it), and must not matter.
  const note = (await page.context().cookies()).find(({ name }) => name === "flow")!;
  expect(decodeURIComponent(note.value)).toContain('"delete"');
  await page.goto("/forgot");
  await page.getByLabel("Email").fill(goose.email);
  await page.getByRole("button", { name: "Send me a link" }).click();
  await expect(page).toHaveURL("/check-email");
  await page.context().addCookies([note]);
  await page.goto(await linkFor(goose.email));
  await expect(page).toHaveURL("/new-password");
  await page.getByLabel("New password").fill(NEW_PASSWORD);
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page).toHaveURL("/?news=password");
  expect(exists(goose)).toBe(true);

  // Now there are two ways to sign in, and Settings knows both.
  await page.goto("/settings");
  const signInPart = part(page, "Password and sign-in");
  await expect(signInPart).toContainText(`Connected as ${goose.email}`);
  await expect(signInPart).not.toContainText("there is no password here");
  await expect(signInPart.getByRole("button", { name: "Change password" })).toBeVisible();
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download my data" }).click();
  const { account } = JSON.parse(readFileSync(await (await download).path(), "utf8"));
  expect(account.sign_in_with).toEqual(["password", "google"]);
  expect(account.from_google).toMatchObject({
    full_name: "Goose at Google",
    picture: "https://pictures.example/goose",
  });
  // The login server's own list of ways to sign in may or may not have the new password in
  // it. Settings must know about it also when it is missing there.
  sql(`delete from auth.identities where user_id = '${goose.id}' and provider = 'email'`);
  await page.reload();
  await expect(signInPart.getByRole("button", { name: "Change password" })).toBeVisible();
  await openBox(page);
  await box(page).getByLabel("Your password").fill(NEW_PASSWORD);
  await deleteForGood(page).click();
  await expect(page).toHaveURL("/?news=account-deleted");
});

test("the other kind of email link also works after a deletion that was given up", async ({ page }) => {
  const goose = addGooglePerson();
  await page.goto("/forgot");
  await page.getByLabel("Email").fill(goose.email);
  await page.getByRole("button", { name: "Send me a link" }).click();
  await expect(page).toHaveURL("/check-email");
  const token = new URL(await linkFor(goose.email)).searchParams.get("token");
  const trip = await signInWithGoogle(page, goose);
  await anHourLater(page, goose);
  await openBox(page);
  await toGoogle(page).click();
  await trip.arrived();
  await page.goto(`/auth/callback?token_hash=${token}&type=recovery`);
  await expect(page).toHaveURL("/new-password");
});
