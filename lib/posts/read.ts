import "server-only";
import { cache } from "react";
import { z } from "zod";
import { getViewer } from "../auth/viewer";
import { exactly, type Cursor } from "../params";
import { supabaseForRequest, type anonymousClient, type Client } from "../supabase/client";

/**
 * Everything the pages read. Row-level security decides what a visitor may see, so all of
 * this uses the visitor's own client. A failed read throws, and the page then says "Did
 * not load": it must never look like an empty list or a missing page.
 */

async function client(): Promise<Client> {
  const supabase = await supabaseForRequest();
  if (!supabase) throw new Error("miniblogs: no Supabase settings, so nothing can be read.");
  return supabase;
}

type Answer = { data: unknown; error: { code?: string; message: string } | null };

function read<T extends z.ZodType>(what: string, schema: T, { data, error }: Answer): z.output<T> {
  if (error) throw new Error(`miniblogs: could not read ${what} (${error.code || error.message})`);
  return schema.parse(data);
}

// ---- lists -------------------------------------------------------------------

const owner = z
  .object({ username: z.string(), display_name: z.string(), is_private: z.boolean() })
  .nullable();
const tagList = z
  .array(z.object({ tags: z.object({ name: z.string() }).nullable() }))
  .transform((rows) => rows.flatMap(({ tags }) => tags?.name ?? []).sort((a, b) => a.localeCompare(b)));

const OWNER = "owner:profiles!posts_owner_id_fkey(username, display_name, is_private)";
/** Never `content` or `cover_url` here: both can hold megabytes of picture data. */
const CARD = `id, title, excerpt, preview, text_length, word_count, legacy_author_name, published_at, hidden_at, ${OWNER}, post_tags(tags(name))`;

const cardSchema = z
  .object({
    id: z.string(),
    title: z.string(),
    excerpt: z.string(),
    preview: z.string(),
    text_length: z.number(),
    word_count: z.number(),
    legacy_author_name: z.string().nullable(),
    published_at: z.string(),
    hidden_at: z.string().nullable(),
    owner,
    post_tags: tagList,
    post_edits: z.object({ post_id: z.string() }).nullish(),
    bookmarks: z.array(z.object({ post_id: z.string() })).default([]),
  })
  .transform((row) => ({
    id: row.id,
    title: row.title,
    excerpt: row.excerpt,
    preview: row.preview,
    textLength: row.text_length,
    wordCount: row.word_count,
    publishedAt: row.published_at,
    author: authorName(row),
    tags: row.post_tags,
    /** Why only a few people see it: shown on the card, so nobody thinks it is public. */
    limited: row.hidden_at ? ("Hidden" as const) : row.owner?.is_private ? ("Private" as const) : null,
    /** Only ever true on your own page. */
    waiting: Boolean(row.post_edits),
    /** By whoever is looking. */
    saved: row.bookmarks.length > 0,
  }));
export type Card = z.output<typeof cardSchema>;

/**
 * The columns of a card for whoever is looking. The database shows everybody only their own
 * bookmarks, and refuses the whole list when a signed-out visitor asks for them.
 */
const cardColumns = async () => ((await getViewer()) ? `${CARD}, bookmarks(post_id)` : CARD);

const authorName = (row: { owner: z.output<typeof owner>; legacy_author_name: string | null }) =>
  row.owner?.display_name ?? row.legacy_author_name ?? "Unknown";

export const PAGE_SIZE = 12;
type Page = { posts: Card[]; next: Cursor | null };

type FeedOptions = {
  tagId?: number;
  ownerId?: string;
  /** Only posts by people whom this person follows. */
  followerId?: string;
  /** Your own page also lists posts that the admin hid, and marks those with waiting changes. */
  yours?: boolean;
  after?: Cursor | null;
  size?: number;
};

