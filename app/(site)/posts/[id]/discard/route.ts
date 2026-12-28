import { z } from "zod";
import { idParam } from "@/lib/params";
import { forEditor, losesParts, readOwnPost } from "@/lib/posts/own";
import { databaseProblem, readJson, refuse, writerOf } from "@/lib/writing/server";

const input = z.object({ writer: z.guid(), version: z.int().min(0) });

/** Throws the waiting changes of a public post away, and answers with the public text. */
export async function POST(request: Request, { params }: RouteContext<"/posts/[id]/discard">) {
  const id = idParam((await params).id);
  const { data } = input.safeParse(await readJson(request, 1000));
  const asking = await writerOf(request, data?.writer ?? null);
  if ("refused" in asking) return asking.refused;
  if (!id || !data) return refuse(400);

  const { supabase, viewer } = asking.writer;
  const { data: version, error } = await supabase.rpc("discard_edits", { p_id: id, p_version: data.version });
  if (error) return Response.json(databaseProblem("discarding changes", error) ?? { status: "failed" });
  if (typeof version !== "number") return Response.json({ status: "moved" });
  const post = await readOwnPost(supabase, viewer.id, id).catch(() => null);
  if (!post) return Response.json({ status: "failed" });
  return Response.json({
    status: "done",
    version: post.version,
    draft: forEditor(post),
    losesParts: losesParts(post),
  });
}
