import { notFound } from "next/navigation";
import { getAdmin } from "@/lib/admin/account";
import { runAction } from "@/lib/admin/actions";
import { fromOurPage, readJson } from "@/lib/writing/server";

/** Removing many pictures from a slow storage can take a while. */
export const maxDuration = 300;

/**
 * Everything the admin tab changes comes through here, and not through Server Actions:
 * those have an address on every page of the site, and answer to whoever knows their name.
 * For everybody but the admin, this address does not exist (see also proxy.ts).
 */
export async function POST(request: Request) {
  const admin = (await fromOurPage(request)) && (await getAdmin());
  if (!admin) notFound();
  const answer = await runAction(admin, await readJson(request, 100_000));
  if (!answer) notFound();
  // The answer can hold the secret of a new phone.
  return Response.json(answer, { headers: { "Cache-Control": "private, no-store" } });
}

export const GET = () => notFound();
