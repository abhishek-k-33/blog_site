import "server-only";
import { z } from "zod";
import { getViewer, type Viewer } from "../auth/viewer";
import { supabaseForRequest, type Client } from "../supabase/client";
import type { Problem } from "./toggle";
import { FAILED, OTHER_PERSON, PAUSED, SIGNED_OUT } from "./words";

/** An id from the browser, in the same form as in the database. */
export const id = z.guid().transform((value) => value.toLowerCase());

type Asked<T> = { supabase: Client; viewer: Viewer; data: T };

/**
 * The first lines of every action: who is asking, and is the input right? `user` in the
 * input is the account the page was opened with. After somebody else signed in in another
 * tab, nothing may happen in their name.
 */
export async function check<T extends z.ZodType>(
  schema: T,
  input: unknown,
): Promise<Asked<z.output<T>> | Problem> {
  const supabase = await supabaseForRequest();
  const viewer = await getViewer();
  if (!supabase || !viewer) return { problem: SIGNED_OUT, signedOut: true };
  const page = z.object({ user: id }).safeParse(input).data;
  if (page?.user !== viewer.id) return { problem: OTHER_PERSON };
  if (viewer.pausedReason) return { problem: PAUSED };
  const { data, success } = schema.safeParse(input);
  return success ? { supabase, viewer, data } : { problem: FAILED };
}

/** For the log, never with anything a person wrote. */
export const logged = (what: string, error: { code?: string; message: string }): Problem => {
  console.error(`miniblogs: ${what} failed (${error.code || error.message})`);
  return { problem: FAILED };
};
