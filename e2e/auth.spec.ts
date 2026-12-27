import { expect, test, type Page } from "@playwright/test";
import {
  expectSignedIn,
  expectSignedOut,
  inNewBrowser,
  linkFor,
  mailsTo,
  newEmail,
  newPerson,
  newUsername,
  PASSWORD,
  signIn,
  signUp,
  sql,
  stack,
  stopAtGoogle,
} from "./helpers";

const alert = (page: Page) => page.getByRole("main").getByRole("alert");

test("sign up, confirm, choose a name, stay signed in, sign out", async ({ page }) => {
  const email = newEmail();
  await signUp(page, email);
  await expect(page.getByText(email)).toBeVisible();

  await page.goto(await linkFor(email));
  await expect(page).toHaveURL("/choose-name?next=%2F");
  await expect(page.getByText(/you are user_[0-9a-f]{12}/)).toBeVisible();
  const username = newUsername();
  await page.getByLabel("Username").fill(username);
  await page.getByLabel("Name on your posts").fill("Quiet Kettle");
  await page.getByRole("button", { name: "Save name" }).click();
  await expect(page).toHaveURL("/");
  await expectSignedIn(page);

  await page.reload();
  await expectSignedIn(page);
  await page.getByRole("link", { name: "Your page" }).click();
  await expect(page.getByRole("heading", { name: "Quiet Kettle" })).toBeVisible();
  await expect(page.getByText(`@${username}`)).toBeVisible();

  // The name page does not come back once a name is chosen.
  await page.goto("/choose-name");
  await expect(page).toHaveURL("/");

  await page.goto("/me");
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL("/");
  await expectSignedOut(page);
  await page.goto("/me");
  await expect(page).toHaveURL("/login?next=/me");
});

test("choosing a name: taken, reserved and wrong names; not now", async ({ page, browser }) => {
  const taken = await inNewBrowser(browser, (other) => newPerson(other));
  const email = newEmail();
  await signUp(page, email);
  await page.goto(await linkFor(email));

  const username = page.getByLabel("Username");
  const save = page.getByRole("button", { name: "Save name" });
  await page.getByLabel("Name on your posts").fill("Slow Train");
  for (const [name, message] of [
    ["ab", "at least 3"],
    ["slow train", "only letters"],
    ["Mero", "kept for the site"],
    [taken.username.toUpperCase(), "Someone already has"],
  ]) {
    await username.fill(name);
    await save.click();
    await expect(page.locator("#username-error")).toContainText(message);
    await expect(username).toBeFocused();
    await expect(username).toHaveValue(name);
    await expect(page.getByLabel("Name on your posts")).toHaveValue("Slow Train");
  }

  await page.getByRole("button", { name: "Not now" }).click();
  await expect(page).toHaveURL("/");
  // Signing in again does not ask again, but the choice stays open on "Your page".
  await page.context().clearCookies();
  await signIn(page, email);
  await expect(page).toHaveURL("/");
  await page.goto("/me");
  await expect(page.getByRole("link", { name: "Choose your name" })).toBeVisible();
});

test("wrong password and unknown address get the same answer", async ({ page, browser }) => {
  const person = await inNewBrowser(browser, (other) => newPerson(other));
  await signIn(page, person.email, "not-the-password");
  const answer = await alert(page).innerText();
  expect(answer).toBe("The email or the password is wrong.");
  await expect(page.getByLabel("Email")).toHaveValue(person.email);
  await signIn(page, newEmail(), "not-the-password");
  await expect(alert(page)).toHaveText(answer);
  await expectNoSession(page);
});

test("an unconfirmed address cannot sign in, and can get the link again", async ({ page, browser }) => {
  const email = newEmail();
  await inNewBrowser(browser, (other) => signUp(other, email).then(() => linkFor(email)));

  await signIn(page, email, "not-the-password");
  await expect(alert(page)).toHaveText("The email or the password is wrong.");
  await signIn(page, email);
  await expect(alert(page)).toContainText("not confirmed yet");
  await page.getByRole("link", { name: "Get the link again" }).click();

  // Supabase sends one email a minute to the same address; pretend the minute is over.
  sql(`update auth.users set confirmation_sent_at = now() - interval '2 minutes' where email = '${email}'`);
  await page.getByRole("button", { name: "Send it again" }).click();
  await expect(page.getByRole("main").getByRole("status")).toContainText("Use the newest email");
  await page.goto(await linkFor(email, 2));
  await expect(page).toHaveURL(/choose-name/);
});

