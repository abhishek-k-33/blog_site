import { randomUUID } from "node:crypto";
import { idParam } from "@/lib/params";
import {
  cleanGif,
  MAX_PER_POST,
  MAX_PICTURE,
  PICTURE_TYPES,
  picturePath,
  pictureType,
} from "@/lib/writing/picture";
import { readBytes, refuse, writerOf } from "@/lib/writing/server";

const BUCKET = "post-pictures";
const no = (message: string) => Response.json({ status: "refused", message });

/**
 * Takes one picture for a post. The body is the file itself. The type comes from its first
 * bytes and the name from us; what the sender says about both is ignored. The upload runs
 * as the visitor, so the database checks once more that the post is theirs.
 */
export async function POST(request: Request, { params }: RouteContext<"/posts/[id]/pictures">) {
  const id = idParam((await params).id);
  const asking = await writerOf(request, request.headers.get("x-writer"));
  if ("refused" in asking) return asking.refused;
  if (!id) return refuse(400);
  const { supabase, viewer } = asking.writer;

  // Before reading the file: most mistakes end here.
  const { data: post, error: noPost } = await supabase
    .from("posts")
    .select("id")
    .eq("id", id)
    .eq("owner_id", viewer.id)
    .maybeSingle();
  if (noPost) return Response.json({ status: "failed" });
  if (!post) return Response.json({ status: "gone" });

  const sent = await readBytes(request, MAX_PICTURE);
  if (!sent) return no("This picture is too big. It can be at most 4 MB.");
  const type = pictureType(sent);
  // Only a GIF comes here as it was; our page draws every other picture again.
  const bytes = type === "gif" ? cleanGif(sent)?.bytes : sent;
  if (!type || !bytes) return no("This is not a picture we can use. Use a JPG, PNG, WebP or GIF.");

  const files = supabase.storage.from(BUCKET);
  const file = `${randomUUID()}.${type}`;
  const { error } = await files.upload(`${id}/${file}`, bytes, { contentType: PICTURE_TYPES[type] });
  if (!error) return Response.json({ status: "added", path: picturePath(id, file) });

  const { data: there } = await files.list(id, { limit: MAX_PER_POST });
  if (there && there.length >= MAX_PER_POST) {
    return no(`This post already has ${MAX_PER_POST} pictures. That is the most a post can have.`);
  }
  console.error(`miniblogs: adding a picture failed (${error.message})`);
  return Response.json({ status: "failed" });
}
