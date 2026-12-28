import { expect, test } from "@playwright/test";
import { addPerson, addPost, SAMPLE_PASSWORD, signIn, sql } from "./helpers";
import { totp } from "./totp.mjs";

/** The site has its public settings, but the secret key is missing (here: the wrong key). */

test("without the secret key everything works but deleting an account, and the page says so", async ({
  page,
}) => {
  const person = addPerson("Odd Socks");
  await signIn(page, person.email, SAMPLE_PASSWORD, "/login?next=/settings");
  await expect(page).toHaveURL("/settings");
  await expect(page.getByText("Deleting an account is not possible right now.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Delete my account" })).toHaveCount(0);

  await page.getByLabel("About you").fill("Still works.");
  await page.getByRole("button", { name: "Save profile" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Saved." })).toBeVisible();
  const file = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download my data" }).click();
  await file;
});

test("without the secret key nothing can be deleted forever, and the page says why", async ({ page }) => {
  const admin = addPerson("Keyless Admin");
  const secret = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  sql(`insert into blog.admins (user_id) values ('${admin.id}');
       insert into auth.mfa_factors (id, user_id, friendly_name, factor_type, status, secret, created_at, updated_at)
       values (gen_random_uuid(), '${admin.id}', 'Phone', 'totp', 'verified', '${secret}', now(), now())`);
  const post = addPost(admin, { name: "Stays here" });
  sql(`update blog.posts set hidden_at = now(), hidden_reason = 'x' where id = '${post}'`);
  await signIn(
    page,
    admin.email,
    SAMPLE_PASSWORD,
    `/login?next=${encodeURIComponent(`/admin/posts?id=${post}`)}`,
  );
  await page.getByLabel("Code from the app").fill(totp(secret));
  await page.getByRole("button", { name: "Go on" }).click();
  await expect(page.getByText("Deleting it forever is not possible now: the secret key")).toBeVisible();
  await expect(page.getByRole("button", { name: "Delete forever" })).toHaveCount(0);
  const answer = await page.request.post("/admin/do", {
    data: { do: "delete-post", id: post, title: "Stays here" },
    headers: { origin: "http://localhost:54420" },
  });
  expect(await answer.json()).toEqual({
    problem: "Deleting is not possible: the secret key of the site is missing.",
  });
  expect(sql(`select count(*) from blog.posts where id = '${post}'`)).toBe("1");
  sql("delete from blog.admins");
});