/** Published posts, newest first. */
export async function readFeed(options: FeedOptions) {
  const { tagId, ownerId, followerId, yours, after, size = PAGE_SIZE } = options;
  const supabase = await client();
  const columns = [
    await cardColumns(),
    // Only the author may ask for post_edits. For others the database refuses the whole list.
    yours && "post_edits(post_id)",
    // These two only filter. The tags and the owner in the card stay as they are.
    tagId !== undefined && "wanted:post_tags!inner(tag_id)",
    followerId &&
      "followed:profiles!posts_owner_id_fkey!inner(follows!follows_following_id_fkey!inner(follower_id))",
  ].filter(Boolean);
  const list = () => {
    let query = supabase.from("posts").select(columns.join(", ")).eq("status", "published");
    if (!yours) query = query.is("hidden_at", null);
    if (tagId !== undefined) query = query.eq("wanted.tag_id", tagId);
    if (ownerId) query = query.eq("owner_id", ownerId);
    if (followerId) query = query.eq("followed.follows.follower_id", followerId);
    return query;
  };
  const newestFirst = (query: ReturnType<typeof list>) =>
    query
      .order("published_at", { ascending: false })
      .order("id")
      .limit(size + 1);

  // After a cursor: first the rest of the posts from that very moment, then the older ones.
  const answers = await Promise.all(
    after
      ? [
          newestFirst(list().eq("published_at", after.publishedAt).gt("id", after.id)),
          newestFirst(list().lt("published_at", after.publishedAt)),
        ]
      : [newestFirst(list())],
  );
  const found = answers.flatMap((answer) => read("posts", z.array(cardSchema), answer));
  const posts = found.slice(0, size);
  const last = posts.at(-1);
  return {
    posts,
    next: found.length > size && last ? { publishedAt: last.publishedAt, id: last.id } : null,
  } satisfies Page;
}

const savedSchema = z.object({ created_at: z.string(), post: cardSchema });

/** Your saved posts, the last one you saved first. Posts you cannot see any more are left out. */
export async function readSaved(userId: string, after: Cursor | null): Promise<Page> {
  const supabase = await client();
  const columns = `created_at, post:posts!inner(${await cardColumns()})`;
  const list = () =>
    supabase.from("bookmarks").select(columns).eq("user_id", userId).eq("post.status", "published");
  const newestFirst = (query: ReturnType<typeof list>) =>
    query
      .order("created_at", { ascending: false })
      .order("post_id")
      .limit(PAGE_SIZE + 1);
  // The same two steps as in readFeed. Here the time is when it was saved.
  const answers = await Promise.all(
    after
      ? [
          newestFirst(list().eq("created_at", after.publishedAt).gt("post_id", after.id)),
          newestFirst(list().lt("created_at", after.publishedAt)),
        ]
      : [newestFirst(list())],
  );
  const found = answers.flatMap((answer) => read("saved posts", z.array(savedSchema), answer));
  const last = found.slice(0, PAGE_SIZE).at(-1);
  return {
    posts: found.slice(0, PAGE_SIZE).map(({ post }) => post),
    next: found.length > PAGE_SIZE && last ? { publishedAt: last.created_at, id: last.post.id } : null,
  };
}

const draftSchema = z
  .object({
    id: z.string(),
    title: z.string(),
    preview: z.string(),
    text_length: z.number(),
    updated_at: z.string(),
  })
  .transform((row) => ({
    id: row.id,
    title: row.title,
    preview: row.preview,
    textLength: row.text_length,
    editedAt: row.updated_at,
  }));
export type DraftCard = z.output<typeof draftSchema>;

/** Your own drafts, the last one you worked on first. */
export async function readDrafts(ownerId: string, page: number) {
  const from = (page - 1) * PAGE_SIZE;
  const answer = await (
    await client()
  )
    .from("posts")
    .select("id, title, preview, text_length, updated_at")
    .eq("owner_id", ownerId)
    .eq("status", "draft")
    .order("updated_at", { ascending: false })
    .order("id")
    .range(from, from + PAGE_SIZE);
  const found = read("your drafts", z.array(draftSchema), answer);
  return { drafts: found.slice(0, PAGE_SIZE), more: found.length > PAGE_SIZE };
}

