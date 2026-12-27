import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import AxeBuilder from "@axe-core/playwright";
import { expect, type Browser, type BrowserContext, type Page } from "@playwright/test";

if (!process.env.E2E) throw new Error("Start these tests with: pnpm test:e2e");
export const stack = JSON.parse(process.env.E2E) as {
  engine: string;
  db: string;
  gateway: string;
  keys: { anon: string; service: string };
};

export const PASSWORD = "a-long-password";
let count = 0;
export const newEmail = () => `person${Date.now()}x${count++}@example.com`;
export const newUsername = () => `p${Date.now().toString(36)}${count++}`;

/** Runs SQL in the test database, as the database owner. */
export function sql(text: string): string {
  const args = ["exec", "-i", stack.db, "psql", "-X", "-qAt", "-v", "ON_ERROR_STOP=1"];
  const result = spawnSync(
    stack.engine,
    [...args, "-h", "127.0.0.1", "-p", "54422", "-U", "supabase_admin", "-d", "app"],
    { input: text, encoding: "utf8" },
  );
  if (result.status !== 0) throw new Error(result.stderr);
  return result.stdout.trim();
}

export async function mailsTo(email: string): Promise<string[]> {
  const mails: { to: string; text: string }[] = await (await fetch(`${stack.gateway}/mails`)).json();
  return mails.filter((mail) => mail.to === email).map((mail) => mail.text);
}

/** The link in the newest email to this address, once there are at least `atLeast` emails. */
export async function linkFor(email: string, atLeast = 1): Promise<string> {
  await expect.poll(async () => (await mailsTo(email)).length).toBeGreaterThanOrEqual(atLeast);
  const text = (await mailsTo(email)).at(-1)!;
  return /href="([^"]+)"/.exec(text)![1].replaceAll("&amp;", "&");
}

/** Fills in the sign-up form and waits for the answer, which also sets the cookies the link needs. */
export async function signUp(page: Page, email: string, password = PASSWORD) {
  await page.goto("/signup");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Make my account" }).click();
  await expect(page).toHaveURL("/check-email");
}

export async function signIn(page: Page, email: string, password = PASSWORD, path = "/login") {
  await page.goto(path);
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
}

export type Person = { email: string; username: string; name: string };

/** A complete account, made through the website. The page ends up signed in, on the home page. */
export async function newPerson(page: Page, name = "Paper Moth"): Promise<Person> {
  const person = { email: newEmail(), username: newUsername(), name };
  await signUp(page, person.email);
  await page.goto(await linkFor(person.email));
  await page.getByLabel("Username").fill(person.username);
  await page.getByLabel("Name on your posts").fill(name);
  await page.getByRole("button", { name: "Save name" }).click();
  await expect(page).toHaveURL("/");
  return person;
}

export const expectSignedIn = (page: Page) =>
  expect(page.getByRole("link", { name: "Your page" })).toBeVisible();
export const expectSignedOut = (page: Page) =>
  expect(page.getByRole("banner").getByRole("link", { name: "Sign in" })).toBeVisible();

export async function inNewBrowser<T>(
  browser: Browser,
  work: (page: Page, context: BrowserContext) => Promise<T>,
) {
  const context = await browser.newContext();
  try {
    return await work(await context.newPage(), context);
  } finally {
    await context.close();
  }
}

export const SAMPLE_PASSWORD = "soup-and-paper";

/** A confirmed account straight in the database, for tests that are not about signing up. */
export function addPerson(name = "writer") {
  const id = randomUUID();
  const username = newUsername();
  const email = `${username}@example.com`;
  sql(`insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
         raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
         confirmation_token, recovery_token, email_change_token_new, email_change)
       values ('00000000-0000-0000-0000-000000000000', '${id}', 'authenticated', 'authenticated', '${email}',
         crypt('${SAMPLE_PASSWORD}', gen_salt('bf', 4)), now(), '{"provider":"email","providers":["email"]}',
         '{"username":"${username}","display_name":"${name}"}', now(), now(), '', '', '', '');
       insert into auth.identities (provider_id, user_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
       values ('${id}', '${id}', '{"sub":"${id}","email":"${email}","email_verified":true}', 'email', now(), now(), now());`);
  return { id, username, email, name };
}

export type Account = ReturnType<typeof addPerson>;

export const quoted = (text: string) => `$q$${text}$q$`;

export function addPost(
  owner: { id: string },
  { content = "<p>x</p>", name = "Test post", status = "published", imported = false },
) {
  const id = randomUUID();
  sql(`insert into blog.posts (id, owner_id, title, content, status, published_at, imported)
       values ('${id}', '${owner.id}', ${quoted(name)}, ${quoted(content)}, '${status}', now(), ${imported})`);
  return id;
}

