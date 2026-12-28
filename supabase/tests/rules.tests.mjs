// Who may do what. Every test runs in a transaction that is undone afterwards,
// as the real roles (anon, authenticated, ...) with JWT claims.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { Session, applyMigrations, createDatabase } from "./db.mjs";

const DB = "rules";
const uid = (n) => `10000000-0000-4000-8000-00000000000${n}`;
const pid = (n) => `20000000-0000-4000-8000-00000000000${n}`;
const cid = (n) => `30000000-0000-4000-8000-00000000000${n}`;

const ann = { id: uid(1) };                       // public, owns most posts
const bob = { id: uid(2) };                       // public, the "other user"
const pia = { id: uid(3) };                       // private profile
const owner = { id: uid(4), aal: "aal2" };        // admin after two-step login
const ownerNoMfa = { id: uid(4), aal: "aal1" };   // the same account without it
const outsiders = { anon: "anon", bob };

const PUBLIC = pid(1), DRAFT = pid(2), HIDDEN = pid(3), PRIVATE = pid(4), LEGACY = pid(5), PRIVATE_DRAFT = pid(6);
const SECRET_POSTS = [DRAFT, HIDDEN, PRIVATE, PRIVATE_DRAFT];
const OPEN_COMMENT = cid(1), HIDDEN_COMMENT = cid(2), COMMENT_ON_HIDDEN = cid(3), COMMENT_ON_PRIVATE = cid(4), PIA_COMMENT = cid(5);

let db;
const list = (ids) => ids.map((i) => `'${i}'`).join(",");
const sys = (sql) => db.must(sql);
const value = async (who, sql) => {
    const r = await db.as(who, sql);
    assert.ok(r.ok, `${r.code} ${r.message} in: ${sql}`);
    return r.rows[0]?.[0];
};
const allowed = async (who, sql, count) => {
    const r = await db.as(who, sql);
    assert.ok(r.ok, `should be allowed, got ${r.code} ${r.message}\nin: ${sql}`);
    if (count !== undefined) assert.equal(r.count, count, `rows for: ${sql}`);
    return r;
};
const refused = async (who, sql, code = "42501") => {
    const r = await db.as(who, sql);
    assert.equal(r.ok ? "allowed" : r.code, code, `${r.message}\nin: ${sql}`);
};
// Row-level security does not raise on update/delete, it matches no row.
const noEffect = async (who, sql) => {
    const r = await db.as(who, sql);
    assert.ok(!r.ok ? r.code === "42501" : r.count === 0, `should do nothing: ${sql}`);
};

before(async () => {
    createDatabase(DB);
    applyMigrations(DB);
    db = new Session(DB);
    const user = (id, username) => sys(`insert into auth.users (id, email, raw_user_meta_data)
        values ('${id}', '${username}@example.test', '{"username":"${username}","display_name":"${username}"}')`);
    await user(uid(1), "ann");
    await user(uid(2), "bob");
    await user(uid(3), "pia");
    await user(uid(4), "olive");
    await sys(`insert into blog.admins (user_id) values ('${uid(4)}')`);
    await sys(`update blog.profile_details set bio = 'bio of pia' where id = '${uid(3)}'`);
    await sys(`update blog.profiles set is_private = true where id = '${uid(3)}'`);
    await sys(`insert into blog.posts (id, owner_id, legacy_author_name, title, content, status, hidden_at, hidden_reason, imported, legacy_claps, legacy_views) values
        ('${PUBLIC}', '${uid(1)}', null, 'Public soup', '<p>zebra soup</p>', 'published', null, null, false, 0, 0),
        ('${DRAFT}', '${uid(1)}', null, 'Draft soup', '<p>zebra draft</p>', 'draft', null, null, false, 0, 0),
        ('${HIDDEN}', '${uid(1)}', null, 'Hidden soup', '<p>zebra hidden</p>', 'published', now(), 'broke a rule', false, 0, 0),
        ('${PRIVATE}', '${uid(3)}', null, 'Private soup', '<p>zebra private</p>', 'published', null, null, false, 0, 0),
        ('${LEGACY}', null, 'Old Author', 'Old soup', '<p>zebra old</p>', 'published', null, null, true, 5, 9),
        ('${PRIVATE_DRAFT}', '${uid(3)}', null, 'Private draft', 'zebra', 'draft', null, null, false, 0, 0)`);
    await sys(`insert into blog.comments (id, post_id, author_id, body, hidden_at, hidden_by_author) values
        ('${OPEN_COMMENT}', '${PUBLIC}', '${uid(2)}', 'open', null, false),
        ('${HIDDEN_COMMENT}', '${PUBLIC}', '${uid(3)}', 'hidden', now(), true),
        ('${COMMENT_ON_HIDDEN}', '${HIDDEN}', '${uid(1)}', 'on hidden', null, false),
        ('${COMMENT_ON_PRIVATE}', '${PRIVATE}', '${uid(3)}', 'on private', null, false),
        ('${PIA_COMMENT}', '${PUBLIC}', '${uid(3)}', 'from pia', null, false)`);
    await sys(`select blog_private.add_post_tags('${PUBLIC}', '{shared}'), blog_private.add_post_tags('${DRAFT}', '{shared,only-draft}'),
        blog_private.add_post_tags('${HIDDEN}', '{shared,only-hidden}'), blog_private.add_post_tags('${PRIVATE}', '{shared,only-private}')`);
    await sys(`insert into blog.claps (post_id, user_id, count) values ('${PUBLIC}', '${uid(2)}', 3), ('${HIDDEN}', '${uid(1)}', 4), ('${PRIVATE}', '${uid(3)}', 5)`);
    await sys(`insert into blog.bookmarks (user_id, post_id) values ('${uid(1)}', '${PUBLIC}'), ('${uid(3)}', '${PUBLIC}'), ('${uid(1)}', '${HIDDEN}')`);
    await sys(`insert into blog.follows (follower_id, following_id) values
        ('${uid(1)}', '${uid(2)}'), ('${uid(3)}', '${uid(1)}'), ('${uid(2)}', '${uid(3)}')`);
    await sys(`insert into blog.post_views (post_id, visitor_hash) values ('${PUBLIC}', '\\x01'), ('${HIDDEN}', '\\x01')`);
});
after(() => db?.close());

const check = (name, fn) => test(name, async () => {
    await db.must("begin");
    try {
        await fn();
    } finally {
        await db.must("rollback");
    }
});

// Reused below to prove that they fail when a rule is loosened ----------------

const draftsStayPrivate = async () => {
    for (const who of ["anon", bob, owner]) {
        assert.equal(await value(who, "select count(*) from blog.posts where status = 'draft'"), "0");
    }
};
const secretPostsStaySecret = async () => {
    for (const who of Object.values(outsiders)) {
        const ids = list(SECRET_POSTS);
        assert.equal(await value(who, `select count(*) from blog.posts where id in (${ids})`), "0", "posts");
        assert.equal(await value(who, `select count(*) from blog.comments where post_id in (${ids})`), "0", "comments");
        assert.equal(await value(who, `select count(*) from blog.post_tags where post_id in (${ids})`), "0", "post_tags");
        assert.equal(await value(who, "select count(*) from blog.tags where name like 'only-%'"), "0", "tags");
        assert.equal(await value(who, "select posts from blog.popular_tags() where name = 'shared'"), "1", "popular_tags");
        assert.equal(await value(who, `select count(*) from blog.post_counts(array[${ids}]::uuid[])`), "0", "counts");
        const found = await allowed(who, "select id from blog.search_posts('zebra') order by id");
        assert.deepEqual(found.rows.flat(), [PUBLIC, LEGACY], "search");
    }
};
const privateDetailsStayPrivate = async () => {
    for (const who of ["anon", bob, owner]) {
        assert.equal(await value(who, `select count(*) from blog.profile_details where id = '${pia.id}'`), "0");
    }
};
const bookmarksStayPrivate = async () => {
    assert.equal(await value(bob, "select count(*) from blog.bookmarks"), "0");
    assert.equal(await value(ann, `select count(*) from blog.bookmarks where user_id <> '${ann.id}'`), "0");
};
const othersCannotEdit = async () => {
    await noEffect(bob, `update blog.posts set title = 'mine now' where id = '${PUBLIC}'`);
    await noEffect(bob, `delete from blog.posts where id = '${PUBLIC}'`);
    await noEffect(ann, `update blog.comments set body = 'x' where id = '${OPEN_COMMENT}'`);
    await noEffect(ann, `delete from blog.comments where id = '${OPEN_COMMENT}'`);
};
const hiddenCommentsStayHidden = async () => {
    for (const who of Object.values(outsiders)) {
        assert.equal(await value(who, `select count(*) from blog.comments where id = '${HIDDEN_COMMENT}'`), "0");
    }
};
const reportsStayPrivate = async () => {
    await allowed(bob, `insert into blog.reports (post_id, reason) values ('${PUBLIC}', 'spam')`, 1);
    // Not even the admin with two-step login: who sent a report is in this table.
    for (const who of ["anon", bob, ann, ownerNoMfa, owner]) {
        for (const what of ["count(*)", "reporter_id"]) await refused(who, `select ${what} from blog.reports`);
    }
};
const logStaysPrivate = async () => {
    await allowed(owner, `select blog.admin_pause_user('${pia.id}', 'x')`);
    for (const [who, lines] of [[bob, "0"], [ownerNoMfa, "0"], [owner, "1"]]) {
        assert.equal(await value(who, "select count(*) from blog.admin_log"), lines);
    }
};
const pausedCannotWrite = async () => {
    await sys(`insert into blog.account_pauses (user_id, reason) values ('${bob.id}', 'spam')`);
    await refused(bob, "insert into blog.posts (title) values ('x')");
};
const tablesAllHaveRls = async () => {
    const r = await sys(`select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
        where n.nspname in ('blog', 'blog_private') and c.relkind in ('r', 'p') and not c.relrowsecurity`);
    assert.deepEqual(r.rows, []);
};
const functionsAreLockedDown = async () => {
    const r = await sys(`select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid = p.pronamespace
        where n.nspname in ('blog', 'blog_private') and (
            exists (select 1 from aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a where a.grantee = 0)
            or not coalesce(p.proconfig, '{}') @> array['search_path=""'])`);
    assert.deepEqual(r.rows, []);
};

// The schema itself ------------------------------------------------------------

