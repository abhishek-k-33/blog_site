// Two real connections at the same moment.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { setTimeout as sleep } from "node:timers/promises";
import { Session, applyMigrations, createDatabase } from "./db.mjs";

const DB = "concurrency";
const user = "10000000-0000-4000-8000-000000000001";
const post = "20000000-0000-4000-8000-000000000001";
let a, b, watcher;

before(async () => {
    createDatabase(DB);
    applyMigrations(DB);
    [a, b, watcher] = [new Session(DB), new Session(DB), new Session(DB)];
    await a.must(`insert into auth.users (id) values ('${user}')`);
    await a.must(`insert into blog.posts (id, owner_id, title, status) values ('${post}', '${user}', 'x', 'published')`);
});
after(() => [a, b, watcher].forEach((s) => s?.close()));

const signIn = async (s) => {
    await s.must("begin");
    await s.must(`select set_config('request.jwt.claims', '{"sub":"${user}","aal":"aal1"}', true)`);
    await s.must("set local role authenticated");
};
const waitForLock = async () => {
    for (let i = 0; i < 100; i++) {
        const r = await watcher.must(`select count(*) from pg_stat_activity where datname = '${DB}' and wait_event_type = 'Lock'`);
        if (r.rows[0][0] === "1") return;
        await sleep(50);
    }
    assert.fail("the second connection never had to wait");
};

for (const [name, first, second, total] of [
    ["add up without losing any", 20, 15, "35"],
    ["never pass 50", 10, 50, "50"],
]) {
    test(`two claps at once ${name}`, async () => {
        await signIn(a);
        await signIn(b);
        await a.must(`select blog.add_claps('${post}', ${first})`);
        const waiting = b.must(`select blog.add_claps('${post}', ${second})`);
        await waitForLock();
        await a.must("commit");
        assert.equal((await waiting).rows[0][0], total);
        await b.must("commit");
        assert.equal((await watcher.must("select count from blog.claps")).rows[0][0], total);
        await watcher.must("delete from blog.claps");
    });
}

test("two saves at once: one wins, the other is told", async () => {
    const save = (text) => `select blog.save_post('${post}', (select edit_version from blog.posts where id = '${post}'), '${text}', '')`;
    await signIn(a);
    await signIn(b);
    assert.equal((await a.must(save("first"))).rows[0][0], "1");
    const waiting = b.must(save("second"));
    await waitForLock();
    await a.must("commit");
    assert.equal((await waiting).rows[0][0], "");
    await b.must("commit");
    assert.equal((await watcher.must("select title from blog.post_edits")).rows[0][0], "first");
});

test("comments at the same moment cannot slip past the limit", async () => {
    const add = `insert into blog.comments (post_id, body) values ('${post}', 'x')`;
    await a.must(`insert into blog.comments (post_id, author_id, body) select '${post}', '${user}', 'x' from generate_series(1, 19)`);
    await signIn(a);
    await signIn(b);
    await a.must(add);
    const waiting = b.query(add);
    await waitForLock();
    await a.must("commit");
    assert.equal((await waiting).code, "PT429");
    await b.must("rollback");
    assert.equal((await watcher.must("select count(*) from blog.comments")).rows[0][0], "20");
});

test("the same batch of claps twice at the same moment counts once", async () => {
    const add = `select blog.add_claps('${post}', 3, '${user}')`;
    await signIn(a);
    await signIn(b);
    await a.must(add);
    const waiting = b.must(add);
    await waitForLock();
    await a.must("commit");
    assert.equal((await waiting).rows[0][0], "3");
    await b.must("commit");
});
