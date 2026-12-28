"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { cleanComment, commentProblem } from "@/lib/reactions/comment";
import { REASONS, reportText, wordsProblem, type Reason } from "@/lib/reactions/report";
import { check, id, logged } from "@/lib/reactions/server";
import type { Problem, Toggled } from "@/lib/reactions/toggle";
import { CLOSED, NOT_HERE, refusal } from "@/lib/reactions/words";
import type { Client } from "@/lib/supabase/client";

/*
 * Saving, following, comments and reports. Anybody can call these with anything, so each
 * one starts with check(). The database rules decide; the owner is asked for again in
 * every change. After refresh() the page in the browser shows what the server has now.
 */

const toggle = z.object({ id, on: z.boolean() });

/** A second press from another tab finds the row there already. That is what was wanted. */
const THERE = "23505";

export async function setSaved(input: unknown): Promise<Toggled> {
  const asked = await check(toggle, input);
  if ("problem" in asked) return asked;
  const { supabase, viewer, data } = asked;
  const saved = supabase.from("bookmarks");
  const { error } = data.on
    ? await saved.insert({ post_id: data.id })
    : await saved.delete().eq("user_id", viewer.id).eq("post_id", data.id);
  if (error && error.code !== THERE) return refused("save", error);
  refresh();
  return { on: data.on };
}

export async function setFollowing(input: unknown): Promise<Toggled> {
  const asked = await check(toggle, input);
  if ("problem" in asked) return asked;
  const { supabase, viewer, data } = asked;
  const follows = supabase.from("follows");
  const { error } = data.on
    ? await follows.insert({ following_id: data.id })
    : await follows.delete().eq("follower_id", viewer.id).eq("following_id", data.id);
  if (error && error.code !== THERE) return refused("follow", error);
  refresh();
  return { on: data.on };
}

type DatabaseError = { code?: string; message: string };
const refused = (what: Parameters<typeof refusal>[0], error: DatabaseError): Problem => {
  const words = refusal(what, error.code);
  return words ? { problem: words } : logged(what, error);
};

// ---- comments ----------------------------------------------------------------

export type Posted =
  | { done: true }
  /** The same comment arrived before, but with other words. Nothing was changed. */
  | { older: true }
  | Problem;

/** The database only says "not allowed". This finds out why. */
async function whyNot(supabase: Client, post: string): Promise<string> {
  const [{ data: found }, { data: site }] = await Promise.all([
    supabase.from("posts").select("comments_closed").eq("id", post).maybeSingle(),
    supabase.from("site_settings").select("comments_open").maybeSingle(),
  ]);
  return found?.comments_closed || site?.comments_open === false ? CLOSED : NOT_HERE;
}

const newComment = z.object({ post: id, id, parent: id.nullable(), text: z.string().max(100_000) });

/** The browser chose the id, so a comment that is sent twice is posted once. */
export async function addComment(input: unknown): Promise<Posted> {
  const asked = await check(newComment, input);
  if ("problem" in asked) return asked;
  const { supabase, viewer, data } = asked;
  const body = cleanComment(data.text);
  const problem = commentProblem(body);
  if (problem) return { problem };

  const { error } = await supabase
    .from("comments")
    .insert({ id: data.id, post_id: data.post, parent_id: data.parent, body });
  if (error) {
    // Posted before, and only the answer got lost? Any error can hide that: the comments
    // may be closed by now, for example. It must be this person's own comment on this post.
    const { data: before } = await supabase
      .from("comments")
      .select("body")
      .eq("id", data.id)
      .eq("post_id", data.post)
      .eq("author_id", viewer.id)
      .maybeSingle();
    if (!before) {
      if (error.code === "42501") return { problem: await whyNot(supabase, data.post) };
      return refused(data.parent ? "reply" : "comment", error);
    }
    if (before.body !== body) {
      refresh();
      return { older: true };
    }
  }
  refresh();
  return { done: true };
}

const changedComment = z.object({ post: id, id, text: z.string().max(100_000) });

export async function editComment(input: unknown): Promise<Posted> {
  const asked = await check(changedComment, input);
  if ("problem" in asked) return asked;
  const { supabase, viewer, data } = asked;
  const body = cleanComment(data.text);
  const problem = commentProblem(body);
  if (problem) return { problem };

  const { data: changed, error } = await supabase
    .from("comments")
    .update({ body })
    .eq("id", data.id)
    .eq("post_id", data.post)
    .eq("author_id", viewer.id)
    .select("id");
  if (error) return refused("comment", error);
  if (changed.length === 0) return { problem: await whyNot(supabase, data.post) };
  refresh();
  return { done: true };
}

const oneComment = z.object({ id });

/** Gives back what went wrong, or null. "Gone already" is also what was wanted. */
export async function deleteComment(input: unknown): Promise<Problem | null> {
  const asked = await check(oneComment, input);
  if ("problem" in asked) return asked;
  const { supabase, viewer, data } = asked;
  const { error } = await supabase.from("comments").delete().eq("id", data.id).eq("author_id", viewer.id);
  if (error) return logged("deleting a comment", error);
  refresh();
  return null;
}

/** For the post's author. The database checks whose post it is, and keeps what an admin hid. */
export async function setCommentHidden(input: unknown): Promise<Problem | null> {
  const asked = await check(toggle, input);
  if ("problem" in asked) return asked;
  const { supabase, data } = asked;
  const { error } = await supabase.rpc("set_comment_hidden", { p_comment_id: data.id, p_hidden: data.on });
  if (error) return refused("comment", error);
  refresh();
  return null;
}

// ---- reports -----------------------------------------------------------------

const reasons = Object.keys(REASONS) as [Reason, ...Reason[]];
const newReport = z.object({
  about: z.enum(["post", "comment"]),
  id,
  reason: z.enum(reasons),
  words: z.string().max(10_000),
});

export type Reported = { done: "new" | "before" } | Problem;

export async function report(input: unknown): Promise<Reported> {
  const asked = await check(newReport, input);
  if ("problem" in asked) return asked;
  const { supabase, data } = asked;
  const problem = wordsProblem(data.reason, data.words);
  if (problem) return { problem };

  const reason = reportText(data.reason, data.words);
  // Never ask for the row back: whoever reports may not read reports.
  const { error } = await supabase
    .from("reports")
    .insert(data.about === "post" ? { post_id: data.id, reason } : { comment_id: data.id, reason });
  if (error?.code === THERE) return { done: "before" };
  return error ? refused("report", error) : { done: "new" };
}
