import { randomUUID } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import {
  addComment,
  addGooglePerson,
  addPerson,
  addPicture,
  addPost,
  axeProblems,
  breakIt,
  comeBackAs,
  inNewBrowser,
  linkFor,
  mend,
  pictureStatus,
  SAMPLE_PASSWORD,
  session,
  signIn,
  sql,
  stack,
  stopAtGoogle,
  tokenOf,
  type Account,
} from "./helpers";
import { totp } from "./totp.mjs";

const HOME = "http://localhost:54420";
const SECTIONS = [
  ["/admin", "Waiting for you"],
  ["/admin/posts", "Posts"],
  ["/admin/old-posts", "Old posts"],
  ["/admin/comments", "Comments"],
  ["/admin/reports", "Reports"],
  ["/admin/users", "Users"],
  ["/admin/tags", "Tags"],
  ["/admin/switches", "Site switches"],
  ["/admin/log", "Activity log"],
  ["/admin/phones", "Two-step login"],
] as const;

// ---- one admin for the whole file ----------------------------------------------------

/** There can be only one admin, so this takes the place of whoever it was. */
const makeAdmin = (person: Account) =>
  sql(`delete from blog.admins; insert into blog.admins (user_id) values ('${person.id}')`);

function addPhone(person: Account, name = "My phone") {
  const secret = [...randomUUID().replaceAll("-", "")]
    .map((c) => "ABCDEFGHIJKLMNOP"[parseInt(c, 16)])
    .join("");
  sql(`insert into auth.mfa_factors (id, user_id, friendly_name, factor_type, status, secret, created_at, updated_at)
       values ('${randomUUID()}', '${person.id}', '${name}', 'totp', 'verified', '${secret}', now(), now())`);
  return secret;
}

let owner: Account;
let secret: string;
let cookies: Awaited<ReturnType<BrowserContext["cookies"]>>;

async function enterCode(page: Page, code: string) {
  await page.getByLabel("Code from the app").fill(code);
  await page.getByRole("button", { name: "Go on" }).click();
}

test.beforeAll(async ({ browser }) => {
  owner = addPerson("Quiet Owner");
  makeAdmin(owner);
  secret = addPhone(owner);
  await inNewBrowser(browser, async (page, context) => {
    await signIn(page, owner.email, SAMPLE_PASSWORD, "/login?next=/admin");
    await expect(page).toHaveURL("/admin/code?next=%2Fadmin");
    await enterCode(page, totp(secret));
    await expect(page).toHaveURL("/admin");
    cookies = await context.cookies();
  });
});
test.afterEach(async () => {
  await mend();
  makeAdmin(owner);
  sql("update blog.site_settings set signups_open = true, comments_open = true, notice = ''");
});
test.afterAll(() => void sql("delete from blog.admins"));

async function asAdmin(page: Page, path = "/admin") {
  await page.context().addCookies(cookies);
  await page.goto(path);
}

const row = (page: Page, text: string) => page.locator(".rows > li").filter({ hasText: text });
const box = (page: Page) => page.getByRole("dialog");
const news = (page: Page, text: string | RegExp) => expect(page.locator(".admin-news")).toContainText(text);
const logged = (id: string) =>
  sql(`select string_agg(action, ',' order by id) from blog.admin_log where target_id = '${id}'`);
const addReport = (by: Account, on: { post?: string; comment?: string }, reason: string) =>
  sql(`insert into blog.reports (reporter_id, post_id, comment_id, reason) values ('${by.id}',
       ${on.post ? `'${on.post}'` : "null"}, ${on.comment ? `'${on.comment}'` : "null"}, '${reason}') returning id`);
const name = (words: string) => `${words} ${randomUUID().slice(0, 8)}`;

/** One action sent straight to the server, with the cookies of whoever has this browser. */
const act = (page: Page, input: object, headers: Record<string, string> = { origin: HOME }) =>
  page.request.post("/admin/do", { data: input, headers });

// ---- nobody else --------------------------------------------------------------------

/** What differs between two requests for the very same page: the nonce, and random numbers. */
const plain = (text: string, path: string) =>
  text
    .replaceAll(path, "PATH")
    .replaceAll(JSON.stringify(path.slice(1).split("/")).slice(1, -1), "PARTS")
    .replaceAll(JSON.stringify(JSON.stringify(path.slice(1).split("/")).slice(1, -1)).slice(1, -1), "PARTS")
    .replace(/(?<![A-Za-z0-9+/])[A-Za-z0-9+/]{48}(?![A-Za-z0-9+/])/g, "NONCE")
    .replace(/"[\w-]{21}[vm]"/g, "RANDOM");

async function answer(
  page: Page,
  path: string,
  options: { method: string; headers?: Record<string, string> },
) {
  const response = await page.request.fetch(path, {
    ...options,
    data: options.method === "POST" ? "{}" : undefined,
    maxRedirects: 0,
  });
  const headers = Object.entries(response.headers()).filter(([key]) => key !== "date");
  return {
    status: response.status(),
    headers: headers.map(([key, value]) => `${key}: ${plain(value, path)}`).sort(),
    body: plain(await response.text(), path),
  };
}

const WAYS: { method: string; headers?: Record<string, string> }[] = [
  { method: "GET" },
  { method: "HEAD" },
  { method: "GET", headers: { rsc: "1" } },
  {
    method: "GET",
    headers: { rsc: "1", "next-router-prefetch": "1", "next-router-segment-prefetch": "/_tree" },
  },
  { method: "POST", headers: { origin: HOME, "content-type": "application/json" } },
];

test("for everybody else every admin address is one that does not exist", async ({ page, browser }) => {
  test.setTimeout(90_000);
  const paths = [...SECTIONS.map(([path]) => path), "/admin/code", "/admin/do", "/admin/nothing", "/%61dmin"];
  const compare = async (page: Page, who: string) => {
    for (const path of paths) {
      const other = path === "/%61dmin" ? "/%7azzzz" : path.replace("/admin", "/zzzzz");
      for (const way of WAYS) {
        const [admin, unknown] = [await answer(page, path, way), await answer(page, other, way)];
        expect(admin.status, `${who} ${way.method} ${path}`).toBe(404);
        expect(admin, `${who} ${way.method} ${path}`).toEqual(unknown);
      }
    }
    await page.goto("/admin");
    await expect(page.getByRole("heading", { name: "This page is not here." })).toBeVisible();
    await expect(page).toHaveTitle("Page not found - miniblogs");
  };
  await compare(page, "signed out");
  await inNewBrowser(browser, async (page) => {
    const ann = addPerson();
    await signIn(page, ann.email, SAMPLE_PASSWORD);
    await expect(page).toHaveURL("/");
    await compare(page, "signed in");
  });
});

