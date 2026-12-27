import { expect, test } from "@playwright/test";
import { addPerson, SAMPLE_PASSWORD, signIn } from "./helpers";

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
