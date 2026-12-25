// Starts a throwaway Postgres, runs the database tests, removes it again.
// Usage: npm run test:db   (needs podman or docker)
import { spawnSync, spawn } from "node:child_process";
import { readdirSync } from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";
import path from "node:path";

const IMAGE = "docker.io/library/postgres:17-alpine"; // Supabase runs Postgres 17
const here = import.meta.dirname;
const name = `miniblogs-db-test-${process.pid}`;

const engine = [process.env.CONTAINER_ENGINE, "podman", "docker"].find(
    (cmd) => cmd && spawnSync(cmd, ["--version"]).status === 0
);
if (!engine) {
    console.error("FAIL: podman or docker is needed.");
    process.exit(1);
}

const run = (args) => spawnSync(engine, args, { encoding: "utf8" });
let cleaned = false;
const cleanUp = () => {
    if (!cleaned) run(["rm", "-f", "-v", name]);
    cleaned = true;
};
process.on("exit", cleanUp);
for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => process.exit(1));

// No network at all, so nothing in here can reach a real database.
const started = run([
    "run", "-d", "--name", name, "--network", "none", "--memory", "512m",
    "-e", "POSTGRES_USER=supabase_admin", "-e", "POSTGRES_HOST_AUTH_METHOD=trust",
    IMAGE, "-c", "fsync=off", "-c", "shared_buffers=64MB",
]);
if (started.status !== 0) {
    console.error(`FAIL: the container did not start.\n${started.stderr}`);
    process.exit(1);
}

// During setup Postgres answers on its socket only; 127.0.0.1 means it is done.
let ready = false;
for (let i = 0; i < 120 && !ready; i++) {
    ready = run(["exec", name, "pg_isready", "-q", "-h", "127.0.0.1"]).status === 0;
    if (!ready) await sleep(250);
}
if (!ready) {
    console.error("FAIL: Postgres did not become ready.");
    process.exit(1);
}

const files = readdirSync(here).filter((f) => f.endsWith(".tests.mjs")).map((f) => path.join(here, f));
const child = spawn(process.execPath, ["--test", "--test-reporter=spec", ...files], {
    stdio: "inherit",
    env: { ...process.env, DB_TEST_ENGINE: engine, DB_TEST_CONTAINER: name },
});
const code = await new Promise((resolve) => child.on("close", (c) => resolve(c ?? 1)));
console.log(code === 0 ? "\nPASS: all database tests passed." : "\nFAIL: see the failed tests above.");
process.exit(code);