test("the comparison above can fail: a page of the site is not the same as an unknown one", async ({
  page,
}) => {
  expect(await answer(page, "/about", { method: "GET" })).not.toEqual(
    await answer(page, "/zzzzz", { method: "GET" }),
  );
});

test("no page or script for others says that there is an admin address", async ({ page }) => {
  const ann = addPerson();
  addPost(ann, {});
  await signIn(page, ann.email, SAMPLE_PASSWORD);
  await expect(page).toHaveURL("/");
  const scripts = new Set<string>();
  page.on("response", (response) => {
    const { pathname } = new URL(response.url());
    if (pathname.startsWith("/_next/static/")) scripts.add(pathname);
  });
  for (const path of ["/", "/me", "/settings", "/write", "/about", "/privacy", "/zzzzz", "/signup"]) {
    await page.goto(path, { waitUntil: "networkidle" });
    expect(await page.content(), path).not.toContain("/admin");
  }
  await expect(page.getByRole("link", { name: "Admin" })).toHaveCount(0);
  const read = (file: string) => readFileSync(`.next/static/${file}`, "utf8");
  const files = [...scripts]
    .map((path) => path.replace("/_next/static/", ""))
    .filter((path) => /\.(js|css)$/.test(path));
  expect(files.length).toBeGreaterThan(10);
  for (const file of files) expect(read(file).includes("/admin"), file).toBe(false);
  // The search can find something: the scripts of the admin tab itself are in the same folder.
  expect(
    readdirSync(".next/static/chunks").some(
      (file) => /js$/.test(file) && read(`chunks/${file}`).includes("/admin"),
    ),
  ).toBe(true);
});

test("an admin's request with somebody else's cookies does nothing", async ({ page, browser }) => {
  const ann = addPerson();
  const post = addPost(ann, { name: name("Replayed") });
  const input = { do: "hide-post", id: post, reason: "replayed", note: "" };
  const hidden = () => sql(`select hidden_reason from blog.posts where id = '${post}'`);

  await signIn(page, ann.email, SAMPLE_PASSWORD);
  await expect(page).toHaveURL("/");
  expect((await act(page, input)).status()).toBe(404);
  await inNewBrowser(browser, async (page) => expect((await act(page, input)).status()).toBe(404));
  // The database says no as well, when somebody asks it without our website.
  const direct = await fetch(`${stack.gateway}/rest/v1/rpc/admin_hide_post`, {
    method: "POST",
    headers: {
      apikey: stack.keys.anon,
      authorization: `Bearer ${await tokenOf(page)}`,
      "content-type": "application/json",
      "content-profile": "blog",
    },
    body: JSON.stringify({ p_post_id: post, p_reason: "direct" }),
  });
  expect(direct.status).toBe(403);
  expect(hidden()).toBe("");

  await inNewBrowser(browser, async (page) => {
    await page.context().addCookies(cookies);
    // From another website, or with an unknown action: also "not here".
    expect((await act(page, input, { origin: "https://evil.example" })).status()).toBe(404);
    expect((await act(page, input, {})).status()).toBe(404);
    expect((await act(page, { ...input, do: "constructor" })).status()).toBe(404);
    expect((await page.request.get("/admin/do")).status()).toBe(404);
    expect(hidden()).toBe("");
    // And the very same request works for the admin.
    const answer = await act(page, input);
    expect(await answer.json()).toHaveProperty("done");
    expect(answer.headers()["cache-control"]).toContain("no-store");
    expect(hidden()).toBe("replayed");
  });
});

test("when the database does not say who the admin is, the tab is closed, also for the admin", async ({
  page,
}) => {
  await page.context().addCookies(cookies);
  await breakIt({ method: "POST", path: "/rpc/is_admin_account" });
  expect((await page.goto("/admin"))?.status()).toBe(404);
  await mend();
  expect((await page.goto("/admin"))?.status()).toBe(200);
});

test("somebody who is not the admin any more is out at once", async ({ page }) => {
  await asAdmin(page, "/admin/posts");
  const post = addPost(addPerson(), { name: name("Too late") });
  makeAdmin(addPerson());
  const answer = await act(page, { do: "hide-post", id: post, reason: "x", note: "" });
  expect(answer.status()).toBe(404);
  await page
    .getByRole("button", { name: /^Feature/ })
    .first()
    .click();
  await expect(page.locator(".tap-problem")).toContainText("You are not signed in as the admin any more");
  expect((await page.reload())?.status()).toBe(404);
});

// ---- two-step login --------------------------------------------------------------------

test("before the code no admin page shows anything, and no action works", async ({ page }) => {
  const post = addPost(addPerson(), { name: name("Not yet") });
  await signIn(page, owner.email, SAMPLE_PASSWORD, "/login?next=/me");
  await page.getByRole("link", { name: "Admin", exact: true }).click();
  await expect(page).toHaveURL("/admin/code?next=%2Fadmin");
  for (const [path] of SECTIONS) {
    await page.goto(path);
    await expect(page).toHaveURL(`/admin/code?next=${encodeURIComponent(path)}`);
    await expect(page.getByRole("navigation", { name: "Admin" })).toHaveCount(0);
  }
  for (const input of [
    { do: "hide-post", id: post, reason: "x", note: "" },
    { do: "switches", seen: "", signups: false },
    { do: "remove-phone", phone: randomUUID() },
  ]) {
    expect(await (await act(page, input)).json()).toMatchObject({ needsCode: true });
  }
  // A phone is there already, so a password is not enough for another one.
  const start = await act(page, { do: "start-phone", password: SAMPLE_PASSWORD, name: "Thief" });
  expect(await start.json()).toMatchObject({ needsCode: true });
  expect(sql(`select count(*) from auth.mfa_factors where user_id = '${owner.id}'`)).toBe("1");

  // Settings says what is needed, and leads there and back.
  await page.goto("/settings");
  await page.getByRole("link", { name: "enter a code first" }).click();
  await expect(page).toHaveURL("/admin/code?next=%2Fsettings");
  await enterCode(page, "12345");
  await expect(page.getByText("The code has six digits.")).toBeVisible();
  const right = totp(secret);
  await enterCode(page, right === "000000" ? "111111" : "000000");
  await expect(page.getByText("This code is not right.")).toBeVisible();
  await expect(page.getByLabel("Code from the app")).toBeFocused();
  await enterCode(page, `${right.slice(0, 3)} ${right.slice(3)}`);
  await expect(page).toHaveURL("/settings");
  await expect(page.getByRole("link", { name: "enter a code first" })).toHaveCount(0);
  await page.goto("/admin/code?next=https://evil.example");
  await expect(page).toHaveURL("/admin");
});

