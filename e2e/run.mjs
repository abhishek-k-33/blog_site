// End-to-end tests against a real login server on this computer.
//   pnpm test:e2e                 build, start everything, run all tests, clean up
//   pnpm test:e2e --no-build      use the last build
//   pnpm test:e2e --keep          start everything with sample posts and leave it running (Ctrl+C stops it)
//   pnpm test:e2e auth            only the files with "auth" in the name
//   pnpm test:e2e --shard=1/3     only the first of three parts (GitHub runs the three side by side)
import { spawn, spawnSync } from "node:child_process";
import { setTimeout as sleep } from "node:timers/promises";
import {
  APP_URL,
  DB_CONTAINER,
  engine,
  GATEWAY_URL,
  KEYS,
  loadSample,
  loadSampleAdmin,
  SAMPLE_ADMIN,
  SAMPLE_LOGIN,
  startStack,
  stopContainers,
} from "./stack.mjs";

const args = process.argv.slice(2).filter((arg) => arg !== "--");
const flag = (name) => args.includes(name) && args.splice(args.indexOf(name), 1).length > 0;
const noBuild = flag("--no-build");
const keep = flag("--keep");

let server;
const cleanUp = () => {
  server?.kill();
  stopContainers();
};
process.on("exit", cleanUp);
for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => process.exit(1));

/** A clean environment: nothing from this computer's own .env or shell can get in. */
const base = { PATH: process.env.PATH, HOME: process.env.HOME, NEXT_TELEMETRY_DISABLED: "1" };
const NO_SETTINGS = { SUPABASE_URL: "", SUPABASE_ANON_KEY: "", SUPABASE_SERVICE_ROLE_KEY: "", SITE_URL: "" };
const next = "node_modules/next/dist/bin/next";

async function startSite(env) {
  const { port } = new URL(APP_URL);
  server = spawn(process.execPath, [next, "start", "-H", "localhost", "-p", port], {
    env: { ...base, ...NO_SETTINGS, ...env },
    stdio: "inherit",
  });
  for (let i = 0; i < 80; i++) {
    if (
      await fetch(`${APP_URL}/icon.svg`).then(
        (r) => r.ok,
        () => false,
      )
    )
      return;
    await sleep(250);
  }
  throw new Error("The site did not start.");
}
const stopSite = () =>
  new Promise((resolve) => {
    server.once("exit", resolve);
    server.kill();
  });

const tests = (project) =>
  new Promise((resolve) => {
    // Each part has its own folder: Playwright empties it first, and with one for all the
    // traces of a failed test would be gone after the next part.
    const output = `test-results/${project}`;
    const child = spawn(
      "node_modules/.bin/playwright",
      ["test", "--project", project, "--output", output, "--pass-with-no-tests", ...args],
      {
        stdio: "inherit",
        env: {
          ...process.env,
          E2E: JSON.stringify({ engine, db: DB_CONTAINER, gateway: GATEWAY_URL, keys: KEYS }),
        },
      },
    );
    child.on("close", (code) => resolve(code ?? 1));
  });

if (!noBuild) {
  const built = spawnSync(process.execPath, [next, "build"], {
    env: { ...base, ...NO_SETTINGS },
    stdio: "inherit",
  });
  if (built.status !== 0) process.exit(1);
}

let failed = 0;
if (!keep) {
  await startSite({});
  failed += await tests("no-settings");
  await stopSite();
}

await startStack();
loadSample();
const settings = { SUPABASE_URL: GATEWAY_URL, SUPABASE_ANON_KEY: KEYS.anon, SITE_URL: APP_URL };
await startSite({ ...settings, SUPABASE_SERVICE_ROLE_KEY: KEYS.service });
if (keep) {
  loadSampleAdmin();
  console.log(`Sign in with ${SAMPLE_LOGIN.email} and the password ${SAMPLE_LOGIN.password}`);
  console.log(`The admin is ${SAMPLE_ADMIN.email}, with the same password. For a code: node e2e/totp.mjs`);
  console.log(`Running at ${APP_URL}. Emails: ${GATEWAY_URL}/mails. Ctrl+C stops everything.`);
  await new Promise(() => {});
}
failed += await tests("site");
// The public key in the wrong place must count as "missing", like no key at all.
await stopSite();
await startSite({ ...settings, SUPABASE_SERVICE_ROLE_KEY: KEYS.anon });
failed += await tests("no-secret-key");
console.log(failed === 0 ? "\nPASS: all end-to-end tests passed." : "\nFAIL: see the failed tests above.");
process.exit(failed === 0 ? 0 : 1);
