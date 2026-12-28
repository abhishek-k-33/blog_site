import "server-only";
import { cache } from "react";
import { z } from "zod";
import type { Client } from "../supabase/client";
import { ROWS, type List } from "./address";
import { activitySchema } from "./log";

/*
 * What the admin pages show. Each list comes from a function in the database that checks for
 * the admin and for two-step login by itself, and that knows nothing about drafts, email
 * addresses, or who sent a report. Everything people wrote is plain text here.
 */

async function rows<T extends z.ZodType>(
  supabase: Client,
  name: string,
  schema: T,
  args: Record<string, unknown> = {},
): Promise<z.output<T>[]> {
  const { data, error } = await supabase.rpc(name, args);
  if (error) throw new Error(`miniblogs: ${name} failed (${error.code || error.message})`);
  return z.array(schema).parse(data);
}

/** One row more than a page shows, to know if there is a next page. */
async function page<T extends z.ZodType>(
  supabase: Client,
  name: string,
  schema: T,
  at: number,
  args: Record<string, unknown> = {},
) {
  const found = await rows(supabase, name, schema, {
    ...args,
    p_limit: ROWS + 1,
    p_offset: (at - 1) * ROWS,
  });
  return { rows: found.slice(0, ROWS), more: found.length > ROWS };
}

const count = z.number();
const text = z.string().nullable();

const overview = z.object({
  open_reports: count,
  oldest_report: text,
  old_posts: count,
  new_people: count,
  new_posts: count,
  new_comments: count,
});
export const readOverview = async (supabase: Client) => (await rows(supabase, "admin_overview", overview))[0];

const post = z.object({
  id: z.string(),
  title: z.string(),
  author: text,
  username: text,
  owner_id: text,
  /** The name on a post without an account, from the first version of the site. */
  old_author: text,
  first_site: z.boolean(),
  published_at: z.string(),
  hidden_at: text,
  hidden_reason: text,
  featured: z.boolean(),
  is_private: z.boolean(),
  reports: count,
  claps: count,
  comments: count,
  pictures: count,
});
export type AdminPost = z.output<typeof post>;
export const readPosts = (supabase: Client, { show, words, id, page: at }: List) =>
  page(supabase, "admin_posts", post, at, { p_show: show, p_words: words, p_id: id });

const comment = z.object({
  id: z.string(),
  post_id: z.string(),
  post_title: z.string(),
  author: text,
  username: text,
  body: z.string(),
  is_reply: z.boolean(),
  created_at: z.string(),
  hidden_by: z.enum(["admin", "author"]).nullable(),
  /** The author of the post hides it too, so it stays hidden when the admin lets go. */
  author_hides: z.boolean(),
  hidden_at: text,
  hidden_reason: text,
  reports: count,
});
export const readAdminComments = (supabase: Client, { show, words, id, page: at }: List) =>
  page(supabase, "admin_comments", comment, at, { p_show: show, p_words: words, p_id: id });

const reported = z.object({
  about: z.enum(["post", "comment"]),
  item_id: z.string(),
  post_id: z.string(),
  /** This and the text are empty when the post is a draft now. */
  title: text,
  item_text: text,
  author: text,
  username: text,
  hidden_by: z.enum(["admin", "author"]).nullable(),
  outcome: z.enum(["open", "resolved", "dismissed"]),
  note: text,
  closed_at: text,
  reports: z.array(z.object({ id: z.string(), reason: z.string(), at: z.string() })),
});
export const readReports = (supabase: Client, { show, page: at }: List) =>
  page(supabase, "admin_reports", reported, at, { p_open: show === "open" });

const person = z.object({
  id: z.string(),
  username: z.string(),
  name: z.string(),
  is_private: z.boolean(),
  is_admin: z.boolean(),
  joined_at: z.string(),
  posts: count,
  comments: count,
  paused_at: text,
  pause_reason: text,
});
export const readPeople = (supabase: Client, { show, words, page: at }: List) =>
  page(supabase, "admin_people", person, at, { p_show: show, p_words: words });

const tag = z.object({ id: count, name: z.string(), posts: count, drafts: count });
export const readTags = (supabase: Client, { words, page: at }: List) =>
  page(supabase, "admin_tags", tag, at, { p_words: words });

export const readActivity = (supabase: Client, at: number) =>
  page(supabase, "admin_activity", activitySchema, at);

const settings = z.object({
  signups_open: z.boolean(),
  comments_open: z.boolean(),
  notice: z.string(),
  updated_at: z.string(),
});
export type Settings = z.output<typeof settings>;
export const readSettings = cache(async (supabase: Client): Promise<Settings> => {
  const { data, error } = await supabase
    .from("site_settings")
    .select("signups_open, comments_open, notice, updated_at")
    .single();
  if (error) throw new Error(`miniblogs: could not read the switches (${error.code || error.message})`);
  return settings.parse(data);
});