test("setting up the first phone, with the password first", async ({ page, browser }) => {
  test.setTimeout(60_000);
  const boss = addPerson("New Boss");
  makeAdmin(boss);
  const factors = () => sql(`select status from auth.mfa_factors where user_id = '${boss.id}'`);
  await inNewBrowser(browser, async (other) => {
    await signIn(other, boss.email, SAMPLE_PASSWORD, "/login?next=/admin/posts");
    await signIn(page, boss.email, SAMPLE_PASSWORD, "/login?next=/admin/posts");
    await expect(page.getByRole("heading", { name: "Set up two-step login" })).toBeVisible();
    expect(await axeProblems(page)).toEqual([]);

    // An open session alone is not enough.
    await page.getByRole("button", { name: "Next" }).click();
    await expect(page.getByText("Write your password.")).toBeVisible();
    await page.getByLabel("Your password").fill("not-my-password");
    await page.getByRole("button", { name: "Next" }).click();
    await expect(page.getByText("This is not your password.")).toBeVisible();
    expect(factors()).toBe("");

    await page.getByLabel("Your password").fill(SAMPLE_PASSWORD);
    await page.getByRole("button", { name: "Next" }).click();
    const picture = page.getByRole("img", { name: "QR code for your authenticator app" });
    await expect(picture).toBeVisible();
    // It is really drawn, with the site's rules about pictures.
    expect(await picture.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0)).toBe(
      true,
    );
    const shown = (await page.locator(".secret").textContent())!.replaceAll(" ", "");
    expect(shown).toMatch(/^[A-Z2-7]{32}$/);
    expect(page.url()).not.toContain(shown);
    expect(await axeProblems(page)).toEqual([]);
    expect(factors()).toBe("unverified");

    await page.getByLabel("Code from the app").fill("000000");
    await page.getByRole("button", { name: "Turn it on" }).click();
    await expect(page.getByText("This code is not right.")).toBeVisible();
    await page.getByLabel("Code from the app").fill(totp(shown));
    await page.getByRole("button", { name: "Turn it on" }).click();
    await expect(page).toHaveURL("/admin/posts");
    await expect(page.getByRole("heading", { name: "Posts" })).toBeVisible();
    expect(factors()).toBe("verified");
    // The secret is nowhere in the page any more, and the other login is ended.
    expect(await page.content()).not.toContain(shown);
    expect(sql(`select count(*) from auth.sessions where user_id = '${boss.id}'`)).toBe("1");
    await other.goto("/admin");
    await expect(other.getByRole("heading", { name: "Admin" })).toHaveCount(0);
  });
});

test("a set-up that is not finished leaves nothing behind", async ({ page }) => {
  const boss = addPerson("Slow Boss");
  makeAdmin(boss);
  await signIn(page, boss.email, SAMPLE_PASSWORD, "/login?next=/admin");
  const start = async () => {
    await page.getByLabel("Your password").fill(SAMPLE_PASSWORD);
    await page.getByRole("button", { name: "Next" }).click();
    await expect(page.locator(".secret")).toBeVisible();
    return (await page.locator(".secret").textContent())!.replaceAll(" ", "");
  };
  const first = await start();
  await page.reload();
  const second = await start();
  expect(second).not.toBe(first);
  expect(sql(`select count(*) from auth.mfa_factors where user_id = '${boss.id}'`)).toBe("1");
  // The login server forgets a set-up after a while.
  sql(`delete from auth.mfa_factors where user_id = '${boss.id}'`);
  await page.getByLabel("Code from the app").fill(totp(second));
  await page.getByRole("button", { name: "Turn it on" }).click();
  await expect(page.getByText("so it was cancelled. Start again.")).toBeVisible();
  // And that works, without loading the page again.
  const third = await start();
  await page.getByLabel("Code from the app").fill(totp(third));
  await page.getByRole("button", { name: "Turn it on" }).click();
  await expect(page).toHaveURL("/admin");
});

test("only Google: a fresh Google sign-in is the proof, and it has to be the same person", async ({
  page,
}) => {
  test.setTimeout(60_000);
  const goose = addGooglePerson("Goose Boss");
  makeAdmin(goose);
  const trip = await stopAtGoogle(page);
  await page.goto("/login?next=%2Fadmin");
  await page.getByRole("button", { name: "Continue with Google" }).click();
  await comeBackAs(page, trip, goose);
  // Just signed in with Google, so nothing more is asked.
  await expect(page.getByRole("button", { name: "Next" })).toBeVisible();
  await expect(page.getByLabel("Your password")).toHaveCount(0);

  // An hour later it is.
  const old = JSON.parse(Buffer.from((await session(page.context())).slice(7), "base64url").toString());
  sql(`update auth.mfa_amr_claims set created_at = now() - interval '1 hour', updated_at = now() - interval '1 hour'
       where session_id in (select id from auth.sessions where user_id = '${goose.id}')`);
  const renewed = await fetch(`${stack.gateway}/auth/v1/token?grant_type=refresh_token`, {
    method: "POST",
    headers: { apikey: stack.keys.anon, "content-type": "application/json" },
    body: JSON.stringify({ refresh_token: old.refresh_token }),
  });
  const text = `base64-${Buffer.from(JSON.stringify(await renewed.json())).toString("base64url")}`;
  await page.context().clearCookies({ name: /^session/ });
  const parts = text.match(/.{1,3000}/g)!;
  await page
    .context()
    .addCookies(
      parts.map((value, i) => ({ name: parts.length === 1 ? "session" : `session.${i}`, value, url: HOME })),
    );
  await page.goto("/admin");
  expect(await (await act(page, { do: "start-phone", name: "x" })).json()).toMatchObject({
    problem: "Sign in with Google again first.",
  });
  await page.getByRole("button", { name: "Continue with Google" }).click();
  await comeBackAs(page, trip, addGooglePerson("Other Goose"));
  await expect(page.getByText("That was a different Google account, so nothing was changed.")).toBeVisible();
  await page.getByRole("button", { name: "Continue with Google" }).click();
  await comeBackAs(page, trip, goose);
  await page.getByRole("button", { name: "Next" }).click();
  await expect(page.locator(".secret")).toBeVisible();
});