check("every table has row-level security", async () => {
    await tablesAllHaveRls();
    assert.equal((await sys("select count(*) from pg_tables where schemaname = 'blog'")).rows[0][0], "16");
});
check("no function is open to PUBLIC and all have an empty search_path", functionsAreLockedDown);
check("SECURITY DEFINER functions: exact list each client role may call", async () => {
    const callable = async (role) => (await sys(`select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
        where n.nspname in ('blog', 'blog_private') and p.prosecdef and has_function_privilege('${role}', p.oid, 'execute')
        order by 1`)).rows.flat();
    assert.deepEqual(await callable("anon"), ["post_counts", "search_posts"]);
    assert.deepEqual(await callable("service_role"), ["account_pictures", "deleted_post_pictures"]);
    assert.deepEqual(await callable("authenticated"), [
        "account_summary", "add_claps", "admin_activity", "admin_comments", "admin_delete_post", "admin_dismiss_reports",
        "admin_hide_comment", "admin_hide_post", "admin_link_post_owner", "admin_merge_tags", "admin_overview",
        "admin_pause_user", "admin_people", "admin_posts", "admin_rename_tag", "admin_reports", "admin_restore_comment",
        "admin_restore_post", "admin_set_featured", "admin_tags", "admin_unpause_user", "admin_update_settings",
        "can_add_picture", "can_comment_on", "can_react_to_post", "can_write", "discard_edits", "ensure_my_profile",
        "has_password", "is_admin", "is_admin_account", "post_counts", "publish_post", "save_post", "search_posts", "set_comment_hidden", "set_post_tags"]);
});
check("table rights: exact list per client role", async () => {
    const r = await sys(`select grantee, privilege_type, string_agg(table_name, ' ' order by table_name)
        from information_schema.role_table_grants
        where table_schema in ('blog', 'blog_private') and grantee in ('anon', 'authenticated', 'service_role', 'PUBLIC')
        group by 1, 2 order by 1, 2`);
    assert.deepEqual(r.rows, [
        ["anon", "SELECT", "comments follows post_tags posts profile_details profiles site_settings tags"],
        ["authenticated", "DELETE", "bookmarks comments follows posts"],
        ["authenticated", "SELECT", "account_pauses admin_log bookmarks claps comments follows post_edits post_tags posts profile_details profiles site_settings tags"],
        ["service_role", "SELECT", "profiles site_settings"],
    ]);
});
check("every foreign key has an index that starts with its column", async () => {
    const r = await sys(`select c.conrelid::regclass, c.conname from pg_constraint c
        where c.contype = 'f' and c.connamespace = 'blog'::regnamespace and not exists (
            select 1 from pg_index i where i.indrelid = c.conrelid and i.indkey[0] = c.conkey[1])`);
    assert.deepEqual(r.rows, []);
});
check("the post rule in the policies equals can_read_post()", async () => {
    for (const who of ["anon", ann, bob, pia, owner, ownerNoMfa]) {
        const viaPolicy = (await allowed(who, "select id from blog.posts order by id")).rows.flat();
        await sys("grant usage on schema blog_private to anon");
        await sys("grant execute on function blog_private.can_read_post(uuid) to anon, authenticated");
        const viaFunction = [];
        for (const id of [PUBLIC, DRAFT, HIDDEN, PRIVATE, LEGACY, PRIVATE_DRAFT]) {
            if (await value(who, `select blog_private.can_read_post('${id}')`) === "t") viaFunction.push(id);
        }
        assert.deepEqual(viaPolicy, viaFunction);
    }
});

// Sign-up ----------------------------------------------------------------------

const signUp = (id, meta) => db.as("supabase_auth_admin",
    `insert into auth.users (id, email, raw_user_meta_data) values ('${id}', 'secret@example.test', ${meta})`);
check("sign-up always works and makes a safe profile", async () => {
    const cases = [
        ["null", null], [`'{}'`, null], [`'{"username":""}'`, null], [`'{"username":"  "}'`, null],
        [`'{"username":"ann"}'`, null], [`'{"username":"ANN"}'`, null], [`'{"username":"admin"}'`, null],
        [`'{"username":"a b"}'`, null], [`'{"username":"${"x".repeat(500)}"}'`, null], [`'{"username":"<script>"}'`, null],
        [`'{"username":{"a":1}}'`, null], [`'[]'`, null], [`'"text"'`, null], [`'{"username":"\\u0416\\u0430\\u0431"}'`, null],
        [`'{"username":"Fine_1","display_name":"${"y".repeat(500)}"}'`, "Fine_1"],
        [`'{"username":"fine_2","display_name":"\\n\\t "}'`, "fine_2"],
        [`'{"username":"fine_3","display_name":"secret@example.test"}'`, "fine_3"],
    ];
    for (const [i, [meta, expected]] of cases.entries()) {
        const id = `40000000-0000-4000-8000-0000000000${10 + i}`;
        assert.ok((await signUp(id, meta)).ok, meta);
        const [[username, name, details]] = (await sys(`select username, display_name, (select count(*) from blog.profile_details d where d.id = p.id)
            from blog.profiles p where id = '${id}'`)).rows;
        if (expected) assert.equal(username, expected);
        else assert.match(username, /^user_[0-9a-f]{12}$/, meta);
        assert.ok(name && !name.includes("@"), meta);
        assert.equal(details, "1");
    }
});
check("sign-up survives a broken profile step, and the profile can be repaired", async () => {
    await sys("alter table blog.profiles add constraint broken check (false) not valid");
    assert.ok((await signUp(uid(9), "null")).ok);
    assert.equal((await sys(`select count(*) from blog.profiles where id = '${uid(9)}'`)).rows[0][0], "0");
    await refused({ id: uid(9) }, "insert into blog.posts (title) values ('x')");
    await sys("alter table blog.profiles drop constraint broken");
    await allowed({ id: uid(9) }, "select blog.ensure_my_profile()");
    await allowed({ id: uid(9) }, "insert into blog.posts (title) values ('x')", 1);
});
check("the emergency steps in the README take the new code out of sign-up", async () => {
    await allowed("postgres", "drop function blog_private.check_signups_open() cascade");
    await allowed("postgres", "drop function blog_private.on_auth_user_created() cascade");
    assert.ok((await signUp(uid(9), "null")).ok);
    assert.equal((await sys("select count(*) from pg_trigger where tgrelid = 'auth.users'::regclass and tgname like 'blog%'")).rows[0][0], "0");
});
check("closed sign-ups are enforced", async () => {
    await allowed(owner, "select blog.admin_update_settings((select updated_at from blog.site_settings), p_signups_open => false)");
    assert.equal((await signUp(uid(9), "null")).ok, false);
    await allowed(owner, "select blog.admin_update_settings((select updated_at from blog.site_settings), p_signups_open => true)");
    assert.ok((await signUp(uid(9), "null")).ok);
});

// Privacy ------------------------------------------------------------------------

check("drafts are visible to their owner only, not even to the admin", async () => {
    await draftsStayPrivate();
    assert.equal(await value(ann, `select count(*) from blog.posts where id = '${DRAFT}'`), "1");
});
check("draft, hidden and private posts leak nowhere", secretPostsStaySecret);
check("owners still see their own hidden and private posts, and the reason", async () => {
    assert.equal(await value(ann, `select hidden_reason from blog.posts where id = '${HIDDEN}'`), "broke a rule");
    assert.equal(await value(pia, `select count(*) from blog.posts where id = '${PRIVATE}'`), "1");
    assert.equal(await value(pia, `select claps from blog.post_counts(array['${PRIVATE}']::uuid[])`), "5");
});
check("admin with two-step login sees hidden and private posts for moderation", async () => {
    assert.equal(await value(owner, `select count(*) from blog.posts where id in ('${HIDDEN}', '${PRIVATE}')`), "2");
    assert.equal(await value(ownerNoMfa, `select count(*) from blog.posts where id in ('${HIDDEN}', '${PRIVATE}')`), "0");
});
check("nobody can react to a post they cannot see", async () => {
    for (const post of SECRET_POSTS) {
        await refused(bob, `insert into blog.comments (post_id, body) values ('${post}', 'x')`);
        await refused(bob, `insert into blog.bookmarks (post_id) values ('${post}')`);
        await refused(bob, `insert into blog.reports (post_id, reason) values ('${post}', 'x')`);
        await refused(bob, `select blog.add_claps('${post}')`, "P0002");
        await sys(`select blog.record_view('${post}', 'visitor-one')`);
    }
    await refused(bob, `insert into blog.reports (comment_id, reason) values ('${HIDDEN_COMMENT}', 'x')`);
    assert.equal((await sys(`select count(*) from blog.post_views where post_id in (${list(SECRET_POSTS)})`)).rows[0][0], "1");
});
check("a private profile hides bio and follows, but not the name on comments", async () => {
    await privateDetailsStayPrivate();
    assert.equal(await value(pia, `select bio from blog.profile_details where id = '${pia.id}'`), "bio of pia");
    for (const who of ["anon", ann, bob, owner]) {
        const own = typeof who === "object" ? who.id : uid(0);
        assert.equal(await value(who, `select count(*) from blog.follows
            where '${pia.id}' in (follower_id, following_id) and follower_id <> '${own}'`), "0");
        assert.equal(await value(who, `select p.username from blog.comments c join blog.profiles p on p.id = c.author_id where c.id = '${PIA_COMMENT}'`), "pia");
    }
    assert.equal(await value("anon", `select followers + following from blog.follow_counts('${pia.id}')`), "0");
    assert.equal(await value("anon", `select followers from blog.follow_counts('${ann.id}')`), "0");
    assert.equal(await value(pia, `select followers + following from blog.follow_counts('${pia.id}')`), "2");
    await refused(ann, `insert into blog.follows (following_id) values ('${pia.id}')`);
});
check("bookmarks and claps are visible to their owner only", async () => {
    await bookmarksStayPrivate();
    assert.equal(await value(ann, "select count(*) from blog.bookmarks"), "2");
    assert.equal(await value(ann, `select count(*) from blog.claps where user_id <> '${ann.id}'`), "0");
    await refused("anon", "select * from blog.bookmarks");
    await refused("anon", "select * from blog.claps");
});
check("nobody can read who viewed a post", async () => {
    for (const who of ["anon", ann, owner, "service_role"]) await refused(who, "select * from blog.post_views");
});
check("counts add old and new numbers and skip hidden comments", async () => {
    const r = await allowed("anon", `select * from blog.post_counts(array['${PUBLIC}', '${LEGACY}']::uuid[]) order by 1`);
    assert.deepEqual(r.rows, [[PUBLIC, "3", "2", "1"], [LEGACY, "5", "0", "9"]]);
});
check("search finds words in title and text, title matches first", async () => {
    await sys(`insert into blog.posts (owner_id, title, content, status) values
        ('${ann.id}', 'Walrus', 'x', 'published'), ('${ann.id}', 'Other', '<p>walruses</p>', 'published')`);
    await sys("update blog.posts set published_at = now() - interval '1 day' where title = 'Walrus'");
    const r = await allowed("anon", "select title from blog.search_posts('walrus')");
    assert.deepEqual(r.rows.flat(), ["Walrus", "Other"]);
});
check("search handles odd input", async () => {
    for (const q of ["", "   ", "''''", "!!! & | (", '"open', "%", "a".repeat(5000)]) {
        assert.equal(await value(bob, `select count(*) from blog.search_posts('${q}')`), "0");
    }
    assert.equal(await value(bob, "select count(*) from blog.search_posts(null)"), "0");
});

// Writing --------------------------------------------------------------------------

