import { z } from "zod";
import { idParam } from "@/lib/params";
import { cleanForSaving, safeImage } from "@/lib/posts/html";
import { forEditor, losesParts, readOwnPost } from "@/lib/posts/own";
import { badTags, MAX_REQUEST, sameDraft, tooLong, type Draft, type SaveAnswer } from "@/lib/writing/draft";
import { databaseProblem, readJson, refuse, writerOf } from "@/lib/writing/server";

/** Half of an emoji or a zero byte would make the database refuse the whole text. */
const text = z.string().transform((value) => value.toWellFormed().replaceAll("\0", ""));
const input = z.object({
  writer: z.guid(),
  version: z.int().min(0).max(2_000_000_000),
  /** The post was there when the page was opened. Posts of the old site start at version 0 too. */
  exists: z.boolean().default(false),
  title: text.transform((title) => title.replace(/\p{Cc}+/gu, " ")),
  content: text.transform(cleanForSaving),
  coverUrl: z
    .string()
    .nullable()
    .transform((url) => url && safeImage(url)),
  coverAlt: text,
  // More than a post can have, so the answer can say what is wrong. Nobody has this many.
  tags: z.array(text).max(1000),
});

const CANNOT = "Something in this post cannot be saved. Check the tags and the cover image.";
const answer = (value: SaveAnswer & { published?: boolean; waiting?: boolean }) => Response.json(value);

/** Saves without publishing. See blog.save_post in the database for how versions work. */
export async function POST(request: Request, { params }: RouteContext<"/posts/[id]/save">) {
  const id = idParam((await params).id);
  const body = await readJson(request, MAX_REQUEST + 10_000);
  // Too big to read: nothing is saved below, so it does not matter which account it was for.
  const writer = z.object({ writer: z.guid() }).safeParse(body).data?.writer ?? null;
  const asking = await writerOf(request, body === null ? "anyone" : writer);
  if ("refused" in asking) return asking.refused;
  if (!id) return refuse(400);
  // "refused" and not "failed": the editor would send the same thing again and again.
  if (body === null) return answer({ status: "refused", message: "This post is too big to save." });
  const { data } = input.safeParse(body);
  if (!data) return answer({ status: "refused", message: CANNOT });

  const { supabase, viewer } = asking.writer;
  const { version } = data;
  const draft: Draft = data;
  // Only a new post surely has the normal limits. For the others the database decides.
  const tooMuch = tooLong(draft);
  const tagProblem = badTags(draft.tags);
  if (tagProblem) return answer({ status: "refused", message: tagProblem });
  if (version === 0 && tooMuch) return answer({ status: "refused", message: tooMuch });

  // Version 0 makes a post that is not there. One that was deleted elsewhere must not come back.
  if (version === 0 && data.exists) {
    const { data: found, error } = await supabase.from("posts").select("id").eq("id", id).maybeSingle();
    if (error) return answer({ status: "failed" });
    if (!found) return answer({ status: "gone" });
  }

  const { data: saved, error } = await supabase.rpc("save_post", {
    p_id: id,
    p_version: version,
    p_title: draft.title,
    p_content: draft.content,
    p_cover_url: draft.coverUrl,
    p_cover_alt: draft.coverAlt,
    p_tags: draft.tags,
  });
  // A broken limit, or a value that Postgres cannot take. Sending it again would not help.
  if (error?.code === "23514" || error?.code?.startsWith("22")) {
    return answer({ status: "refused", message: tooMuch ?? CANNOT });
  }
  if (error) return answer(databaseProblem("saving", error) ?? { status: "failed" });
  if (typeof saved === "number") return answer({ status: "saved", version: saved });

  // Saved after our version. By the same request, whose answer got lost? Then all is well.
  try {
    const post = await readOwnPost(supabase, viewer.id, id);
    if (!post) return answer({ status: "gone" });
    const { published, waiting } = post;
    if (sameDraft(post.raw, draft))
      return answer({ status: "saved", version: post.version, published, waiting });
    return answer({
      status: "newer",
      version: post.version,
      draft: forEditor(post),
      published,
      waiting,
      losesParts: losesParts(post),
    });
  } catch (problem) {
    console.error(problem instanceof Error ? problem.message : problem);
    return answer({ status: "failed" });
  }
}