test("a second phone, and removing one: the last one stays", async ({ page }) => {
  test.setTimeout(60_000);
  const boss = addPerson("Careful Boss");
  makeAdmin(boss);
  const first = addPhone(boss, "Old phone");
  await signIn(page, boss.email, SAMPLE_PASSWORD, "/login?next=/admin/phones");
  await enterCode(page, totp(first));
  await expect(page).toHaveURL("/admin/phones");
  await expect(row(page, "Old phone")).toContainText("The only one, so it stays");
  const only = sql(`select id from auth.mfa_factors where user_id = '${boss.id}'`);
  expect(await (await act(page, { do: "remove-phone", phone: only })).json()).toMatchObject({
    problem: "This is the only phone, so it has to stay. Add another one first.",
  });

  await page.getByLabel("Name for this phone").fill("Tablet");
  await page.getByLabel("Your password").fill(SAMPLE_PASSWORD);
  await page.getByRole("button", { name: "Next" }).click();
  const second = (await page.locator(".secret").textContent())!.replaceAll(" ", "");
  await page.getByLabel("Code from the app").fill(totp(second));
  await page.getByRole("button", { name: "Turn it on" }).click();
  await expect(row(page, "Tablet")).toBeVisible();

  await page.getByRole("button", { name: "Remove Old phone" }).click();
  await box(page).getByRole("button", { name: "Remove phone" }).click();
  await expect(row(page, "Old phone")).toHaveCount(0);
  expect(sql(`select friendly_name from auth.mfa_factors where user_id = '${boss.id}'`)).toBe("Tablet");
  await news(page, "The phone is removed.");

  // Removing the phone that this login used asks for a code from another one.
  const third = addPhone(boss, "Third phone");
  await page.reload();
  await page.getByRole("button", { name: "Remove Tablet" }).click();
  await box(page).getByRole("button", { name: "Remove phone" }).click();
  await expect(page).toHaveURL("/admin/code?next=%2Fadmin%2Fphones");
  await enterCode(page, totp(second));
  await expect(page.getByText("This code is not right.")).toBeVisible();
  await enterCode(page, totp(third));
  await expect(page).toHaveURL("/admin/phones");
  await expect(row(page, "Third phone")).toContainText("The only one, so it stays");
});

test("two phones removed at the same moment: it says loudly that none is left", async ({ page }) => {
  const boss = addPerson("Hasty Boss");
  makeAdmin(boss);
  const first = addPhone(boss, "Old phone");
  addPhone(boss, "Tablet");
  await signIn(page, boss.email, SAMPLE_PASSWORD, "/login?next=/admin/phones");
  await enterCode(page, totp(first));
  await expect(page).toHaveURL("/admin/phones");
  await page.getByRole("button", { name: "Remove Tablet" }).click();
  // The other window: its removal comes through between our check and ours.
  sql(`create function blog_private.e2e_other_window() returns trigger language plpgsql security definer as
         'begin delete from auth.mfa_factors where user_id = old.user_id; return null; end';
       create trigger e2e_other_window after delete on auth.mfa_factors for each row
         when (old.user_id = '${boss.id}' and pg_trigger_depth() = 0) execute function blog_private.e2e_other_window()`);
  try {
    await box(page).getByRole("button", { name: "Remove phone" }).click();
    await expect(box(page).getByRole("alert")).toContainText("no phone is left");
  } finally {
    sql("drop function blog_private.e2e_other_window() cascade");
  }
  await box(page).getByRole("link", { name: "Set up a phone now" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "No phone is left" })).toBeVisible();
  await page.getByLabel("Your password").fill(SAMPLE_PASSWORD);
  await page.getByRole("button", { name: "Next" }).click();
  await page
    .getByLabel("Code from the app")
    .fill(totp((await page.locator(".secret").textContent())!.replaceAll(" ", "")));
  await page.getByRole("button", { name: "Turn it on" }).click();
  await expect(row(page, "My phone")).toContainText("The only one, so it stays");
});

test("a second phone with the wrong Google account: said on the page of the phones", async ({ page }) => {
  const goose = addGooglePerson("Two Phone Goose");
  makeAdmin(goose);
  const phone = addPhone(goose);
  const trip = await stopAtGoogle(page);
  await page.goto("/login?next=%2Fadmin%2Fphones");
  await page.getByRole("button", { name: "Continue with Google" }).click();
  await comeBackAs(page, trip, goose);
  await enterCode(page, totp(phone));
  await expect(page).toHaveURL("/admin/phones");
  const toGoogle = async () => {
    const { url } = await (await act(page, { do: "google" })).json();
    await page.goto(url);
  };
  await toGoogle();
  await comeBackAs(page, trip, addGooglePerson("Other Goose"));
  await expect(page).toHaveURL("/admin/phones?problem=other-google#top");
  await expect(page.getByText("That was a different Google account, so nothing was changed.")).toBeVisible();
  await toGoogle();
  await page.goto("/auth/callback?error=access_denied");
  await expect(page.getByText("Google sign-in did not finish, so nothing was changed.")).toBeVisible();
  await expect(page.getByText(/delete/i)).toHaveCount(0);

  // The note of that try is still in the browser when somebody else uses it.
  const note = (await page.context().cookies()).find(({ name }) => name === "flow")!;
  expect(decodeURIComponent(note.value)).toContain('"phone"');
  await page.context().clearCookies();
  await page.context().addCookies([note]);
  await page.goto("/auth/callback?error=access_denied");
  await expect(page).toHaveURL("/login?problem=google#top");
  await signIn(page, addPerson().email, SAMPLE_PASSWORD);
  await expect(page).toHaveURL("/");
  await page.context().addCookies([note]);
  await page.goto("/auth/callback?error=access_denied");
  await expect(page).toHaveURL("/?problem=google#top");
});

test("choosing a new password after an email link asks for the code first", async ({ page }) => {
  const boss = addPerson("Forgetful Boss");
  makeAdmin(boss);
  const phone = addPhone(boss);
  await page.goto("/forgot");
  await page.getByLabel("Email").fill(boss.email);
  await page.getByRole("button", { name: "Send me a link" }).click();
  await expect(page).toHaveURL("/check-email");
  await page.goto(await linkFor(boss.email));
  await expect(page).toHaveURL("/admin/code?next=%2Fnew-password");
  await enterCode(page, totp(phone));
  await expect(page).toHaveURL("/new-password");
  await page.getByLabel("New password").fill("another-long-password");
  await page.getByRole("button", { name: "Save password" }).click();
  await expect(page).toHaveURL("/?news=password");
});

// ---- posts ------------------------------------------------------------------------------

