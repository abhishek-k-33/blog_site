import "server-only";
import { z } from "zod";
import type { Draft } from "../writing/draft";
import type { Client } from "../supabase/client";
import { cleanForEditor, hasLostParts, safeImage } from "./html";

/**
 * What only the author may read: drafts, and changes to a public post that wait to be
 * published. Row-level security keeps both to their owner; every query here also asks for
 * the owner, because a public post of somebody else is readable but not theirs to edit.
 * Nothing in this file may be used on a page for other people.
 */

const text = {
  title: z.string(),
  content: z.string(),
  cover_url: z.string().nullable(),
  cover_alt: z.string(),
};
const ownSchema = z.object({
  ...text,
  id: z.string(),
  status: z.enum(["draft", "published"]),
  edit_version: z.number(),
  created_at: z.string(),
  published_at: z.string().nullable(),
  post_tags: z.array(z.object({ tags: z.object({ name: z.string() }).nullable() })),
  post_edits: z.object({ ...text, tags: z.array(z.string()) }).nullable(),
});

export type OwnPost = {
  id: string;
  version: number;
  published: boolean;
  /** There are changes that readers do not see yet. */
  waiting: boolean;
  /** The newest text, waiting changes included. The content is as it is stored: clean it before use. */
  raw: Draft;
  date: string;
};

/** Null when it does not exist or belongs to somebody else. Throws when it cannot be read. */
export async function readOwnPost(supabase: Client, ownerId: string, id: string): Promise<OwnPost | null> {
  const { data, error } = await supabase
    .from("posts")
    .select(
      "id, title, content, cover_url, cover_alt, status, edit_version, created_at, published_at, post_tags(tags(name)), post_edits(title, content, cover_url, cover_alt, tags)",
    )
    .eq("id", id)
    .eq("owner_id", ownerId)
    .maybeSingle();
  if (error) throw new Error(`miniblogs: could not read your post (${error.code || error.message})`);
  if (!data) return null;

  const row = ownSchema.parse(data);
  const newest = row.post_edits ?? {
    ...row,
    tags: row.post_tags.flatMap(({ tags }) => tags?.name ?? []).sort((a, b) => a.localeCompare(b)),
  };
  return {
    id: row.id,
    version: row.edit_version,
    published: row.status === "published",
    waiting: row.post_edits !== null,
    raw: {
      title: newest.title,
      content: newest.content,
      coverUrl: newest.cover_url,
      coverAlt: newest.cover_alt,
      tags: newest.tags,
    },
    date: row.published_at ?? row.created_at,
  };
}

/** The text for the editor: cleaned, like everything that is shown. */
export const forEditor = ({ raw }: OwnPost): Draft => ({
  ...raw,
  content: cleanForEditor(raw.content),
  coverUrl: safeImage(raw.coverUrl),
});
export const losesParts = ({ raw }: OwnPost) => hasLostParts(raw.content);

export async function hasWaitingChanges(supabase: Client, id: string): Promise<boolean> {
  const { data, error } = await supabase.from("post_edits").select("post_id").eq("post_id", id).maybeSingle();
  if (error) console.error(`miniblogs: could not look for waiting changes (${error.code})`);
  return Boolean(data);
}