test("signing up with an address that has an account reveals nothing", async ({ page, browser }) => {
  const person = await inNewBrowser(browser, (other) => newPerson(other));
  const before = (await mailsTo(person.email)).length;

  const outcome = async (email: string) => {
    await page.context().clearCookies();
    await signUp(page, email);
    const cookies = (await page.context().cookies()).map(({ name }) =>
      name.replace(/flow-[\w-]+-code/, "flow-ID-code"),
    );
    return {
      text: (await page.getByRole("main").innerText()).replaceAll(email, "EMAIL"),
      cookies: cookies.sort(),
    };
  };
  const fresh = newEmail();
  const forNew = await outcome(fresh);
  expect(await outcome(person.email)).toEqual(forNew);
  // Within a minute Supabase answers "too many emails", but only for a real, unconfirmed address.
  expect(await outcome(fresh)).toEqual(forNew);
  expect(await mailsTo(person.email)).toHaveLength(before);
  await signIn(page, person.email);
  await expectSignedIn(page);
});

test("forgot password: new one works, old one and other sessions do not", async ({ page, browser }) => {
  const person = await newPerson(page);
  await inNewBrowser(browser, async (other) => {
    await other.goto("/login");
    await other.getByRole("link", { name: "Forgot it?" }).click();
    await expect(other).toHaveURL("/forgot"); // both pages have an Email field
    await other.getByLabel("Email").fill(person.email);
    await other.getByRole("button", { name: "Send me a link" }).click();
    await expect(other).toHaveURL("/check-email");
    const known = (await other.getByRole("main").innerText()).replace(person.email, "EMAIL");

    await other.goto(await linkFor(person.email, 2));
    await expect(other).toHaveURL("/new-password");
    const field = other.getByLabel("New password");
    const save = other.getByRole("button", { name: "Save password" });
    await field.fill("short");
    await save.click();
    await expect(other.locator("#password-error")).toContainText("at least 8");
    await field.fill(PASSWORD);
    await save.click();
    await expect(other.locator("#password-error")).toContainText("old password");
    await field.fill("a-brand-new-password");
    await save.click();
    await expect(other.getByText("Your new password is saved")).toBeVisible();
    await expectSignedIn(other);

    // An address without an account sees exactly the same.
    await other.context().clearCookies();
    const nobody = newEmail();
    await other.goto("/forgot");
    await other.getByLabel("Email").fill(nobody);
    await other.getByRole("button", { name: "Send me a link" }).click();
    await expect(other).toHaveURL("/check-email");
    expect((await other.getByRole("main").innerText()).replace(nobody, "EMAIL")).toBe(known);
    expect(await mailsTo(nobody)).toHaveLength(0);
  });

  await page.reload();
  await expectSignedOut(page);
  await signIn(page, person.email, PASSWORD);
  await expect(alert(page)).toBeVisible();
  await signIn(page, person.email, "a-brand-new-password");
  await expectSignedIn(page);
});

test("a normal session cannot open the new password page", async ({ page }) => {
  await newPerson(page);
  await page.goto("/new-password");
  await expect(page).toHaveURL("/forgot?problem=expired");
});

test("old and used links explain themselves", async ({ page, browser }) => {
  const email = newEmail();
  await signUp(page, email);
  const link = await linkFor(email);
  await page.goto(link);
  await expect(page).toHaveURL(/choose-name/);
  await inNewBrowser(browser, async (other) => {
    await other.goto(link);
    await expect(other).toHaveURL("/login?problem=expired#top");
    await expect(alert(other)).toContainText("too old or was used already");
  });

  await page.context().clearCookies();
  await page.goto("/forgot");
  await page.getByLabel("Email").fill(email);
  await page.getByRole("button", { name: "Send me a link" }).click();
  await expect(page).toHaveURL("/check-email");
  const reset = await linkFor(email, 2);
  sql(`update auth.users set recovery_sent_at = now() - interval '3 days' where email = '${email}'`);
  await page.goto(reset);
  await expect(page).toHaveURL("/forgot?problem=expired#top");
  await expect(alert(page)).toContainText("Ask for a new one");

  for (const query of ["", "?code=made-up", "?token_hash=made-up&type=recovery", "?token_hash=x&type=sms"]) {
    await page.goto(`/auth/callback${query}`);
    await expect(alert(page)).toBeVisible();
    await expectNoSession(page);
  }
});

test("a link opened late still confirms the address, and says so", async ({ page }) => {
  const email = newEmail();
  await signUp(page, email);
  // The code for signing in is good for five minutes only, the link itself for longer.
  sql("update auth.flow_state set created_at = now() - interval '10 minutes'");
  await page.goto(await linkFor(email));
  await expect(page).toHaveURL("/login?problem=late#top");
  await expect(alert(page)).toContainText("that worked: sign in now");
  await expectNoSession(page);
  await signIn(page, email);
  await expect(page).toHaveURL(/choose-name/);
});

