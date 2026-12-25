const test = require("node:test");
const assert = require("node:assert/strict");

const jwt = (role) => `eyJhbGciOiJIUzI1NiJ9.${Buffer.from(JSON.stringify({ role })).toString("base64url")}.sig`;
const FAKE_SECRET = "sb_secret_fake_for_tests";
const FAKE_PUBLIC = "sb_publishable_fake_for_tests";

// The worst case: the secret key was also pasted into the public setting.
// Set before loading the app; dotenv does not overwrite existing values.
process.env.SUPABASE_URL = "http://127.0.0.1:9";
process.env.SUPABASE_SERVICE_ROLE_KEY = FAKE_SECRET;
process.env.SUPABASE_ANON_KEY = FAKE_SECRET;
process.env.SUPABASE_PUBLISHABLE_KEY = "";
process.env.LOG_LEVEL = "error";

const { pickPublicSupabaseKey, isUserPostAuthor } = require("../lib/security");
const app = require("../index.js");

test("only public Supabase keys are picked", () => {
    assert.equal(pickPublicSupabaseKey(FAKE_SECRET), "");
    assert.equal(pickPublicSupabaseKey(jwt("service_role")), "");
    assert.equal(pickPublicSupabaseKey("a.b.c"), "");
    assert.equal(pickPublicSupabaseKey(undefined, ""), "");
    assert.equal(pickPublicSupabaseKey(FAKE_SECRET, ` ${FAKE_PUBLIC}\n`), FAKE_PUBLIC);
    assert.equal(pickPublicSupabaseKey(jwt("anon")), jwt("anon"));
});

test("pages never contain the secret key", async (t) => {
    const server = app.listen(0);
    t.after(() => server.close());
    await new Promise((resolve) => server.once("listening", resolve));
    for (const page of ["/login", "/auth/callback"]) {
        const res = await fetch(`http://127.0.0.1:${server.address().port}${page}`);
        const html = await res.text();
        assert.equal(res.status, 200);
        assert.match(html, /SUPABASE_ANON_KEY = ""/);
        assert.ok(!html.includes("sb_secret_"), `${page} leaks the secret key`);
    }
});

test("ownership uses the account, never the display name", () => {
    const alice = { id: "A1", email: "alice@example.test", name: "Alice" };
    const bob = { id: "b2", email: "bob@example.test", name: "Alice", username: "alice" };
    const post = { author: "Alice", author_id: "a1", author_email: "alice@example.test" };

    assert.equal(isUserPostAuthor(alice, post), true);
    assert.equal(isUserPostAuthor(bob, post), false);
    assert.equal(isUserPostAuthor(null, post), false);
    // Old posts: email works, a name alone does not.
    assert.equal(isUserPostAuthor(alice, { author: "Alice", author_email: "ALICE@example.test" }), true);
    assert.equal(isUserPostAuthor(alice, { author: "Alice" }), false);
    // Someone else's ID wins over a matching email.
    assert.equal(isUserPostAuthor(alice, { ...post, author_id: "zz" }), false);
});
