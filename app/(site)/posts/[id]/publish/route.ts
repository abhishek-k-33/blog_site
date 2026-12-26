import { z } from "zod";
import { idParam } from "@/lib/params";
import { databaseProblem, readJson, refuse, writerOf } from "@/lib/writing/server";

const input = z.object({ writer: z.guid(), version: z.int().min(0) });

/** Makes the saved text public: a draft, or the waiting changes of a public post. */
export async function POST(request: Request, { params }: RouteContext<"/posts/[id]/publish">) {
  const id = idParam((await params).id);
  const { data } = input.safeParse(await readJson(request, 1000));
  const asking = await writerOf(request, data?.writer ?? null);
  if ("refused" in asking) return asking.refused;
  if (!id || !data) return refuse(400);

  const { data: version, error } = await asking.writer.supabase.rpc("publish_post", {
    p_id: id,
    p_version: data.version,
  });
  if (error?.code === "22023") return Response.json({ status: "no-title" });
  if (error) return Response.json(databaseProblem("publishing", error) ?? { status: "failed" });
  // Null: saved after the version that this person has on the screen.
  return Response.json(typeof version === "number" ? { status: "done", version } : { status: "moved" });
}