test("hide a post and show it again: for readers, for the author, and in the log", async ({
  page,
  browser,
}) => {
  const ann = addPerson("Ann");
  const title = name("Loud advert");
  const post = addPost(ann, { name: title, content: "<p>Buy this.</p>" });
  await asAdmin(page, `/admin/posts?q=${encodeURIComponent(title)}`);
  await expect(row(page, title)).toHaveCount(1);
  await page.getByRole("button", { name: `Hide ${title}` }).click();
  await box(page).getByRole("button", { name: "Hide post" }).click();
  await expect(box(page).getByText("Write something here first.")).toBeVisible();
  await expect(box(page).getByLabel("Reason")).toBeFocused();
  await box(page).getByLabel("Reason").fill("An advert <b>only</b>");
  await box(page).getByRole("button", { name: "Hide post" }).click();
  await news(page, "Hidden. Only you and the author can see the post now");
  await expect(row(page, title)).toContainText("Reason: An advert <b>only</b>");

  await inNewBrowser(browser, async (reader) => {
    expect((await reader.goto(`/posts/${post}`))?.status()).toBe(404);
    await signIn(reader, ann.email, SAMPLE_PASSWORD, `/login?next=/posts/${post}`);
    await expect(reader.getByText("Reason: An advert <b>only</b>")).toBeVisible();

    await page.getByRole("button", { name: `Show again ${title}` }).click();
    await news(page, "The post is shown again.");
    await reader.reload();
    await expect(reader.getByText("Reason:")).toHaveCount(0);
  });
  expect(logged(post)).toBe("hide_post,restore_post");
  await page.goto("/admin/log");
  await expect(page.locator(".rows > li").first()).toContainText(`You showed ${title} again`);
});

test("search, filters, pages and links are in the address, and drafts are nowhere", async ({ page }) => {
  const word = `w${randomUUID().slice(0, 8)}`;
  const ann = addPerson("Ann");
  for (let i = 0; i < 21; i++) addPost(ann, { name: `${word} ${String(i).padStart(2, "0")}` });
  addPost(ann, { name: `${word} draft`, status: "draft" });
  await asAdmin(page, "/admin/posts");
  await page.getByRole("searchbox", { name: "Title or author" }).fill(word);
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(`/admin/posts?q=${word}`);
  const titles = page.locator(".admin-rows > li:not(.head)");
  await expect(titles).toHaveCount(20);
  await page.getByRole("link", { name: "Next" }).click();
  await expect(page).toHaveURL(`/admin/posts?q=${word}&page=2`);
  await expect(titles).toHaveCount(1);
  await expect(page.getByText(`${word} draft`)).toHaveCount(0);
  await expect(page.getByText("Drafts, and changes that are not published yet, are private")).toBeVisible();
  await page.getByRole("navigation", { name: "Filter" }).getByRole("link", { name: "Featured" }).click();
  await expect(page).toHaveURL(`/admin/posts?show=featured&q=${word}`);
  await expect(page.getByText(`Nothing found for "${word}".`)).toBeVisible();
  // Nonsense in the address is no error.
  expect((await page.goto("/admin/posts?show=x&page=-1&id=1&q=%25"))?.status()).toBe(200);
  await page.goto(`/admin/posts?id=${randomUUID()}`);
  await expect(page.getByText("This is not here.")).toBeVisible();
});

test("feature and unfeature", async ({ page }) => {
  const title = name("Nice one");
  const post = addPost(addPerson(), { name: title });
  await asAdmin(page, `/admin/posts?id=${post}`);
  await page.getByRole("button", { name: `Feature ${title}` }).click();
  await news(page, "Marked as featured.");
  await page.getByRole("button", { name: `Unfeature ${title}` }).click();
  await news(page, "Not featured any more.");
  expect(logged(post)).toBe("feature_post,unfeature_post");
});

test("a page that is out of date says so and changes nothing", async ({ page }) => {
  const title = name("Two windows");
  const post = addPost(addPerson(), { name: title });
  await asAdmin(page, `/admin/posts?id=${post}`);
  await page.getByRole("button", { name: `Hide ${title}` }).click();
  await box(page).getByLabel("Reason").fill("second");
  expect(
    await (await act(page, { do: "hide-post", id: post, reason: "first", note: "" })).json(),
  ).toHaveProperty("done");
  await box(page).getByRole("button", { name: "Hide post" }).click();
  await news(page, "This changed in the meantime, so nothing was done.");
  await expect(row(page, title)).toContainText("Reason: first");
  expect(logged(post)).toBe("hide_post");
});

test("a lost answer is not called a failure", async ({ page }) => {
  const title = name("Lost");
  const post = addPost(addPerson(), { name: title });
  await asAdmin(page, `/admin/posts?id=${post}`);
  await page.getByRole("button", { name: `Hide ${title}` }).click();
  await box(page).getByLabel("Reason").fill("x");
  await page.route("**/admin/do", (route) => route.abort());
  await box(page).getByRole("button", { name: "Hide post" }).click();
  await expect(box(page)).toContainText("we do not know if this was done");
});

// ---- delete forever ---------------------------------------------------------------------

const typeTitle = (page: Page, title: string) =>
  page.getByLabel("To delete it forever, type its title").fill(title);
const deleteButton = (page: Page) => page.getByRole("button", { name: "Delete forever" });