check("a user can write, edit, publish and delete their own post", async () => {
    const r = await allowed(bob, "insert into blog.posts (title, content) values ('New', '<p>x</p>') returning id, owner_id, status, published_at");
    const [id, ownerId, status, publishedAt] = r.rows[0];
    assert.deepEqual([ownerId, status, publishedAt], [bob.id, "draft", ""]);
    await allowed(bob, `update blog.posts set status = 'published' where id = '${id}'`, 1);
    assert.equal(await value("anon", `select published_at is not null from blog.posts where id = '${id}'`), "t");
    await allowed(bob, `delete from blog.posts where id = '${id}'`, 1);
});
check("nobody can edit, delete or take over someone else's things", async () => {
    await othersCannotEdit();
    await noEffect(bob, `update blog.profiles set display_name = 'x' where id = '${ann.id}'`);
    await noEffect(bob, `update blog.profile_details set bio = 'x' where id = '${ann.id}'`);
    await noEffect(bob, `delete from blog.follows where follower_id = '${ann.id}'`);
    await noEffect(bob, `delete from blog.bookmarks where user_id = '${ann.id}'`);
    await refused(bob, `select blog.set_post_tags('${PUBLIC}', '{mine}')`, "P0002");
    await refused(bob, `select blog.set_comment_hidden('${PIA_COMMENT}', true)`, "P0002");
    for (const who of [ann, bob, owner]) {
        await noEffect(who, `update blog.posts set title = 'x' where id = '${LEGACY}'`);
        await noEffect(who, `delete from blog.posts where id = '${LEGACY}'`);
    }
});
check("nobody can act in another person's name", async () => {
    await refused(bob, `insert into blog.posts (title, owner_id) values ('x', '${ann.id}')`);
    await refused(bob, `insert into blog.comments (post_id, body, author_id) values ('${PUBLIC}', 'x', '${ann.id}')`);
    await refused(bob, `insert into blog.follows (follower_id, following_id) values ('${ann.id}', '${owner.id}')`);
    await refused(bob, `insert into blog.bookmarks (user_id, post_id) values ('${ann.id}', '${PUBLIC}')`);
    await refused(bob, `insert into blog.reports (reporter_id, post_id, reason) values ('${ann.id}', '${PUBLIC}', 'x')`);
    await refused(bob, `insert into blog.claps values ('${PUBLIC}', '${ann.id}', 50)`);
    await refused(bob, `update blog.claps set count = 50`);
});
check("renaming yourself gives no access", async () => {
    await allowed(bob, `update blog.profiles set display_name = 'ann' where id = '${bob.id}'`, 1);
    await refused(bob, `update blog.profiles set username = 'Ann' where id = '${bob.id}'`, "23505");
    await allowed(ann, `update blog.profiles set username = 'someone' where id = '${ann.id}'`, 1);
    await allowed(bob, `update blog.profiles set username = 'ann' where id = '${bob.id}'`, 1);
    await othersCannotEdit();
    await draftsStayPrivate();
    await refused(bob, `update blog.profiles set username = 'admin' where id = '${bob.id}'`, "23514");
    await refused(bob, `update blog.profiles set id = '${uid(9)}' where id = '${bob.id}'`);
});
check("protected columns cannot be set, not even on your own rows", async () => {
    const posts = {
        owner_id: `'${bob.id}'`, legacy_author_name: "'x'", featured: "true", hidden_at: "null", hidden_reason: "null",
        imported: "true", legacy_claps: "9", legacy_views: "9", created_at: "now()", updated_at: "now()", published_at: "now()", id: `'${uid(9)}'`,
    };
    for (const [column, v] of Object.entries(posts)) {
        await refused(ann, `update blog.posts set ${column} = ${v} where id = '${HIDDEN}'`);
        await refused(ann, `insert into blog.posts (title, ${column}) values ('x', ${v})`);
    }
    const comments = {
        post_id: `'${LEGACY}'`, parent_id: "null", author_id: `'${ann.id}'`, hidden_at: "null", hidden_reason: "null",
        hidden_by_admin: "false", legacy_author_name: "'x'", legacy_quote: "'x'", created_at: "now()", updated_at: "now()",
    };
    for (const [column, v] of Object.entries(comments)) {
        await refused(bob, `update blog.comments set ${column} = ${v} where id = '${OPEN_COMMENT}'`);
        if (!["post_id", "parent_id"].includes(column)) {
            await refused(bob, `insert into blog.comments (post_id, body, ${column}) values ('${PUBLIC}', 'x', ${v})`);
        }
    }
    for (const [column, v] of Object.entries({ status: "'resolved'", admin_note: "'x'", resolved_at: "now()" })) {
        await refused(bob, `insert into blog.reports (post_id, reason, ${column}) values ('${PUBLIC}', 'x', ${v})`);
    }
});
check("a hidden post cannot be unhidden or turned into a draft by its author", async () => {
    await refused(ann, `select blog.admin_restore_post('${HIDDEN}')`);
    await refused(ann, `update blog.posts set status = 'draft' where id = '${HIDDEN}'`, "23514");
    await allowed(ann, `update blog.posts set content = 'fixed' where id = '${HIDDEN}'`, 1);
    await secretPostsStaySecret();
});
check("size limits and format checks", async () => {
    const post = (column, v) => `insert into blog.posts (${column}) values (${v})`;
    await allowed(bob, post("title, content", "repeat('x', 200), repeat('x', 200000)"), 1);
    await refused(bob, post("title", "repeat('x', 201)"), "23514");
    await refused(bob, post("content", "repeat('x', 200001)"), "23514");
    await refused(bob, post("title, status", "'  ', 'published'"), "23514");
    await refused(bob, post("status", "'hidden'"), "23514");
    await refused(bob, post("cover_url", "'javascript:alert(1)'"), "23514");
    await refused(bob, post("cover_url", "'//evil.example'"), "23514");
    const comment = (v) => `insert into blog.comments (post_id, body) values ('${PUBLIC}', ${v})`;
    await allowed(bob, comment("repeat('x', 2000)"), 1);
    await refused(bob, comment("repeat('x', 2001)"), "23514");
    await refused(bob, comment("E' \\n '"), "23514");
    await refused(bob, `insert into blog.follows (following_id) values ('${bob.id}')`, "23514");
    await refused(bob, `update blog.profile_details set avatar_url = 'data:image/png;base64,AA' where id = '${bob.id}'`, "23514");
});
check("signed-out visitors can only read and count views", async () => {
    for (const table of ["profiles", "profile_details", "account_pauses", "admins", "posts", "tags", "post_tags", "comments",
        "claps", "follows", "bookmarks", "post_views", "reports", "admin_log", "site_settings"]) {
        await refused("anon", `insert into blog.${table} default values`);
        await refused("anon", `delete from blog.${table}`);
        await refused("anon", `truncate blog.${table}`);
    }
    await refused("anon", "update blog.posts set title = 'x'");
    await refused("anon", "update blog.profiles set display_name = 'x'");
    await refused("anon", "update blog.site_settings set notice = 'x'");
    await refused("anon", `select blog.add_claps('${PUBLIC}')`);
    await refused("anon", `select blog.set_post_tags('${PUBLIC}', '{x}')`);
    assert.equal(await value("anon", `select title from blog.posts where id = '${PUBLIC}'`), "Public soup");
});
check("views count once per visitor", async () => {
    const views = () => value("anon", `select views from blog.post_counts(array['${LEGACY}']::uuid[])`);
    for (const key of ["visitor-one", "visitor-one", "visitor-two", "short", ""]) {
        await sys(`select blog.record_view('${LEGACY}', '${key}')`);
    }
    await sys(`select blog.record_view('${LEGACY}', null)`);
    await sys(`select blog.record_view('${uid(9)}', 'visitor-one')`);
    assert.equal(await views(), "11");
});
check("views are not counted yet: nobody may add any", async () => {
    for (const who of ["anon", bob, owner]) await refused(who, `select blog.record_view('${LEGACY}', 'visitor-one')`);
});
check("a batch of claps that is sent again counts once, in any order", async () => {
    const clap = (n, batch) => value(ann, `select blog.add_claps('${PUBLIC}', ${n}, '${uid(batch)}')`);
    assert.equal(await clap(3, 1), "3");
    assert.equal(await clap(5, 2), "8");
    assert.equal(await clap(3, 1), "8");
    assert.equal(await clap(5, 2), "8");
    assert.equal(await clap(2, 3), "10");
    await refused(ann, `select blog.add_claps('${PUBLIC}', 1, null)`, "22023");
    // Each person and each post has its own list.
    assert.equal(await value(bob, `select blog.add_claps('${PUBLIC}', 1, '${uid(1)}')`), "4");
    assert.equal(await value(ann, `select blog.add_claps('${LEGACY}', 1, '${uid(1)}')`), "1");
    for (let i = 0; i < 60; i++) await value(ann, `select blog.add_claps('${PUBLIC}', 1)`);
    assert.equal(await value(ann, `select cardinality(batches) from blog.claps where post_id = '${PUBLIC}'`), "50");
});
check("a comment that is sent twice is there once", async () => {
    const add = `insert into blog.comments (id, post_id, body) values ('${cid(9)}', '${PUBLIC}', 'once')`;
    await allowed(bob, add, 1);
    await refused(bob, add, "23505");
    // Somebody else's id says no more than that it is taken.
    await refused(ann, add, "23505");
    assert.equal(await value("anon", "select count(*) from blog.comments where body = 'once'"), "1");
});
check("comments and reports have a speed limit for each person", async () => {
    const comment = `insert into blog.comments (post_id, body) values ('${PUBLIC}', 'x')`;
    const old = await value(bob, `select count(*) from blog.comments where author_id = '${bob.id}'`);
    await allowed(bob, Array(20 - old).fill(comment).join(";"));
    await refused(bob, comment, "PT429");
    await allowed(ann, comment, 1);
    await sys(`update blog.comments set created_at = now() - interval '11 minutes' where author_id = '${bob.id}'`);
    await allowed(bob, comment, 1);

    await sys(`insert into blog.posts (id, title, legacy_author_name, status)
        select ('50000000-0000-4000-8000-0000000000' || n)::uuid, 'x', 'Old Author', 'published' from generate_series(10, 30) n`);
    const report = (n) => `insert into blog.reports (post_id, reason) values ('50000000-0000-4000-8000-0000000000${n}', 'x')`;
    for (let n = 10; n < 30; n++) await allowed(bob, report(n), 1);
    await refused(bob, report(30), "PT429");
    await allowed(ann, report(30), 1);
});
check("claps stop at 50", async () => {
    const clap = (n) => `select blog.add_claps('${PUBLIC}', ${n})`;
    assert.equal(await value(bob, clap(10)), "13");
    assert.equal(await value(bob, clap(50)), "50");
    assert.equal(await value(bob, clap(1)), "50");
    for (const n of [0, -5, 51, "null"]) await refused(bob, clap(n), "22023");
    await refused({ id: uid(9) }, clap(1));
});
check("tags are cleaned, limited and replaced", async () => {
    const set = (tags) => `select blog.set_post_tags('${PUBLIC}', ${tags})`;
    const tags = async () => (await allowed("anon", `select t.name from blog.post_tags pt join blog.tags t on t.id = pt.tag_id
        where pt.post_id = '${PUBLIC}' order by 1`)).rows.flat();
    await allowed(ann, set(`array['  #Rainy   day', 'rainy day', 'SHARED', '', null, '#']`));
    assert.deepEqual(await tags(), ["Rainy day", "shared"]);
    await refused(ann, set("(select array_agg('t' || n) from generate_series(1, 11) n)"), "22023");
    await refused(ann, set("array[repeat('x', 41)]"), "22023");
    await allowed(ann, set("null"));
    assert.deepEqual(await tags(), []);
    await refused(ann, "insert into blog.tags (name) values ('x')");
    await refused(ann, `insert into blog.post_tags select '${PUBLIC}', id from blog.tags`);
});

// Comments ----------------------------------------------------------------------------