test("a link opened in another browser still confirms the address", async ({ page, browser }) => {
  const email = newEmail();
  await signUp(page, email);
  const link = await linkFor(email);
  await inNewBrowser(browser, async (other) => {
    await other.goto(link);
    await expect(alert(other)).toContainText("opened in a different browser");
    await expectNoSession(other);
    await signIn(other, email);
    await expect(other).toHaveURL(/choose-name/);
  });
});

test("the callback also takes links with token_hash", async ({ page }) => {
  const email = newEmail();
  await signUp(page, email);
  const token = new URL(await linkFor(email)).searchParams.get("token");
  await page.goto(`/auth/callback?token_hash=${token}&type=signup`);
  await expect(page).toHaveURL(/choose-name/);
});

test("a login code that lands on the home page is passed on", async ({ page }) => {
  await page.goto("/?code=made-up");
  await expect(page).toHaveURL(/\/login\?problem=/);
});

test("after signing in you go where you wanted, but never to another site", async ({ page }) => {
  const person = await newPerson(page);
  await page.context().clearCookies();
  await page.goto("/write");
  await expect(page).toHaveURL("/login?next=/write");
  await signIn(page, person.email, PASSWORD, "/login?next=%2Fwrite");
  await expect(page).toHaveURL("/write");

  for (const next of ["//evil.example", "/%5Cevil.example", "/%2F%2Fevil.example", "https://evil.example"]) {
    await page.context().clearCookies();
    await signIn(page, person.email, PASSWORD, `/login?next=${encodeURIComponent(next)}`);
    await expect(page).toHaveURL("/");
    // Already signed in: the page itself redirects.
    await page.goto(`/login?next=${encodeURIComponent(next)}`);
    await expect(page).toHaveURL("/");
  }
});

test("closed sign-ups: no form, a clear message, signing in still works", async ({ page, browser }) => {
  const person = await inNewBrowser(browser, (other) => newPerson(other));
  await page.goto("/signup");
  sql("update blog.site_settings set signups_open = false");
  try {
    // The form was already open when the switch was turned off.
    const email = newEmail();
    await page.getByLabel("Email").fill(email);
    await page.getByLabel("Password").fill(PASSWORD);
    await page.getByRole("button", { name: "Make my account" }).click();
    await expect(alert(page)).toContainText("New sign-ups are closed");
    expect(sql(`select count(*) from auth.users where email = '${email}'`)).toBe("0");

    await page.goto("/signup");
    await expect(page.getByRole("status")).toContainText("New sign-ups are closed");
    await expect(page.getByLabel("Email")).toHaveCount(0);

    // What Supabase answers when a new Google account is refused by the database.
    await page.goto("/auth/callback?error=server_error&error_code=unexpected_failure");
    await expect(alert(page)).toContainText("New sign-ups are closed");

    await signIn(page, person.email);
    await expectSignedIn(page);
  } finally {
    sql("update blog.site_settings set signups_open = true");
  }
});

test("a paused account can sign in and is told why it cannot write", async ({ page }) => {
  const email = newEmail();
  await signUp(page, email);
  await page.goto(await linkFor(email));
  await expect(page).toHaveURL(/choose-name/);
  sql(
    `insert into blog.account_pauses (user_id, reason) select id, 'Spam in comments' from auth.users where email = '${email}'`,
  );

  // The name form was already open.
  await page.getByLabel("Username").fill(newUsername());
  await page.getByLabel("Name on your posts").fill("Odd Socks");
  await page.getByRole("button", { name: "Save name" }).click();
  await expect(alert(page)).toContainText("Your account is paused");

  await page.context().clearCookies();
  await signIn(page, email);
  await expect(page).toHaveURL("/");
  await expect(page.getByRole("region", { name: "Your account is paused" })).toContainText(
    "Spam in comments",
  );
});

test("a missing profile is repaired at sign-in", async ({ page }) => {
  const person = await newPerson(page);
  sql(`delete from blog.profiles where username = '${person.username}'`);
  await page.goto("/me");
  await expect(page.getByText(/@user_[0-9a-f]{12}/)).toBeVisible();
});

test("two people at the same time never see each other's session", async ({ browser }) => {
  await inNewBrowser(browser, (a) =>
    inNewBrowser(browser, async (b) => {
      const first = await newPerson(a, "First Person");
      const second = await newPerson(b, "Second Person");
      const visit = async (page: Page, mine: string, other: string) => {
        for (let i = 0; i < 12; i++) {
          const response = await page.request.get("/me");
          const html = await response.text();
          expect(html).toContain(`@${mine}`.replace("@", ""));
          expect(html).not.toContain(other);
          expect(response.headers()["cache-control"]).toContain("private");
          expect(response.headers()["cache-control"]).toContain("no-store");
        }
      };
      await Promise.all([
        visit(a, first.username, second.username),
        visit(b, second.username, first.username),
        visit(a, first.username, second.username),
        visit(b, second.username, first.username),
      ]);
    }),
  );
});

