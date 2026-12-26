import { idParam } from "@/lib/params";
import { postPicture } from "@/lib/preview-picture";
import { readForPicture } from "@/lib/posts/read";
import { anonymousClient } from "@/lib/supabase/client";

// Never kept anywhere: a post can be hidden or deleted a minute later.
const NOT_KEPT = { "Cache-Control": "private, no-store" };

/**
 * The preview picture of a post. It is always asked for as a stranger, also when the
 * visitor is signed in, so it cannot show a draft, a hidden or a private post to anybody.
 */
export async function GET(_: Request, { params }: RouteContext<"/posts/[id]/picture">) {
  const id = idParam((await params).id);
  const stranger = anonymousClient();
  if (!stranger) return new Response("Did not load", { status: 503, headers: NOT_KEPT });
  const post = id && (await readForPicture(stranger, id));
  if (!post) return new Response("Not found", { status: 404, headers: NOT_KEPT });
  return postPicture(post, NOT_KEPT);
}