check("own comments can be written, edited and deleted; replies go one level deep", async () => {
    const add = (post, parent) => `insert into blog.comments (post_id, parent_id, body) values ('${post}', '${parent}', 'reply') returning id`;
    const reply = (await allowed(ann, add(PUBLIC, OPEN_COMMENT))).rows[0][0];
    await refused(bob, add(PUBLIC, reply), "23514");
    await refused(bob, add(LEGACY, OPEN_COMMENT), "23514");
    await refused(bob, add(PUBLIC, HIDDEN_COMMENT), "23514");
    await refused(bob, add(PUBLIC, uid(9)), "23514");
    await allowed(bob, `update blog.comments set body = 'edited' where id = '${OPEN_COMMENT}'`, 1);
    await allowed(bob, `delete from blog.comments where id = '${OPEN_COMMENT}'`, 1);
    assert.equal(await value("anon", `select parent_id is null from blog.comments where id = '${reply}'`), "t");
});
check("post author can hide comments, but not undo the admin", async () => {
    await hiddenCommentsStayHidden();
    assert.equal(await value(ann, `select count(*) from blog.comments where id = '${HIDDEN_COMMENT}'`), "1");
    await allowed(ann, `select blog.set_comment_hidden('${OPEN_COMMENT}', true)`);
    assert.equal(await value("anon", `select count(*) from blog.comments where id = '${OPEN_COMMENT}'`), "0");
    await refused(bob, `select blog.set_comment_hidden('${OPEN_COMMENT}', false)`, "P0002");
    await allowed(owner, `select blog.admin_hide_comment('${OPEN_COMMENT}', 'rude')`);
    await refused(ann, `select blog.set_comment_hidden('${OPEN_COMMENT}', false)`, "P0002");
    // The admin lets go, and the author's own choice still counts.
    assert.equal(await value(owner, `select blog.admin_restore_comment('${OPEN_COMMENT}')`), "t");
    assert.deepEqual(await lastLog(), { author_hides: true });
    assert.deepEqual(await col(`select hidden_by, author_hides, hidden_reason is null from blog.admin_comments('all', '', '${OPEN_COMMENT}', 5, 0)`), ["author t t"]);
    assert.equal(await value("anon", `select count(*) from blog.comments where id = '${OPEN_COMMENT}'`), "0");
    await refused(owner, `select blog.admin_restore_comment('${OPEN_COMMENT}')`, "P0002");
    await allowed(ann, `select blog.set_comment_hidden('${OPEN_COMMENT}', false)`);
    assert.equal(await value("anon", `select count(*) from blog.comments where id = '${OPEN_COMMENT}'`), "1");
});
check("a comment that only the admin hid is public again after that", async () => {
    await allowed(owner, `select blog.admin_hide_comment('${OPEN_COMMENT}', 'rude')`);
    for (const hide of [true, false]) await refused(ann, `select blog.set_comment_hidden('${OPEN_COMMENT}', ${hide})`, "P0002");
    assert.equal(await value(owner, `select blog.admin_restore_comment('${OPEN_COMMENT}')`), "f");
    assert.equal(await value("anon", `select count(*) from blog.comments where id = '${OPEN_COMMENT}'`), "1");
    // Hidden and shown by the author, then by the admin: no choice of before is left over.
    for (const hide of [true, false]) await allowed(ann, `select blog.set_comment_hidden('${OPEN_COMMENT}', ${hide})`);
    await allowed(owner, `select blog.admin_hide_comment('${OPEN_COMMENT}', 'rude')`);
    assert.equal(await value(owner, `select blog.admin_restore_comment('${OPEN_COMMENT}')`), "f");
});
check("closed comments are enforced, per post and for the whole site", async () => {
    const add = `insert into blog.comments (post_id, body) values ('${PUBLIC}', 'x')`;
    const edit = `update blog.comments set body = 'x' where id = '${OPEN_COMMENT}'`;
    await allowed(ann, `update blog.posts set comments_closed = true where id = '${PUBLIC}'`, 1);
    await refused(bob, add);
    await noEffect(bob, edit);
    await allowed(ann, `update blog.posts set comments_closed = false where id = '${PUBLIC}'`, 1);
    await allowed(bob, add, 1);
    await allowed(owner, "select blog.admin_update_settings((select updated_at from blog.site_settings), p_comments_open => false)");
    await refused(bob, add);
    await noEffect(bob, edit);
    await allowed(bob, `delete from blog.comments where id = '${OPEN_COMMENT}'`, 1);
});

// Paused accounts --------------------------------------------------------------------------

check("a paused user can read but not write anything", async () => {
    await pausedCannotWrite();
    const own = (await sys(`insert into blog.posts (owner_id, title) values ('${bob.id}', 'own') returning id`)).rows[0][0];
    await sys(`insert into blog.bookmarks values ('${bob.id}', '${PUBLIC}')`);
    await refused(bob, `insert into blog.comments (post_id, body) values ('${PUBLIC}', 'x')`);
    await refused(bob, `insert into blog.follows (following_id) values ('${owner.id}')`);
    await refused(bob, `insert into blog.bookmarks (post_id) values ('${LEGACY}')`);
    await refused(bob, `insert into blog.reports (post_id, reason) values ('${PUBLIC}', 'x')`);
    await refused(bob, `select blog.add_claps('${PUBLIC}')`);
    await refused(bob, `select blog.set_post_tags('${own}', '{x}')`);
    await refused(bob, `select blog.set_comment_hidden('${OPEN_COMMENT}', true)`);
    for (const sql of [`update blog.posts set title = 'x' where id = '${own}'`, `delete from blog.posts where id = '${own}'`,
        `update blog.comments set body = 'x' where id = '${OPEN_COMMENT}'`, `delete from blog.comments where id = '${OPEN_COMMENT}'`,
        `update blog.profiles set display_name = 'x' where id = '${bob.id}'`, `update blog.profile_details set bio = 'x' where id = '${bob.id}'`,
        "delete from blog.follows", "delete from blog.bookmarks"]) await noEffect(bob, sql);
    assert.equal(await value(bob, `select count(*) from blog.posts where id in ('${own}', '${PUBLIC}')`), "2");
    assert.equal(await value(bob, "select reason from blog.account_pauses"), "spam");
    assert.equal(await value(ann, "select count(*) from blog.account_pauses"), "0");
    await refused(bob, "delete from blog.account_pauses");
});
check("anonymous sign-ins cannot write", () => refused({ ...bob, is_anonymous: true }, "insert into blog.posts (title) values ('x')"));

// Reports and admin ------------------------------------------------------------------------

check("reports: one open per person and item, and nobody can look up who sent one", async () => {
    await reportsStayPrivate();
    await refused(bob, `insert into blog.reports (post_id, reason) values ('${PUBLIC}', 'again')`, "23505");
    await allowed(ann, `insert into blog.reports (post_id, reason) values ('${PUBLIC}', 'me too')`, 1);
    await allowed(ann, `insert into blog.reports (comment_id, reason) values ('${OPEN_COMMENT}', 'rude')`, 1);
    await refused(ann, `insert into blog.reports (comment_id, reason) values ('${OPEN_COMMENT}', 'rude')`, "23505");
    await refused(ann, `insert into blog.reports (post_id, comment_id, reason) values ('${LEGACY}', '${OPEN_COMMENT}', 'both')`, "23514");
    await refused(ann, "insert into blog.reports (reason) values ('nothing')", "23514");
    const seen = `'${(await sys("select array_agg(id) from blog.reports where post_id is not null")).rows[0][0]}'`;
    await allowed(owner, `select blog.admin_dismiss_reports('post', '${PUBLIC}', ${seen}, 'fine')`);
    await allowed(bob, `insert into blog.reports (post_id, reason) values ('${PUBLIC}', 'new problem')`, 1);
});

const adminActions = async () => {
    const report = (await sys(`insert into blog.reports (reporter_id, post_id, reason) values ('${bob.id}', '${LEGACY}', 'x') returning id`)).rows[0][0];
    const tag = async (name) => (await sys(`select id from blog.tags where name = '${name}'`)).rows[0][0];
    const [shared, onlyHidden] = [await tag("shared"), await tag("only-hidden")];
    // Some start from what the one before left, so the order matters.
    return [
        ["hide_post", `select blog.admin_hide_post('${PUBLIC}', 'reason')`],
        ["restore_post", `select blog.admin_restore_post('${PUBLIC}')`],
        ["feature_post", `select blog.admin_set_featured('${PUBLIC}', true)`],
        ["unfeature_post", `select blog.admin_set_featured('${PUBLIC}', false)`],
        ["hide_comment", `select blog.admin_hide_comment('${OPEN_COMMENT}', 'reason')`],
        ["restore_comment", `select blog.admin_restore_comment('${OPEN_COMMENT}')`],
        ["link_post_owner", `select blog.admin_link_post_owner('${LEGACY}', null, '${bob.id}')`],
        ["pause_user", `select blog.admin_pause_user('${bob.id}', 'reason')`],
        ["unpause_user", `select blog.admin_unpause_user('${bob.id}')`],
        ["rename_tag", `select blog.admin_rename_tag(${shared}, 'shared', 'Shared 2')`],
        ["merge_tags", `select blog.admin_merge_tags(${onlyHidden}, 'only-hidden', 'shared 2')`],
        ["dismiss_reports", `select blog.admin_dismiss_reports('post', '${LEGACY}', array['${report}']::uuid[], 'fine')`],
        ["update_settings", "select blog.admin_update_settings((select updated_at from blog.site_settings), p_notice => 'Hello')"],
        ["delete_post", `select blog.admin_delete_post('${HIDDEN}', 'Hidden soup')`],
    ];
};
const adminReads = [
    "select * from blog.admin_overview()",
    "select * from blog.admin_posts('all', '', null, 50, 0)",
    "select * from blog.admin_comments('all', '', null, 50, 0)",
    "select * from blog.admin_reports(true, 50, 0)",
    "select * from blog.admin_people('all', '', 50, 0)",
    "select * from blog.admin_tags('', 50, 0)",
    "select * from blog.admin_activity(50, 0)",
];
const NOT_ADMIN = { "signed out": "anon", "the secret key": "service_role", "a user": bob, "a user with two-step login": { ...bob, aal: "aal2" },
    "the owner without two-step login": ownerNoMfa, "the owner with a broken token": { id: owner.id, aal: null } };
