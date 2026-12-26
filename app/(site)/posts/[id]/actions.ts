"use server";

import { getViewer } from "@/lib/auth/viewer";
import { idParam } from "@/lib/params";
import { supabaseForRequest } from "@/lib/supabase/client";
import { MAX_PER_POST } from "@/lib/writing/picture";

/**
 * Deletes your own post or draft for good, then its pictures. `expected` is the account the
 * page was opened with. Gives back what went wrong,
 * or null. In this order, because a post without its pictures would be worse than pictures
 * that nobody sees any more.
 */
export async function deletePost(postId: unknown, expected: unknown): Promise<string | null> {
  const id = typeof postId === "string" ? idParam(postId) : null;
  const supabase = await supabaseForRequest();
  const viewer = await getViewer();
  if (!supabase || !viewer) return "You are signed out. Sign in again, then try once more.";
  // Without this, "nothing deleted" would look like "gone already".
  if (viewer.id !== expected) {
    return "Another account is signed in now, so nothing was deleted. Sign in with your own account, then load this page again.";
  }
  if (viewer.pausedReason) return "Your account is paused, so you cannot delete anything now.";
  if (!id) return "This post is not here any more.";

  // The database allows only the owner. Asking for the owner again keeps it that way if a rule changes.
  const { error } = await supabase.from("posts").delete().eq("id", id).eq("owner_id", viewer.id);
  if (error) {
    console.error(`miniblogs: deleting a post failed (${error.code || error.message})`);
    return "We could not delete it. Try again in a minute.";
  }
  // Nothing deleted: it was gone already, for example in another tab. That is also what was
  // wanted, and its pictures may still be there. They are found by who uploaded them.
  const files = supabase.storage.from("post-pictures");
  const { data: pictures, error: noList } = await files.list(id, { limit: MAX_PER_POST });
  if (pictures?.length) {
    const { error: notRemoved } = await files.remove(pictures.map(({ name }) => `${id}/${name}`));
    if (notRemoved) console.error(`miniblogs: pictures of a deleted post are left (${notRemoved.message})`);
  } else if (noList) {
    console.error(`miniblogs: could not look for pictures of a deleted post (${noList.message})`);
  }
  return null;
}
