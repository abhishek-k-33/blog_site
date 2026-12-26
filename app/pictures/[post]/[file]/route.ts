import { supabaseConfig } from "@/lib/config";
import { isPostFolder, typeOfFile } from "@/lib/writing/picture";

const missing = (status: number) =>
  new Response(status === 404 ? "Not found" : "Did not load", {
    status,
    headers: { "Cache-Control": "no-store", "Content-Type": "text/plain" },
  });

/**
 * The pictures in posts, at our own address. So the content policy stays strict, and no
 * post holds the address of our Supabase project. Only names that our own upload can have
 * made are looked up, nothing of the visitor is sent along, and the type is ours. proxy.ts
 * leaves this address alone.
 */
export async function GET(_: Request, { params }: RouteContext<"/pictures/[post]/[file]">) {
  const { post, file } = await params;
  const type = typeOfFile(file);
  const config = supabaseConfig();
  if (!type || !isPostFolder(post)) return missing(404);
  if (!config) return missing(503);

  const found = await fetch(`${config.url}/storage/v1/object/public/post-pictures/${post}/${file}`, {
    redirect: "error",
    cache: "no-store",
    signal: AbortSignal.timeout(15_000),
  }).catch(() => null);
  if (!found || found.status >= 500) return missing(502);
  if (found.status !== 200) {
    await found.body?.cancel();
    return missing(404);
  }
  const length = found.headers.get("content-length");
  return new Response(found.body, {
    headers: {
      "Content-Type": type,
      ...(length && !found.headers.has("content-encoding") && { "Content-Length": length }),
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; sandbox",
      "Cache-Control": "public, max-age=86400",
    },
  });
}
