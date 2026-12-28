import { expect, test } from "@playwright/test";

/** The site was started without any Supabase settings. */

test("the site still opens, and says that sign-in is off", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Write one line. Or a whole page." })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Did not load" })).toBeVisible();
  for (const address of ["/login", "/signup", "/forgot"]) {
    expect((await page.goto(address))?.status()).toBe(200);
    await expect(page.getByRole("main").getByRole("alert")).toHaveText("Sign-in is switched off right now.");
    await expect(page.getByLabel("Email")).toHaveCount(0);
  }
});

test("pages for signed-in people lead to sign-in", async ({ page }) => {
  for (const address of [
    "/me",
    "/settings",
    "/write",
    "/choose-name",
    "/new-password",
    "/check-email",
    "/auth/callback?code=x",
  ]) {
    await page.goto(address);
    await expect(page.getByRole("main").getByRole("alert")).toBeVisible();
  }
});

test("the pages about the site need no settings", async ({ page }) => {
  await page.goto("/");
  const footer = page.getByRole("navigation", { name: "About this site" });
  for (const [link, title] of [
    ["About", "About miniblogs"],
    ["Privacy", "Privacy"],
  ]) {
    await footer.getByRole("link", { name: link }).click();
    await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
  }
});