const readsAreForAdminOnly = async () => {
    for (const [name, who] of Object.entries(NOT_ADMIN)) {
        for (const sql of adminReads) {
            const r = await db.as(who, sql);
            assert.equal(r.code, "42501", `${name}: ${sql} ${r.message}`);
        }
    }
};
check("every admin page refuses everybody but the owner with two-step login", async () => {
    await readsAreForAdminOnly();
    await sys(`insert into blog.account_pauses (user_id, reason) values ('${bob.id}', 'x')`);
    await readsAreForAdminOnly();
    for (const sql of adminReads) await allowed(owner, sql);
});
check("every admin action fails for users, for signed-out visitors and for the owner without two-step login", async () => {
    await sys(`insert into blog.account_pauses (user_id, reason) values ('${pia.id}', 'x')`);
    for (const [name, sql] of await adminActions()) {
        for (const who of [...Object.values(NOT_ADMIN), pia]) {
            const r = await db.as(who, sql);
            assert.equal(r.code, "42501", `${name}: ${r.message}`);
        }
    }
    assert.equal((await sys("select count(*) from blog.admin_log")).rows[0][0], "0");
});
check("every admin action works for the owner and is logged exactly once", async () => {
    const actions = await adminActions();
    for (const [name, sql] of actions) {
        await allowed(owner, sql);
        const log = await sys("select count(*) over (), action, admin_id from blog.admin_log order by id desc limit 1");
        assert.deepEqual(log.rows[0], [String(actions.findIndex((a) => a[0] === name) + 1), name, owner.id]);
    }
    const covered = [...actions.map(([, sql]) => sql), ...adminReads].map((sql) => sql.match(/blog\.(admin_\w+)/)[1]);
    const all = (await sys("select proname from pg_proc where pronamespace = 'blog'::regnamespace and proname like 'admin\\_%'")).rows.flat();
    assert.deepEqual(all.filter((f) => !covered.includes(f)), []);

    assert.equal(await value("anon", "select notice from blog.site_settings"), "Hello");
    assert.equal(await value(bob, `select owner_id from blog.posts where id = '${LEGACY}'`), bob.id);
    assert.equal(await value("anon", `select t.name from blog.tags t join blog.post_tags pt on pt.tag_id = t.id where pt.post_id = '${PUBLIC}'`), "Shared 2");
    assert.equal((await sys(`select count(*) from blog.posts where id = '${HIDDEN}'`)).rows[0][0], "0");
    assert.equal(await value(owner, "select count(*) from blog.admin_log"), String(actions.length));
    assert.equal(await value(ownerNoMfa, "select count(*) from blog.admin_log"), "0");
});
check("an admin action that fails leaves no log line", async () => {
    await refused(owner, `select blog.admin_hide_post('${PUBLIC}', '  ')`, "23514");
    await refused(owner, `select blog.admin_hide_post('${DRAFT}', 'x')`, "P0002");
    await refused(owner, `select blog.admin_delete_post('${HIDDEN}', 'hidden soup')`, "22023");
    await refused(owner, `select blog.admin_delete_post('${HIDDEN}', null)`, "22023");
    await refused(owner, `select blog.admin_delete_post('${PUBLIC}', 'Public soup')`, "P0002");
    await refused(owner, `select blog.admin_link_post_owner('${PUBLIC}', '${ann.id}', '${bob.id}')`, "P0002");
    await refused(owner, `select blog.admin_pause_user('${owner.id}', 'x')`, "22023");
    await refused(owner, "select blog.admin_rename_tag((select id from blog.tags where name = 'shared'), 'shared', 'ONLY-HIDDEN')", "23505");
    assert.equal((await sys("select count(*) from blog.admin_log")).rows[0][0], "0");
});
check("admins and admin_log cannot be changed by any client role, nor the log by anyone", async () => {
    await allowed(owner, "select blog.admin_update_settings((select updated_at from blog.site_settings), p_notice => 'x')");
    for (const who of ["anon", "service_role", bob, owner]) {
        await refused(who, "select * from blog.admins");
        await refused(who, `insert into blog.admins (user_id) values ('${bob.id}')`);
        await refused(who, `update blog.admins set user_id = '${bob.id}'`);
        await refused(who, "delete from blog.admins");
        await refused(who, "insert into blog.admin_log (admin_id, action, target_type, target_id) values (gen_random_uuid(), 'x', 'x', 'x')");
        await refused(who, "update blog.admin_log set action = 'x'");
        await refused(who, "delete from blog.admin_log");
        await refused(who, "truncate blog.admin_log");
    }
    for (const sql of ["update blog.admin_log set action = 'x'", "delete from blog.admin_log", "truncate blog.admin_log"]) {
        await refused("postgres", sql);
    }
    await refused("postgres", `insert into blog.admins (user_id) values ('${bob.id}')`, "23505");
});
check("the secret-key role cannot read drafts, bookmarks or reports", async () => {
    for (const table of ["posts", "bookmarks", "reports", "comments", "admin_log"]) await refused("service_role", `select * from blog.${table}`);
    await allowed("service_role", "select id from blog.profiles", 4);
});

// Deleting an account ---------------------------------------------------------------------------

check("deleting an account removes its own data and nothing else", async () => {
    await allowed(bob, `insert into blog.reports (post_id, reason) values ('${PUBLIC}', 'spam')`, 1);
    await allowed(bob, `insert into blog.reports (post_id, reason) values ('${LEGACY}', 'spam')`, 1);
    const reply = (await allowed(ann, `insert into blog.comments (post_id, parent_id, body) values ('${PUBLIC}', '${OPEN_COMMENT}', 'r') returning id`)).rows[0][0];
    await allowed(ann, `insert into blog.reports (comment_id, reason) values ('${OPEN_COMMENT}', 'rude')`, 1);
    await allowed(owner, `select blog.admin_pause_user('${bob.id}', 'x')`);
    await allowed("supabase_auth_admin", `delete from auth.users where id = '${bob.id}'`, 1);
    const left = async (sql) => (await sys(`select count(*) from ${sql}`)).rows[0][0];
    for (const [table, column] of [["profiles", "id"], ["profile_details", "id"], ["account_pauses", "user_id"], ["comments", "author_id"],
        ["claps", "user_id"], ["follows", "follower_id"], ["follows", "following_id"], ["bookmarks", "user_id"], ["reports", "reporter_id"]]) {
        assert.equal(await left(`blog.${table} where ${column} = '${bob.id}'`), "0", table);
    }
    assert.equal(await left("blog.posts"), "6");
    assert.equal(await left(`blog.comments where id = '${reply}' and parent_id is null`), "1");
    assert.equal(await left("blog.reports where reporter_id is null"), "2");
    assert.equal(await left("blog.admin_log"), "1");

    await allowed("supabase_auth_admin", `delete from auth.users where id = '${ann.id}'`, 1);
    assert.equal(await left(`blog.posts where id in ('${PUBLIC}', '${DRAFT}', '${HIDDEN}')`), "0");
    assert.equal(await left(`blog.posts where id in ('${PRIVATE}', '${LEGACY}', '${PRIVATE_DRAFT}')`), "3");
    await allowed("supabase_auth_admin", `delete from auth.users where id = '${owner.id}'`, 1);
    assert.equal(await left("blog.admin_log"), "1");
});

check("an old post linked to an account survives that account", async () => {
    const add = (n, owner, status, title = "Old") => sys(`insert into blog.posts (id, owner_id, legacy_author_name, title, content, status, imported)
        values ('${pid(n)}', '${owner}', 'Old name', '${title}', '<p>x</p>', '${status}', true)`);
    await add(7, bob.id, "published");
    await add(8, bob.id, "draft", " ");
    await add(9, pia.id, "published");
    for (const who of [bob, pia]) await allowed("supabase_auth_admin", `delete from auth.users where id = '${who.id}'`, 1);

    const kept = (await sys(`select id, coalesce(owner_id::text, ''), status, hidden_at is not null from blog.posts
        where id in (${list([pid(7), pid(8), pid(9)])}) order by id`)).rows;
    assert.deepEqual(kept, [[pid(7), "", "published", "f"], [pid(8), "", "published", "t"], [pid(9), "", "published", "t"]]);
    // Only the one that was public before is public now.
    assert.equal(await value("anon", `select count(*) from blog.posts where id in (${list([pid(7), pid(8), pid(9)])})`), "1");
    assert.equal(await value(owner, `select count(*) from blog.posts where id in (${list([pid(7), pid(8), pid(9)])})`), "3");
    // A normal post still goes with its account.
    assert.equal((await sys(`select count(*) from blog.posts where id = '${PRIVATE}'`)).rows[0][0], "0");
});

// Do these tests notice a mistake? Break a rule on purpose; the check must fail. ------------------

const mistakes = [
    ["drafts readable by all", `alter policy "Your own posts" on blog.posts using (true)`, draftsStayPrivate],
    ["admin policy without the draft limit", `alter policy "Admin sees published posts, never drafts" on blog.posts using ((select blog.is_admin()))`, draftsStayPrivate],
    ["hidden posts forgotten", `alter policy "Published posts are public" on blog.posts using (status = 'published')`, secretPostsStaySecret],
    ["search without the visibility check", `create or replace function blog_private.can_read_post(p_post_id uuid) returns boolean language sql stable security definer set search_path = '' as 'select true'`, secretPostsStaySecret],
    ["private details public", `alter policy "Details of public profiles" on blog.profile_details using (true)`, privateDetailsStayPrivate],
    ["bookmarks public", `alter policy "Your own bookmarks" on blog.bookmarks using (true)`, bookmarksStayPrivate],
    ["anyone can edit posts", `alter policy "Edit your own posts" on blog.posts using (true) with check (true)`, othersCannotEdit],
    ["hidden comments shown", `alter policy "Comments on posts you can read" on blog.comments using (true)`, hiddenCommentsStayHidden],
    ["two-step login not checked", `create or replace function blog.is_admin() returns boolean language sql stable security definer set search_path = '' as 'select exists (select 1 from blog.admins where user_id = auth.uid())'`, logStaysPrivate],
    ["the admin can look up who sent a report", "grant select (reporter_id) on blog.reports to authenticated", reportsStayPrivate],
    ["an admin page without its check", "create or replace function blog_private.require_admin() returns void language sql set search_path = '' as 'select null::void'", readsAreForAdminOnly],
    ["pause not checked", `create or replace function blog_private.can_write() returns boolean language sql stable security definer set search_path = '' as 'select auth.uid() is not null'`, pausedCannotWrite],
    ["table without row-level security", "create table blog.oops (id int)", tablesAllHaveRls],
    ["function left open to PUBLIC", "create function blog.oops() returns int language sql set search_path = '' as 'select 1'", functionsAreLockedDown],
];
for (const [name, sql, rule] of mistakes) {
    check(`the tests catch: ${name}`, async () => {
        await rule();
        await db.must("rollback");
        await db.must("begin");
        await sys(sql);
        await assert.rejects(rule, { name: "AssertionError" });
    });
}

test("a post keeps a plain-text preview and its length, which nobody can set by hand", async () => {
    const ID = pid(9);
    await db.must("begin");
    try {
        const save = (html) => db.must(`insert into blog.posts (id, owner_id, title, content) values
            ('${ID}', '${ann.id}', 'x', $html$${html}$html$)
            on conflict (id) do update set content = excluded.content`);
        const read = async () => (await db.must(
            `select preview, text_length, word_count from blog.posts where id = '${ID}'`)).rows[0].map(String);

        await save('<p>So<b>up</b> &amp; bread</p><p>1 &lt; 2<br>ok&nbsp;then</p><img src="data:image/png;base64,AAAA">');
        assert.deepEqual(await read(), ["Soup & bread 1 < 2 ok then", "26", "8"]);
        await save("");
        assert.deepEqual(await read(), ["", "0", "0"]);
        await save(`<p>${"word ".repeat(1000)}</p>`);
        const [preview, length, words] = await read();
        assert.deepEqual([preview.length <= 400, length, words], [true, "4999", "1000"]);

        for (const [html, text] of [
            ["<p>Hi</p><!-- AUTHOR_EMAIL: left@example.com", "Hi"],
            ["<!-- AUTHOR_EMAIL: left@example.com --><p>Hi</p><!-- x -->you", "Hi you"],
            ["<!-- if a > b then --><p>Hi</p>", "Hi"],
            ["<style>.a{color:red}</style><p>Hi</p><script>if (a < b) go()</script> <p>you</p>", "Hi you"],
            ['<img alt="a > b" src="https://h.example/x.png">Hi', "Hi"],
            ['So<b title="a > b">up</b> <a title="open>x</a>', "Soup x"],
            ["Don&rsquo;t &#x27;go&#x27; &amp;lt;", "Don’t 'go' &lt;"],
            ["2 < 3 and 5 > 4", "2 < 3 and 5 > 4"],
        ]) {
            await save(html);
            assert.equal((await read())[0], text, html);
        }

        // Input made to be slow must stay quick.
        for (const bad of ["<", "<a ", "<!--", "&lt;", '<a "', "<p '\"", "<script>", "<style </style", "<script></script"]) {
            const start = Date.now();
            await save(bad.repeat(Math.floor(200000 / bad.length)));
            assert.ok(Date.now() - start < 3000, `slow for ${bad}`);
        }

        await refused(ann, `update blog.posts set preview = 'x' where id = '${PUBLIC}'`);
        await refused(ann, `update blog.posts set text_length = 1 where id = '${PUBLIC}'`);
        await refused(ann, "insert into blog.posts (title, preview) values ('x', 'x')");
    } finally {
        await db.must("rollback");
    }
});