test("an expiring session is renewed; a forged one is not accepted", async ({ page, context }) => {
  await newPerson(page);
  const parts = (await context.cookies()).filter(({ name }) => /^session(\.\d)?$/.test(name));
  expect(parts.every((cookie) => cookie.httpOnly && cookie.sameSite === "Lax")).toBe(true);
  const value = parts
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((c) => c.value)
    .join("");
  const session = JSON.parse(Buffer.from(value.replace("base64-", ""), "base64url").toString());
  const put = async (changed: object) => {
    await context.clearCookies({ name: /^session/ });
    const text = `base64-${Buffer.from(JSON.stringify(changed)).toString("base64url")}`;
    const chunks = text.match(/.{1,3000}/g)!;
    const one = chunks.length === 1;
    await context.addCookies(
      chunks.map((chunk, i) => ({
        name: one ? "session" : `session.${i}`,
        value: chunk,
        url: "http://localhost:54420",
      })),
    );
    return text;
  };

  const old = await put({ ...session, expires_at: 1000 });
  await page.goto("/");
  await expectSignedIn(page);
  const renewed = (await context.cookies()).filter(({ name }) => /^session(\.\d)?$/.test(name));
  expect(renewed.map((c) => c.value).join("")).not.toBe(old);

  const [head, body, signature] = session.access_token.split(".");
  const claims = JSON.parse(Buffer.from(body, "base64url").toString());
  const forged = Buffer.from(JSON.stringify({ ...claims, aal: "aal2" })).toString("base64url");
  await put({ ...session, access_token: `${head}.${forged}.${signature}` });
  await page.goto("/");
  await expectSignedOut(page);
});

test("sign-out needs a real form post from this site", async ({ page }) => {
  await newPerson(page);
  await page.goto("/me");
  const field = await page
    .locator('form:has-text("Sign out") input[type=hidden]')
    .first()
    .getAttribute("name");
  const post = (origin: string) =>
    page.request.post("/me", { headers: { origin }, multipart: { [field!]: "" }, maxRedirects: 0 });

  expect((await post("https://evil.example")).ok()).toBe(false);
  await page.goto("/me");
  await expectSignedIn(page);

  // The same request from our own address does sign out, so the check above means something.
  expect((await post("http://localhost:54420")).status()).toBe(303);
  await page.goto("/");
  await expectSignedOut(page);
});

test("Google: the button starts the right login request", async ({ page }) => {
  // No real Google here: the trip ends at the address that the login server sends people to.
  const trip = await stopAtGoogle(page);
  await page.goto("/login?next=%2Fwrite");
  await page.getByRole("button", { name: "Continue with Google" }).click();
  const { start, google } = await trip.arrived();

  expect(start.origin).toBe(stack.gateway);
  expect(Object.fromEntries(start.searchParams)).toMatchObject({
    provider: "google",
    redirect_to: "http://localhost:54420/auth/callback",
    code_challenge_method: "s256",
  });
  expect(google.origin).toBe("https://accounts.google.com");
  expect(google.searchParams.get("client_id")).toBe("test-client");
  expect(google.searchParams.get("redirect_uri")).toBe(`${stack.gateway}/auth/v1/callback`);

  await page.goto("/auth/callback?error=access_denied&error_description=Call+this+number");
  await expect(alert(page)).toHaveText("Google sign-in did not finish. Try again, or use your email.");
  await expect(page.getByText("Call this number")).toHaveCount(0);
});

test.describe("without JavaScript", () => {
  test.use({ javaScriptEnabled: false });
  test("signing in, mistakes and Google still work", async ({ page, browser }) => {
    const person = await inNewBrowser(browser, (other) => newPerson(other));
    await signIn(page, person.email, "not-the-password");
    await expect(alert(page)).toBeVisible();
    await signIn(page, person.email);
    await expectSignedIn(page);

    await page.context().clearCookies();
    const google = page.waitForRequest((request) => request.url().startsWith("https://accounts.google.com/"));
    await page.goto("/login");
    await page.getByRole("button", { name: "Continue with Google" }).click();
    await google;
  });
});

async function expectNoSession(page: Page) {
  const names = (await page.context().cookies()).map(({ name }) => name);
  expect(names.filter((name) => /^session(\.\d)?$/.test(name))).toEqual([]);
}
