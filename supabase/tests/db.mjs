// Small psql wrapper for the tests, so no Postgres package is needed.
import { spawn, spawnSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

const { DB_TEST_ENGINE: engine, DB_TEST_CONTAINER: container } = process.env;
if (!engine || !container) throw new Error("Run these tests with: npm run test:db");

const here = import.meta.dirname;
const migrationsDir = path.join(here, "..", "migrations");

export const readSql = (...parts) => readFileSync(path.join(here, ...parts), "utf8");

export function exec(args, input) {
    const r = spawnSync(engine, ["exec", "-i", container, ...args], { input, encoding: "utf8", maxBuffer: 1e9 });
    if (r.status !== 0) throw new Error(`${args[0]} failed: ${r.stderr}`);
    return r.stdout;
}

// Runs a whole file in one transaction and stops at the first error.
export const runSql = (db, sql, { user = "postgres", single = true } = {}) =>
    exec(["psql", "-X", "-q", "-At", "-v", "ON_ERROR_STOP=1", ...(single ? ["-1"] : []), "-U", user, "-d", db], sql);

let rolesReady = false;
export function createDatabase(db) {
    runSql("postgres", `create database ${db}`, { user: "supabase_admin", single: false });
    // Roles belong to the whole server; test files run at the same time.
    const [roles, rest] = readSql("supabase-stub.sql").split("grant anon, authenticated, service_role to postgres;");
    if (!rolesReady) {
        runSql("postgres", `
            select pg_advisory_lock(1);
            select not exists (select 1 from pg_roles where rolname = 'anon') as missing \\gset
            \\if :missing
            ${roles}
            grant anon, authenticated, service_role to postgres;
            \\endif`, { user: "supabase_admin", single: false });
        rolesReady = true;
    }
    runSql(db, rest, { user: "supabase_admin" });
}

export function applyMigrations(db) {
    for (const file of readdirSync(migrationsDir).filter((f) => f.endsWith(".sql")).sort()) {
        runSql(db, readFileSync(path.join(migrationsDir, file), "utf8"));
    }
}

const END = "\x1eEND";

// One open connection. query() sends one statement at a time.
export class Session {
    constructor(db) {
        this.child = spawn(engine, ["exec", "-i", container, "psql", "-X", "-q", "-At", "-F", "\x1f",
            "-U", "supabase_admin", "-d", db]);
        this.buffer = "";
        this.stderr = "";
        this.child.stderr.on("data", (d) => { this.stderr += d; });
        this.child.stdout.on("data", (d) => {
            this.buffer += d;
            this.check?.();
        });
        this.child.on("close", () => this.fail?.(new Error(`psql closed: ${this.stderr}`)));
    }

    query(sql) {
        return new Promise((resolve, reject) => {
            this.fail = reject;
            this.check = () => {
                const end = this.buffer.indexOf(`${END}\n`);
                if (end === -1) return;
                const [out, status] = this.buffer.slice(0, end).split("\x1eSTATUS ");
                this.buffer = this.buffer.slice(end + END.length + 1);
                const [error, code, count, ...message] = status.trim().split(" ");
                resolve({
                    ok: error === "false", code, count: Number(count), message: message.join(" "),
                    rows: out === "" ? [] : out.replace(/\n$/, "").split("\n").map((r) => r.split("\x1f")),
                });
            };
            this.child.stdin.write(`${sql.trim().replace(/;$/, "")}\n;\n`
                + "\\echo \x1eSTATUS :ERROR :SQLSTATE :ROW_COUNT :LAST_ERROR_MESSAGE\n"
                + `\\echo ${END}\n`);
        });
    }

    async must(sql) {
        const r = await this.query(sql);
        if (!r.ok) throw new Error(`${r.code} ${r.message}\nin: ${sql}`);
        return r;
    }

    // Runs one statement the way the API does: database role + JWT claims.
    // Needs an open transaction. A failed statement undoes only itself.
    async as(who, sql) {
        const role = typeof who === "string" ? who : "authenticated";
        const claims = typeof who === "string" ? "" : JSON.stringify({ role, aal: "aal1", ...who, sub: who.id });
        await this.must("savepoint one");
        await this.must(`select set_config('request.jwt.claims', '${claims}', true)`);
        await this.must(`set local role ${role}`);
        const r = await this.query(sql);
        await this.must(r.ok ? "release one" : "rollback to one");
        await this.must("reset role");
        return r;
    }

    close() {
        this.fail = undefined;
        this.child.stdin.end("\\q\n");
    }
}