test("delete forever: only hidden, only with the title, with its pictures but not a shared one", async ({
  page,
  browser,
}) => {
  test.setTimeout(60_000);
  const ann = addPerson("Ann");
  const title = name("Gone soon");
  const post = addPost(ann, { name: title });
  const other = addPost(ann, { name: name("Keeper") });
  const [own, shared] = await inNewBrowser(browser, async (page) => {
    await signIn(page, ann.email, SAMPLE_PASSWORD);
    await expect(page).toHaveURL("/");
    return [await addPicture(page, post), await addPicture(page, post)];
  });
  sql(`update blog.posts set content = '<p><img src="/pictures/${own}"><img src="/pictures/${shared}"></p>' where id = '${post}';
       update blog.posts set content = '<p><img src="/pictures/${shared}"></p>' where id = '${other}'`);
  const comment = addComment(post, ann, "Goes too");

  await asAdmin(page, `/admin/posts?id=${post}`);
  await expect(deleteButton(page)).toHaveCount(0);
  expect(await (await act(page, { do: "delete-post", id: post, title })).json()).toMatchObject({
    stale: true,
  });
  await act(page, { do: "hide-post", id: post, reason: "Advert", note: "" });
  await page.reload();
  await expect(row(page, title)).toContainText("1 comment, 0 claps, and 2 picture files");

  await expect(deleteButton(page)).toHaveAttribute("aria-disabled", "true");
  await typeTitle(page, title.toUpperCase());
  await expect(deleteButton(page)).toHaveAttribute("aria-disabled", "true");
  await deleteButton(page).press("Enter");
  await expect(page.getByText("Type the title first, exactly as it is written here.")).toBeVisible();
  expect(await (await act(page, { do: "delete-post", id: post, title: "wrong" })).json()).toMatchObject({
    field: "title",
  });
  await typeTitle(page, title);
  // Enter in the field deletes nothing.
  await page.keyboard.press("Enter");
  expect(sql(`select count(*) from blog.posts where id = '${post}'`)).toBe("1");
  await expect(deleteButton(page)).not.toHaveAttribute("aria-disabled");
  await deleteButton(page).click();
  await news(page, "The post is deleted for good. 1 picture stayed, because another post shows it.");
  expect(sql(`select count(*) from blog.posts where id = '${post}'`)).toBe("0");
  expect(sql(`select count(*) from blog.comments where id = '${comment}'`)).toBe("0");
  expect(await pictureStatus(own)).not.toBe(200);
  expect(await pictureStatus(shared)).toBe(200);
  await page.goto("/admin/log");
  await expect(page.locator(".rows > li").first()).toContainText(`You deleted ${title} forever`);
});

test("delete forever when the storage fails: it says so, and the log can finish it", async ({
  page,
  browser,
}) => {
  const ann = addPerson("Ann");
  const title = name("Stuck picture");
  const post = addPost(ann, { name: title });
  const file = await inNewBrowser(browser, async (page) => {
    await signIn(page, ann.email, SAMPLE_PASSWORD);
    await expect(page).toHaveURL("/");
    return addPicture(page, post);
  });
  await asAdmin(page);
  await act(page, { do: "hide-post", id: post, reason: "x", note: "" });
  await page.goto(`/admin/posts?id=${post}`);
  await typeTitle(page, title);
  await breakIt({ method: "DELETE", path: "/storage/v1/" });
  await deleteButton(page).click();
  await news(page, "The post is deleted. Some of its pictures could not be removed.");
  expect(await pictureStatus(file)).toBe(200);

  await page.goto("/admin/log");
  const line = page.locator(".rows > li").first();
  await expect(line).toContainText("One of its pictures is still stored");
  await line.getByRole("button", { name: "Remove the pictures" }).click();
  await expect(line).toContainText("The picture storage did not remove them all.");
  await mend();
  await line.getByRole("button", { name: "Remove the pictures" }).click();
  await news(page, "The pictures are removed.");
  expect(await pictureStatus(file)).not.toBe(200);
  // Never for a post that is still there.
  const alive = addPost(ann, {});
  expect(await (await act(page, { do: "remove-pictures", id: alive })).json()).toMatchObject({
    done: "The pictures are removed.",
  });
  expect(sql(`select count(*) from blog.posts where id = '${alive}'`)).toBe("1");
});

test("delete forever says when a post is from the first site", async ({ page }) => {
  const title = name("From back then");
  const post = addPost(addPerson(), { name: title, imported: true });
  await asAdmin(page);
  await act(page, { do: "hide-post", id: post, reason: "x", note: "" });
  await page.goto(`/admin/posts?id=${post}`);
  await expect(row(page, title)).toContainText("This post is from the first version of the site.");
});

// ---- old posts --------------------------------------------------------------------------

test("an old post: linked to an account, which can change it then, and the link undone", async ({
  page,
  browser,
}) => {
  const ann = addPerson("Ann Now");
  const title = name("Before accounts");
  const post = addPost(ann, { name: title, imported: true });
  sql(`update blog.posts set owner_id = null, legacy_author_name = 'Ann Then' where id = '${post}'`);
  await asAdmin(page, `/admin/old-posts?q=${encodeURIComponent(title)}`);
  await expect(page.getByText("Linking gives the post away:")).toBeVisible();
  await page.getByRole("button", { name: `Link ${title} to an account` }).click();
  await box(page).getByLabel("Username").fill("nobody_like_this");
  await box(page).getByRole("button", { name: "Link post" }).click();
  await expect(box(page)).toContainText("Nobody has this username.");
  await box(page).getByLabel("Username").fill(ann.username.toUpperCase());
  await box(page).getByRole("button", { name: "Link post" }).click();
  await news(page, `Linked to ${ann.username}`);
  await expect(row(page, title)).toHaveCount(0);

  await inNewBrowser(browser, async (reader) => {
    await signIn(reader, ann.email, SAMPLE_PASSWORD, `/login?next=/edit/${post}`);
    await expect(reader).toHaveURL(`/edit/${post}`);
    await page.getByRole("link", { name: "Linked" }).click();
    await page.getByRole("button", { name: `Undo link of ${title}` }).click();
    await box(page).getByRole("button", { name: "Undo link" }).click();
    await news(page, "The link is undone.");
    expect((await reader.goto(`/edit/${post}`))?.status()).toBe(404);
    await reader.goto(`/posts/${post}`);
    await expect(reader.getByText("Ann Then").first()).toBeVisible();
  });
  expect(logged(post)).toBe("link_post_owner,link_post_owner");
  // A page that still shows the link of before.
  expect(await (await act(page, { do: "unlink", id: post, before: ann.id })).json()).toMatchObject({
    stale: true,
  });
});

// ---- comments and reports ------------------------------------------------------------------

test("a hidden comment: gone for readers, and its writer sees why", async ({ page, browser }) => {
  const [ann, bob] = [addPerson("Ann"), addPerson("Bob")];
  const post = addPost(ann, {});
  const words = name("Rude words");
  const comment = addComment(post, bob, words);
  await asAdmin(page, `/admin/comments?q=${encodeURIComponent(words)}`);
  await page.getByRole("button", { name: "Hide the comment by Bob" }).click();
  await box(page).getByLabel("Reason").fill("Please be kind");
  await box(page).getByRole("button", { name: "Hide comment" }).click();
  await news(page, "Hidden.");
  await inNewBrowser(browser, async (reader) => {
    await reader.goto(`/posts/${post}`);
    await expect(reader.getByText("No comments yet.")).toBeVisible();
    await signIn(reader, bob.email, SAMPLE_PASSWORD, `/login?next=/posts/${post}`);
    await expect(reader.locator(`#comment-${comment}`)).toContainText(
      "Hidden by the admin. Reason: Please be kind",
    );
    await page.getByRole("button", { name: "Show again the comment by Bob" }).click();
    await news(page, "The comment is shown again.");
    await reader.reload();
    await expect(reader.locator(`#comment-${comment}`)).not.toContainText("Hidden");
  });
});