// Writing (M5) ---------------------------------------------------------------

const NEW = pid(8);
const save = (id, version, { title = "t", content = "<p>c</p>", cover = null, alt = "", tags = [] } = {}) =>
    `select blog.save_post('${id}', ${version}, $q$${title}$q$, $q$${content}$q$, ${cover ? `'${cover}'` : "null"}, '${alt}',
        array[${tags.map((t) => `'${t}'`).join(",")}]::text[])`;
const publish = (id, version) => `select blog.publish_post('${id}', ${version})`;
const discard = (id, version) => `select blog.discard_edits('${id}', ${version})`;
const tagsOf = async (id) => (await sys(`select t.name from blog.post_tags pt join blog.tags t on t.id = pt.tag_id
    where pt.post_id = '${id}' order by 1`)).rows.flat();

check("a draft is saved, published, changed and published again", async () => {
    assert.equal(await value(ann, save(NEW, 0, { title: "One", tags: ["#Soup", "soup", " Day "] })), "1");
    assert.deepEqual(await tagsOf(NEW), ["Day", "Soup"]);
    assert.equal(await value(ann, save(NEW, 1, { title: "Two", tags: ["Day"], cover: "/pictures/x.webp", alt: "A cat" })), "2");
    assert.deepEqual(await tagsOf(NEW), ["Day"]);
    assert.equal(await value("anon", `select count(*) from blog.posts where id = '${NEW}'`), "0");

    assert.equal(await value(ann, publish(NEW, 2)), "3");
    const seen = `select title || '|' || coalesce(cover_url, '-') || '|' || cover_alt from blog.posts where id = '${NEW}'`;
    assert.equal(await value("anon", seen), "Two|/pictures/x.webp|A cat");
    const firstTime = await value("anon", `select published_at from blog.posts where id = '${NEW}'`);

    assert.equal(await value(ann, save(NEW, 3, { title: "Three", content: "<p>new</p>", tags: ["Later"] })), "4");
    assert.equal(await value("anon", seen), "Two|/pictures/x.webp|A cat", "waiting changes are not public");
    assert.deepEqual(await tagsOf(NEW), ["Day"]);
    assert.equal(await value("anon", "select count(*) from blog.tags where name = 'Later'"), "0");

    assert.equal(await value(ann, publish(NEW, 4)), "5");
    assert.equal(await value("anon", seen), "Three|-|");
    assert.deepEqual(await tagsOf(NEW), ["Later"]);
    assert.equal(await value(ann, "select count(*) from blog.post_edits"), "0");
    assert.equal(await value("anon", `select published_at from blog.posts where id = '${NEW}'`), firstTime);
    assert.equal(await value(ann, publish(NEW, 5)), "5", "nothing to publish changes nothing");
});

check("an older version never overwrites a newer one", async () => {
    await allowed(ann, save(NEW, 0, { title: "One" }));
    assert.equal(await value(ann, save(NEW, 0, { title: "Again" })), "", "the first save sent twice");
    await allowed(ann, save(NEW, 1, { title: "Two" }));
    for (const old of [save(NEW, 1, { title: "Old tab" }), publish(NEW, 1), discard(NEW, 1), publish(NEW, "null")]) {
        assert.equal(await value(ann, old), "", old);
    }
    assert.equal(await value(ann, `select title || status from blog.posts where id = '${NEW}'`), "Twodraft");
    await refused(ann, save(NEW, "null"), "22004");
    await refused(ann, save(pid(7), 3), "P0002"); // deleted in another tab: say so, do not bring it back
});

check("waiting changes can be thrown away", async () => {
    assert.equal(await value(ann, save(PUBLIC, 0, { title: "Changed" })), "1");
    assert.equal(await value(ann, discard(PUBLIC, 1)), "2");
    assert.equal(await value(ann, "select count(*) from blog.post_edits"), "0");
    assert.equal(await value("anon", `select title from blog.posts where id = '${PUBLIC}'`), "Public soup");
});

check("nobody else can see, save, publish or discard", async () => {
    await allowed(ann, save(PUBLIC, 0, { title: "Secret plan" }));
    for (const who of [bob, owner, "anon"]) {
        const count = await db.as(who, "select count(*) from blog.post_edits");
        assert.ok(!count.ok || count.rows[0][0] === "0", "waiting changes are private");
    }
    for (const who of [bob, owner]) {
        for (const id of [PUBLIC, DRAFT, LEGACY]) {
            for (const act of [save(id, 0), save(id, 1), publish(id, 1), discard(id, 1)]) await refused(who, act, "P0002");
        }
    }
    for (const act of [save(NEW, 0), publish(PUBLIC, 1), discard(PUBLIC, 1)]) await refused("anon", act);
    for (const sql of [
        "insert into blog.post_edits (post_id, title, content, cover_alt, tags) values ('" + PUBLIC + "', '', '', '', '{}')",
        "update blog.post_edits set title = 'x'", "delete from blog.post_edits",
        `update blog.posts set edit_version = 9 where id = '${PUBLIC}'`,
    ]) await refused(ann, sql);
});

check("a paused person cannot save, publish or add pictures", async () => {
    await sys(`insert into blog.account_pauses (user_id, reason) values ('${ann.id}', 'x')`);
    for (const act of [save(NEW, 0), save(DRAFT, 0), publish(DRAFT, 0), discard(PUBLIC, 0)]) await refused(ann, act);
    await refused(ann, picture(PUBLIC));
});

check("limits: title, length and tags", async () => {
    await allowed(ann, save(NEW, 0, { title: " " }));
    await refused(ann, publish(NEW, 1), "22023");
    for (const id of [NEW, PUBLIC]) {
        const v = id === NEW ? 1 : 0;
        await refused(ann, save(id, v, { title: "x".repeat(201) }), "23514");
        await refused(ann, save(id, v, { tags: ["x".repeat(41)] }), "22023");
        await refused(ann, save(id, v, { tags: Array.from({ length: 11 }, (_, i) => `t${i}`) }), "22023");
        const r = await db.as(ann, `select blog.save_post('${id}', ${v}, 't', repeat('x', 200001))`);
        assert.equal(r.code, "23514");
    }
    await allowed(ann, save(PUBLIC, 0, { title: "" }));
    await refused(ann, publish(PUBLIC, 1), "22023");
});

check("a hidden post can be changed but stays hidden", async () => {
    await allowed(ann, save(HIDDEN, 0, { title: "Better" }));
    assert.equal(await value(ann, publish(HIDDEN, 1)), "2");
    assert.equal(await value("anon", `select count(*) from blog.posts where id = '${HIDDEN}'`), "0");
});

check("an old post keeps its summary until its text changes, and its new owner's changes stay theirs", async () => {
    await sys(`update blog.posts set owner_id = '${ann.id}', excerpt = 'old summary' where id = '${LEGACY}'`);
    const excerpt = `select excerpt from blog.posts where id = '${LEGACY}'`;
    await allowed(ann, save(LEGACY, 0, { title: "New title", content: "<p>zebra old</p>" }));
    await allowed(ann, publish(LEGACY, 1));
    assert.equal(await value("anon", excerpt), "old summary");
    await allowed(ann, save(LEGACY, 2, { content: "<p>new</p>" }));
    await allowed(ann, publish(LEGACY, 3));
    assert.equal(await value("anon", excerpt), "");

    await allowed(ann, save(LEGACY, 4, { content: "<p>half done</p>" }));
    await sys(`update blog.posts set owner_id = '${bob.id}' where id = '${LEGACY}'`);
    assert.equal((await sys("select count(*) from blog.post_edits")).rows[0][0], "0");
});

const file = (n, type = "webp") => `40000000-0000-4000-8000-${String(n).padStart(12, "0")}.${type}`;
const picture = (post, name = file(1), bucket = "post-pictures", who = ann) =>
    `insert into storage.objects (bucket_id, name, owner_id) values ('${bucket}', '${post}/${name}', '${who.id}')`;

check("pictures: only on your own posts, with a proper name, and not too many", async () => {
    await allowed(ann, picture(DRAFT), 1);
    await refused(bob, picture(PUBLIC, file(2), "post-pictures", bob));
    await refused("anon", picture(PUBLIC, file(2)));
    for (const name of [file(3, "svg"), file(3, "html"), "x.webp", `../${file(3)}`, `a/${file(3)}`, `${file(3)}\n`]) {
        await refused(ann, picture(PUBLIC, name));
    }
    await refused(ann, picture("nothing"));
    assert.equal(await value(bob, "select count(*) from storage.objects"), "0");
    await noEffect(bob, "delete from storage.objects");

    await sys(`insert into storage.objects (bucket_id, name, owner_id)
        select 'post-pictures', '${PUBLIC}/' || gen_random_uuid() || '.webp', '${ann.id}' from generate_series(1, 49)`);
    await allowed(ann, picture(PUBLIC, file(4)), 1);
    await refused(ann, picture(PUBLIC, file(5)));

    await allowed(ann, `delete from blog.posts where id = '${DRAFT}'`, 1);
    await allowed(ann, `delete from storage.objects where name like '${DRAFT}/%'`, 1);
});

// Settings and deleting an account ----------------------------------------------------------------

const saveProfile = (username, name, bio) => `select blog.save_profile('${username}', '${name}', '${bio}')`;
const profileOf = async (who) => (await sys(`select username, display_name, bio from blog.profiles
    join blog.profile_details using (id) where id = '${who.id}'`)).rows[0];

check("saving a profile: your own only, and all or nothing", async () => {
    await allowed(ann, saveProfile("Ann_2", "Ann Two", "soup"));
    assert.deepEqual(await profileOf(ann), ["Ann_2", "Ann Two", "soup"]);
    assert.deepEqual(await profileOf(bob), ["bob", "bob", ""]);
    await refused(ann, saveProfile("BOB", "x", "y"), "23505");
    await refused(ann, saveProfile("admin", "x", "y"), "23514");
    await refused(ann, saveProfile("fine_name", "fine", "x".repeat(501)), "23514");
    assert.deepEqual(await profileOf(ann), ["Ann_2", "Ann Two", "soup"], "a refused bio also undoes the name");
    await refused("anon", saveProfile("nobody", "x", "y"));
    await sys(`insert into blog.account_pauses (user_id, reason) values ('${ann.id}', 'x')`);
    await refused(ann, saveProfile("Ann_3", "x", "y"));
});

const namesFor = async (who) => (await allowed("service_role",
    `select * from blog.account_pictures('${who.id}')`)).rows.flat();

check("only the secret key may ask for somebody's pictures", async () => {
    await sys(picture(PUBLIC));
    assert.deepEqual(await namesFor(ann), [`${PUBLIC}/${file(1)}`]);
    for (const who of ["anon", ann, bob, owner]) {
        await refused(who, `select * from blog.account_pictures('${ann.id}')`);
        await refused(who, `select * from blog_private.pictures_to_remove('${ann.id}')`);
    }
    await refused("anon", "select * from blog.my_pictures()");
    await refused("anon", "select * from blog.account_summary()");
    assert.deepEqual((await allowed(bob, "select * from blog.my_pictures()")).rows, []);
});

check("my_pictures gives every own picture, page by page", async () => {
    await sys(`insert into storage.objects (bucket_id, name, owner_id)
        select 'post-pictures', gen_random_uuid() || '/' || gen_random_uuid() || '.webp', '${ann.id}' from generate_series(1, 1201)`);
    const seen = new Set();
    let after = "";
    for (;;) {
        const { rows } = await allowed(ann, `select * from blog.my_pictures('${after}')`);
        if (rows.length === 0) break;
        for (const [name] of rows) seen.add(name);
        after = rows.at(-1)[0];
    }
    assert.equal(seen.size, 1201);
});

