import { collectData, fileName } from "@/lib/account/export";
import { readAccount } from "@/lib/account/server";
import { getViewer } from "@/lib/auth/viewer";
import { siteOrigin } from "@/lib/site-origin";
import { supabaseForRequest } from "@/lib/supabase/client";
import { fromOurPage } from "@/lib/writing/server";

/** Reading many big posts one by one takes time. */
export const maxDuration = 300;

const say = (status: number, message: string) =>
  new Response(message, {
    status,
    headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "private, no-store" },
  });

/**
 * "Download my data": one file, or a message why not. Also for paused accounts. Everything
 * is read before the first byte is sent, so a problem can never end in half a file.
 */
export async function POST(request: Request) {
  if (!(await fromOurPage(request))) return say(403, "Not allowed");
  const supabase = await supabaseForRequest();
  const viewer = await getViewer();
  if (!supabase || !viewer) return say(401, "You are signed out. Sign in again, then try once more.");
  const form = await request.formData().catch(() => null);
  if (form?.get("user") !== viewer.id) {
    return say(409, "Another account is signed in now. Load this page again.");
  }

  let text: string;
  const now = new Date();
  try {
    const account = await readAccount(supabase);
    if (account === "gone") return say(401, "You are signed out. Sign in again, then try once more.");
    text = JSON.stringify(await collectData(supabase, account, await siteOrigin(), now), null, 2);
  } catch (error) {
    console.error(error instanceof Error ? error.message : "miniblogs: export failed");
    return say(502, "We could not read all of your data, so there is no file. Try again in a minute.");
  }

  return new Response(inPieces(new TextEncoder().encode(text)), {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="${fileName(viewer.profile?.username ?? "account", now)}"`,
      "Cache-Control": "private, no-store",
    },
  });
}

/** Vercel sends at most 4.5 MB in one go, but any amount in pieces. */
function inPieces(bytes: Uint8Array): ReadableStream<Uint8Array> {
  const SIZE = 256 * 1024;
  let at = 0;
  return new ReadableStream({
    pull(controller) {
      if (at >= bytes.length) return controller.close();
      controller.enqueue(bytes.subarray(at, at + SIZE));
      at += SIZE;
    },
  });
}
