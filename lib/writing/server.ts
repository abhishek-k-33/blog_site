import "server-only";
import { getViewer, type Viewer } from "../auth/viewer";
import { askedOrigin } from "../site-origin";
import { supabaseForRequest, type Client } from "../supabase/client";
import type { Problem } from "./autosave";

/*
 * The editor talks to a few addresses of our own (app/(site)/posts/[id]/save and its
 * neighbours) and not to Server Actions. A Server Action gets a new name with every
 * release, so a page that was open during one could not save any more. The price is that
 * the checks Next.js makes for actions are made here.
 */

/**
 * Browsers always send Origin with a POST, and no page can change it. It is compared with the
 * address that was asked, as Next.js does for actions, and not with the address in our settings:
 * when that one was wrong, nobody could save.
 */
export const fromOurPage = (request: Request) =>
  request.headers.get("origin") === askedOrigin(request.headers);

/** Reads at most `limit` bytes. Null when there are more, whatever Content-Length says. */
export async function readBytes(request: Request, limit: number): Promise<Uint8Array | null> {
  if (Number(request.headers.get("content-length") ?? 0) > limit) return null;
  const chunks: Uint8Array[] = [];
  let size = 0;
  if (request.body) {
    const reader = request.body.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > limit) {
        await reader.cancel();
        return null;
      }
      chunks.push(value);
    }
  }
  const all = new Uint8Array(size);
  let at = 0;
  for (const chunk of chunks) {
    all.set(chunk, at);
    at += chunk.length;
  }
  return all;
}

export async function readJson(request: Request, limit: number): Promise<unknown> {
  const bytes = await readBytes(request, limit);
  try {
    return bytes && JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    return null;
  }
}

/** Not something our own pages ever send. */
export const refuse = (status: number) => Response.json({ status: "failed" }, { status });

type Writer = { supabase: Client; viewer: Viewer };

/**
 * Who is asking, checked again for every request. `expected` is the account the page was
 * opened with: after somebody else signed in in another tab, the text must not land in
 * their account. "anyone" is for requests that will be refused anyway.
 */
export async function writerOf(
  request: Request,
  expected: string | null,
): Promise<{ writer: Writer } | { refused: Response }> {
  if (!fromOurPage(request)) return { refused: refuse(403) };
  const supabase = await supabaseForRequest();
  const viewer = await getViewer();
  const say = (problem: Problem) => ({ refused: Response.json(problem) });
  if (!supabase || !viewer) return say({ status: "signed-out" });
  if (expected !== "anyone" && viewer.id !== expected) return say({ status: "other-person" });
  if (viewer.pausedReason) return say({ status: "paused", reason: viewer.pausedReason });
  return { writer: { supabase, viewer } };
}

type DatabaseError = { code?: string; message: string };

/** The usual reasons why the database says no. Null: something is broken, and it is in the log. */
export function databaseProblem(what: string, error: DatabaseError): Problem | null {
  if (error.code === "P0002") return { status: "gone" };
  // The pass ran out, or the account is gone, between our check and the database's.
  if (error.code === "42501" || error.code?.startsWith("PGRST30")) return { status: "signed-out" };
  console.error(`miniblogs: ${what} failed (${error.code || error.message})`);
  return null;
}
