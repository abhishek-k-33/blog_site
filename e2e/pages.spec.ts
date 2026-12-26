import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { linkFor, newEmail, newPerson, signIn, signUp, stack } from "./helpers";

type State = Awaited<ReturnType<BrowserContext["storageState"]>>;
const states: Record<"out" | "unconfirmed" | "unnamed" | "reset" | "in" | "mossy", State | undefined> = {
  out: undefined,
  unconfirmed: undefined,
  unnamed: undefined,
  reset: undefined,
  in: undefined,
  mossy: undefined,
};

/** A post from e2e/sample.sql. */
const post = (n: number) => `/posts/b0000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

const edit = (n: number) => post(n).replace("posts", "edit");

const PAGES: { path: string; as: keyof typeof states; status?: number }[] = [
  { path: "/", as: "out" },
  { path: "/", as: "in" },
  { path: "/login", as: "out" },
  { path: "/login?problem=other-browser", as: "out" },
  { path: "/signup", as: "out" },
  { path: "/check-email", as: "unconfirmed" },
  { path: "/choose-name", as: "unnamed" },
  { path: "/forgot", as: "out" },
  { path: "/new-password", as: "reset" },
  { path: "/me", as: "unnamed" },
  { path: "/write", as: "in" },
  { path: "/me", as: "mossy" },
  { path: "/me/drafts", as: "mossy" },
  { path: "/me/drafts", as: "in" }, // none yet, with Mero
  { path: "/me/saved", as: "mossy" },
  { path: "/me/saved", as: "in" }, // none yet, with Mero
  { path: "/following", as: "mossy" },
  { path: "/following", as: "in" }, // none yet, with Mero
  { path: edit(14), as: "mossy" }, // public, with waiting changes
  { path: edit(23), as: "mossy" }, // a draft with a picture
  { path: `${edit(14)}/preview`, as: "mossy" },
  { path: `${post(8)}/published`, as: "mossy" },
  { path: post(14), as: "mossy" }, // your own, with Edit and Delete
  { path: "/search", as: "out" },
  { path: "/search?q=door", as: "out" },
  { path: "/search?q=paper+boats", as: "out" },
  { path: "/tags/Walks", as: "out" },
  { path: "/profile/papermoth", as: "out" },
  { path: "/profile/papermoth", as: "mossy" }, // followed
  { path: "/profile/greyheron", as: "out" },
  { path: post(1), as: "out" }, // long, with comments
  { path: post(1), as: "mossy" }, // with every button
  { path: post(2), as: "in" }, // one line
  { path: post(8), as: "mossy" }, // your own, with a hidden comment
  { path: post(7), as: "out" }, // picture, table, code
  { path: post(17), as: "out" }, // a word longer than the sheet
  { path: post(19), as: "mossy" }, // hidden, seen by its author
  { path: post(21), as: "out" }, // from the old site, with a cover
  { path: "/no-such-page", as: "in", status: 404 },
];

test.beforeAll(async ({ browser }) => {
  const visit = async (work: (page: Page, context: BrowserContext) => Promise<void>) => {
    const context = await browser.newContext({ baseURL: "http://localhost:54420" });
    await work(await context.newPage(), context);
    await context.close();
  };
  const email = newEmail();
  await visit(async (page, context) => {
    await signUp(page, email);
    states.unconfirmed = await context.storageState();
    await page.goto(await linkFor(email));
    await page.waitForURL(/choose-name/);
    states.unnamed = await context.storageState();
  });
  await visit(async (page, context) => {
    await page.goto("/forgot");
    await page.getByLabel("Email").fill(email);
    await page.getByRole("button", { name: "Send me a link" }).click();
    await page.waitForURL("/check-email");
    await page.goto(await linkFor(email, 2));
    await page.waitForURL("/new-password");
    states.reset = await context.storageState();
  });
  await visit(async (page, context) => {
    await newPerson(page);
    states.in = await context.storageState();
  });
  await visit(async (page, context) => {
    await signIn(page, "mossy@example.com", "soup-and-paper");
    await page.waitForURL("/");
    states.mossy = await context.storageState();
  });
});

/**
 * axe cannot see paper drawn with border-image: it compares text on amber paper with the
 * desk behind it. For those texts we check the ink colour instead (10.5 to 1 on amber,
 * DESIGN.md part 2). Every other rule, and contrast everywhere else, is left to axe.
 */
async function axeProblems(page: Page): Promise<string[]> {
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

for (const { path: address, as, status = 200 } of PAGES) {
  test(`${address} (${as}): fits, passes axe, clean console, in both themes`, async ({ browser }) => {
    for (const colorScheme of ["light", "dark"] as const) {
      const context = await browser.newContext({ colorScheme, storageState: states[as] });
      const page = await context.newPage();
      const problems: string[] = [];
      page.on("pageerror", (error) => problems.push(String(error)));
      page.on("console", (message) => {
        const expected = status === 404 && message.text().includes("404 (Not Found)");
        if (["error", "warning"].includes(message.type()) && !expected) problems.push(message.text());
      });

      for (const width of [320, 375, 768, 1440]) {
        await page.setViewportSize({ width, height: 800 });
        const response = await page.goto(address);
        expect(response?.status()).toBe(status);
        expect(new URL(page.url()).pathname).toBe(new URL(address, page.url()).pathname);

        if (/^\/(write|edit\/[^/]+$)/.test(address)) {
          await expect(page.getByRole("textbox", { name: "Your post" })).toBeEditable();
        }

        const where = `${colorScheme} at ${width}`;
        const sideways = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
        expect(sideways, `sideways overflow, ${where}`).toBeLessThanOrEqual(0);

        const small = await page.evaluate(() =>
          [...document.querySelectorAll<HTMLElement>("a, button, input:not([type=hidden])")]
            .filter((el) => el.offsetParent && !el.matches("p a, .link"))
            .map((el) => ({ name: el.outerHTML.slice(0, 80), box: el.getBoundingClientRect() }))
            .filter(({ box }) => box.width < 44 || box.height < 44)
            .map(({ name }) => name),
        );
        expect(small, `targets under 44px, ${where}`).toEqual([]);

        if (width === 375 || width === 1440) {
          expect(await axeProblems(page), `axe, ${where}`).toEqual([]);
        }
      }
      expect(problems).toEqual([]);
      await context.close();
    }
  });
}

test("the theme button works, is remembered, and is right before any script runs", async ({ browser }) => {
  const context = await browser.newContext({ colorScheme: "light" });
  const page = await context.newPage();
  const desk = () => page.evaluate(() => getComputedStyle(document.documentElement).backgroundColor);
  await page.goto("/");
  expect(await desk()).toBe("rgb(221, 230, 239)");
  await page.getByRole("button", { name: "Use dark theme" }).click();
  expect(await desk()).toBe("rgb(21, 30, 56)");
  await expect(page.getByRole("button", { name: "Use light theme" })).toBeFocused();
  await expect(page.getByRole("button", { name: "Use dark theme" })).toBeHidden();
  expect(await (await page.request.get("/")).text()).toContain('data-theme="dark"');
  await page.reload();
  expect(await desk()).toBe("rgb(21, 30, 56)");
  await context.close();
});

test("the keyboard reaches everything, with a visible focus ring", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/login");
  for (const name of [
    "miniblogs, home",
    "Use dark theme",
    "Just read",
    "Email",
    "Forgot it?",
    "Password",
    "Sign in",
  ]) {
    await page.keyboard.press("Tab");
    const focused = page.locator(":focus");
    await expect(focused).toHaveAccessibleName(name);
    expect(await focused.evaluate((el) => getComputedStyle(el).outlineWidth)).toBe("3px");
  }
});

test("no motion for people who ask for none", async ({ browser }) => {
  const context = await browser.newContext({ reducedMotion: "reduce" });
  const page = await context.newPage();
  await page.goto("/");
  const moving = await page.evaluate(() => document.getAnimations().length);
  expect(moving).toBe(0);
  await context.close();
});

test("security headers are on every page", async ({ request }) => {
  const nonces = new Set<string>();
  for (const address of ["/", "/login", "/no-such-page"]) {
    const headers = (await request.get(address)).headers();
    const csp = headers["content-security-policy"];
    expect(csp).toContain("default-src 'self'");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).not.toContain("unsafe-");
    nonces.add(/'nonce-([^']+)'/.exec(csp)![1]);
    expect(headers["x-content-type-options"]).toBe("nosniff");
    expect(headers["x-frame-options"]).toBe("DENY");
    expect(headers["referrer-policy"]).toBe("strict-origin-when-cross-origin");
    expect(headers["cache-control"]).toMatch(/private.*no-store/);
    expect(headers).not.toHaveProperty("x-powered-by");
  }
  expect(nonces.size).toBe(3);
});

test("no key of any kind reaches the browser", async ({ browser }) => {
  const check = (what: string, text: string) => {
    for (const key of Object.values(stack.keys)) expect(text.includes(key), `a key in ${what}`).toBe(false);
    expect(text, what).not.toMatch(/sb_(secret|publishable)_|service_role|SUPABASE_|eyJ[\w-]{10,}\.eyJ/);
  };

  // Every file the browser could ask for, including ones no page uses yet.
  const folder = path.join(process.cwd(), ".next", "static");
  const files = readdirSync(folder, { recursive: true, encoding: "utf8" }).filter((f) =>
    /\.(js|css|json|map)$/.test(f),
  );
  expect(files.length).toBeGreaterThan(5);
  for (const file of files) check(file, readFileSync(path.join(folder, file), "utf8"));

  // Every page with its headers, signed out and signed in.
  for (const { path: address, as } of PAGES) {
    const context = await browser.newContext({ storageState: states[as] });
    const response = await context.request.get(address);
    check(address, JSON.stringify(response.headers()) + (await response.text()));
    await context.close();
  }
});