/** Three other posts: the ones written before this one, then the newest. */
export async function readMore(post: { id: string; publishedAt: string }): Promise<Card[]> {
  const [older, newest] = await Promise.all([readFeed({ after: post, size: 3 }), readFeed({ size: 4 })]);
  const unique = new Map([...older.posts, ...newest.posts].map((other) => [other.id, other]));
  unique.delete(post.id);
  return [...unique.values()].slice(0, 3);
}

export async function searchPosts(words: string, page: number) {
  const supabase = await client();
  const answer = await supabase
    .rpc("search_posts", { p_query: words, p_limit: PAGE_SIZE + 1, p_offset: (page - 1) * PAGE_SIZE })
    .select(await cardColumns());
  const found = read("search results", z.array(cardSchema), answer);
  return { posts: found.slice(0, PAGE_SIZE), more: found.length > PAGE_SIZE };
}

// ---- tags --------------------------------------------------------------------

export async function readPopularTags(limit = 8): Promise<string[]> {
  const answer = await (await client()).rpc("popular_tags", { p_limit: limit });
  return read("tags", z.array(z.object({ name: z.string() })), answer).map(({ name }) => name);
}

/** A tag by its name, in any case. */
export const readTag = cache(async (name: string) => {
  const supabase = await client();
  const answer = await supabase.from("tags").select("id, name").regexIMatch("name", exactly(name)).limit(5);
  const found = read("the tag", z.array(z.object({ id: z.number(), name: z.string() })), answer);
  return found.find((tag) => tag.name === name) ?? found[0] ?? null;
});

// ---- one post ----------------------------------------------------------------

const postSchema = z
  .object({
    id: z.string(),
    title: z.string(),
    content: z.string(),
    excerpt: z.string(),
    preview: z.string(),
    text_length: z.number(),
    word_count: z.number(),
    cover_url: z.string().nullable(),
    cover_alt: z.string(),
    status: z.enum(["draft", "published"]),
    comments_closed: z.boolean(),
    hidden_at: z.string().nullable(),
    hidden_reason: z.string().nullable(),
    legacy_author_name: z.string().nullable(),
    created_at: z.string(),
    published_at: z.string().nullable(),
    owner_id: z.string().nullable(),
    owner,
    post_tags: tagList,
  })
  .transform((row) => ({
    id: row.id,
    title: row.title,
    content: row.content,
    excerpt: row.excerpt,
    preview: row.preview,
    textLength: row.text_length,
    wordCount: row.word_count,
    cover: row.cover_url ? { url: row.cover_url, alt: row.cover_alt } : null,
    publishedAt: row.published_at ?? row.created_at,
    author: authorName(row),
    /** Empty for old posts without an account. */
    username: row.owner?.username ?? null,
    ownerId: row.owner_id,
    commentsClosed: row.comments_closed,
    tags: row.post_tags,
    /** Who can see it. Only "everyone" may have a preview, a share button or a place in search engines. */
    seenBy:
      row.status === "draft"
        ? ("draft" as const)
        : row.hidden_at
          ? ("hidden" as const)
          : row.owner?.is_private
            ? ("private" as const)
            : ("everyone" as const),
    hiddenReason: row.hidden_reason,
  }));
export type Post = z.output<typeof postSchema>;

/** Null when it does not exist or this visitor may not see it: the page must not tell which. */
export const readPost = cache(async (id: string): Promise<Post | null> => {
  const supabase = await client();
  const columns = `id, title, content, excerpt, preview, text_length, word_count, cover_url, cover_alt, status, comments_closed, hidden_at, hidden_reason, legacy_author_name, created_at, published_at, owner_id, ${OWNER}, post_tags(tags(name))`;
  return read(
    "the post",
    postSchema.nullable(),
    await supabase.from("posts").select(columns).eq("id", id).maybeSingle(),
  );
});

export async function readCounts(id: string) {
  const answer = await (await client()).rpc("post_counts", { p_post_ids: [id] });
  const rows = read("the counts", z.array(z.object({ claps: z.number(), comments: z.number() })), answer);
  return rows[0] ?? { claps: 0, comments: 0 };
}