const NORMAL = pid(7);
const oldPostPicturesStay = async () => {
    await sys(`update blog.posts set owner_id = '${ann.id}',
        content = '<img src="/pictures/${NORMAL}/${file(2)}">', cover_url = '/pictures/${NORMAL}/${file(3)}'
        where id = '${LEGACY}'`);
    await sys(picture(LEGACY, file(1))); // in the old post's own folder, and not in its text
    for (const n of [2, 3, 4]) await sys(picture(NORMAL, file(n))); // 2 and 3 are shown by the old post
    await sys(picture(pid(8), file(5))); // of a post that was deleted before
    await sys(picture(DRAFT, file(6), "post-pictures", bob)); // somebody else's
    assert.deepEqual(await namesFor(ann), [`${NORMAL}/${file(4)}`, `${pid(8)}/${file(5)}`]);
};
check("old posts keep their pictures, all others go, also those of deleted posts", async () => {
    await oldPostPicturesStay();
    // The same after the account is gone: that is when the last look happens.
    await allowed("supabase_auth_admin", `delete from auth.users where id = '${ann.id}'`, 1);
    assert.deepEqual(await namesFor(ann), [`${NORMAL}/${file(4)}`, `${pid(8)}/${file(5)}`]);
    assert.equal((await sys(`select count(*) from blog.posts where id = '${LEGACY}'`)).rows[0][0], "1");
});
for (const [what, from, to] of [
    ["the folder of an old post", "p.id::text = split_part(m.name, '/', 1)", "false"],
    ["pictures an old post shows", "s.id = lower(left(split_part(m.name, '/', 2), 36))", "false"],
]) {
    check(`the tests catch: forgetting ${what}`, async () => {
        const [[source]] = (await sys(`select encode(convert_to(pg_get_functiondef('blog_private.pictures_to_remove(uuid)'::regprocedure), 'UTF8'), 'hex')`)).rows;
        const definition = Buffer.from(source, "hex").toString();
        assert.ok(definition.includes(from));
        await sys(definition.replace(from, to));
        await assert.rejects(oldPostPicturesStay, { name: "AssertionError" });
    });
}

check("a picture stays however an old post writes its address", async () => {
    const id = file(2).slice(0, 36);
    const code = (text, how) => [...text].map((sign) => how(sign.charCodeAt(0))).join("");
    const ways = {
        plain: `/pictures/${NORMAL}/${id}.webp`,
        "capital letters": `/pictures/${NORMAL}/${id.toUpperCase()}.webp`,
        "slashes as &#47;": `&#47;pictures&#47;${NORMAL}&#47;${id}.webp`,
        backslashes: `\\\\pictures\\\\${NORMAL}\\\\${id}.webp`,
        "slashes as %2F": `%2Fpictures%2F${NORMAL}%2F${id}.webp`,
        "no folder and no ending": id,
        "every sign as a number": code(id, (n) => `&#${n};`),
        "numbers with zeros": code(id, (n) => `&#00${n};`),
        "every sign as &#x..;": code(id, (n) => `&#x${n.toString(16)};`),
        "every sign as &#X..;": code(id, (n) => `&#X${n.toString(16).toUpperCase()};`),
        "every sign as %..": code(id, (n) => `%${n.toString(16)}`),
        "made safe twice": id.replaceAll("-", "&amp;#45;"),
        "numbers without ;": id.replaceAll("-", "&#45"),
        "a line break in the middle": `${id.slice(0, 11)}\n\t${id.slice(11)}`,
        "a line break as a number": `${id.slice(0, 11)}&#10;&Tab;${id.slice(11)}`,
        "after a stored picture": `<img src="data:image/png;base64,${"iVBORw0K".repeat(5000)}"><img src="/pictures/${NORMAL}/${id}.webp">`,
    };
    await sys(picture(NORMAL, file(2)));
    await sys(picture(NORMAL, file(4)));
    for (const [what, address] of Object.entries(ways)) {
        for (const [column, other] of [["content", "cover_url"], ["cover_url", "content"]]) {
            if (column === "cover_url" && address.length > 2000) continue;
            await sys(`update blog.posts set ${column} = $x$/x/${address}$x$, ${other} = ${other === "content" ? "'<p>x</p>'" : "null"} where id = '${LEGACY}'`);
            assert.deepEqual(await namesFor(ann), [`${NORMAL}/${file(4)}`], `${what}, in ${column}`);
        }
    }
    // Only old posts count.
    await sys(`update blog.posts set content = 'x', cover_url = null where id = '${LEGACY}'`);
    await sys(`update blog.posts set content = '${ways.plain}' where id = '${PUBLIC}'`);
    assert.equal((await namesFor(ann)).length, 2);
});

check("a password is seen, also when the list of ways to sign in does not show it", async () => {
    await sys(`update auth.users set encrypted_password = 'x' where id = '${ann.id}'`);
    await sys(`update auth.users set encrypted_password = '' where id = '${bob.id}'`);
    assert.equal(await value(ann, "select blog.has_password()"), "t");
    assert.equal(await value(bob, "select blog.has_password()"), "f");
    await sys(`update auth.users set encrypted_password = null where id = '${bob.id}'`);
    assert.equal(await value(bob, "select blog.has_password()"), "f");
    await refused("anon", "select blog.has_password()");
});

check("the summary counts what goes and what stays, for the caller only", async () => {
    await sys(`update blog.posts set owner_id = '${ann.id}' where id = '${LEGACY}'`);
    await sys(`insert into blog.comments (id, post_id, author_id, body) values ('${cid(7)}', '${LEGACY}', '${ann.id}', 'mine')`);
    await sys(`insert into blog.comments (post_id, parent_id, author_id, body) values ('${LEGACY}', '${cid(7)}', '${bob.id}', 'reply')`);
    await sys(picture(PUBLIC));
    await sys(`update blog.posts set imported = true where id = '${PUBLIC}'`);
    const { rows } = await allowed(ann, `select is_owner, posts, moved_posts, drafts, other_comments, old_posts, comments,
        kept_replies, pictures from blog.account_summary()`);
    assert.deepEqual(rows, [["f", "2", "1", "1", "3", "1", "2", "1", "1"]]);
    assert.equal(await value(ownerNoMfa, "select is_owner from blog.account_summary()"), "t", "without two-step login too");
});

check("a token that outlives its account can change nothing", async () => {
    await sys(picture(PUBLIC));
    await allowed("supabase_auth_admin", `delete from auth.users where id = '${ann.id}'`, 1);
    for (const act of [
        "insert into blog.posts (title) values ('x')",
        `insert into blog.comments (post_id, body) values ('${LEGACY}', 'x')`,
        `insert into blog.bookmarks (post_id) values ('${LEGACY}')`,
        `insert into blog.follows (following_id) values ('${bob.id}')`,
        `insert into blog.reports (post_id, reason) values ('${LEGACY}', 'x')`,
        `select blog.add_claps('${LEGACY}')`,
        "select blog.ensure_my_profile()",
        saveProfile("ann", "x", "y"),
        save(NEW, 0),
        save(LEGACY, 0),
        picture(PUBLIC, file(2)),
    ]) await refused(ann, act);
    await noEffect(ann, "delete from storage.objects");
});

// The admin tab --------------------------------------------------------------------------------

const SETTINGS = "(select updated_at from blog.site_settings)";
const lastLog = async () => JSON.parse((await sys("select details from blog.admin_log order by id desc limit 1")).rows[0][0]);
const col = async (sql, who = owner) => (await allowed(who, sql)).rows.map((row) => row.join(" "));

check("only the owner learns that the account is the admin's", async () => {
    assert.equal(await value(ownerNoMfa, "select blog.is_admin_account()"), "t");
    assert.equal(await value(bob, "select blog.is_admin_account()"), "f");
    await refused("anon", "select blog.is_admin_account()");
});

const nothingOfDrafts = async () => {
    await sys(`insert into blog.post_edits (post_id, title, content, cover_alt, tags) values ('${PUBLIC}', 'SECRET-EDIT', 'SECRET-EDIT', '', '{SECRET-EDIT}')`);
    // Reported and commented on while it was public, then turned back by its author.
    await sys(`insert into blog.posts (id, owner_id, title, content, status) values ('${pid(7)}', '${ann.id}', 'SECRET-DRAFT', 'SECRET-DRAFT', 'draft')`);
    await sys(`insert into blog.comments (id, post_id, author_id, body) values ('${cid(7)}', '${pid(7)}', '${bob.id}', 'SECRET-DRAFT')`);
    await sys(`insert into blog.reports (post_id, reason) values ('${pid(7)}', 'about the post')`);
    await sys(`insert into blog.reports (comment_id, reason) values ('${cid(7)}', 'about the comment')`);
    await sys(`insert into blog.admin_log (admin_id, action, target_type, target_id) values
        ('${owner.id}', 'hide_post', 'post', '${pid(7)}'), ('${owner.id}', 'hide_comment', 'comment', '${cid(7)}')`);
    await sys(`update blog.posts set title = 'SECRET-DRAFT' where id = '${DRAFT}'`);
    for (const sql of adminReads) {
        const { rows } = await allowed(owner, sql);
        assert.doesNotMatch(JSON.stringify(rows), /SECRET|only-draft|example\.test/, sql);
    }
    assert.equal((await col("select about from blog.admin_reports(true, 50, 0)")).length, 2, "but they can still be dismissed");
};
check("no admin page shows a draft, a waiting change, a tag of a draft or an email address", nothingOfDrafts);
check("the tests catch: a draft in the admin tab", async () => {
    const source = (await sys("select pg_get_functiondef('blog.admin_reports(boolean, integer, integer)'::regprocedure)")).rows.flat().join("\n");
    await sys(source.replaceAll("case when p.status = 'published' then", "case when true then"));
    await assert.rejects(nothingOfDrafts, { name: "AssertionError" });
});

check("admin posts: filters, search, one post, pages", async () => {
    const titles = (show, words = "", id = "null", limit = 50, offset = 0) =>
        col(`select title from blog.admin_posts('${show}', $q$${words}$q$, ${id}, ${limit}, ${offset}) order by title`);
    await sys(`insert into blog.reports (reporter_id, post_id, reason) values ('${bob.id}', '${PUBLIC}', 'x')`);
    await sys(`update blog.posts set featured = true where id = '${PRIVATE}'`);
    assert.deepEqual(await titles("all"), ["Hidden soup", "Old soup", "Private soup", "Public soup"]);
    assert.deepEqual(await titles("hidden"), ["Hidden soup"]);
    assert.deepEqual(await titles("featured"), ["Private soup"]);
    assert.deepEqual(await titles("reported"), ["Public soup"]);
    assert.deepEqual(await titles("unlinked"), ["Old soup"]);
    assert.deepEqual(await titles("linked"), []);
    assert.deepEqual(await titles("all", " OLD author "), ["Old soup"]);
    assert.deepEqual(await titles("all", "pia"), ["Private soup"]);
    assert.deepEqual(await titles("all", "%"), [], "% is a normal sign");
    assert.deepEqual(await titles("all", "", `'${HIDDEN}'`), ["Hidden soup"]);
    assert.deepEqual(await titles("all", "", `'${DRAFT}'`), []);
    const pages = [...await titles("all", "", "null", 3, 0), ...await titles("all", "", "null", 3, 3)];
    assert.deepEqual(pages.sort(), await titles("all"));
    await sys(picture(HIDDEN));
    assert.deepEqual(await col(`select claps, comments, pictures, reports, first_site from blog.admin_posts('hidden', '', null, 5, 0)`), ["4 1 1 0 f"]);
    assert.deepEqual(await col(`select claps, first_site, owner_id is null from blog.admin_posts('unlinked', '', null, 5, 0)`), ["5 t t"]);
});

