// The migrations and the copy script next to the old site's tables.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { Session, applyMigrations, createDatabase, exec, readSql, runSql } from "./db.mjs";

const DB = "beside_old";
const user = (n) => `a0000000-0000-4000-8000-00000000000${n}`;
const post = (n) => `c0000000-0000-4000-8000-00000000000${n}`;
const reply = (n) => `e0000000-0000-4000-8000-00000000000${n}`;
const OLD_TABLES = ["posts", "profiles", "follows", "bookmarks", "post_views", "responses", "post_settings"];

let db, original, report;
// Structure, rights and data of `public`, plus where each row physically is and
// which transaction wrote it: even rewriting a row with the same values shows.
const fingerprint = () => ({
    dump: exec(["pg_dump", "-U", "supabase_admin", "--schema=public", DB]).replace(/^\\(un)?restrict .*$/gm, ""),
    rows: OLD_TABLES.map((t) => runSql(DB, `select ctid, xmin, xmax, md5(t::text) from public.${t} t order by ctid`)),
});
const copyScript = () => readSql("..", "copy-old-data.sql");
const copy = () => runSql(DB, `set miniblogs.copy_confirmed = 'yes';\n${copyScript()}`, { single: false });
const rows = async (sql) => (await db.must(sql)).rows;

before(() => {
    createDatabase(DB);
    runSql(DB, readSql("..", "..", "supabase-schema.sql"));
    runSql(DB, readSql("old-data.sql"), { user: "supabase_admin" });
    original = fingerprint();
    applyMigrations(DB);
    db = new Session(DB);
});
after(() => db?.close());