/**
 * Lets the page go to Google as far as possible here. The login server really answers, and
 * its answer (the address at Google) is kept. Then the page gets a small page instead of a
 * trip to a site that cannot be reached, whose error page would arrive at any moment and
 * interrupt the next step. Call before the button is pressed.
 */
export async function stopAtGoogle(page: Page) {
  const trip: { start?: URL; google?: URL } = {};
  await page.route("**/auth/v1/authorize?*", async (route) => {
    const answer = await route.fetch({ maxRedirects: 0 });
    trip.start = new URL(route.request().url());
    trip.google = new URL(answer.headers().location);
    await route.fulfill({ contentType: "text/html", body: "<title>Google</title>" });
  });
  return {
    /** Both addresses, once the browser stands still. */
    async arrived() {
      await expect(page).toHaveTitle("Google");
      return trip as Required<typeof trip>;
    },
  };
}

/**
 * axe cannot see paper drawn with border-image: it compares text on amber paper with the
 * desk behind it. For those texts we check the ink colour instead (10.5 to 1 on amber,
 * DESIGN.md part 2). Every other rule, and contrast everywhere else, is left to axe.
 */
export async function axeProblems(page: Page): Promise<string[]> {
  const { violations } = await new AxeBuilder({ page }).analyze();
  const found: string[] = [];
  for (const { id, nodes } of violations) {
    for (const { target, html } of nodes) {
      const inkOnAmber =
        id === "color-contrast" &&
        (await page.locator(String(target[0])).evaluate((el) => {
          const paper = el.closest(".btn, .sheet");
          return (
            Boolean(paper?.matches(".btn-strong, .sheet-amber")) &&
            getComputedStyle(el).color === "rgb(30, 24, 19)"
          );
        }));
      if (!inkOnAmber) found.push(`${id}: ${html}`);
    }
  }
  return found;
}

/** Everything the browser knows about its login. */
export const session = async (context: BrowserContext) =>
  (await context.cookies())
    .filter(({ name }) => /^session(\.\d)?$/.test(name))
    .sort((a, b) => a.name.localeCompare(b.name))
    .map(({ value }) => value)
    .join("");
export async function tokenOf(page: Page): Promise<string> {
  const value = (await session(page.context())).replace("base64-", "");
  return JSON.parse(Buffer.from(value, "base64url").toString()).access_token;
}

/** Makes the login server, the data API or the storage fail, until mended. */
export const breakIt = (what: { method: string; path: string; skip?: number; status?: number }) =>
  fetch(`${stack.gateway}/trouble`, { method: "POST", body: JSON.stringify(what) });
export const mend = () => fetch(`${stack.gateway}/trouble`, { method: "POST" });

export const DOT = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
  "base64",
);
/** Adds a picture with the rights of the person, like the editor does. Gives its name. */
export async function addPicture(page: Page, post: string) {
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
export const pictureStatus = async (name: string) =>
  (await fetch(`${stack.gateway}/storage/v1/object/public/post-pictures/${name}`)).status;

export const addComment = (post: string, author: Account, body: string, parent?: string) => {
  const id = randomUUID();
  sql(`insert into blog.comments (id, post_id, parent_id, author_id, body)
       values ('${id}', '${post}', ${parent ? `'${parent}'` : "null"}, '${author.id}', '${body}')`);
  return id;
};

/** An account that has only Google, and no password. */
export function addGooglePerson(name = "Goose") {
  const person = addPerson(name);
  sql(`update auth.users set encrypted_password = null,
         raw_app_meta_data = '{"provider":"google","providers":["google"]}' where id = '${person.id}';
       update auth.identities set provider = 'google', provider_id = 'google-${person.id}',
         identity_data = '{"sub":"google-${person.id}","email":"${person.email}","email_verified":true,
           "full_name":"Goose at Google","picture":"https://pictures.example/goose"}'
       where user_id = '${person.id}'`);
  return person;
}

export type Trip = Awaited<ReturnType<typeof stopAtGoogle>>;
/**
 * The way back. Only Google's own part is left out: the login server gets the person from
 * this SQL instead of from Google. The code, the exchange and the new session are real.
 */
export async function comeBackAs(page: Page, trip: Trip, person: Account) {
  const state = (await trip.arrived()).google.searchParams.get("state");
  const code = sql(`update auth.flow_state set user_id = '${person.id}', auth_code_issued_at = now()
                    where id = '${state}' returning auth_code`);
  expect(code).not.toBe("");
  await page.goto(`/auth/callback?code=${code}`);
}