check("admin comments, people and tags", async () => {
    assert.equal((await col("select id from blog.admin_comments('all', '', null, 50, 0)")).length, 5);
    assert.deepEqual(await col("select body, hidden_by from blog.admin_comments('hidden', '', null, 50, 0)"), ["hidden author"]);
    assert.deepEqual(await col("select body from blog.admin_comments('all', 'FROM PIA', null, 50, 0)"), ["from pia"]);
    assert.deepEqual(await col(`select body from blog.admin_comments('all', '', '${OPEN_COMMENT}', 50, 0)`), ["open"]);
    await sys(`insert into blog.account_pauses (user_id, reason) values ('${bob.id}', 'spam')`);
    assert.deepEqual(await col("select username, posts, comments, pause_reason from blog.admin_people('paused', '', 50, 0)"), ["bob 0 1 spam"]);
    assert.deepEqual(await col("select username, posts, is_admin from blog.admin_people('all', '', 50, 0) order by 1"),
        ["ann 2 f", "bob 0 f", "olive 0 t", "pia 1 f"]);
    assert.deepEqual(await col("select name, posts, drafts from blog.admin_tags('', 50, 0)"), ["only-hidden 1 0", "only-private 1 0", "shared 3 1"]);
});

const reported = async (what) => (await sys(`select ${what} from blog.reports group by status order by status`)).rows.map((row) => row.join(" "));
check("hiding closes every open report about that thing, and only those", async () => {
    const report = (who, target) => allowed(who, `insert into blog.reports (${target}, reason) values
        ('${target === "post_id" ? PUBLIC : OPEN_COMMENT}', 'x')`, 1);
    await report(bob, "post_id");
    await report(pia, "post_id");
    await report(ann, "comment_id");
    assert.deepEqual(await col("select about, jsonb_array_length(reports) from blog.admin_reports(true, 50, 0) order by 1"), ["comment 1", "post 2"]);
    assert.equal(await value(owner, `select blog.admin_hide_post('${PUBLIC}', 'advert', 'seen before')`), "2");
    assert.deepEqual(await lastLog(), { reason: "advert", reports: 2 });
    assert.deepEqual(await reported("status, count(*), min(admin_note)"), ["open 1 ", "resolved 2 seen before"]);
    assert.equal(await value(owner, `select blog.admin_hide_comment('${OPEN_COMMENT}', 'rude')`), "1");
    assert.deepEqual(await reported("status, count(*)"), ["resolved 3"]);
    assert.deepEqual(await col("select about, outcome, hidden_by, note from blog.admin_reports(false, 50, 0) order by 1"),
        ["comment resolved admin ", "post resolved admin seen before"]);
    // Neither the person who wrote it nor the one who reported it can read any of this.
    for (const who of [ann, bob]) await refused(who, "select count(*) from blog.reports");
});

check("a page that is out of date changes nothing", async () => {
    const conflict = (sql) => refused(owner, sql, "PT409");
    const before = (await sys("select count(*) from blog.admin_log")).rows[0][0];
    await allowed(bob, `insert into blog.reports (post_id, reason) values ('${PUBLIC}', 'x')`, 1);
    await conflict(`select blog.admin_dismiss_reports('post', '${PUBLIC}', '{}')`);
    await conflict(`select blog.admin_dismiss_reports('post', '${PUBLIC}', null)`);
    await refused(owner, `select blog.admin_dismiss_reports('comment', '${PUBLIC}', '{}')`, "P0002");
    await refused(owner, `select blog.admin_dismiss_reports('x', '${PUBLIC}', '{}')`, "22023");
    await conflict(`select blog.admin_link_post_owner('${LEGACY}', '${ann.id}', '${bob.id}')`);
    await conflict(`select blog.admin_link_post_owner('${LEGACY}', null, null)`);
    await conflict("select blog.admin_rename_tag((select id from blog.tags where name = 'shared'), 'before', 'after')");
    await conflict("select blog.admin_merge_tags((select id from blog.tags where name = 'shared'), 'before', 'only-hidden')");
    await conflict("select blog.admin_update_settings(now() - interval '1 day', p_notice => 'old page')");
    await conflict("select blog.admin_update_settings(null, p_notice => 'old page')");
    await refused(owner, `select blog.admin_set_featured('${PUBLIC}', false)`, "P0002");
    await refused(owner, `select blog.admin_restore_comment('${HIDDEN_COMMENT}')`, "P0002");
    await refused(owner, "select blog.admin_merge_tags((select id from blog.tags where name = 'shared'), 'shared', 'SHARED')", "P0002");
    await refused(owner, "select blog.admin_merge_tags((select id from blog.tags where name = 'shared'), 'shared', 'nowhere')", "P0002");
    assert.equal((await sys("select count(*) from blog.admin_log")).rows[0][0], before);
});

check("tags: a rename and a merge say how many posts changed, and lose none", async () => {
    const tag = "(select id from blog.tags where name = 'only-private')";
    assert.equal(await value(owner, `select blog.admin_merge_tags(${tag}, 'only-private', '#Only-Hidden')`), "1");
    assert.deepEqual(await lastLog(), { from: "only-private", into: "only-hidden", posts: 1 });
    assert.deepEqual(await col("select name, posts from blog.admin_tags('only', 50, 0)"), ["only-hidden 2"]);
    assert.equal(await value(owner, "select blog.admin_rename_tag((select id from blog.tags where name = 'shared'), 'shared', ' #Shared ')"), "4");
    await refused(owner, "select blog.admin_rename_tag((select id from blog.tags where name = 'Shared'), 'Shared', ' # ')", "23502");
});

check("the switches: only what changed is in the log", async () => {
    await allowed(owner, `select blog.admin_update_settings(${SETTINGS}, p_signups_open => false, p_notice => '')`);
    assert.deepEqual(await lastLog(), { signups_open: false });
    await refused(owner, `select blog.admin_update_settings(${SETTINGS}, p_notice => repeat('x', 301))`, "23514");
});

check("the log has today's names, and no names of what is gone", async () => {
    await allowed(owner, `select blog.admin_hide_post('${PUBLIC}', 'advert')`);
    await allowed(owner, `select blog.admin_pause_user('${bob.id}', 'spam')`);
    await allowed(owner, `select blog.admin_link_post_owner('${LEGACY}', null, '${bob.id}')`);
    await allowed(owner, `select blog.admin_link_post_owner('${LEGACY}', '${bob.id}', null)`);
    const names = () => col("select action, coalesce(name, '-'), coalesce(other_name, '-'), by_you from blog.admin_activity(50, 0)");
    assert.deepEqual(await names(), ["link_post_owner Old soup bob t", "link_post_owner Old soup bob t", "pause_user bob - t", "hide_post Public soup - t"]);
    for (const who of [ann, bob]) await allowed("supabase_auth_admin", `delete from auth.users where id = '${who.id}'`, 1);
    assert.deepEqual(await names(), ["link_post_owner Old soup - t", "link_post_owner Old soup - t", "pause_user - - t", "hide_post - - t"]);
});

// Delete forever
const pictureIn = (post, id) => `insert into storage.objects (bucket_id, name, owner_id) values ('post-pictures', '${post}/${id}.png', '${ann.id}')`;
const fileId = (n) => `4000000${n}-0000-4000-8000-000000000000`;
const filesOf = async () => (await db.as("service_role", `select file, used from blog.deleted_post_pictures('${HIDDEN}')`)).rows
    .map(([name, used]) => `${name.split("/")[1][7]} ${used === "t" ? "stays" : "goes"}`);
const sharedFilesStay = async () => {
    const GONE = pid(8);
    for (const n of [1, 2, 3, 4]) await sys(pictureIn(HIDDEN, fileId(n)));
    await sys(pictureIn(GONE, fileId(5)));
    await sys(pictureIn(PUBLIC, fileId(6)));
    const shows = (...ids) => ids.map((n) => `<img src="/pictures/x/${fileId(n)}.png">`).join("");
    // 5: from the folder of a post that is gone. 6: belongs to a post that is still there.
    await sys(`update blog.posts set content = '${shows(1, 5, 6)}' where id = '${HIDDEN}'`);
    await sys(`update blog.posts set content = '${shows(2)}' where id = '${PRIVATE_DRAFT}'`);
    await sys(`update blog.posts set cover_url = '/pictures/x/${fileId(3).toUpperCase()}.png' where id = '${LEGACY}'`);
    await sys(`insert into blog.post_edits (post_id, title, content, cover_alt, tags) values ('${PUBLIC}', 't', '${shows(4)}', '', '{}')`);
    assert.deepEqual(await filesOf(), [], "nothing for a post that is still there");
    await allowed(owner, `select blog.admin_delete_post('${HIDDEN}', 'Hidden soup')`);
    assert.deepEqual(await filesOf(), ["1 goes", "2 stays", "3 stays", "4 stays", "5 goes"]);
};
check("delete forever: which picture files go, and which another post still needs", async () => {
    await sharedFilesStay();
    assert.deepEqual(await col("select name, files, details from blog.admin_activity(1, 0)"), [` 5 {"title": "Hidden soup"}`]);
    // An upload that ended after the post was deleted, so the log does not know its name.
    await sys(pictureIn(HIDDEN, fileId(8)));
    assert.deepEqual(await filesOf(), ["1 goes", "2 stays", "3 stays", "4 stays", "8 goes", "5 goes"]);
    assert.deepEqual(await col("select files from blog.admin_activity(1, 0)"), ["6"]);
    // The author can use the same id for a new post. Then its files are not ours any more.
    await sys(`insert into blog.posts (id, owner_id, title) values ('${HIDDEN}', '${ann.id}', 'again')`);
    assert.deepEqual(await filesOf(), []);
    assert.deepEqual(await col("select files from blog.admin_activity(1, 0)"), ["0"]);
    await sys(`delete from blog.posts where id = '${HIDDEN}'`);
    await sys("delete from storage.objects");
    assert.deepEqual(await filesOf(), []);
    assert.deepEqual(await col("select files from blog.admin_activity(1, 0)"), ["0"]);
    await refused(owner, `select * from blog.deleted_post_pictures('${HIDDEN}')`);
    // Deleted by its author, not by the admin: not our business.
    await sys(pictureIn(PUBLIC, fileId(7)));
    await sys(`insert into blog.admin_log (admin_id, action, target_type, target_id) values ('${owner.id}', 'hide_post', 'post', '${PUBLIC}')`);
    await allowed(ann, `delete from blog.posts where id = '${PUBLIC}'`, 1);
    assert.deepEqual((await db.as("service_role", `select * from blog.deleted_post_pictures('${PUBLIC}')`)).rows, []);
});
check("the tests catch: a shared picture that is not kept", async () => {
    await sys("create or replace function blog_private.picture_ids(p_text text) returns setof text language sql immutable set search_path = '' as $$ select null::text $$");
    await assert.rejects(sharedFilesStay, { name: "AssertionError" });
});
check("an admin action never touches the tables of the first site", async () => {
    const { rows } = await sys(`select p.proname from pg_proc p where p.pronamespace in ('blog'::regnamespace, 'blog_private'::regnamespace)
        and p.prosrc ~ '\\mpublic\\.'`);
    assert.deepEqual(rows, []);
});