test("migrations leave the old tables exactly as they were", async () => {
    assert.ok(original.dump.includes("Private &lt;life&gt;"));
    assert.deepEqual(fingerprint().dump, original.dump);
    assert.deepEqual(fingerprint().rows, original.rows);
    assert.deepEqual(await rows("select count(*) from blog.posts"), [["0"]]);
});
test("accounts from before the migration get a profile", async () => {
    const r = await rows("select username from blog.profiles order by id");
    assert.equal(r.length, 3);
    assert.equal(r[1][0], "taken");
});
test("the copy script refuses to run without confirmation", () => {
    assert.throws(() => runSql(DB, copyScript(), { single: false }), /Not confirmed/);
});
test("the copy leaves the old tables exactly as they were", () => {
    report = copy();
    assert.deepEqual(fingerprint().dump, original.dump);
    assert.deepEqual(fingerprint().rows, original.rows);
});
test("all real posts are copied with id, date and numbers; system rows are not", async () => {
    assert.deepEqual(await rows(`select n.id, n.title, n.status, coalesce(n.owner_id::text, ''), coalesce(n.legacy_author_name, ''), n.legacy_claps, n.legacy_views
        from blog.posts n join public.posts o on o.id = n.id and o.created_at = n.created_at and o.created_at = n.published_at and o.created_at = n.updated_at
        order by n.id`), [
        [post(1), "Private <life>", "published", user(1), "", "7", "90"],
        [post(2), "Public", "published", user(2), "", "0", "0"],
        [post(3), "By name only", "published", "", "Two", "0", "0"],
        [post(4), "Untitled", "published", "", "Unknown author", "1", "1"],
        [post(5), "long ".repeat(100).trim(), "published", "", "Unknown author", "0", "0"],
    ]);
    assert.deepEqual(await rows("select count(*) from blog.posts"), [["5"]]);
    assert.deepEqual(await rows(`select length(content) from blog.posts where id = '${post(5)}'`), [["440000"]]);
});
test("no email from the old tables reaches the new ones", () => {
    const dump = exec(["pg_dump", "-U", "supabase_admin", "--schema=blog", "--data-only", DB]);
    assert.ok(dump.includes("By name only"));
    assert.ok(!dump.includes("@example.test"));
});
test("covers and tags are cleaned", async () => {
    assert.deepEqual(await rows("select coalesce(cover_url, '-') from blog.posts order by id"),
        [["/uploads/a.png"], ["https://example.test/c.png"], ["-"], ["data:image/png;base64,AAAA"], ["-"]]);
    assert.deepEqual(await rows(`select t.name from blog.post_tags pt join blog.tags t on t.id = pt.tag_id where pt.post_id = '${post(1)}' order by 1`),
        [["Long tag that goes on and on and on and"], ["Soup"]]);
});
test("profiles keep name, privacy and username when possible", async () => {
    const r = await rows(`select p.username, p.display_name, p.is_private, d.bio, coalesce(d.avatar_url, '-')
        from blog.profiles p join blog.profile_details d using (id) order by p.id`);
    assert.deepEqual(r[1], ["two", "Two", "f", "", "https://example.test/a.png"]);
    // Two old profiles want "one": exactly one gets it.
    assert.equal([r[0][0], r[2][0]].filter((u) => u === "one").length, 1);
    assert.deepEqual(r[0].slice(1), ["One & Only", "t", "Hi", "-"]);
    assert.ok(!r[2][1].includes("@"));
});
test("an old comment that was only clapped does not look edited", async () => {
    const r = await db.must("select count(*), count(*) filter (where updated_at <> created_at) from blog.comments");
    assert.ok(Number(r.rows[0][0]) > 0);
    assert.equal(r.rows[0][1], "0");
});
test("follows, bookmarks and responses are copied where both sides exist", async () => {
    assert.deepEqual(await rows("select follower_id, following_id from blog.follows order by 1"), [[user(1), user(2)], [user(2), user(1)]]);
    assert.deepEqual(await rows("select user_id, post_id from blog.bookmarks order by 1"), [[user(1), post(3)], [user(2), post(1)]]);
    assert.deepEqual(await rows(`select id, body, coalesce(parent_id::text, ''), coalesce(author_id::text, legacy_author_name), hidden_at is not null
        from blog.comments where post_id <> '${post(1)}' order by id`), [
        [reply(1), "Top & first", "", user(2), "f"],
        [reply(2), "Reply", reply(1), "Gone", "f"],
        [reply(3), "Deep reply", reply(1), user(2), "f"],
        [reply(4), "Hidden one", "", user(2), "t"],
        [reply(5), "Under closed post", "", user(2), "t"],
    ]);
});
test("what was only in system rows of the old site is copied too, and the real tables win", async () => {
    const only = "e0000000-0000-4000-8000-0000000000aa";
    assert.deepEqual(await rows(`select id = '${only}', body, coalesce(parent_id::text, ''), coalesce(author_id::text, legacy_author_name)
        from blog.comments where post_id = '${post(1)}' order by parent_id nulls first`), [
        ["t", "Only in the system row", "", user(2)],
        ["f", "Its reply", only, "Guest"],
    ]);
    assert.deepEqual(await rows(`select created_at = '2026-01-02T03:04:05Z' from blog.comments where id = '${only}'
        union all select created_at = '2026-01-02T03:04:05Z' from blog.follows where follower_id = '${user(2)}'`), [["t"], ["t"]]);
});
test("pictures are taken out of the login data, and nothing else", async () => {
    const r = await rows("select id, coalesce(raw_user_meta_data::text, '') from auth.users order by id");
    assert.deepEqual(r.map(([id, data]) => [id, data && JSON.parse(data)]), [
        [user(1), { display_name: "One" }],
        [user(2), { display_name: "Two", username: "taken", bio: null, social: { x: "y" } }],
        [user(3), ""],
    ]);
    assert.ok(report.includes("Accounts with pictures taken out of the login data|1|"), report);
    assert.ok(!report.includes("STILL TOO MUCH"));
});
test("a private author's copied post stays private", async () => {
    await db.must("begin");
    const r = await db.as("anon", "select id from blog.posts order by id");
    await db.must("rollback");
    assert.deepEqual(r.rows.flat(), [post(2), post(3), post(4), post(5)]);
});
test("the report gives counts and lists posts without an owner", () => {
    const lines = report.trim().split("\n");
    assert.ok(lines.includes("Real old posts|5|"), report);
    assert.ok(lines.includes("System rows skipped|5|"));
    assert.ok(lines.includes("Posts added in this run|5|"));
    assert.deepEqual(lines.filter((l) => l.startsWith("Post without a known owner")).map((l) => l.split("|")[2]), [post(3), post(4), post(5)]);
    assert.ok(!report.includes("@"));
});
test("a second run changes nothing, also not what people edited in v2", async () => {
    await db.must(`update blog.posts set title = 'Edited in v2' where id = '${post(2)}'`);
    await db.must(`update blog.profiles set is_private = false, username = 'renamed' where id = '${user(1)}'`);
    await db.must(`delete from blog.post_tags where post_id = '${post(1)}'`);
    const dump = () => exec(["pg_dump", "-U", "supabase_admin", "--schema=blog", "--data-only", "--inserts", "--exclude-table=blog.tags", DB])
        .replace(/^\\(un)?restrict .*$/gm, "").replace(/^SELECT pg_catalog.setval.*$/gm, "");
    const first = dump();
    copy();
    assert.equal(dump(), first);
    assert.deepEqual(fingerprint().rows, original.rows);
});
// Last, because even an undone update leaves a mark on the row.
test("the fingerprint would notice a single rewritten row", () => {
    runSql(DB, `update public.posts set title = title where id = '${post(1)}'`);
    const now = fingerprint();
    assert.deepEqual(now.rows.slice(1), original.rows.slice(1));
    assert.notDeepEqual(now.rows[0], original.rows[0]);
});