/**
 * What this person did with a post and its author. When it cannot be read, the page still
 * opens: pressing a button that says too little does no harm, and its answer is right again.
 */
export async function readReactions(viewerId: string, post: Post) {
  const supabase = await client();
  const [claps, saved, following] = await Promise.all([
    supabase.from("claps").select("count").eq("user_id", viewerId).eq("post_id", post.id).maybeSingle(),
    supabase.from("bookmarks").select("post_id").eq("user_id", viewerId).eq("post_id", post.id).maybeSingle(),
    readFollowing(viewerId, post.ownerId),
  ]);
  for (const { error } of [claps, saved]) {
    if (error) console.error(`miniblogs: could not read your reactions (${error.code || error.message})`);
  }
  return { claps: Number(claps.data?.count ?? 0), saved: Boolean(saved.data), following };
}

export async function readFollowing(viewerId: string, personId: string | null): Promise<boolean> {
  if (!personId) return false;
  const { data, error } = await (
    await client()
  )
    .from("follows")
    .select("following_id")
    .eq("follower_id", viewerId)
    .eq("following_id", personId)
    .maybeSingle();
  if (error) console.error(`miniblogs: could not read whom you follow (${error.code || error.message})`);
  return Boolean(data);
}

/** The switch for the whole site. Unknown counts as open: the database decides anyway. */
export async function commentsAreOpen(): Promise<boolean> {
  const { data } = await (await client()).from("site_settings").select("comments_open").maybeSingle();
  return data?.comments_open !== false;
}

const previewSchema = z.object({
  title: z.string(),
  preview: z.string(),
  text_length: z.number(),
  legacy_author_name: z.string().nullable(),
  published_at: z.string(),
  owner,
});

/**
 * What may stand on a preview picture. Asked as a stranger, so row-level security leaves
 * out drafts, hidden and private posts. The conditions are repeated here on purpose.
 */
export async function readForPicture(stranger: NonNullable<ReturnType<typeof anonymousClient>>, id: string) {
  const answer = await stranger
    .from("posts")
    .select(`title, preview, text_length, legacy_author_name, published_at, ${OWNER}`)
    .eq("id", id)
    .eq("status", "published")
    .is("hidden_at", null)
    .maybeSingle();
  const row = read("the post for its picture", previewSchema.nullable(), answer);
  if (!row || row.owner?.is_private) return null;
  return {
    title: row.title,
    preview: row.preview,
    textLength: row.text_length,
    author: authorName(row),
    publishedAt: row.published_at,
  };
}

// ---- comments ----------------------------------------------------------------

const commentSchema = z
  .object({
    id: z.string(),
    parent_id: z.string().nullable(),
    author_id: z.string().nullable(),
    legacy_author_name: z.string().nullable(),
    legacy_quote: z.string().nullable(),
    body: z.string(),
    hidden_at: z.string().nullable(),
    hidden_by_admin: z.boolean(),
    created_at: z.string(),
    updated_at: z.string(),
    author: z.object({ username: z.string(), display_name: z.string() }).nullable(),
  })
  .transform((row) => ({
    id: row.id,
    parentId: row.parent_id,
    authorId: row.author_id,
    name: row.author?.display_name ?? row.legacy_author_name ?? "Unknown",
    username: row.author?.username ?? null,
    quote: row.legacy_quote,
    body: row.body,
    createdAt: row.created_at,
    /** The database changes this time only when the words change. */
    edited: row.updated_at !== row.created_at,
    hidden: row.hidden_by_admin ? ("admin" as const) : row.hidden_at ? ("author" as const) : null,
  }));
export type Comment = z.output<typeof commentSchema>;

/** "Show more comments" adds this many. */
export const COMMENTS_STEP = 100;
/** The most rows that Supabase gives in one answer. */
const ROWS = 1000;

