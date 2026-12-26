import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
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
