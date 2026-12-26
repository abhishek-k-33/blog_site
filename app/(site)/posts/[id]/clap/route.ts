import { z } from "zod";
import { idParam } from "@/lib/params";
import { MAX_CLAPS, type ClapAnswer } from "@/lib/reactions/claps";
import { databaseProblem, readJson, refuse, writerOf } from "@/lib/writing/server";

const input = z.object({
  writer: z.guid(),
  amount: z.int().min(1).max(MAX_CLAPS),
  /** Chosen by the browser. The database counts each batch once, however often it comes. */
  batch: z.guid(),
});
const answer = (value: ClapAnswer) => Response.json(value);

/**
 * Adds claps. An address of its own and not a Server Action, because it is also asked
 * while the page is closing.
 */
export async function POST(request: Request, { params }: RouteContext<"/posts/[id]/clap">) {
  const id = idParam((await params).id);
  const { data } = input.safeParse(await readJson(request, 1000));
  const asking = await writerOf(request, data?.writer ?? null);
  if ("refused" in asking) return asking.refused;
  if (!id || !data) return refuse(400);
  const { supabase } = asking.writer;

  const { data: mine, error } = await supabase.rpc("add_claps", {
    p_post_id: id,
    p_amount: data.amount,
    p_batch: data.batch,
  });
  if (error) return Response.json(databaseProblem("clapping", error) ?? { status: "failed" });

  const { data: counts } = await supabase.rpc("post_counts", { p_post_ids: [id] });
  const total: unknown = counts?.[0]?.claps;
  return answer({ status: "done", mine: Number(mine), total: typeof total === "number" ? total : null });
}