/**
 * The first comments, oldest first, each with its replies. A reply without its parent stands
 * alone. A reply is always newer than its parent, so it never comes without it only because
 * the list ends. `yours` are the reader's own comments after the end of the list: a new
 * comment must never seem to be lost.
 *
 * Hidden comments are for the post's author and for who wrote them. The database keeps them
 * from everybody else but the admin, who sees them in the admin tab (M8).
 */
export async function readComments(
  post: { id: string; ownerId: string | null },
  viewerId: string | null,
  steps: number,
) {
  const supabase = await client();
  const list = () => {
    const query = supabase
      .from("comments")
      .select(
        "id, parent_id, author_id, legacy_author_name, legacy_quote, body, hidden_at, hidden_by_admin, created_at, updated_at, author:profiles!comments_author_id_fkey(username, display_name)",
      )
      .eq("post_id", post.id);
    if (!viewerId) return query.is("hidden_at", null);
    return viewerId === post.ownerId ? query : query.or(`hidden_at.is.null,author_id.eq.${viewerId}`);
  };
  const wanted = steps * COMMENTS_STEP;
  const starts = Array.from({ length: Math.ceil((wanted + 1) / ROWS) }, (_, i) => i * ROWS);
  const answers = await Promise.all(
    starts.map((from) =>
      list()
        .order("created_at")
        .order("id")
        .range(from, Math.min(from + ROWS - 1, wanted)),
    ),
  );
  const found = answers.flatMap((answer) => read("comments", z.array(commentSchema), answer));
  const shown = found.slice(0, wanted);
  const more = found.length > wanted;

  let yours: Comment[] = [];
  if (more && viewerId) {
    const answer = await list()
      .eq("author_id", viewerId)
      .gte("created_at", shown.at(-1)!.createdAt)
      .order("created_at", { ascending: false })
      .limit(COMMENTS_STEP);
    const seen = new Set(shown.map(({ id }) => id));
    yours = read("your comments", z.array(commentSchema), answer)
      .filter(({ id }) => !seen.has(id))
      .reverse();
  }
  return { threads: threads(shown), last: shown.at(-1)?.id ?? null, more, yours: threads(yours) };
}

function threads(comments: Comment[]) {
  const ids = new Set(comments.map(({ id }) => id));
  const replies = new Map<string, Comment[]>();
  const alone: Comment[] = [];
  for (const comment of comments) {
    const { parentId } = comment;
    if (parentId === null || !ids.has(parentId)) alone.push(comment);
    else replies.set(parentId, [...(replies.get(parentId) ?? []), comment]);
  }
  return alone.map((comment) => ({ ...comment, replies: replies.get(comment.id) ?? [] }));
}
export type Thread = ReturnType<typeof threads>[number];

// ---- people ------------------------------------------------------------------

const personSchema = z
  .object({
    id: z.string(),
    username: z.string(),
    display_name: z.string(),
    is_private: z.boolean(),
    details: z.object({ bio: z.string() }).nullable(),
  })
  .transform((row) => ({
    id: row.id,
    username: row.username,
    name: row.display_name,
    isPrivate: row.is_private,
    /** Empty when private: the database does not give it to others. */
    bio: row.details?.bio ?? "",
  }));

export const readPerson = cache(async (by: "id" | "username", value: string) => {
  const people = (await client())
    .from("profiles")
    .select("id, username, display_name, is_private, details:profile_details(bio)");
  const answer = await (
    by === "id" ? people.eq("id", value) : people.regexIMatch("username", exactly(value))
  ).maybeSingle();
  return read("the profile", personSchema.nullable(), answer);
});

export type FollowCounts = { followers: number; following: number };

/** Null when they cannot be read: the profile then does without them. */
export async function readFollowCounts(personId: string): Promise<FollowCounts | null> {
  const { data, error } = await (await client()).rpc("follow_counts", { p_profile_id: personId });
  const row = z.array(z.object({ followers: z.number(), following: z.number() })).safeParse(data).data?.[0];
  if (!row) console.error(`miniblogs: could not count followers (${error?.code || error?.message})`);
  return row ?? null;
}
