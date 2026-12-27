import type { Client } from "../supabase/client";
import type { Account } from "./server";

/**
 * "Download my data". Everything is read with the person's own rights, so the database
 * rules decide what can be in it. Every query also asks for the owner, because public
 * things of other people are readable too. One failed read fails the whole file: half a
 * file that looks complete would be worse than none.
 */

type Row = Record<string, unknown>;
type Answer = PromiseLike<{ data: unknown; error: { code?: string; message: string } | null }>;

/**
 * Reads a list to its end. The next page starts after the last row, and only an empty page
 * is the end, so neither the row limit of the server nor a change in between skips a row.
 */
export async function readAll<T>(
  what: string,
  page: (after: T | null, size: number) => Answer,
  last: (rows: T[]) => T,
  /** How many rows to ask for. When that fails, the next number is tried, for all that follows. */
  [size, ...smaller]: number[] = [ROWS],
): Promise<T[]> {
  const all: T[] = [];
  for (;;) {
    const { data, error } = await page(all.length > 0 ? last(all) : null, size);
    if (error || !Array.isArray(data)) {
      if (smaller.length > 0) {
        [size, ...smaller] = smaller;
        continue;
      }
      throw new Error(`miniblogs: export, ${what} (${error?.code || error?.message || "no list"})`);
    }
    if (data.length === 0) return all;
    all.push(...data);
  }
}

const lastOf = <T>(rows: T[]) => rows[rows.length - 1];
const ROWS = 500;
/** Posts can be big: an old one can hold its pictures as text. Ten of those can take too long. */
const POSTS = [10, 1];

const tagNames = (rows: unknown) =>
  (rows as { tags: { name: string } | null }[]).flatMap(({ tags }) => tags?.name ?? []).sort();

export async function collectData(supabase: Client, account: Account, origin: string, now: Date) {
  const me = account.id;

  /** Rows of one table that belong to this person, in the order of `key`. */
  const mine = (table: string, columns: string, owner: string, key: string, sizes = [ROWS]) =>
    readAll<Row>(
      table,
      (after, size) => {
        const rows = supabase.from(table).select(columns).eq(owner, me);
        return (after ? rows.gt(key, after[key]) : rows).order(key).limit(size);
      },
      lastOf,
      sizes,
    );

  const profile = await supabase
    .from("profiles")
    .select(
      "username, display_name, is_private, created_at, updated_at, details:profile_details(bio, avatar_url), pause:account_pauses(reason, paused_at)",
    )
    .eq("id", me)
    .single();
  if (profile.error) throw new Error(`miniblogs: export, profile (${profile.error.code})`);

  // One after the other, so a big account does not flood the database.
  const posts = await mine(
    "posts",
    "id, title, content, excerpt, cover_url, cover_alt, status, comments_closed, featured, hidden_at, hidden_reason, imported, legacy_author_name, legacy_claps, legacy_views, created_at, updated_at, published_at, post_tags(tags(name)), post_edits(title, content, cover_url, cover_alt, tags, updated_at)",
    "owner_id",
    "id",
    POSTS,
  );
  const comments = await mine(
    "comments",
    "id, post_id, parent_id, body, legacy_quote, hidden_at, hidden_reason, created_at, updated_at",
    "author_id",
    "id",
  );
  const claps = await mine("claps", "post_id, count, updated_at", "user_id", "post_id");
  const saved = await mine("bookmarks", "post_id, created_at", "user_id", "post_id");
  const follows = await mine(
    "follows",
    "following_id, created_at, person:profiles!follows_following_id_fkey(username, is_private)",
    "follower_id",
    "following_id",
  );
  const pictures = await readAll<string>(
    "pictures",
    (after) => supabase.rpc("my_pictures", { p_after: after ?? "" }),
    lastOf,
  );

  const postAddress = (id: unknown) => `${origin}/posts/${id}`;
  const { details, pause, ...names } = profile.data as Row;
  return {
    about: {
      site: origin,
      made_at: now.toISOString(),
      not_in_this_file: NOT_IN_FILE,
    },
    account: {
      id: me,
      email: account.email,
      created_at: account.createdAt,
      sign_in_with: [
        ...(account.hasPassword ? ["password"] : []),
        ...(account.google !== null ? ["google"] : []),
      ],
      /** What Google sent when you signed in with it, for example your name and picture. */
      from_google: account.fromGoogle,
    },
    profile: { ...names, ...(details as Row | null), pause },
    posts: posts.map(({ post_tags, post_edits, ...post }) => ({
      address: postAddress(post.id),
      ...post,
      tags: tagNames(post_tags),
      /** Changes that are not published yet. */
      unpublished_changes: post_edits,
    })),
    comments: comments.map((comment) => ({ post_address: postAddress(comment.post_id), ...comment })),
    claps: claps.map((clap) => ({ post_address: postAddress(clap.post_id), ...clap })),
    saved_posts: saved.map((post) => ({ post_address: postAddress(post.post_id), ...post })),
    // The name of a private person is left out: it is theirs, not yours.
    following: follows.map(({ person, following_id, created_at }) => {
      const { username, is_private } = (person ?? { is_private: true }) as Row;
      return { person_id: following_id, username: is_private ? null : username, created_at };
    }),
    pictures: pictures.map((name) => `${origin}/pictures/${name}`),
  };
}

const NOT_IN_FILE = [
  "The picture files. Their addresses are in the list, and you can open and save each one.",
  "Comments that other people wrote under your posts, and who follows you or clapped for you.",
  "Reports you sent.",
  "Your password. It is stored in a form that nobody can read.",
  "Texts that are only in your browser because they were not saved yet.",
];

export const fileName = (username: string, now: Date) =>
  `miniblogs-${username.replace(/\W/g, "")}-${now.toISOString().slice(0, 10)}.json`;