test("a comment that the post's author hides too stays hidden when the admin lets go", async ({ page }) => {
  const [ann, bob] = [addPerson("Ann"), addPerson("Bob")];
  const comment = addComment(addPost(ann, {}), bob, name("Twice hidden"));
  sql(`update blog.comments set hidden_at = now(), hidden_by_author = true where id = '${comment}'`);
  await asAdmin(page, `/admin/comments?id=${comment}`);
  await expect(page.getByText("by the author of the post, who can show it again")).toBeVisible();
  await page.getByRole("button", { name: "Hide the comment by Bob" }).click();
  await box(page).getByLabel("Reason").fill("Rude");
  await box(page).getByRole("button", { name: "Hide comment" }).click();
  await news(page, "Hidden.");
  await expect(page.getByText("The author of the post hides it too")).toBeVisible();
  await page.getByRole("button", { name: "Stop hiding the comment by Bob" }).click();
  await news(page, "it is not public: the author of the post still hides it");
  await expect(page.getByText("by the author of the post, who can show it again")).toBeVisible();
  expect(
    sql(`select hidden_at is not null and not hidden_by_admin from blog.comments where id = '${comment}'`),
  ).toBe("t");
});

test("reports: read, hide closes all of them, dismiss changes nothing, and nobody is named", async ({
  page,
}) => {
  const [ann, bob, cat] = [addPerson("Ann"), addPerson("Bob Reporter"), addPerson("Cat Reporter")];
  sql("update blog.reports set status = 'dismissed', resolved_at = now() where status = 'open'");
  const [bad, fine] = [name("Bad one"), name("Fine one")];
  const [post, good] = [addPost(ann, { name: bad }), addPost(ann, { name: fine })];
  addReport(bob, { post }, "Spam: <img src=x> watches");
  addReport(cat, { post }, "Spam");
  addReport(bob, { post: good }, "Rude or hurtful");
  await asAdmin(page);
  await expect(page.getByText("3 reports")).toBeVisible();
  await page.getByRole("link", { name: "Read reports" }).click();
  await expect(row(page, bad)).toContainText("Spam: <img src=x> watches");
  expect(await page.content()).not.toMatch(/Reporter|@example\.com/);
  await row(page, bad).getByRole("link", { name: "See it in the list of posts" }).click();
  await expect(page).toHaveURL(`/admin/posts?id=${post}`);
  await page.goBack();

  await page.getByRole("button", { name: `Hide ${bad}` }).click();
  await expect(box(page)).toContainText("All open reports about it will be closed: 2 right now");
  // One more, while the box is open.
  addReport(ann, { post }, "Other");
  await box(page).getByLabel("Reason").fill("Advert");
  await box(page).getByLabel("Note").fill("third time");
  await box(page).getByRole("button", { name: "Hide post" }).click();
  await news(page, "3 open reports about it were closed. Read them under Reports, Closed.");
  await expect(row(page, bad)).toHaveCount(0);
  expect(
    sql(
      `select string_agg(distinct status || ':' || admin_note, ',') from blog.reports where post_id = '${post}'`,
    ),
  ).toBe("resolved:third time");

  // A report that came after the page was opened is not dismissed unread.
  await page.getByRole("button", { name: `Dismiss 1 report about ${fine}` }).click();
  addReport(cat, { post: good }, "Something else: look again");
  await box(page).getByRole("button", { name: "Dismiss" }).click();
  await news(page, "This changed in the meantime");
  await expect(row(page, fine)).toContainText("look again");
  await page.getByRole("button", { name: `Dismiss 2 reports about ${fine}` }).click();
  await box(page).getByRole("button", { name: "Dismiss" }).click();
  await news(page, "Dismissed.");
  await expect(page.getByText("No open reports.")).toBeVisible();
  expect(sql(`select hidden_at is null from blog.posts where id = '${good}'`)).toBe("t");
  await page.getByRole("link", { name: "Closed" }).click();
  await expect(row(page, bad)).toContainText("Your note: third time");
});

// ---- users, tags, switches -------------------------------------------------------------------

test("pause somebody and let them back in", async ({ page, browser }) => {
  const bob = addPerson("Bob");
  await asAdmin(page, `/admin/users?q=${bob.username}`);
  await expect(page.getByText(bob.email)).toHaveCount(0);
  await page.getByRole("button", { name: "Pause Bob" }).click();
  await box(page).getByLabel("Reason").fill("Too many adverts");
  await box(page).getByRole("button", { name: "Pause", exact: true }).click();
  await news(page, "Paused.");
  await inNewBrowser(browser, async (reader) => {
    await signIn(reader, bob.email, SAMPLE_PASSWORD);
    await expect(reader.getByText("Reason: Too many adverts")).toBeVisible();
    await page.getByRole("button", { name: "Let back in Bob" }).click();
    await news(page, "They can write again.");
    await reader.reload();
    await expect(reader.getByText("Your account is paused")).toHaveCount(0);
  });
  await page.goto(`/admin/users?q=${owner.username}`);
  await expect(page.locator(".rows > li")).toHaveCount(1);
  await expect(page.getByRole("button", { name: /^Pause/ })).toHaveCount(0);
});

test("tags: the number of posts first, then rename and merge", async ({ page }) => {
  const ann = addPerson();
  const [walk, walks] = [name("walk"), name("Walks")];
  const [a, b] = [addPost(ann, {}), addPost(ann, {})];
  sql(`select blog_private.add_post_tags('${a}', array['${walk}']);
       select blog_private.add_post_tags('${b}', array['${walk}', '${walks}'])`);
  const tagsOf = (post: string) =>
    sql(
      `select string_agg(t.name, ',') from blog.post_tags pt join blog.tags t on t.id = pt.tag_id where post_id = '${post}'`,
    );
  await asAdmin(page, `/admin/tags?q=${encodeURIComponent(walk)}`);
  await page.getByRole("button", { name: `Rename ${walk}` }).click();
  await expect(box(page)).toContainText("2 posts will all have the new name.");
  await box(page).getByLabel("New name").fill(walks);
  await box(page).getByRole("button", { name: "Rename" }).click();
  await expect(box(page)).toContainText("Another tag has this name already. Use Merge");
  const better = name("stroll");
  await box(page).getByLabel("New name").fill(better);
  await box(page).getByRole("button", { name: "Rename" }).click();
  await news(page, "Renamed. 2 posts changed.");

  await page.goto(`/admin/tags?q=${encodeURIComponent(better)}`);
  await page.getByRole("button", { name: `Merge ${better}` }).click();
  await box(page).getByLabel("Name of the other tag").fill("no such tag here");
  await box(page).getByRole("button", { name: "Merge" }).click();
  await expect(box(page)).toContainText("One of the two tags is not there.");
  await box(page).getByLabel("Name of the other tag").fill(walks);
  await box(page).getByRole("button", { name: "Merge" }).click();
  await news(page, "Merged. 2 posts changed.");
  expect([tagsOf(a), tagsOf(b)]).toEqual([walks, walks]);
  await page.goto(`/tags/${encodeURIComponent(walks)}`);
  await expect(page.locator(".note")).toHaveCount(2);
});

