// Small security helpers, kept free of Express and Supabase so they are easy to test.

// Secret keys skip every database rule, so they must never reach a browser.
// Covers both formats: new "sb_secret_..." keys and old "service_role" JWT keys.
const isSecretSupabaseKey = (key) => {
    if (key.startsWith("sb_secret_")) return true;
    const parts = key.split(".");
    if (parts.length !== 3) return false;
    try {
        const payload = JSON.parse(Buffer.from(parts[1], "base64url").toString("utf-8"));
        return payload.role !== "anon";
    } catch (e) {
        return true; // looks like a JWT but cannot be read: do not risk it
    }
};

// Returns the first key that is safe to print in a page, or "" if there is none.
// Google sign-in still works with "": the login button then uses the server route.
const pickPublicSupabaseKey = (...candidates) => {
    for (const candidate of candidates) {
        const key = typeof candidate === "string" ? candidate.replace(/\s/g, "") : "";
        if (key && !isSecretSupabaseKey(key)) return key;
    }
    return "";
};

// Ownership is decided by account ID. Older posts without an ID fall back to the
// account email. Display names and usernames never count: anyone can change theirs.
const isUserPostAuthor = (user, post) => {
    if (!user || !post) return false;
    const norm = (value) => String(value || "").trim().toLowerCase();

    const postAuthorId = norm(post.author_id || post.authorId);
    if (postAuthorId) return norm(user.id) === postAuthorId;

    const postAuthorEmail = norm(post.author_email || post.authorEmail);
    return Boolean(postAuthorEmail) && norm(user.email) === postAuthorEmail;
};

module.exports = { pickPublicSupabaseKey, isUserPostAuthor };
