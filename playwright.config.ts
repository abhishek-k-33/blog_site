import { defineConfig } from "@playwright/test";

/** Started by e2e/run.mjs (pnpm test:e2e), which first starts the site and the login server. */
export default defineConfig({
  tsconfig: "./e2e/tsconfig.json",
  testDir: "e2e",
  workers: 1,
  timeout: 30_000,
  expect: { timeout: 7_000 },
  forbidOnly: Boolean(process.env.CI),
  reporter: "list",
  use: {
    baseURL: "http://localhost:54420",
    trace: "retain-on-failure",
    // Nothing outside this computer can be reached, not even by a redirect to Google.
    launchOptions: { args: ["--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost, EXCLUDE 127.0.0.1"] },
  },
  projects: [
    { name: "no-settings", testMatch: "no-settings.spec.ts" },
    { name: "site", testIgnore: "no-*.spec.ts" },
    { name: "no-secret-key", testMatch: "no-secret-key.spec.ts" },
  ],
});