test("the switches ask first, and the site obeys all three", async ({ page, browser }) => {
  test.setTimeout(60_000);
  const bob = addPerson("Bob");
  const post = addPost(addPerson(), {});
  await asAdmin(page, "/admin/switches");
  await page.getByRole("checkbox", { name: "New sign-ups" }).click();
  await expect(box(page)).toContainText("Turn off new sign-ups?");
  await box(page).getByRole("button", { name: "Cancel" }).click();
  await expect(page.getByRole("checkbox", { name: "New sign-ups" })).toBeChecked();
  await expect(page.getByRole("checkbox", { name: "New sign-ups" })).toBeFocused();
  for (const label of ["New sign-ups", "Comments"]) {
    await page.getByRole("checkbox", { name: label }).click();
    await box(page).getByRole("button", { name: "Turn off" }).click();
    await expect(box(page)).toHaveCount(0);
    await expect(page.getByRole("checkbox", { name: label })).not.toBeChecked();
  }
  await page.getByRole("checkbox", { name: "Notice" }).click();
  await box(page).getByLabel("Notice").fill("Closed on <b>Sunday</b>,\nback on Monday.");
  await box(page).getByRole("button", { name: "Show it" }).click();
  await news(page, "Saved.");

  await inNewBrowser(browser, async (reader) => {
    const notice = reader.getByRole("complementary", { name: "Notice" });
    for (const path of ["/", "/zzzzz", "/signup"]) {
      await reader.goto(path);
      await expect(notice).toHaveText("Closed on <b>Sunday</b>, back on Monday.");
      // Seen at once: the page starts at the top.
      await expect(notice).toBeInViewport({ ratio: 1 });
    }
    await expect(reader.getByText("New sign-ups are closed right now.")).toBeVisible();
    expect(await axeProblems(reader)).toEqual([]);
    await signIn(reader, bob.email, SAMPLE_PASSWORD, `/login?next=/posts/${post}`);
    await expect(reader).toHaveURL(`/posts/${post}`);
    await expect(reader.getByLabel("Add a comment")).toHaveCount(0);

    // A second window with the switches of before.
    await inNewBrowser(browser, async (old) => {
      await asAdmin(old, "/admin/switches");
      await page.getByRole("checkbox", { name: "Notice" }).click();
      await box(page).getByLabel("Notice").fill("");
      await box(page).getByRole("button", { name: "Save notice" }).click();
      await expect(page.getByRole("checkbox", { name: "Notice" })).not.toBeChecked();
      await old.getByRole("checkbox", { name: "Comments" }).click();
      await box(old).getByRole("button", { name: "Turn on" }).click();
      await news(old, "This changed in the meantime, so nothing was done.");
      await expect(old.getByRole("checkbox", { name: "Notice" })).not.toBeChecked();
    });
    await reader.reload();
    await expect(notice).toHaveCount(0);
  });
  expect(sql("select comments_open, signups_open from blog.site_settings")).toBe("f|f");
});

// ---- looks and keyboard ------------------------------------------------------------------------

for (const [device, width] of [
  ["computer", 1440],
  ["phone", 375],
] as const) {
  test(`every admin page on a ${device}: fits, and has no axe problems`, async ({ browser }) => {
    test.setTimeout(120_000);
    const ann = addPerson("Ann");
    const long = addPost(ann, { name: `Donaudampfschifffahrtsgesellschaftskapitaen${"x".repeat(60)}` });
    sql(`update blog.posts set hidden_at = now(), hidden_reason = 'Too long' where id = '${long}'`);
    const comment = addComment(addPost(ann, {}), ann, "Hm");
    addReport(addPerson(), { comment }, "Spam");
    for (const colorScheme of ["light", "dark"] as const) {
      const context = await browser.newContext({ viewport: { width, height: 800 }, colorScheme });
      await context.addCookies(cookies);
      const page = await context.newPage();
      const broken: string[] = [];
      page.on("console", (message) => message.type() === "error" && broken.push(message.text()));
      page.on("pageerror", (error) => broken.push(error.message));
      for (const [path, heading] of SECTIONS) {
        await page.goto(path);
        await expect(page.getByRole("heading", { name: heading, exact: true })).toBeVisible();
        const over = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
        expect(over, `${path} is too wide`).toBeLessThanOrEqual(0);
        expect(await axeProblems(page), `${path} ${colorScheme}`).toEqual([]);
        await expect(
          page.getByRole("navigation", { name: "Admin" }).locator("[aria-current]"),
        ).toBeInViewport();
      }
      await page.goto("/admin/comments");
      await page.getByRole("button", { name: "Hide the comment by Ann" }).first().click();
      expect(await axeProblems(page), `box ${colorScheme}`).toEqual([]);
      expect(broken).toEqual([]);
      await context.close();
    }
  });
}

test("with the keyboard only: hide a post, and the focus never gets lost", async ({ page }) => {
  const title = name("By keyboard");
  const post = addPost(addPerson(), { name: title });
  await asAdmin(page, `/admin/posts?id=${post}`);
  const hide = page.getByRole("button", { name: `Hide ${title}` });
  await hide.focus();
  await page.keyboard.press("Enter");
  await expect(box(page).getByRole("heading")).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(box(page)).toHaveCount(0);
  await expect(hide).toBeFocused();
  await page.keyboard.press("Enter");
  await page.keyboard.press("Tab");
  await page.keyboard.type("Because");
  await page.keyboard.press("Tab");
  await page.keyboard.press("Enter");
  await news(page, "Hidden.");
  await expect(page.locator(".admin-news")).toBeFocused();
  expect(sql(`select hidden_reason from blog.posts where id = '${post}'`)).toBe("Because");
});
